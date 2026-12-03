//go:build windows

package main

import (
	"net/http"
	"net/url"
	"strings"
	"syscall"
	"unsafe"
)

var (
	advapi32        = syscall.NewLazyDLL("advapi32.dll")
	regOpenKeyExW   = advapi32.NewProc("RegOpenKeyExW")
	regQueryValueEx = advapi32.NewProc("RegQueryValueExW")
	regCloseKey     = advapi32.NewProc("RegCloseKey")
)

const (
	hkeyCurrentUser = uintptr(0x80000001)
	keyQueryValue   = 0x0001
	regSZ           = 1
	regExpandSZ     = 2
	regDWORD        = 4
)

func systemProxyFunc(req *http.Request) (*url.URL, error) {
	if u, err := http.ProxyFromEnvironment(req); err != nil || u != nil {
		return u, err
	}
	enabled, server, override := readWindowsProxySettings()
	if !enabled || server == "" {
		return nil, nil
	}
	if req != nil && req.URL != nil && proxyBypassed(req.URL.Hostname(), override) {
		return nil, nil
	}
	scheme := "http"
	if req != nil && req.URL != nil && req.URL.Scheme != "" {
		scheme = strings.ToLower(req.URL.Scheme)
	}
	return parseWindowsProxyServer(server, scheme)
}

func readWindowsProxySettings() (enabled bool, server string, override string) {
	subkey, err := syscall.UTF16PtrFromString(`Software\Microsoft\Windows\CurrentVersion\Internet Settings`)
	if err != nil {
		return false, "", ""
	}
	var hkey uintptr
	r, _, _ := regOpenKeyExW.Call(hkeyCurrentUser, uintptr(unsafe.Pointer(subkey)), 0, keyQueryValue, uintptr(unsafe.Pointer(&hkey)))
	if r != 0 {
		return false, "", ""
	}
	defer regCloseKey.Call(hkey)

	if v, ok := regQueryDWORD(hkey, "ProxyEnable"); ok && v == 1 {
		enabled = true
	}
	if !enabled {
		return false, "", ""
	}
	server, _ = regQueryString(hkey, "ProxyServer")
	override, _ = regQueryString(hkey, "ProxyOverride")
	return enabled, strings.TrimSpace(server), strings.TrimSpace(override)
}

func regQueryDWORD(hkey uintptr, name string) (uint32, bool) {
	namePtr, err := syscall.UTF16PtrFromString(name)
	if err != nil {
		return 0, false
	}
	var typ uint32
	var val uint32
	size := uint32(unsafe.Sizeof(val))
	r, _, _ := regQueryValueEx.Call(hkey, uintptr(unsafe.Pointer(namePtr)), 0, uintptr(unsafe.Pointer(&typ)), uintptr(unsafe.Pointer(&val)), uintptr(unsafe.Pointer(&size)))
	if r != 0 || typ != regDWORD {
		return 0, false
	}
	return val, true
}

func regQueryString(hkey uintptr, name string) (string, bool) {
	namePtr, err := syscall.UTF16PtrFromString(name)
	if err != nil {
		return "", false
	}
	var typ uint32
	var size uint32
	r, _, _ := regQueryValueEx.Call(hkey, uintptr(unsafe.Pointer(namePtr)), 0, uintptr(unsafe.Pointer(&typ)), 0, uintptr(unsafe.Pointer(&size)))
	if r != 0 || size == 0 || (typ != regSZ && typ != regExpandSZ) {
		return "", false
	}
	buf := make([]uint16, size/2+1)
	r, _, _ = regQueryValueEx.Call(hkey, uintptr(unsafe.Pointer(namePtr)), 0, uintptr(unsafe.Pointer(&typ)), uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&size)))
	if r != 0 {
		return "", false
	}
	return syscall.UTF16ToString(buf), true
}

func parseWindowsProxyServer(server, scheme string) (*url.URL, error) {
	chosen := ""
	if strings.Contains(server, "=") {
		pairs := strings.Split(server, ";")
		byScheme := map[string]string{}
		for _, pair := range pairs {
			k, v, ok := strings.Cut(strings.TrimSpace(pair), "=")
			if ok {
				byScheme[strings.ToLower(strings.TrimSpace(k))] = strings.TrimSpace(v)
			}
		}
		if v := byScheme[scheme]; v != "" {
			chosen = v
		} else if v := byScheme["http"]; v != "" {
			chosen = v
		} else if v := byScheme["socks"]; v != "" {
			chosen = "socks5://" + v
		}
	} else {
		chosen = server
	}
	if chosen == "" {
		return nil, nil
	}
	if !strings.Contains(chosen, "://") {
		chosen = "http://" + chosen
	}
	return url.Parse(chosen)
}

func proxyBypassed(host, override string) bool {
	if host == "" || override == "" {
		return false
	}
	lowerHost := strings.ToLower(host)
	for _, entry := range strings.Split(override, ";") {
		rule := strings.ToLower(strings.TrimSpace(entry))
		if rule == "" {
			continue
		}
		if rule == "<local>" {
			if !strings.Contains(lowerHost, ".") || lowerHost == "localhost" || lowerHost == "127.0.0.1" || lowerHost == "::1" {
				return true
			}
			continue
		}
		if rule == lowerHost {
			return true
		}
		if strings.HasPrefix(rule, "*.") {
			suffix := strings.TrimPrefix(rule, "*")
			if strings.HasSuffix(lowerHost, suffix) {
				return true
			}
		} else if strings.HasSuffix(rule, ".*") {
			prefix := strings.TrimSuffix(rule, "*")
			if strings.HasPrefix(lowerHost, prefix) {
				return true
			}
		}
	}
	return false
}
