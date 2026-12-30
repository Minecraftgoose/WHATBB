package update

import (
	"runtime"
	"testing"
)

func TestProxyURL(t *testing.T) {
	cases := map[string]string{
		"https://github.com/Minecraftgoose/WHATBB/releases/download/v1.7.0/WHAT_BB-windows-amd64.exe": ProxyPrefix + "https://github.com/Minecraftgoose/WHATBB/releases/download/v1.7.0/WHAT_BB-windows-amd64.exe",
		"https://api.github.com/repos/Minecraftgoose/WHATBB/releases/latest":                          ProxyPrefix + "https://api.github.com/repos/Minecraftgoose/WHATBB/releases/latest",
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
		{"v1.6.12.1", "1.6.12", true},
		{"v1.6.12.1", "1.6.12.0", true},
		{"1.6.12.1", "v1.6.12", true},
		{"v1.6.12", "1.6.12.1", false},
		{"v1.6.12.1", "1.6.12.1", false},
		{"v1.6.12.0", "1.6.12", false},
		{"v1.6.12.2", "1.6.12.1", true},
		{"v1.6.13", "1.6.12.9", true},
		{"v1.6.12.1.2", "1.6.12", false},
	}
	for _, c := range cases {
		if got := Newer(c.latest, c.current); got != c.want {
			t.Fatalf("Newer(%q, %q) = %v, want %v", c.latest, c.current, got, c.want)
		}
	}
}

func TestParseVer(t *testing.T) {
	cases := []struct {
		in   string
		want [4]int
		ok   bool
	}{
		{"v1.6.12.1", [4]int{1, 6, 12, 1}, true},
		{"1.6.12", [4]int{1, 6, 12, 0}, true},
		{"v2.0", [4]int{2, 0, 0, 0}, true},
		{"  v1.6.12.1  ", [4]int{1, 6, 12, 1}, true},
		{"dev", [4]int{}, false},
		{"", [4]int{}, false},
		{"1.6", [4]int{1, 6, 0, 0}, true},
		{"1.6.12.1.2", [4]int{}, false},
		{"1.6.x", [4]int{}, false},
		{"-1.6.12", [4]int{}, false},
	}
	for _, c := range cases {
		got, ok := parseVer(c.in)
		if ok != c.ok || got != c.want {
			t.Fatalf("parseVer(%q) = %v,%v want %v,%v", c.in, got, ok, c.want, c.ok)
		}
	}
}

func TestIsReleaseVersionFourParts(t *testing.T) {
	old := Version
	defer func() { Version = old }()
	for _, v := range []string{"1.6.12.1", "v1.6.12.1", "1.6.12", "1.6.12.1.2", "dev", "1.7.0-beta"} {
		Version = v
		_, valid := parseVer(v)
		if got := IsReleaseVersion(); got != valid {
			t.Fatalf("IsReleaseVersion(%q) = %v, want %v", v, got, valid)
		}
	}
	Version = "1.6.12.1"
	if !IsReleaseVersion() {
		t.Fatal("1.6.12.1 must be a release version")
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

	if Version != "dev" || IsReleaseVersion() {
		t.Fatalf("Version = %q, want dev", Version)
	}
}
