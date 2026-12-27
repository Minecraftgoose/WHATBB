package main

import (
	_ "embed"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

//go:embed fm_stations.json
var fmStations []byte

//go:embed hls.light.min.js
var hlsLight []byte

//go:embed tv_channels.json
var tvChannels []byte

var radioClient = &http.Client{
	Timeout: 0,
	Transport: &http.Transport{
		TLSHandshakeTimeout:   10 * time.Second,
		ResponseHeaderTimeout: 12 * time.Second,
	},
}

func handleRadioList(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.Header().Set("Content-Length", numStr(len(fmStations)))
	w.Write(fmStations)
}

func handleTVList(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.Header().Set("Content-Length", numStr(len(tvChannels)))
	w.Write(tvChannels)
}

func handleRadioScript(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.Header().Set("Content-Length", numStr(len(hlsLight)))
	w.Write(hlsLight)
}

func proxyURL(u string) string {
	return "/api/radio/proxy?u=" + url.QueryEscape(u)
}

func absURL(base *url.URL, s string) string {
	t, err := url.Parse(strings.TrimSpace(s))
	if err != nil {
		return ""
	}
	return base.ResolveReference(t).String()
}

func rewriteM3U8(b []byte, base *url.URL) []byte {
	lines := strings.Split(string(b), "\n")
	for i, ln := range lines {
		t := strings.TrimRight(ln, "\r")
		if t == "" {
			continue
		}
		if strings.HasPrefix(t, "#") {
			var out strings.Builder
			rest := t
			for {
				p := strings.Index(rest, "URI=\"")
				if p < 0 {
					out.WriteString(rest)
					break
				}
				out.WriteString(rest[:p+5])
				q := strings.IndexByte(rest[p+5:], '"')
				if q < 0 {
					out.WriteString(rest[p+5:])
					break
				}
				q += p + 5
				uri := rest[p+5 : q]
				if a := absURL(base, uri); a != "" {
					out.WriteString(proxyURL(a))
				} else {
					out.WriteString(uri)
				}
				out.WriteByte('"')
				rest = rest[q+1:]
			}
			lines[i] = out.String()
			continue
		}
		if a := absURL(base, t); a != "" {
			lines[i] = proxyURL(a)
		}
	}
	return []byte(strings.Join(lines, "\n"))
}

func blockedRadioHost(h string) bool {
	if strings.EqualFold(h, "localhost") || strings.HasSuffix(strings.ToLower(h), ".localhost") {
		return true
	}
	ip := net.ParseIP(h)
	return ip != nil && (ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsUnspecified())
}

func handleRadioProxy(w http.ResponseWriter, r *http.Request) {
	u, err := url.Parse(r.URL.Query().Get("u"))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || blockedRadioHost(u.Hostname()) {
		http.Error(w, "bad radio url", http.StatusBadRequest)
		return
	}
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, u.String(), nil)
	if err != nil {
		http.Error(w, "bad radio url", http.StatusBadRequest)
		return
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (WHAT BB)")
	if v := r.URL.Query().Get("ua"); v != "" {
		req.Header.Set("User-Agent", v)
	}
	req.Header.Set("Accept", "*/*")
	if v := r.Header.Get("Range"); v != "" {
		req.Header.Set("Range", v)
	}
	if v := r.Header.Get("Referer"); v != "" {
		req.Header.Set("Referer", v)
	}
	resp, err := radioClient.Do(req)
	if err != nil {
		http.Error(w, "radio upstream unavailable", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	ct := resp.Header.Get("Content-Type")
	isM3U8 := strings.Contains(strings.ToLower(ct), "mpegurl") || strings.HasSuffix(strings.ToLower(u.Path), ".m3u8")
	for _, k := range []string{"Content-Range", "Accept-Ranges"} {
		if v := resp.Header.Get(k); v != "" {
			w.Header().Set(k, v)
		}
	}
	if isM3U8 {
		b, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
		if err != nil {
			http.Error(w, "radio read failed", http.StatusBadGateway)
			return
		}
		if strings.Contains(string(b), "#EXTM3U") || strings.HasSuffix(strings.ToLower(u.Path), ".m3u8") {
			b = rewriteM3U8(b, u)
		}
		w.Header().Set("Content-Type", "application/vnd.apple.mpegurl")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(resp.StatusCode)
		w.Write(b)
		return
	}
	if ct != "" {
		w.Header().Set("Content-Type", ct)
	}
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(resp.StatusCode)
	flusher, _ := w.(http.Flusher)
	if flusher != nil {
		flusher.Flush()
	}
	buf := make([]byte, 32*1024)
	for {
		n, e := resp.Body.Read(buf)
		if n > 0 {
			if _, we := w.Write(buf[:n]); we != nil {
				return
			}
			if flusher != nil {
				flusher.Flush()
			}
		}
		if e != nil {
			return
		}
	}
}

func numStr(n int) string {
	if n == 0 {
		return "0"
	}
	var b [24]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	return string(b[i:])
}
