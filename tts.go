package main

// Edge 神经语音（Read Aloud）合成：不依赖浏览器语音包，纯标准库。
// 协议与 edge-tts 一致：wss://speech.platform.bing.com/.../readaloud/edge/v1
// 发 speech.config + ssml，收 Path:audio 二进制分片拼 mp3，到 Path:turn.end 结束。
// Sec-MS-GEC 是服务端的时间令牌（5 分钟窗口），按官方算法 SHA256 生成。

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	ttsHost      = "speech.platform.bing.com"
	ttsPath      = "/consumer/speech/synthesize/readaloud/edge/v1"
	ttsToken     = "6A5AA1D4EAFF4E9FDABD27D4E383C7202BF1D"
	ttsGECVer    = "1-130.0.2849.68"
	ttsOrigin    = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfolda"
	ttsUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0"
	ttsFormat    = "audio-24khz-48kbitrate-mono-mp3"
)

var ttsVoices = map[string]bool{
	"zh-CN-XiaoxiaoNeural":         true,
	"zh-CN-YunxiNeural":            true,
	"zh-CN-XiaoyiNeural":           true,
	"zh-CN-YunjianNeural":          true,
	"zh-CN-YunxiaNeural":           true,
	"zh-CN-liaoning-XiaobeiNeural": true,
}

type ttsCacheEnt struct {
	mp3 []byte
	at  time.Time
}

var (
	ttsMu    sync.Mutex
	ttsCache = map[string]ttsCacheEnt{}
	ttsBusy  = map[string]chan struct{}{}
)

func secMSGE() string {
	ticks := float64(time.Now().Unix()) + 11644473600
	ticks -= math.Mod(ticks, 300)
	ticks *= 1e7 // 100ns ticks
	sum := sha256.Sum256([]byte(fmt.Sprintf("%.0f%s", ticks, ttsToken)))
	return strings.ToUpper(hex.EncodeToString(sum[:]))
}

func ttsConnID() string {
	b := make([]byte, 16)
	for i := range b {
		b[i] = byte(time.Now().UnixNano()>>(i%8*8)) ^ byte(i*61+7)
	}
	return hex.EncodeToString(b)
}

func ttsStamp() string {
	return time.Now().UTC().Format("Mon Jan 02 2006 15:04:05") + " GMT+0000 (Coordinated Universal Time)"
}

// sendMasked：客户端帧必须掩码（wsConn.send 是服务端侧、不带掩码）
func sendMasked(c net.Conn, op byte, p []byte) error {
	h := []byte{0x80 | op}
	n := len(p)
	switch {
	case n < 126:
		h = append(h, byte(n)|0x80)
	case n < 65536:
		b := make([]byte, 2)
		b[0], b[1] = byte(n>>8), byte(n)
		h = append(h, 126|0x80)
		h = append(h, b...)
	default:
		b := make([]byte, 8)
		for i := 0; i < 8; i++ {
			b[i] = byte(uint64(n) >> uint64(56-8*i))
		}
		h = append(h, 127|0x80)
		h = append(h, b...)
	}
	mk := make([]byte, 4)
	for i := range mk {
		mk[i] = byte(time.Now().UnixNano()>>(i*8)) ^ byte(i*97+13)
	}
	out := append(h, mk...)
	for i := range p {
		out = append(out, p[i]^mk[i%4])
	}
	_, err := c.Write(out)
	return err
}

func ttsEscape(s string) string {
	r := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\"", "&quot;", "'", "&apos;")
	return r.Replace(s)
}

func ttsSynthesize(text, voice string) ([]byte, error) {
	deadline := time.Now().Add(12 * time.Second)
	ctx, cancel := context.WithDeadline(context.Background(), deadline)
	defer cancel()

	raw, err := (&net.Dialer{Timeout: 6 * time.Second}).DialContext(ctx, "tcp", ttsHost+":443")
	if err != nil {
		return nil, err
	}
	defer raw.Close()
	t := tls.Client(raw, &tls.Config{
		ServerName: ttsHost,
		RootCAs:    rootPool,
		MinVersion: tls.VersionTLS12,
	})
	if err := t.HandshakeContext(ctx); err != nil {
		return nil, err
	}
	_ = t.SetDeadline(deadline)

	q := fmt.Sprintf("?TrustedClientToken=%s&Sec-MS-GEC=%s&Sec-MS-GEC-Version=%s&ConnectionId=%s",
		ttsToken, secMSGE(), ttsGECVer, ttsConnID())
	nonce := make([]byte, 16)
	for i := range nonce {
		nonce[i] = byte(time.Now().UnixNano()>>(i%8*8)) ^ byte(i*29+3)
	}
	req := fmt.Sprintf("GET %s%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\n"+
		"Connection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n"+
		"Origin: %s\r\nUser-Agent: %s\r\nAccept-Language: zh-CN,zh;q=0.9\r\n"+
		"Accept-Encoding: gzip, deflate, br\r\n\r\n",
		ttsPath, q, ttsHost, base64.StdEncoding.EncodeToString(nonce), ttsOrigin, ttsUserAgent)
	if _, err := t.Write([]byte(req)); err != nil {
		return nil, err
	}
	head, rest, err := readHeaders(t, 8*time.Second)
	if err != nil || !strings.Contains(strings.Split(head, "\r\n")[0], "101") {
		return nil, fmt.Errorf("Edge 语音服务未返回 101")
	}
	w := newWSConn(t, rest)

	cfg := `{"context":{"synthesis":{"audio":{"metadataoptions":{` +
		`"sentenceBoundaryEnabled":false,"wordBoundaryEnabled":false},` +
		`"outputFormat":"` + ttsFormat + `"}}}}`
	cfgMsg := "X-Timestamp:" + ttsStamp() + "\r\n" +
		"Content-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n" + cfg
	if err := sendMasked(t, 1, []byte(cfgMsg)); err != nil {
		return nil, err
	}

	ssml := `<speak version="1.0" xmlns="http://www.w3.org/2001/10/Synthesis" ` +
		`xmlns:mstts="https://www.w3.org/TR/speech-synthesis11" xml:lang="zh-CN">` +
		`<voice name="` + voice + `"><prosody pitch="+0Hz" rate="+0%" volume="+0%">` +
		ttsEscape(text) + `</prosody></voice></speak>`
	ssmlMsg := "X-Timestamp:" + ttsStamp() + "\r\nX-RequestId:" + ttsConnID() + "\r\n" +
		"Content-Type:application/ssml+xml\r\nPath:ssml\r\n\r\n" + ssml
	if err := sendMasked(t, 1, []byte(ssmlMsg)); err != nil {
		return nil, err
	}

	var mp3 []byte
	for {
		op, p, err := w.read()
		if err != nil {
			if err == io.EOF || (len(mp3) > 0 && time.Now().After(deadline)) {
				break
			}
			return nil, err
		}
		if op == 1 {
			if strings.Contains(string(p), "Path:turn.end") {
				break
			}
			continue
		}
		if op == 2 && len(p) >= 2 {
			hl := int(p[0])<<8 | int(p[1])
			if hl+2 <= len(p) && strings.Contains(string(p[2:2+hl]), "Path:audio") {
				mp3 = append(mp3, p[2+hl:]...)
			}
		}
	}
	if len(mp3) < 512 {
		return nil, fmt.Errorf("Edge 语音服务未返回音频")
	}
	return mp3, nil
}

func ttsGet(text, voice string) ([]byte, error) {
	key := voice + "|" + text
	ttsMu.Lock()
	if e, ok := ttsCache[key]; ok && time.Since(e.at) < 30*time.Minute {
		ttsMu.Unlock()
		return e.mp3, nil
	}
	if ch, ok := ttsBusy[key]; ok {
		ttsMu.Unlock()
		select {
		case <-ch:
			ttsMu.Lock()
			e, ok := ttsCache[key]
			ttsMu.Unlock()
			if ok {
				return e.mp3, nil
			}
			return nil, fmt.Errorf("合成失败")
		case <-time.After(12 * time.Second):
			return nil, fmt.Errorf("合成超时")
		}
	}
	ch := make(chan struct{})
	ttsBusy[key] = ch
	ttsMu.Unlock()

	mp3, err := ttsSynthesize(text, voice)

	ttsMu.Lock()
	delete(ttsBusy, key)
	if err == nil {
		ttsCache[key] = ttsCacheEnt{mp3: mp3, at: time.Now()}
		// 只留最近 24 条，避免长时间挂着无限增长
		if len(ttsCache) > 24 {
			old := ""
			var ot time.Time
			for k, e := range ttsCache {
				if old == "" || e.at.Before(ot) {
					old, ot = k, e.at
				}
			}
			delete(ttsCache, old)
		}
	}
	close(ch)
	ttsMu.Unlock()
	return mp3, err
}

func handleTTS(w http.ResponseWriter, r *http.Request) {
	text := strings.TrimSpace(r.URL.Query().Get("text"))
	voice := r.URL.Query().Get("voice")
	if !ttsVoices[voice] {
		voice = "zh-CN-XiaoxiaoNeural"
	}
	if text == "" || len([]rune(text)) > 120 {
		http.Error(w, `{"err":"bad text"}`, http.StatusBadRequest)
		return
	}
	mp3, err := ttsGet(text, voice)
	if err != nil {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusBadGateway)
		_ = json.NewEncoder(w).Encode(map[string]string{"err": err.Error()})
		return
	}
	w.Header().Set("Content-Type", "audio/mpeg")
	w.Header().Set("Cache-Control", "private, max-age=1800")
	w.Header().Set("Content-Length", fmt.Sprint(len(mp3)))
	_, _ = w.Write(mp3)
}
