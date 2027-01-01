package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sync"
)

const defaultConfigDir = `C:\Users\Administrator\.whatbb`

var stateMu sync.Mutex

type persistedConfig struct {
	ID              string          `json:"id"`
	Token           string          `json:"token"`
	AccessKey       string          `json:"access_key"`
	Mode            string          `json:"mode"`
	Power           string          `json:"power"`
	Target          string          `json:"target"`
	DialMode        string          `json:"dial_mode"`
	Auto            bool            `json:"auto"`
	Volume          int             `json:"volume"`
	LoginDone       bool            `json:"login_done"`
	InstallationKey string          `json:"installation_key"`
	ProfileUID      string          `json:"profile_uid"`
	FreshInstall    bool            `json:"fresh_install"`
	Settings        json.RawMessage `json:"settings,omitempty"`
}

type persistedData struct {
	Contacts      json.RawMessage `json:"contacts"`
	History       json.RawMessage `json:"history"`
	PagerMessages json.RawMessage `json:"pagerMessages"`
	TVChannels    json.RawMessage `json:"tvChannels"`
	Photos        json.RawMessage `json:"photos"`
	CamRoll       json.RawMessage `json:"camRoll"`
	CamPapers     json.RawMessage `json:"camPapers"`
	CamTapes      json.RawMessage `json:"camTapes"`
}

type stateEnvelope struct {
	ConfigDir     string           `json:"configDir"`
	Config        *persistedConfig `json:"config"`
	Contacts      json.RawMessage  `json:"contacts"`
	History       json.RawMessage  `json:"history"`
	PagerMessages json.RawMessage  `json:"pagerMessages"`
	TVChannels    json.RawMessage  `json:"tvChannels"`
	Photos        json.RawMessage  `json:"photos"`
	CamRoll       json.RawMessage  `json:"camRoll"`
	CamPapers     json.RawMessage  `json:"camPapers"`
	CamTapes      json.RawMessage  `json:"camTapes"`
}

func configDir() string {
	if d := os.Getenv("WHATBB_CONFIG_DIR"); d != "" {
		if err := os.MkdirAll(d, 0700); err == nil {
			return d
		}
	}
	d := defaultConfigDir
	if runtime.GOOS != "windows" {

		d = filepath.Join(os.TempDir(), "whatbb-config-test")
	}
	if err := os.MkdirAll(d, 0700); err == nil {
		return d
	}
	if h, err := os.UserHomeDir(); err == nil {
		fallback := filepath.Join(h, ".whatbb")
		if err := os.MkdirAll(fallback, 0700); err == nil {
			return fallback
		}
	}
	return ""
}

func configPath() string {
	d := configDir()
	if d == "" {
		return ""
	}
	return filepath.Join(d, "config.json")
}

func dataPath() string {
	d := configDir()
	if d == "" {
		return ""
	}
	return filepath.Join(d, "data.json")
}

func readJSONFile(p string, v interface{}) {
	b, err := os.ReadFile(p)
	if err != nil || len(b) == 0 {
		return
	}
	_ = json.Unmarshal(b, v)
}

func atomicWrite(p string, b []byte) error {
	if p == "" {
		return fmt.Errorf("配置目录不可用")
	}
	dir := filepath.Dir(p)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".whatbb-*.tmp")
	if err != nil {
		return err
	}
	name := tmp.Name()
	defer os.Remove(name)
	if _, err := tmp.Write(b); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Rename(name, p); err != nil {

		if e := os.Remove(p); e == nil {
			err = os.Rename(name, p)
		}
	}
	return err
}

func cleanConfig(m map[string]interface{}) *persistedConfig {
	c := &persistedConfig{Mode: "on", Power: "on", Auto: true, Volume: 90}
	if m == nil {
		return c
	}
	s := func(k string) string {
		if v, ok := m[k].(string); ok {
			return v
		}
		return ""
	}
	c.ID = s("id")
	c.Token = s("token")
	c.AccessKey = s("accessKey")
	if c.AccessKey == "" {
		c.AccessKey = s("access_key")
	}
	c.Mode = s("mode")
	if c.Mode == "" {
		c.Mode = "on"
	}
	c.Power = s("power")
	if c.Power == "" {
		c.Power = "on"
	}
	c.Target = s("target")
	c.DialMode = s("dialMode")
	if c.DialMode == "" {
		c.DialMode = s("dial_mode")
	}
	if c.DialMode != "channel" {
		c.DialMode = "direct"
	}
	if v, ok := m["auto"].(bool); ok {
		c.Auto = v
	}
	bs := func(camel, snake string) bool {
		for _, k := range []string{camel, snake} {
			if v, ok := m[k].(bool); ok {
				return v
			}
		}
		return false
	}
	c.LoginDone = bs("loginDone", "login_done")
	c.FreshInstall = bs("freshInstall", "fresh_install")
	c.InstallationKey = s("installationKey")
	if c.InstallationKey == "" {
		c.InstallationKey = s("installation_key")
	}
	c.ProfileUID = s("profileUid")
	if c.ProfileUID == "" {
		c.ProfileUID = s("profile_uid")
	}
	if v, ok := m["volume"].(float64); ok {
		c.Volume = int(v)
	}
	if v, ok := m["settings"]; ok && v != nil {
		if b, err := json.Marshal(v); err == nil && len(b) > 0 {
			c.Settings = json.RawMessage(b)
		}
	}
	return c
}

func asRaw(v interface{}) json.RawMessage {
	if v == nil {
		return json.RawMessage("[]")
	}
	b, err := json.Marshal(v)
	if err != nil || len(b) == 0 {
		return json.RawMessage("[]")
	}
	return json.RawMessage(b)
}

func handleState(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	switch r.Method {
	case http.MethodGet:
		stateMu.Lock()
		var cfg persistedConfig
		cfgOK := false
		if b, err := os.ReadFile(configPath()); err == nil && len(b) > 0 {
			cfgOK = json.Unmarshal(b, &cfg) == nil
		}
		if cfgOK {
			if cfg.Mode == "" {
				cfg.Mode = "on"
			}
			if cfg.Power == "" {
				cfg.Power = "on"
			}
			if cfg.Volume == 0 {
				cfg.Volume = 90
			}
		}
		var d persistedData
		readJSONFile(dataPath(), &d)
		stateMu.Unlock()
		if len(d.Contacts) == 0 {
			d.Contacts = json.RawMessage("[]")
		}
		if len(d.History) == 0 {
			d.History = json.RawMessage("[]")
		}
		if len(d.PagerMessages) == 0 {
			d.PagerMessages = json.RawMessage("[]")
		}
		if len(d.TVChannels) == 0 {
			d.TVChannels = json.RawMessage("[]")
		}
		if len(d.Photos) == 0 {
			d.Photos = json.RawMessage("[]")
		}
		if len(d.CamRoll) == 0 {
			d.CamRoll = json.RawMessage("{}")
		}
		if len(d.CamPapers) == 0 {
			d.CamPapers = json.RawMessage("{}")
		}
		if len(d.CamTapes) == 0 {
			d.CamTapes = json.RawMessage("[]")
		}
		var cp *persistedConfig
		if cfgOK {
			cp = &cfg
		}
		out := stateEnvelope{
			ConfigDir:     configDir(),
			Config:        cp,
			Contacts:      d.Contacts,
			History:       d.History,
			PagerMessages: d.PagerMessages,
			TVChannels:    d.TVChannels,
			Photos:        d.Photos,
			CamRoll:       d.CamRoll,
			CamPapers:     d.CamPapers,
			CamTapes:      d.CamTapes,
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(out)

	case http.MethodPost:
		body, err := io.ReadAll(io.LimitReader(r.Body, 32<<20))
		if err != nil {
			http.Error(w, "读取失败", http.StatusBadRequest)
			return
		}
		var in struct {
			Config        map[string]interface{} `json:"config"`
			Contacts      interface{}            `json:"contacts"`
			History       interface{}            `json:"history"`
			PagerMessages interface{}            `json:"pagerMessages"`
			TVChannels    interface{}            `json:"tvChannels"`
			Photos        interface{}            `json:"photos"`
			CamRoll       interface{}            `json:"camRoll"`
			CamPapers     interface{}            `json:"camPapers"`
			CamTapes      interface{}            `json:"camTapes"`
		}
		if err := json.Unmarshal(body, &in); err != nil {
			http.Error(w, "JSON 不合法", http.StatusBadRequest)
			return
		}

		var cb []byte
		if in.Config != nil {
			cfg := cleanConfig(in.Config)
			cb, _ = json.MarshalIndent(cfg, "", "  ")
		}
		d := persistedData{
			Contacts:      asRaw(in.Contacts),
			History:       asRaw(in.History),
			PagerMessages: asRaw(in.PagerMessages),
			TVChannels:    asRaw(in.TVChannels),
			Photos:        asRaw(in.Photos),
			CamRoll:       asRaw(in.CamRoll),
			CamPapers:     asRaw(in.CamPapers),
			CamTapes:      asRaw(in.CamTapes),
		}
		db, _ := json.MarshalIndent(d, "", "  ")
		stateMu.Lock()
		if len(cb) > 0 {
			err = atomicWrite(configPath(), cb)
		}
		if err == nil {
			err = atomicWrite(dataPath(), db)
		}
		stateMu.Unlock()
		if err != nil {
			http.Error(w, "写入失败: "+err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write([]byte(`{"ok":true}`))

	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}
