package main

import (
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"strings"
)

func copyImageFile(path string) error {
	data := (&url.URL{Scheme: "file", Path: path}).String() + "\r\n"
	var cmd *exec.Cmd
	if os.Getenv("WAYLAND_DISPLAY") != "" {
		cmd = exec.Command("wl-copy", "--type", "text/uri-list")
	} else if os.Getenv("DISPLAY") != "" {
		cmd = exec.Command("xclip", "-selection", "clipboard", "-target", "text/uri-list")
	} else {
		return fmt.Errorf("no Wayland or X11 session detected")
	}
	cmd.Stdin = strings.NewReader(data)
	// Clipboard helpers fork to retain selection ownership after this host exits.
	// Explicit files avoid inherited stdout pipes keeping Chrome's connection open.
	cmd.Stdout = nil
	cmd.Stderr = nil
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("clipboard helper failed (install wl-clipboard or xclip): %w", err)
	}
	return nil
}
