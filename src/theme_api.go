package main

import (
	"io"
	"net/http"
	"time"
)

const (
	cloudThemeManifestURL = "https://whatbb.live/whatbb/themes/v2/manifest.json"
	cloudThemePackageURL  = "https://whatbb.live/whatbb/theme-package"
	cloudThemePackageUA   = "WHATBB-Android/1.6"
	maxThemeManifestBytes = 4 << 20
	maxThemePackageBytes  = 64 << 20
)

var themeHTTPClient = &http.Client{
	Timeout: 35 * time.Second,
	Transport: &http.Transport{
		TLSHandshakeTimeout:   10 * time.Second,
		ResponseHeaderTimeout: 20 * time.Second,
	},
}

// 主题清单与主题包由本地 Go 服务代理，避免浏览器跨域（whatbb.live 未返回 CORS 头）。
func handleThemeManifest(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "GET only", http.StatusMethodNotAllowed)
		return
	}
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, cloudThemeManifestURL, nil)
	if err != nil {
		http.Error(w, "bad theme manifest request", http.StatusBadRequest)
		return
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", appUA)
	resp, err := themeHTTPClient.Do(req)
	if err != nil {
		http.Error(w, "theme manifest upstream unavailable", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(w, io.LimitReader(resp.Body, maxThemeManifestBytes))
}

func handleThemePackage(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "GET only", http.StatusMethodNotAllowed)
		return
	}
	// 协议固定：GET 上游地址不带任何 query，授权仅靠 Authorization / X-WhatBB-Pack 请求头。
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, cloudThemePackageURL, nil)
	if err != nil {
		http.Error(w, "bad theme package request", http.StatusBadRequest)
		return
	}
	req.Header.Set("Accept", "application/octet-stream")
	// 浏览器禁止伪造 User-Agent，这里统一使用客户端协议要求的 UA；授权头由前端传入并透传。
	req.Header.Set("User-Agent", cloudThemePackageUA)
	if auth := r.Header.Get("Authorization"); auth != "" {
		req.Header.Set("Authorization", auth)
	}
	if pack := r.Header.Get("X-WhatBB-Pack"); pack != "" {
		req.Header.Set("X-WhatBB-Pack", pack)
	} else {
		req.Header.Set("X-WhatBB-Pack", "pure_v2")
	}
	resp, err := themeHTTPClient.Do(req)
	if err != nil {
		http.Error(w, "theme package upstream unavailable", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	ct := resp.Header.Get("Content-Type")
	if ct == "" {
		ct = "application/octet-stream"
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cache-Control", "no-store")
	if resp.ContentLength > 0 && resp.ContentLength <= maxThemePackageBytes {
		w.Header().Set("Content-Length", numStr(int(resp.ContentLength)))
	}
	w.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(w, io.LimitReader(resp.Body, maxThemePackageBytes))
}
