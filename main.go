// WHAT BB · Go + 127.0.0.1 一键版
// 单 exe：内嵌页面 + 本地静态服务 + WebSocket 转发（自定义 UA）。
// 纯标准库、CGO_ENABLED=0、Go 1.20.14（最后支持 Win7 的分支）。
package main

import (
	"context"
	"crypto/sha1"
	"crypto/tls"
	"crypto/x509"
	_ "embed"
	"encoding/base64"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"

	"time"
	"whatbbweb/internal/update"
)

//go:embed index.html
var pageHTML []byte

//go:embed cacert.pem
var caPEM []byte

// 网站图标：APK 的 ic_launcher 提取后转的 64x64 PNG
//
//go:embed favicon.png
var faviconPNG []byte

const (
	appUA     = "WhatBB-Android/1.0"
	wsGUID    = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
	defaultUP = "wss://yuyi.janson.work/whatbb/ws"
)

var (
	upURL       *url.URL
	upRaw       string
	rootPool    *x509.CertPool
	upMu        sync.Mutex
	upFailUntil time.Time
)

func caPool() *x509.CertPool {
	p := x509.NewCertPool()
	p.AppendCertsFromPEM(caPEM)
	return p
}

func main() {
	rootPool = caPool()
	update.RootPool = rootPool
	raw := os.Getenv("WHATBB_UP")
	if raw == "" {
		raw = defaultUP
	}
	upRaw = raw
	var err error
	upURL, err = url.Parse(raw)
	if err != nil {
		fail("上游地址不合法: " + err.Error())
	}
	if upURL.Scheme != "ws" && upURL.Scheme != "wss" {
		fail("上游地址必须用 ws:// 或 wss:// 开头")
	}

	hp, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fail("网页端口监听失败: " + err.Error())
	}
	wp, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fail("中继端口监听失败: " + err.Error())
	}
	httpPort := hp.Addr().(*net.TCPAddr).Port
	wsPort := wp.Addr().(*net.TCPAddr).Port

	go serveWS(wp)
	go func() {
		mux := http.NewServeMux()
		mux.HandleFunc("/api/state", handleState)
		mux.HandleFunc("/api/tts", handleTTS)
		mux.HandleFunc("/api/update", handleUpdateCheck)
		mux.HandleFunc("/api/update/apply", handleUpdateApply)
		mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/__bye" {
				w.WriteHeader(http.StatusNoContent)
				time.AfterFunc(120*time.Millisecond, func() {
					if quitHook != nil {
						quitHook()
					}
					os.Exit(0)
				})
				return
			}
			if r.URL.Path == "/favicon.png" || r.URL.Path == "/icon.png" || r.URL.Path == "/apple-touch-icon.png" {
				w.Header().Set("Content-Type", "image/png")
				w.Header().Set("Cache-Control", "public, max-age=86400")
				w.Header().Set("Content-Length", fmt.Sprint(len(faviconPNG)))
				w.Write(faviconPNG)
				return
			}
			if r.URL.Path == "/favicon.ico" {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Content-Length", fmt.Sprint(len(pageHTML)))
			w.Write(pageHTML)
		})
		if err := http.Serve(hp, mux); err != nil {
			fail("网页服务异常: " + err.Error())
		}
	}()

	page := fmt.Sprintf("http://127.0.0.1:%d/?auto=1&ws=%d", httpPort, wsPort)
	// 等 listener 稳定再开浏览器
	time.Sleep(300 * time.Millisecond)
	openBrowser(page)

	// 主 goroutine 交给托盘消息循环（非 Windows 平台上退化为常驻）
	runLoop(page)
}

// ---------- HTTP 头读取 / 101 握手 ----------

func readHeaders(c net.Conn, d time.Duration) (string, []byte, error) {
	_ = c.SetReadDeadline(time.Now().Add(d))
	defer c.SetReadDeadline(time.Time{})
	buf := []byte{}
	tmp := make([]byte, 4096)
	for {
		if i := indexOf(buf, []byte("\r\n\r\n")); i >= 0 {
			return string(buf[:i]), append([]byte(nil), buf[i+4:]...), nil
		}
		n, err := c.Read(tmp)
		if n > 0 {
			buf = append(buf, tmp[:n]...)
		}
		if err != nil {
			return "", nil, err
		}
		if len(buf) > 64*1024 {
			return "", nil, fmt.Errorf("握手头过大")
		}
	}
}

func indexOf(h, n []byte) int {
	for i := 0; i+len(n) <= len(h); i++ {
		ok := true
		for j := range n {
			if h[i+j] != n[j] {
				ok = false
				break
			}
		}
		if ok {
			return i
		}
	}
	return -1
}

func headerValue(head, name string) string {
	for _, l := range strings.Split(head, "\r\n") {
		if i := strings.IndexByte(l, ':'); i >= 0 && strings.EqualFold(strings.TrimSpace(l[:i]), name) {
			return strings.TrimSpace(l[i+1:])
		}
	}
	return ""
}

func ok101(key string) []byte {
	h := sha1.Sum([]byte(key + wsGUID))
	acc := base64.StdEncoding.EncodeToString(h[:])
	return []byte("HTTP/1.1 101 Switching Protocols\r\n" +
		"Upgrade: websocket\r\nConnection: Upgrade\r\n" +
		"Sec-WebSocket-Accept: " + acc + "\r\n\r\n")
}

// ---------- WS 接入 ----------

func serveWS(ln net.Listener) {
	for {
		c, err := ln.Accept()
		if err != nil {
			return
		}
		go handleBrowser(c)
	}
}

func handleBrowser(c net.Conn) {
	defer c.Close()
	head, rest, err := readHeaders(c, 10*time.Second)
	if err != nil {
		return
	}
	key := headerValue(head, "Sec-WebSocket-Key")
	if key == "" {
		return
	}
	up, upRest, err := tryUpstream()
	if err != nil {
		// 连不上真实中继就拒绝握手：浏览器 onclose 会按指数退避重连，
		// 不伪造任何本地服务/数据。
		_, _ = c.Write([]byte("HTTP/1.1 503 Service Unavailable\r\n" +
			"Content-Length: 0\r\nConnection: close\r\n\r\n"))
		return
	}
	_, _ = c.Write(ok101(key))
	pipeBoth(c, rest, up, upRest)
}

func pipeBoth(a net.Conn, aRest []byte, b net.Conn, bRest []byte) {
	defer a.Close()
	defer b.Close()
	if len(aRest) > 0 {
		if _, err := b.Write(aRest); err != nil {
			return
		}
	}
	if len(bRest) > 0 {
		if _, err := a.Write(bRest); err != nil {
			return
		}
	}
	var wg sync.WaitGroup
	wg.Add(2)
	go func() { defer wg.Done(); io.Copy(b, a); closeBoth(a, b) }()
	go func() { defer wg.Done(); io.Copy(a, b); closeBoth(a, b) }()
	wg.Wait()
}

func closeBoth(cs ...net.Conn) {
	for _, c := range cs {
		if t, ok := c.(*net.TCPConn); ok {
			_ = t.CloseWrite()
		}
	}
}

// ---------- 上游（带 UA、自带 CA、超时） ----------

func tryUpstream() (net.Conn, []byte, error) {
	upMu.Lock()
	cool := upFailUntil
	upMu.Unlock()
	if time.Now().Before(cool) {
		return nil, nil, fmt.Errorf("冷却中")
	}
	host := upURL.Hostname()
	port := upURL.Port()
	if port == "" {
		if upURL.Scheme == "wss" {
			port = "443"
		} else {
			port = "80"
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	var raw net.Conn
	raw, err := (&net.Dialer{Timeout: 6 * time.Second, KeepAlive: 30 * time.Second}).DialContext(ctx, "tcp", net.JoinHostPort(host, port))
	if err != nil {
		markUpFail()
		return nil, nil, err
	}
	var c net.Conn = raw
	if upURL.Scheme == "wss" {
		t := tls.Client(raw, &tls.Config{
			ServerName: host,
			RootCAs:    rootPool,
			MinVersion: tls.VersionTLS12,
		})
		if err := t.HandshakeContext(ctx); err != nil {
			raw.Close()
			markUpFail()
			return nil, nil, err
		}
		c = t
	}
	path := upURL.EscapedPath()
	if path == "" {
		path = "/"
	}
	if upURL.RawQuery != "" {
		path += "?" + upURL.RawQuery
	}
	nonce := make([]byte, 16)
	for i := range nonce {
		nonce[i] = byte(time.Now().UnixNano()>>(i%8*8)) ^ byte(i*37+11)
	}
	wkey := base64.StdEncoding.EncodeToString(nonce)
	req := fmt.Sprintf("GET %s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\n"+
		"Connection: Upgrade\r\nSec-WebSocket-Key: %s\r\n"+
		"Sec-WebSocket-Version: 13\r\nUser-Agent: %s\r\n\r\n", path, host, wkey, appUA)
	_ = c.SetDeadline(time.Now().Add(8 * time.Second))
	if _, err := c.Write([]byte(req)); err != nil {
		c.Close()
		markUpFail()
		return nil, nil, err
	}
	head, rest, err := readHeaders(c, 8*time.Second)
	_ = c.SetDeadline(time.Time{})
	if err != nil || !strings.Contains(strings.Split(head, "\r\n")[0], "101") {
		c.Close()
		markUpFail()
		return nil, nil, fmt.Errorf("上游未返回 101")
	}
	return c, rest, nil
}

func markUpFail() {
	upMu.Lock()
	upFailUntil = time.Now().Add(60 * time.Second)
	upMu.Unlock()
}
