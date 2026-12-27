package main

import (
	"encoding/json"
	"net/http"
	"time"

	"whatbbweb/internal/update"
)

type updateStatus struct {
	Current   string `json:"current"`
	Latest    string `json:"latest"`
	HasUpdate bool   `json:"hasUpdate"`
	UpToDate  bool   `json:"upToDate"`
	Dev       bool   `json:"dev"`
	Asset     string `json:"asset"`
	Message   string `json:"message"`
}

type applyResult struct {
	OK        bool   `json:"ok"`
	Installed bool   `json:"installed"`
	Path      string `json:"path"`
	Message   string `json:"message"`
}

var lastUpdate update.Info

// GET /api/update：只查不装。页面「检查更新」用。
func handleUpdateCheck(w http.ResponseWriter, r *http.Request) {
	writeJSON := func(s updateStatus) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(s)
	}
	if !update.IsReleaseVersion() {
		writeJSON(updateStatus{Current: update.Version, Dev: true,
			Message: "当前为本地构建版，不参与更新检查"})
		return
	}
	info, ok, upToDate := update.CheckDetailed()
	s := updateStatus{Current: update.Version, UpToDate: upToDate}
	if ok {
		lastUpdate = info
		s.HasUpdate = true
		s.Latest = info.Version
		s.Asset = info.Asset
		s.Message = "发现新版本 v" + info.Version + "（当前 v" + update.Version + "）"
	} else if upToDate {
		s.Message = "当前已是最新版本 v" + update.Version
	} else {
		s.Message = "检查更新失败或该版本暂无本平台资产，请稍后重试"
	}
	writeJSON(s)
}

// POST /api/update/apply：重新查一次（不接受页面传 URL），下载、校验并替换。
func handleUpdateApply(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "POST only", http.StatusMethodNotAllowed)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	fail := func(msg string) { _ = json.NewEncoder(w).Encode(applyResult{Message: msg}) }
	if !update.IsReleaseVersion() {
		fail("当前为本地构建版，不参与更新检查")
		return
	}
	info := lastUpdate
	if info.URL == "" || info.Asset == "" {
		var ok bool
		info, ok = update.Check()
		if !ok {
			fail("没有可用的更新")
			return
		}
	}
	done := make(chan update.Result, 1)
	go func() { done <- update.Download(info, nil) }()
	select {
	case res := <-done:
		switch {
		case !res.OK:
			fail("下载或校验失败，未改动当前程序")
		case res.Installed:
			_ = json.NewEncoder(w).Encode(applyResult{OK: true, Installed: true,
				Path: res.Path, Message: "已更新到 v" + info.Version + "，重新双击 exe 生效"})
		default:
			_ = json.NewEncoder(w).Encode(applyResult{OK: true, Path: res.Path,
				Message: "已下载到 " + res.Path + "，请手动替换后重启"})
		}
	case <-time.After(90 * time.Second):
		fail("更新超时，未改动当前程序")
	}
}
