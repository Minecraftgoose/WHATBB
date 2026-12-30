package update

import (
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

const (
	Repo        = "Minecraftgoose/WHATBB"
	checkLimit  = 8 * time.Second
	maxAssetLen = 64 << 20

	ProxyPrefix = "https://gh.gh-proxy.cn/github/"
)

const officialAPI = "https://api.github.com/repos/" + Repo + "/releases/latest"

var API = ProxyPrefix + officialAPI

const defaultAPI = ProxyPrefix + officialAPI

func ProxyURL(raw string) string {
	if strings.HasPrefix(raw, ProxyPrefix) {
		return raw
	}
	if strings.HasPrefix(raw, "https://github.com/") || strings.HasPrefix(raw, "https://api.github.com/") {
		return ProxyPrefix + raw
	}
	return raw
}

func init() {
	if v := os.Getenv("WHATBB_UPDATE_API"); strings.HasPrefix(v, "http") {
		API = v
	}
}

var Version = "dev"

var RootPool *x509.CertPool

func IsReleaseVersion() bool {
	_, ok := parseVer(Version)
	return ok
}

type Info struct {
	Version      string
	Current      string
	Asset        string
	URL          string
	ChecksumsURL string
}

type Result struct {
	Path      string
	OK        bool
	Installed bool
}

func AssetName() string {
	name := "WHAT_BB-" + runtime.GOOS + "-" + runtime.GOARCH
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	return name
}

func Check() (Info, bool) {
	info, ok, _ := CheckDetailed()
	return info, ok
}

func CheckDetailed() (Info, bool, bool) {
	return checkWith(newClient(checkLimit))
}

type releaseResult struct {
	info     Info
	ok       bool
	upToDate bool
	failed   bool
}

func checkWith(client *http.Client) (Info, bool, bool) {

	if !IsReleaseVersion() {
		return Info{}, false, false
	}
	r := fetchRelease(client, API)

	if r.failed && API == defaultAPI {
		r = fetchRelease(client, officialAPI)
	}
	return r.info, r.ok, r.upToDate
}

func fetchRelease(client *http.Client, api string) releaseResult {
	req, err := http.NewRequest(http.MethodGet, api, nil)
	if err != nil {
		return releaseResult{failed: true}
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "WHAT_BB/"+Version)
	resp, err := client.Do(req)
	if err != nil {
		return releaseResult{failed: true}
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return releaseResult{failed: true}
	}
	var rel struct {
		TagName string `json:"tag_name"`
		Assets  []struct {
			Name string `json:"name"`
			URL  string `json:"browser_download_url"`
		} `json:"assets"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&rel); err != nil {
		return releaseResult{failed: true}
	}
	if _, ok := parseVer(rel.TagName); !ok {
		return releaseResult{failed: true}
	}
	if !Newer(rel.TagName, Version) {
		return releaseResult{upToDate: true}
	}
	want := AssetName()
	var info Info
	for _, a := range rel.Assets {
		if !strings.HasPrefix(a.URL, "http://") && !strings.HasPrefix(a.URL, "https://") {
			continue
		}
		if a.Name == "checksums.txt" {
			info.ChecksumsURL = ProxyURL(a.URL)
			continue
		}
		if a.Name == want {
			info.Version = strings.TrimPrefix(rel.TagName, "v")
			info.Current = Version
			info.Asset = a.Name
			info.URL = ProxyURL(a.URL)
		}
	}
	if info.URL == "" {
		return releaseResult{}
	}
	return releaseResult{info: info, ok: true}
}

type countingReader struct {
	r     io.Reader
	got   int64
	total int64
	cb    func(int64, int64)
}

func (c *countingReader) Read(p []byte) (int, error) {
	n, err := c.r.Read(p)
	if n > 0 {
		c.got += int64(n)
		if c.cb != nil {
			c.cb(c.got, c.total)
		}
	}
	return n, err
}

func fetchAsset(client *http.Client, urlStr string, f *os.File, onProgress func(int64, int64)) (int64, int64, error) {
	req, err := http.NewRequest(http.MethodGet, urlStr, nil)
	if err != nil {
		return 0, -1, err
	}
	req.Header.Set("User-Agent", "WHAT_BB/"+Version)
	resp, err := client.Do(req)
	if err != nil {
		return 0, -1, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 0, -1, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	declared := int64(-1)
	if cl := resp.Header.Get("Content-Length"); cl != "" {
		if n, e := strconv.ParseInt(cl, 10, 64); e == nil {
			declared = n
		}
	}
	if declared > maxAssetLen {
		return 0, declared, fmt.Errorf("asset too large: %d", declared)
	}
	src := &countingReader{
		r:     io.LimitReader(resp.Body, maxAssetLen+1),
		total: declared,
		cb:    onProgress,
	}
	n, err := io.Copy(f, src)
	return n, declared, err
}

func Download(info Info, onProgress func(int64, int64)) Result {
	exe, err := os.Executable()
	if err != nil {
		return Result{}
	}
	return downloadTo(info, exe, onProgress)
}

func downloadTo(info Info, exe string, onProgress func(int64, int64), clients ...*http.Client) Result {
	dir := filepath.Dir(exe)
	base := filepath.Base(exe)
	f, err := os.CreateTemp(dir, base+".part-*")
	if err != nil {
		return Result{}
	}
	tmp := f.Name()
	defer os.Remove(tmp)

	client := newClient(0)
	if len(clients) > 0 && clients[0] != nil {
		client = clients[0]
	}
	n, declared, err := fetchAsset(client, info.URL, f, onProgress)
	valid := func() bool {
		return err == nil && n > 0 && n <= maxAssetLen &&
			(declared < 0 || n == declared) && looksLikeExecutable(tmp)
	}

	if !valid() && strings.HasPrefix(info.URL, ProxyPrefix) {
		if e := f.Truncate(0); e == nil {
			if _, e := f.Seek(0, io.SeekStart); e == nil {
				n, declared, err = fetchAsset(client, strings.TrimPrefix(info.URL, ProxyPrefix), f, nil)
			}
		}
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil || !valid() {
		return Result{}
	}
	if info.ChecksumsURL != "" && !checksumMatches(client, info.ChecksumsURL, info.Asset, tmp) {
		return Result{}
	}
	return install(tmp, exe, info.Asset)
}

func newClient(timeout time.Duration) *http.Client {
	cfg := &tls.Config{MinVersion: tls.VersionTLS12}
	if RootPool != nil {
		cfg.RootCAs = RootPool
	}
	return &http.Client{
		Timeout: timeout,
		Transport: &http.Transport{
			TLSClientConfig:     cfg,
			DisableCompression:  true,
			TLSHandshakeTimeout: 8 * time.Second,
		},
	}
}

func looksLikeExecutable(path string) bool {
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	var head [4]byte
	if _, err := io.ReadFull(f, head[:]); err != nil {
		return false
	}
	switch runtime.GOOS {
	case "windows":
		return head[0] == 'M' && head[1] == 'Z'
	case "darwin":
		return string(head[:]) == "\xfe\xed\xfa\xcf" || string(head[:]) == "\xcf\xfa\xed\xfe" ||
			string(head[:]) == "\xce\xfa\xed\xfe" || string(head[:]) == "\xfe\xed\xfa\xce"
	default:
		return string(head[:]) == "\x7fELF"
	}
}

func fetchChecksums(client *http.Client, url string) ([]byte, bool) {
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return nil, false
	}
	req.Header.Set("User-Agent", "WHAT_BB/"+Version)
	resp, err := client.Do(req)
	if err != nil {
		return nil, false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, false
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	return body, err == nil
}

func checksumMatches(client *http.Client, url, asset, path string) bool {
	body, ok := fetchChecksums(client, url)
	if !ok && strings.HasPrefix(url, ProxyPrefix) {
		body, ok = fetchChecksums(client, strings.TrimPrefix(url, ProxyPrefix))
	}
	if !ok {
		return false
	}
	var want string
	for _, line := range strings.Split(string(body), "\n") {
		fields := strings.Fields(line)
		if len(fields) >= 2 && fields[len(fields)-1] == asset && len(fields[0]) == 64 {
			want = strings.ToLower(fields[0])
			break
		}
	}
	if want == "" {
		return true
	}
	got, err := fileSHA256(path)
	return err == nil && got == want
}

func fileSHA256(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func install(tmp, exe, asset string) Result {
	if err := os.Rename(tmp, exe); err == nil {
		return Result{Path: exe, OK: true, Installed: true}
	}
	old := exe + ".old"
	os.Remove(old)
	if err := os.Rename(exe, old); err != nil {
		return keepAsAsset(tmp, filepath.Dir(tmp), asset)
	}
	if err := os.Rename(tmp, exe); err != nil {
		os.Rename(old, exe)
		return keepAsAsset(tmp, filepath.Dir(tmp), asset)
	}
	os.Remove(old)
	return Result{Path: exe, OK: true, Installed: true}
}

func keepAsAsset(tmp, dir, asset string) Result {
	dst := filepath.Join(dir, filepath.Base(asset))
	if err := os.Rename(tmp, dst); err != nil {
		return Result{}
	}
	return Result{Path: dst, OK: true, Installed: false}
}

func Newer(latest, current string) bool {
	a, okA := parseVer(latest)
	b, okB := parseVer(current)
	if !okA || !okB {
		return false
	}
	for i := 0; i < len(a); i++ {
		if a[i] != b[i] {
			return a[i] > b[i]
		}
	}
	return false
}

func parseVer(s string) ([4]int, bool) {
	var out [4]int
	s = strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(s), "v"))
	parts := strings.Split(s, ".")
	if len(parts) < 2 || len(parts) > 4 {
		return out, false
	}
	for i, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil || n < 0 {
			return [4]int{}, false
		}
		out[i] = n
	}
	return out, true
}

func DisplayVersion() string { return "WHAT_BB " + Version }
