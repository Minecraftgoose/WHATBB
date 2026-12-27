//go:build windows

package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
)

func fail(msg string) {
	// windowsgui 无控制台，用 cmd 弹一下原因
	c := exec.Command("cmd", "/c", "echo "+msg+" && pause")
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: false}
	_ = c.Run()
	os.Exit(1)
}

// 优先用 Edge 打开页面：Edge 自带 Microsoft 晓晓等 Online (Natural) 神经语音，
// 即使 /api/tts 走不通，Web Speech 回退也能拿到 Edge 语音而不是机械的本地 SAPI。
func edgeExe() string {
	cands := []string{
		filepath.Join(os.Getenv("ProgramFiles(x86)"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("LOCALAPPDATA"), "Microsoft", "Edge", "Application", "msedge.exe"),
	}
	for _, p := range cands {
		if p == "" {
			continue
		}
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

func openBrowser(u string) {
	if e := edgeExe(); e != "" {
		c := exec.Command(e, u)
		c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
		if err := c.Start(); err == nil {
			return
		}
	}
	c := exec.Command("rundll32", "url.dll,FileProtocolHandler", u)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	_ = c.Start()
}
