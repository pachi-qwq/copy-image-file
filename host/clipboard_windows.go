package main

import (
	"encoding/binary"
	"fmt"
	"runtime"
	"syscall"
	"time"
	"unsafe"
)

var (
	user32           = syscall.NewLazyDLL("user32.dll")
	kernel32         = syscall.NewLazyDLL("kernel32.dll")
	openClipboard    = user32.NewProc("OpenClipboard")
	closeClipboard   = user32.NewProc("CloseClipboard")
	emptyClipboard   = user32.NewProc("EmptyClipboard")
	setClipboardData = user32.NewProc("SetClipboardData")
	createWindow     = user32.NewProc("CreateWindowExW")
	destroyWindow    = user32.NewProc("DestroyWindow")
	globalAlloc      = kernel32.NewProc("GlobalAlloc")
	globalLock       = kernel32.NewProc("GlobalLock")
	globalUnlock     = kernel32.NewProc("GlobalUnlock")
	globalFree       = kernel32.NewProc("GlobalFree")
	moveMemory       = kernel32.NewProc("RtlMoveMemory")
)

func clipboardMemory(data []byte) (uintptr, error) {
	h, _, e := globalAlloc.Call(0x42, uintptr(len(data)))
	if h == 0 {
		return 0, fmt.Errorf("GlobalAlloc: %w", e)
	}
	p, _, e := globalLock.Call(h)
	if p == 0 {
		globalFree.Call(h)
		return 0, fmt.Errorf("GlobalLock: %w", e)
	}
	moveMemory.Call(p, uintptr(unsafe.Pointer(&data[0])), uintptr(len(data)))
	runtime.KeepAlive(data)
	globalUnlock.Call(h)
	return h, nil
}

func copyImageFile(path string) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	class, _ := syscall.UTF16PtrFromString("STATIC")
	window, _, e := createWindow.Call(0, uintptr(unsafe.Pointer(class)), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
	if window == 0 {
		return fmt.Errorf("CreateWindowExW: %w", e)
	}
	defer destroyWindow.Call(window)
	name, err := syscall.UTF16FromString(path)
	if err != nil {
		return err
	}
	data := make([]byte, 20+2*(len(name)+1))
	binary.LittleEndian.PutUint32(data[0:4], 20)
	binary.LittleEndian.PutUint32(data[16:20], 1)
	for i, c := range name {
		binary.LittleEndian.PutUint16(data[20+i*2:], c)
	}
	h, err := clipboardMemory(data)
	if err != nil {
		return err
	}
	defer func() {
		if h != 0 {
			globalFree.Call(h)
		}
	}()
	var opened uintptr
	for i := 0; i < 20; i++ {
		opened, _, e = openClipboard.Call(window)
		if opened != 0 {
			break
		}
		time.Sleep(25 * time.Millisecond)
	}
	if opened == 0 {
		return fmt.Errorf("OpenClipboard: %w", e)
	}
	defer closeClipboard.Call()
	if ok, _, e := emptyClipboard.Call(); ok == 0 {
		return fmt.Errorf("EmptyClipboard: %w", e)
	}
	if ok, _, e := setClipboardData.Call(15, h); ok == 0 {
		return fmt.Errorf("SetClipboardData: %w", e)
	}
	h = 0 // Windows owns the allocation after SetClipboardData succeeds.
	return nil
}
