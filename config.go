package main

// 配置持久化：默认 C:\Users\Administrator\.whatbb
// 目录下 config.json（设置）与 data.json（联系人 / 寻呼历史 / BB 消息）。
// 页面通过 GET /api/state 读取、POST /api/state 写回；localStorage 仅作离线兜底。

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
	ID        string          `json:"id"`
	Token     string          `json:"token"`
	AccessKey string          `json:"access_key"`
	Mode      string          `json:"mode"`
	Power     string          `json:"power"`
	Target    string          `json:"target"`
	Auto      bool            `json:"auto"`
	Volume    int             `json:"volume"`
	Settings  json.RawMessage `json:"settings,omitempty"`
}

type persistedData struct {
	Contacts      json.RawMessage `json:"contacts"`
	History       json.RawMessage `json:"history"`
	PagerMessages json.RawMessage `json:"pagerMessages"`
}

type stateEnvelope struct {
	ConfigDir     string           `json:"configDir"`
	Config        *persistedConfig `json:"config"`
	Contacts      json.RawMessage  `json:"contacts"`
	History       json.RawMessage  `json:"history"`
	PagerMessages json.RawMessage  `json:"pagerMessages"`
}

func configDir() string {
	if d := os.Getenv("WHATBB_CONFIG_DIR"); d != "" {
		if err := os.MkdirAll(d, 0700); err == nil {
			return d
		}
	}
	d := defaultConfigDir
	if runtime.GOOS != "windows" {
		// 非 Windows 仅用于本机验证，不写进真实用户目录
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

// atomicWrite 先写同目录临时文件再替换，避免半写；Windows 上目标存在时先删。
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
		// Windows 不允许覆盖已存在文件
		if e := os.Remove(p); e == nil {
			err = os.Rename(name, p)
		}
	}
	return err
}

// 只保留可持久化的设置字段；url 是每次启动随端口变化派生出来的，绝不落盘。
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
	if v, ok := m["auto"].(bool); ok {
		c.Auto = v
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
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(out)

	case http.MethodPost:
		body, err := io.ReadAll(io.LimitReader(r.Body, 4<<20))
		if err != nil {
			http.Error(w, "读取失败", http.StatusBadRequest)
			return
		}
		var in struct {
			Config        map[string]interface{} `json:"config"`
			Contacts      interface{}            `json:"contacts"`
			History       interface{}            `json:"history"`
			PagerMessages interface{}            `json:"pagerMessages"`
		}
		if err := json.Unmarshal(body, &in); err != nil {
			http.Error(w, "JSON 不合法", http.StatusBadRequest)
			return
		}
		// config 为 null（纯数据变更）时不写 config.json，避免覆盖用户直接编辑的文件
		var cb []byte
		if in.Config != nil {
			cfg := cleanConfig(in.Config)
			cb, _ = json.MarshalIndent(cfg, "", "  ")
		}
		d := persistedData{
			Contacts:      asRaw(in.Contacts),
			History:       asRaw(in.History),
			PagerMessages: asRaw(in.PagerMessages),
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
