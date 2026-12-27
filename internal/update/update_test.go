package update

import (
	"runtime"
	"testing"
)

func TestProxyURL(t *testing.T) {
	cases := map[string]string{
		"https://github.com/Minecraftgoose/WHATBB/releases/download/v1.7.0/WHAT_BB-windows-amd64.exe": ProxyPrefix + "https://github.com/Minecraftgoose/WHATBB/releases/download/v1.7.0/WHAT_BB-windows-amd64.exe",
		"https://api.github.com/repos/Minecraftgoose/WHATBB/releases/latest":                              ProxyPrefix + "https://api.github.com/repos/Minecraftgoose/WHATBB/releases/latest",
		"http://127.0.0.1:19778/asset":       "http://127.0.0.1:19778/asset",
		ProxyPrefix + "https://github.com/x": ProxyPrefix + "https://github.com/x",
	}
	for in, want := range cases {
		if got := ProxyURL(in); got != want {
			t.Fatalf("ProxyURL(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestNewer(t *testing.T) {
	cases := []struct {
		latest, current string
		want            bool
	}{
		{"v1.7.0", "1.6.13", true},
		{"1.7.0", "v1.6.13", true},
		{"1.6.13", "1.6.13", false},
		{"1.6.12", "1.6.13", false},
		{"v2.0", "1.9.9", true},
		{"dev", "1.6.13", false},
		{"v1.7.0-beta", "1.6.13", false},
	}
	for _, c := range cases {
		if got := Newer(c.latest, c.current); got != c.want {
			t.Fatalf("Newer(%q, %q) = %v, want %v", c.latest, c.current, got, c.want)
		}
	}
}

func TestAssetName(t *testing.T) {
	want := "WHAT_BB-" + runtime.GOOS + "-" + runtime.GOARCH
	if runtime.GOOS == "windows" {
		want += ".exe"
	}
	if got := AssetName(); got != want {
		t.Fatalf("AssetName() = %q, want %q", got, want)
	}
}

func TestDefaultVersionIsDev(t *testing.T) {
	// 源码里不放具体版本号：非 workflow 注入时必须是 dev，不参与更新检查。
	if Version != "dev" || IsReleaseVersion() {
		t.Fatalf("Version = %q, want dev", Version)
	}
}
