//go:build windows

package main

import (
	"encoding/binary"
	"os"
	"runtime"
	"syscall"
	"unicode/utf16"
	"unsafe"
)

var (
	modKernel32 = syscall.NewLazyDLL("kernel32.dll")
	modUser32   = syscall.NewLazyDLL("user32.dll")
	modShell32  = syscall.NewLazyDLL("shell32.dll")
	modShcore   = syscall.NewLazyDLL("shcore.dll")

	procGetModuleHandleW              = modKernel32.NewProc("GetModuleHandleW")
	procRegisterClassExW              = modUser32.NewProc("RegisterClassExW")
	procCreateWindowExW               = modUser32.NewProc("CreateWindowExW")
	procDefWindowProcW                = modUser32.NewProc("DefWindowProcW")
	procGetMessageW                   = modUser32.NewProc("GetMessageW")
	procTranslateMessage              = modUser32.NewProc("TranslateMessage")
	procDispatchMessageW              = modUser32.NewProc("DispatchMessageW")
	procPostQuitMessage               = modUser32.NewProc("PostQuitMessage")
	procDestroyWindow                 = modUser32.NewProc("DestroyWindow")
	procCreatePopupMenu               = modUser32.NewProc("CreatePopupMenu")
	procAppendMenuW                   = modUser32.NewProc("AppendMenuW")
	procTrackPopupMenu                = modUser32.NewProc("TrackPopupMenu")
	procDestroyMenu                   = modUser32.NewProc("DestroyMenu")
	procGetCursorPos                  = modUser32.NewProc("GetCursorPos")
	procSetForegroundWindow           = modUser32.NewProc("SetForegroundWindow")
	procLoadImageW                    = modUser32.NewProc("LoadImageW")
	procShellNotifyIconW              = modShell32.NewProc("Shell_NotifyIconW")
	procSetProcessDpiAwarenessContext = modUser32.NewProc("SetProcessDpiAwarenessContext")
	procSetThreadDpiAwarenessContext  = modUser32.NewProc("SetThreadDpiAwarenessContext")
	procSetProcessDPIAware            = modUser32.NewProc("SetProcessDPIAware")
	procGetDpiForWindow               = modUser32.NewProc("GetDpiForWindow")
	procGetSystemMetricsForDpi        = modUser32.NewProc("GetSystemMetricsForDpi")
	procMonitorFromPoint              = modUser32.NewProc("MonitorFromPoint")
	procSetProcessDpiAwareness        = modShcore.NewProc("SetProcessDpiAwareness")
	procGetDpiForMonitor              = modShcore.NewProc("GetDpiForMonitor")
)

const (
	nimAdd     = 0
	nimModify  = 1
	nimDelete  = 2
	nifMessage = 1
	nifIcon    = 2
	nifTip     = 4

	trayCallback    = 0x8000 + 1
	wmDestroy       = 0x0002
	wmRButtonUp     = 0x0205
	wmLButtonUp     = 0x0202
	wmLButtonDblClk = 0x0203
	wmContextMenu   = 0x007B
	wmSettingChange = 0x001A

	dpiPMv2                 = ^uintptr(3)
	processPerMonitorAware  = 2
	monitorDefaultToNearest = 2
	mdtEffectiveDPI         = 0
	smCxSMIcon              = 49
	smCySMIcon              = 50

	mfString       = 0x0000
	tpmLeftAlign   = 0x0000
	tpmReturnCmd   = 0x0100
	tpmRightButton = 0x0002

	imageIcon      = 1
	lrDefaultColor = 0
	hwndMessage    = ^uintptr(2)

	idOpenBrowser = 1001
	idQuit        = 1002
)

var (
	trayHwnd  uintptr
	trayHInst uintptr
	trayData  []byte
	trayPage  string
	quitHook  func()
)

func utf16z(s string) []uint16 {
	return append(utf16.Encode([]rune(s)), 0)
}

func putPtr(buf []byte, off int, v uintptr) {
	*(*uintptr)(unsafe.Pointer(&buf[off])) = v
}

func align(off, a int) int { return (off + a - 1) &^ (a - 1) }

func makeNotifyData() []byte {
	ps := int(unsafe.Sizeof(uintptr(0)))
	off := 4
	off = align(off, ps)
	off += ps
	off += 4 + 4 + 4
	off = align(off, ps)
	off += ps
	off += 128 * 2
	buf := make([]byte, off)
	binary.LittleEndian.PutUint32(buf[0:], uint32(off))
	return buf
}

func writeNotify(buf []byte, hwnd, icon uintptr, tip string) {
	if buf == nil {
		return
	}
	ps := int(unsafe.Sizeof(uintptr(0)))
	off := 4
	off = align(off, ps)
	putPtr(buf, off, hwnd)
	off += ps
	binary.LittleEndian.PutUint32(buf[off:], 1)
	off += 4
	binary.LittleEndian.PutUint32(buf[off:], nifMessage|nifIcon|nifTip)
	off += 4
	binary.LittleEndian.PutUint32(buf[off:], trayCallback)
	off += 4
	off = align(off, ps)
	putPtr(buf, off, icon)
	off += ps
	t := utf16z(tip)
	if len(t) > 128 {
		t = t[:128]
		t[127] = 0
	}
	for i, v := range t {
		binary.LittleEndian.PutUint16(buf[off+i*2:], v)
	}
}

func shellNotify(cmd uint32, buf []byte) bool {
	if len(buf) == 0 {
		return false
	}
	r, _, _ := procShellNotifyIconW.Call(uintptr(cmd), uintptr(unsafe.Pointer(&buf[0])))
	return r != 0
}

func createMessageWindow(hInst uintptr, wndProc uintptr) uintptr {
	ps := int(unsafe.Sizeof(uintptr(0)))
	off := 0
	fields := []int{}
	add := func(sz int) int {
		v := off
		off += sz
		fields = append(fields, v)
		return v
	}
	_ = add

	add(4)
	add(4)
	off = align(off, ps)
	add(ps)
	add(4)
	add(4)
	off = align(off, ps)
	add(ps)
	add(ps)
	add(ps)
	add(ps)
	add(ps)
	add(ps)
	add(ps)
	size := align(off, ps)
	buf := make([]byte, size)
	binary.LittleEndian.PutUint32(buf[fields[0]:], uint32(size))
	putPtr(buf, fields[2], wndProc)
	putPtr(buf, fields[5], hInst)
	cls := utf16z("WHATBB_TRAY_CLASS")
	putPtr(buf, fields[10], uintptr(unsafe.Pointer(&cls[0])))
	procRegisterClassExW.Call(uintptr(unsafe.Pointer(&buf[0])))

	title := utf16z("WHAT BB")
	h, _, _ := procCreateWindowExW.Call(
		0,
		uintptr(unsafe.Pointer(&cls[0])),
		uintptr(unsafe.Pointer(&title[0])),
		0, 0, 0, 0, 0,
		hwndMessage, 0, hInst, 0)
	return h
}

func initTrayDPI() {
	if procSetProcessDpiAwarenessContext.Find() == nil {
		r, _, _ := procSetProcessDpiAwarenessContext.Call(dpiPMv2)
		if r != 0 {
			return
		}
	}
	if procSetProcessDpiAwareness.Find() == nil {
		r, _, _ := procSetProcessDpiAwareness.Call(processPerMonitorAware)
		if r == 0 || r == 0x80070005 {
			return
		}
	}
	if procSetProcessDPIAware.Find() == nil {
		procSetProcessDPIAware.Call()
	}
}

func windowDPI() uint32 {
	if trayHwnd != 0 && procGetDpiForWindow.Find() == nil {
		d, _, _ := procGetDpiForWindow.Call(trayHwnd)
		if d >= 96 && d <= 480 {
			return uint32(d)
		}
	}
	return 96
}

func monitorDPI(x, y int32) uint32 {
	if procMonitorFromPoint.Find() != nil || procGetDpiForMonitor.Find() != nil {
		return 0
	}
	var mon uintptr
	if unsafe.Sizeof(uintptr(0)) == 8 {
		packed := uintptr(uint32(x)) | uintptr(uint32(y))<<32
		mon, _, _ = procMonitorFromPoint.Call(packed, monitorDefaultToNearest)
	} else {
		mon, _, _ = procMonitorFromPoint.Call(uintptr(uint32(x)), uintptr(uint32(y)), monitorDefaultToNearest)
	}
	if mon == 0 {
		return 0
	}
	var dx, dy uint32
	r, _, _ := procGetDpiForMonitor.Call(mon, mdtEffectiveDPI,
		uintptr(unsafe.Pointer(&dx)), uintptr(unsafe.Pointer(&dy)))
	if r != 0 || dx < 96 || dx > 480 {
		return 0
	}
	return dx
}

func trayDPI(x, y int32) uint32 {
	if d := monitorDPI(x, y); d != 0 {
		return d
	}
	return windowDPI()
}

func loadTrayIcon(dpi uint32) uintptr {
	w, h := uintptr(16), uintptr(16)
	if procGetSystemMetricsForDpi.Find() == nil {
		a, _, _ := procGetSystemMetricsForDpi.Call(smCxSMIcon, uintptr(dpi))
		b, _, _ := procGetSystemMetricsForDpi.Call(smCySMIcon, uintptr(dpi))
		if a > 0 && b > 0 {
			w, h = a, b
		}
	}
	icon, _, _ := procLoadImageW.Call(trayHInst, 1, imageIcon, w, h, lrDefaultColor)
	if icon == 0 {
		icon, _, _ = procLoadImageW.Call(trayHInst, 1, imageIcon, 16, 16, lrDefaultColor)
	}
	return icon
}

func refreshTrayIcon() {
	if trayData == nil {
		return
	}
	var pt struct{ X, Y int32 }
	procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	writeNotify(trayData, trayHwnd, loadTrayIcon(trayDPI(pt.X, pt.Y)), "WHAT BB · 对讲机")
	shellNotify(nimModify, trayData)
}

func showTrayMenu() {
	if procSetThreadDpiAwarenessContext.Find() == nil {
		procSetThreadDpiAwarenessContext.Call(dpiPMv2)
	}
	menu, _, _ := procCreatePopupMenu.Call()
	if menu == 0 {
		return
	}
	a, b := utf16z("重新打开浏览器"), utf16z("退出")
	procAppendMenuW.Call(menu, mfString, idOpenBrowser, uintptr(unsafe.Pointer(&a[0])))
	procAppendMenuW.Call(menu, mfString, idQuit, uintptr(unsafe.Pointer(&b[0])))
	var pt struct{ X, Y int32 }
	procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	procSetForegroundWindow.Call(trayHwnd)
	cmd, _, _ := procTrackPopupMenu.Call(menu, tpmLeftAlign|tpmRightButton|tpmReturnCmd,
		uintptr(pt.X), uintptr(pt.Y), 0, trayHwnd, 0)
	procDestroyMenu.Call(menu)
	switch uint32(cmd) {
	case idOpenBrowser:
		openBrowser(trayPage)
	case idQuit:
		quitTray()
	}
}

func quitTray() {
	if trayData != nil {
		shellNotify(nimDelete, trayData)
		trayData = nil
	}
	if trayHwnd != 0 {
		procDestroyWindow.Call(trayHwnd)
	}
	procPostQuitMessage.Call(0)
}

func runTray(page string) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	trayPage = page
	initTrayDPI()

	hInst, _, _ := procGetModuleHandleW.Call(0)
	trayHInst = hInst
	cb := syscall.NewCallback(func(hwnd, msg, wparam, lparam uintptr) uintptr {
		switch uint32(msg) {
		case trayCallback:
			switch uint32(lparam) & 0xFFFF {
			case wmRButtonUp, wmContextMenu:
				showTrayMenu()
			case wmLButtonDblClk, wmLButtonUp:
				openBrowser(trayPage)
			}
			return 0
		case wmSettingChange:
			refreshTrayIcon()
			return 0
		case wmDestroy:
			procPostQuitMessage.Call(0)
			return 0
		}
		r, _, _ := procDefWindowProcW.Call(hwnd, msg, wparam, lparam)
		return r
	})
	trayHwnd = createMessageWindow(hInst, cb)
	if trayHwnd == 0 {
		return
	}

	trayData = makeNotifyData()
	icon := loadTrayIcon(windowDPI())
	writeNotify(trayData, trayHwnd, icon, "WHAT BB · 对讲机")
	if !shellNotify(nimAdd, trayData) {
		trayData = nil
	}
	quitHook = func() { quitTray(); os.Exit(0) }

	var m struct {
		hwnd     uintptr
		message  uint32
		wParam   uintptr
		lParam   uintptr
		time     uint32
		pt       struct{ X, Y int32 }
		lPrivate uint32
	}
	pMsg := uintptr(unsafe.Pointer(&m))
	for {
		r, _, _ := procGetMessageW.Call(pMsg, 0, 0, 0)
		if int32(r) <= 0 {
			break
		}
		procTranslateMessage.Call(pMsg)
		procDispatchMessageW.Call(pMsg)
	}
	os.Exit(0)
}

func runLoop(page string) { runTray(page) }
