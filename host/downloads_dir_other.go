//go:build !windows

package main

import (
	"bufio"
	"os"
	"path/filepath"
	"strings"
)

func defaultDownloadsDir() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	if dir := parseXDGDownloadDir(home); dir != "" {
		return filepath.Clean(dir), nil
	}
	return filepath.Join(home, "Downloads"), nil
}

func parseXDGDownloadDir(home string) string {
	cfg := os.Getenv("XDG_CONFIG_HOME")
	if cfg == "" {
		cfg = filepath.Join(home, ".config")
	}
	f, err := os.Open(filepath.Join(cfg, "user-dirs.dirs"))
	if err != nil {
		return ""
	}
	defer f.Close()
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if !strings.HasPrefix(line, "XDG_DOWNLOAD_DIR=") {
			continue
		}
		val := strings.TrimPrefix(line, "XDG_DOWNLOAD_DIR=")
		val = strings.Trim(val, `"'`)
		if strings.HasPrefix(val, "$HOME/") {
			val = filepath.Join(home, strings.TrimPrefix(val, "$HOME/"))
		} else if val == "$HOME" {
			val = home
		}
		if filepath.IsAbs(val) {
			return val
		}
	}
	return ""
}
