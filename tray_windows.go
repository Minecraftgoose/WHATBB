//go:build windows

package main

// Windows 系统托盘（纯 syscall，无 cgo、无第三方 GUI 库）
// 图标取自 exe 内嵌的 RT_GROUP_ICON id=1（从 APK 的 ic_launcher 提取）。
// 右键菜单：重新打开浏览器 / 退出；左键双击同样重新打开浏览器。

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

	procGetModuleHandleW    = modKernel32.NewProc("GetModuleHandleW")
	procRegisterClassExW    = modUser32.NewProc("RegisterClassExW")
	procCreateWindowExW     = modUser32.NewProc("CreateWindowExW")
	procDefWindowProcW      = modUser32.NewProc("DefWindowProcW")
	procGetMessageW         = modUser32.NewProc("GetMessageW")
	procTranslateMessage    = modUser32.NewProc("TranslateMessage")
	procDispatchMessageW    = modUser32.NewProc("DispatchMessageW")
	procPostQuitMessage     = modUser32.NewProc("PostQuitMessage")
	procDestroyWindow       = modUser32.NewProc("DestroyWindow")
	procCreatePopupMenu     = modUser32.NewProc("CreatePopupMenu")
	procAppendMenuW         = modUser32.NewProc("AppendMenuW")
	procTrackPopupMenu      = modUser32.NewProc("TrackPopupMenu")
	procDestroyMenu         = modUser32.NewProc("DestroyMenu")
	procGetCursorPos        = modUser32.NewProc("GetCursorPos")
	procSetForegroundWindow = modUser32.NewProc("SetForegroundWindow")
	procLoadImageW          = modUser32.NewProc("LoadImageW")
	procShellNotifyIconW    = modShell32.NewProc("Shell_NotifyIconW")
)

const (
	nimAdd     = 0
	nimDelete  = 2
	nifMessage = 1
	nifIcon    = 2
	nifTip     = 4

	trayCallback    = 0x8000 + 1 // WM_APP + 1
	wmDestroy       = 0x0002
	wmRButtonUp     = 0x0205
	wmLButtonUp     = 0x0202
	wmLButtonDblClk = 0x0203
	wmContextMenu   = 0x007B

	mfString       = 0x0000
	tpmLeftAlign   = 0x0000
	tpmReturnCmd   = 0x0100
	tpmRightButton = 0x0002

	imageIcon      = 1
	lrDefaultColor = 0
	hwndMessage    = ^uintptr(2) // (HWND)(-3)

	idOpenBrowser = 1001
	idQuit        = 1002
)

var (
	trayHwnd uintptr
	trayData []byte
	trayPage string
	quitHook func()
)

func utf16z(s string) []uint16 {
	return append(utf16.Encode([]rune(s)), 0)
}

func putPtr(buf []byte, off int, v uintptr) {
	*(*uintptr)(unsafe.Pointer(&buf[off])) = v
}

func align(off, a int) int { return (off + a - 1) &^ (a - 1) }

// makeNotifyData 生成 NOTIFYICONDATAW V1 的字节缓冲（x86 280 / x64 296）
func makeNotifyData() []byte {
	ps := int(unsafe.Sizeof(uintptr(0)))
	off := 4
	off = align(off, ps) // hWnd
	off += ps
	off += 4 + 4 + 4 // uID / uFlags / uCallbackMessage
	off = align(off, ps)
	off += ps      // hIcon
	off += 128 * 2 // szTip
	buf := make([]byte, off)
	binary.LittleEndian.PutUint32(buf[0:], uint32(off))
	return buf
}

// writeNotify 按架构对齐写入 NOTIFYICONDATAW 字段
func writeNotify(buf []byte, hwnd, icon uintptr, tip string) {
	if buf == nil {
		return
	}
	ps := int(unsafe.Sizeof(uintptr(0)))
	off := 4
	off = align(off, ps)
	putPtr(buf, off, hwnd)
	off += ps
	binary.LittleEndian.PutUint32(buf[off:], 1) // uID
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

// createMessageWindow 创建不显示的 message-only 窗口接收托盘回调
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
	// WNDCLASSEXW 字段顺序
	add(4) // cbSize
	add(4) // style
	off = align(off, ps)
	add(ps) // lpfnWndProc
	add(4)  // cbClsExtra
	add(4)  // cbWndExtra
	off = align(off, ps)
	add(ps) // hInstance
	add(ps) // hIcon
	add(ps) // hCursor
	add(ps) // hbrBackground
	add(ps) // lpszMenuName
	add(ps) // lpszClassName
	add(ps) // hIconSm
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

func showTrayMenu() {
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

// runTray 在主 goroutine 跑消息循环，直到退出菜单被选中。
func runTray(page string) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	trayPage = page

	hInst, _, _ := procGetModuleHandleW.Call(0)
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

	// 从内嵌 RT_GROUP_ICON id=1 取 16x16 HICON
	icon, _, _ := procLoadImageW.Call(hInst, 1, imageIcon, 16, 16, lrDefaultColor)
	trayData = makeNotifyData()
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
