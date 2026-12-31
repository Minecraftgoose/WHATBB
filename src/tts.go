package main

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"math/bits"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	ttsToken     = "6A5AA1D4EAFF4E9FB37E23D68491D6F4"
	ttsGECVerV2  = "2-143.0.3650.75"
	ttsGECVerV1  = "1-143.0.3650.96"
	ttsOrigin    = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold"
	ttsUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0"
	ttsFormat    = "audio-24khz-48kbitrate-mono-mp3"
)

type ttsEndpoint struct {
	host, path, keyParam, ver string
	v2, stamp                 bool
}

var ttsEndpoints = []ttsEndpoint{
	{"speech.platform.bing.com", "/consumer/speech/synthesize/readaloud/edge/v1", "TrustedClientToken", ttsGECVerV2, true, true},
	{"api.msedgeservices.com", "/tts/cognitiveservices/websocket/v1", "Ocp-Apim-Subscription-Key", ttsGECVerV1, false, false},
}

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

var ttsCS64Coeff = [14][2]uint32{
	{0xE82E91B1, 0xB32700D0}, {0x44DE24C6, 0x88DFF51D},
	{0x3BEB65BC, 0x29514038}, {0xC89C5933, 0xB328CBDF},
	{0x8D1EC211, 0xD405B4D5}, {0x314EF5D5, 0x26E55F3C},
	{0xE92491B1, 0x607801C6}, {0xF0A5B9D5, 0x82B2C1FB},
	{0x06064CF3, 0xFA51A3DA}, {0xDA79FA60, 0x207CC464},
	{0xBED20560, 0x3C3C74F3}, {0x89F9C9F8, 0xD2D14B61},
	{0x35FA38C6, 0xBB04A2C1}, {0xCB49E3C6, 0xC5626167},
}

var ttsShaInitial = [8]uint32{0x6A09E667, 0xBB67AE85, 0x3C6EF372, 0xA54FF53A, 0x510E527F, 0x9B05688C, 0x1F83D9AB, 0x5BE0CD19}
var ttsShaState = [8]uint32{0xFD9FBEA2, 0x91243CE7, 0xBE499094, 0xCD2E1E0A, 0x6C006F49, 0x04BD35AB, 0xFEB0A7E4, 0x03EFFBD2}
var ttsShaSchedule = [14]uint32{0xEB24BF9E, 0x1558691F, 0xA0C09EE2, 0x0CFA32BA, 0xA622EE8C, 0xD1DD9491, 0xC0DD25A0, 0xF9E70AB6, 0xF0C31573, 0x7058CE4E, 0x7188E606, 0x00E5AB33, 0xD258B060, 0x72766564}
var ttsShaK = [64]uint32{
	0x428A2F98, 0x71374491, 0xB5C0FBCF, 0xE9B5DBA5, 0x3956C25B, 0x59F111F1, 0x923F82A4, 0xAB1C5ED5,
	0xD807AA98, 0x12835B01, 0x243185BE, 0x550C7DC3, 0x72BE5D74, 0x80DEB1FE, 0x9BDC06A7, 0xC19BF174,
	0xE49B69C1, 0xEFBE4786, 0x0FC19DC6, 0x240CA1CC, 0x2DE92C6F, 0x4A7484AA, 0x5CB0A9DC, 0x76F988DA,
	0x983E5152, 0xA831C66D, 0xB00327C8, 0xBF597FC7, 0xC6E00BF3, 0xD5A79147, 0x06CA6351, 0x14292967,
	0x27B70A85, 0x2E1B2138, 0x4D2C6DFC, 0x53380D13, 0x650A7354, 0x766A0ABB, 0x81C2C92E, 0x92722C85,
	0xA2BFE8A1, 0xA81A664B, 0xC24B8B70, 0xC76C51A3, 0xD192E819, 0xD6990624, 0xF40E3585, 0x106AA070,
	0x19A4C116, 0x1E376C08, 0x2748774C, 0x34B0BCB5, 0x391C0CB3, 0x4ED8AA4A, 0x5B9CCA4F, 0x682E6FF3,
	0x748F82EE, 0x78A5636F, 0x84C87814, 0x8CC70208, 0x90BEFFFA, 0xA4506CEB, 0xBEF9A3F7, 0xC67178F2,
}

func ttsRol16(v uint32) uint32 { return bits.RotateLeft32(v, 16) }
func ttsSig0(v uint32) uint32  { return bits.RotateLeft32(v, 25) ^ bits.RotateLeft32(v, 14) ^ (v >> 3) }
func ttsSig1(v uint32) uint32  { return bits.RotateLeft32(v, 15) ^ bits.RotateLeft32(v, 13) ^ (v >> 10) }

func ttsExpand(w *[64]uint32, from int) {
	for i := from; i < 64; i++ {
		w[i] = ttsSig1(w[i-2]) + w[i-7] + ttsSig0(w[i-15]) + w[i-16]
	}
}

func ttsRounds(st [8]uint32, w *[64]uint32, first int, adjusted bool) [8]uint32 {
	a, b, c, d, e, f, g, h := st[0], st[1], st[2], st[3], st[4], st[5], st[6], st[7]
	for i := first; i < 64; i++ {
		k := ttsShaK[i]
		if adjusted && i == 14 {
			k = 0xC9DC06A7
		}
		s1 := bits.RotateLeft32(e, -6) ^ bits.RotateLeft32(e, -11) ^ bits.RotateLeft32(e, -25)
		ch := g ^ (e & (f ^ g))
		t1 := h + s1 + ch + k + w[i]
		s0 := bits.RotateLeft32(a, -2) ^ bits.RotateLeft32(a, -13) ^ bits.RotateLeft32(a, -22)
		maj := (a & b) | (c & (a | b))
		t2 := s0 + maj
		h, g, f, e, d, c, b, a = g, f, e, d+t1, c, b, a, t1+t2
	}
	return [8]uint32{a, b, c, d, e, f, g, h}
}

func ttsShaInit(data []byte) [8]uint32 {
	var w [64]uint32
	w[14] = uint32(data[0])<<16 | uint32(data[1])<<8 | uint32(data[2])
	w[15] = binary.BigEndian.Uint32(data[3:7])
	for i := 16; i < 30; i++ {
		v := ttsShaSchedule[i-16]
		if i-2 >= 14 {
			x := ttsSig1(w[i-2])
			if i == 16 {
				x ^= 0x000B92C0
			}
			v += x
		}
		if i-7 >= 14 {
			v += w[i-7]
		}
		if i-15 >= 14 {
			x := ttsSig0(w[i-15])
			if i == 29 {
				x ^= 0x059C0B80
			}
			v += x
		}
		w[i] = v
	}
	w[30] = ttsSig1(w[28]) + w[23] + ttsSig0(w[15]) + w[14] + 0xC9DC06A7 - ttsShaK[14]
	ttsExpand(&w, 31)
	work := ttsRounds(ttsShaState, &w, 14, true)
	var out [8]uint32
	for i := range out {
		out[i] = ttsShaInitial[i] + work[i]
	}
	return out
}

func ttsShaDigest(data []byte) [32]byte {
	length := 57 + len(data)
	padded := append([]byte(nil), data[7:]...)
	padded = append(padded, 0x80)
	n := (55 - length) % 64
	if n < 0 {
		n += 64
	}
	padded = append(padded, make([]byte, n)...)
	var tail [8]byte
	binary.BigEndian.PutUint64(tail[:], uint64(length*8))
	padded = append(padded, tail[:]...)
	st := ttsShaInit(data[:7])
	for off := 0; off+64 <= len(padded); off += 64 {
		var w [64]uint32
		for i := 0; i < 16; i++ {
			w[i] = binary.BigEndian.Uint32(padded[off+i*4 : off+i*4+4])
		}
		ttsExpand(&w, 16)
		work := ttsRounds(st, &w, 0, false)
		for i := range st {
			st[i] += work[i]
		}
	}
	var out [32]byte
	for i, v := range st {
		binary.BigEndian.PutUint32(out[i*4:], v)
	}
	return out
}

func ttsWords(b []byte) []uint32 {
	p := append([]byte(nil), b...)
	for len(p)%4 != 0 {
		p = append(p, 0)
	}
	w := make([]uint32, 0, len(p)/4+1)
	for i := 0; i+4 <= len(p); i += 4 {
		w = append(w, binary.LittleEndian.Uint32(p[i:i+4]))
	}
	if len(w)%2 != 0 {
		w = append(w, 0)
	}
	return w
}

func ttsCS64(data, digest []byte) (uint32, uint32) {
	ka := binary.LittleEndian.Uint32(digest[0:4]) | 1
	kb := binary.LittleEndian.Uint32(digest[4:8]) | 1
	fa, fb := ka*0x82893933, kb*0x82893933
	terms := make([]uint32, 0, 32)
	offs := make([]uint32, 0, 32)
	for i, c := range ttsCS64Coeff {
		f := fa
		if i%2 == 1 {
			f = fb
		}
		terms = append(terms, c[0]*f)
		offs = append(offs, c[1])
	}
	for i, word := range ttsWords(append([]byte{0}, data...)) {
		m, k := ka, uint32(0xEF0569FB)
		if i%2 == 1 {
			m, k = kb, 0xC31713DB
		}
		term, off := word*m, ttsRol16(word)*k
		if i == 0 {
			term += 0xF2F90B1A * fa
			off += 0x0B1A0000
		}
		terms = append(terms, term)
		offs = append(offs, off)
	}
	var sa, sl, st, acc uint32
	for i := 0; i < len(terms); i += 2 {
		x, y := terms[i], terms[i+1]
		t := ttsRol16(offs[i] + x)
		q := t * 0x76F50F34
		sa += ttsRol16(q)*0xC3EFEA97 + q
		t = ttsRol16(offs[i+1] + y)
		q = t * 0x1881CE3C
		sl = ttsRol16(q)*0x35BD1EC9 + q
		sa += sl
		st = st*ka + x
		st = ttsRol16(st) * 0xCF98B111
		st = ttsRol16(st) * 0x87085B9F
		st = ttsRol16(st) * 0x12CEB96D
		st = ttsRol16(st) * 0x257E1D83
		acc += st
		t = st*kb + y
		t = ttsRol16(t) * 0xA27416F5
		t = ttsRol16(t) * 0xD38396FF
		st = ttsRol16(ttsRol16(t)*0x7C932B89) * 0xBFA49F69
		acc += st
	}
	return sl ^ st, sa ^ acc
}

func ttsGECV2At(t float64) string {
	ticks := t + 11644473600
	ticks -= math.Mod(ticks, 300)
	ticks *= 1e7
	data := []byte(fmt.Sprintf("%.0f%s", ticks, ttsToken))
	d := ttsShaDigest(data)
	x, y := ttsCS64(data, d[:])
	var packed [8]byte
	binary.LittleEndian.PutUint32(packed[0:4], x)
	binary.LittleEndian.PutUint32(packed[4:8], y)
	return strings.ToUpper(hex.EncodeToString(packed[:])) + "-" + strings.ToUpper(hex.EncodeToString(d[:]))
}

func secMSGEV1() string {
	ticks := float64(time.Now().Unix()) + 11644473600
	ticks -= math.Mod(ticks, 300)
	ticks *= 1e7
	sum := sha256.Sum256([]byte(fmt.Sprintf("%.0f%s", ticks, ttsToken)))
	return strings.ToUpper(hex.EncodeToString(sum[:]))
}

func secMSGEV2() string { return ttsGECV2At(float64(time.Now().Unix())) }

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

func ttsMUID() string {
	b := make([]byte, 16)
	for i := range b {
		b[i] = byte(time.Now().UnixNano()>>(i%8*8)) ^ byte(i*131+17)
	}
	return strings.ToUpper(hex.EncodeToString(b))
}

func ttsSynthesizeAt(ep ttsEndpoint, text, voice string) ([]byte, error) {
	deadline := time.Now().Add(12 * time.Second)
	ctx, cancel := context.WithDeadline(context.Background(), deadline)
	defer cancel()

	raw, err := (&net.Dialer{Timeout: 6 * time.Second}).DialContext(ctx, "tcp", ep.host+":443")
	if err != nil {
		return nil, err
	}
	defer raw.Close()
	t := tls.Client(raw, &tls.Config{
		ServerName: ep.host,
		RootCAs:    rootPool,
		MinVersion: tls.VersionTLS12,
	})
	if err := t.HandshakeContext(ctx); err != nil {
		return nil, err
	}
	_ = t.SetDeadline(deadline)

	gec := secMSGEV1()
	if ep.v2 {
		gec = secMSGEV2()
	}
	q := fmt.Sprintf("?%s=%s&ConnectionId=%s&Sec-MS-GEC=%s&Sec-MS-GEC-Version=%s",
		ep.keyParam, ttsToken, ttsConnID(), gec, ep.ver)
	nonce := make([]byte, 16)
	for i := range nonce {
		nonce[i] = byte(time.Now().UnixNano()>>(i%8*8)) ^ byte(i*29+3)
	}
	req := fmt.Sprintf("GET %s%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\n"+
		"Connection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n"+
		"Origin: %s\r\nUser-Agent: %s\r\nAccept-Language: en-US,en;q=0.9\r\n"+
		"Accept-Encoding: gzip, deflate, br, zstd\r\nPragma: no-cache\r\nCache-Control: no-cache\r\n"+
		"Cookie: muid=%s;\r\n\r\n",
		ep.path, q, ep.host, base64.StdEncoding.EncodeToString(nonce), ttsOrigin, ttsUserAgent, ttsMUID())
	if _, err := t.Write([]byte(req)); err != nil {
		return nil, err
	}
	head, rest, err := readHeaders(t, 8*time.Second)
	if err != nil {
		return nil, fmt.Errorf("%s 握手读取失败 · %v", ep.host, err)
	}
	if !strings.Contains(strings.Split(head, "\r\n")[0], "101") {
		return nil, fmt.Errorf("%s 未返回 101 升级 · %s", ep.host, strings.Split(head, "\r\n")[0])
	}
	w := newWSConn(t, rest)

	cfg := `{"context":{"synthesis":{"audio":{"metadataoptions":{` +
		`"sentenceBoundaryEnabled":"true","wordBoundaryEnabled":"false"},` +
		`"outputFormat":"` + ttsFormat + `"}}}}`
	stamp := ttsStamp()
	cfgMsg := "Content-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n" + cfg
	ssml := `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>` +
		`<voice name='` + voice + `'><prosody pitch='+0Hz' rate='+0%' volume='+0%'>` +
		ttsEscape(text) + `</prosody></voice></speak>`
	ssmlMsg := "X-RequestId:" + ttsConnID() + "\r\nContent-Type:application/ssml+xml\r\nPath:ssml\r\n\r\n" + ssml
	if ep.stamp {
		cfgMsg = "X-Timestamp:" + stamp + "\r\n" + cfgMsg + "\r\n"
		ssmlMsg = "X-RequestId:" + ttsConnID() + "\r\nContent-Type:application/ssml+xml\r\n" +
			"X-Timestamp:" + stamp + "Z\r\nPath:ssml\r\n\r\n" + ssml
	}
	if err := sendMasked(t, 1, []byte(cfgMsg)); err != nil {
		return nil, err
	}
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
		return nil, fmt.Errorf("%s 未返回音频", ep.host)
	}
	return mp3, nil
}

func ttsSynthesize(text, voice string) ([]byte, error) {
	var errs []string
	for _, ep := range ttsEndpoints {
		mp3, err := ttsSynthesizeAt(ep, text, voice)
		if err == nil {
			return mp3, nil
		}
		errs = append(errs, err.Error())
	}
	return nil, fmt.Errorf("%s", strings.Join(errs, "；"))
}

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
