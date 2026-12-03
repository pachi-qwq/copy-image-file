package main

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

const maxMessage = 64 * 1024 * 1024 // 64 MB for direct base64 image handoff

// buildVersion is overridden at build time via -ldflags "-X main.buildVersion=..."
var buildVersion = "dev"

type request struct {
	Action    string `json:"action,omitempty"`
	Path      string `json:"path,omitempty"`
	Data      string `json:"data,omitempty"`
	Directory string `json:"directory,omitempty"`
	Ext       string `json:"ext,omitempty"`
	URL       string `json:"url,omitempty"`
	Referer   string `json:"referer,omitempty"`
	UserAgent string `json:"userAgent,omitempty"`
}

type response struct {
	OK      bool   `json:"ok"`
	Path    string `json:"path,omitempty"`
	Mode    string `json:"mode,omitempty"`
	Version string `json:"version,omitempty"`
	Chunks  int    `json:"chunks,omitempty"`
	Error   string `json:"error,omitempty"`
}

func validatePath(path string) (string, error) {
	if !filepath.IsAbs(path) {
		return "", errors.New("image path must be absolute")
	}
	path = filepath.Clean(path)
	info, err := os.Stat(path)
	if err != nil {
		return "", err
	}
	if !info.Mode().IsRegular() {
		return "", errors.New("image must be a regular file")
	}
	switch strings.ToLower(filepath.Ext(path)) {
	case ".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".avif", ".tif", ".tiff":
	default:
		return "", errors.New("unsupported image file extension")
	}
	return path, nil
}

func readRequest(r io.Reader) (request, error) {
	var size uint32
	if err := binary.Read(r, binary.LittleEndian, &size); err != nil {
		return request{}, err
	}
	if size == 0 || size > maxMessage {
		return request{}, errors.New("invalid native message length")
	}
	data := make([]byte, size)
	if _, err := io.ReadFull(r, data); err != nil {
		return request{}, err
	}
	var req request
	if err := json.Unmarshal(data, &req); err != nil {
		return request{}, err
	}
	return req, nil
}

func writeResponse(w io.Writer, res response) error {
	data, err := json.Marshal(res)
	if err != nil {
		return err
	}
	if err := binary.Write(w, binary.LittleEndian, uint32(len(data))); err != nil {
		return err
	}
	n, err := w.Write(data)
	if err == nil && n != len(data) {
		return io.ErrShortWrite
	}
	return err
}

func handleRequest(req request, baseDir string, copyFile func(string) error) response {
	action := strings.ToLower(strings.TrimSpace(req.Action))
	switch action {
	case "", "copy":
		path, err := validatePath(req.Path)
		if err == nil {
			err = copyFile(path)
		}
		if err != nil {
			return response{OK: false, Error: err.Error()}
		}
		return response{OK: true, Path: path, Mode: "copy"}

	case "save":
		raw, err := base64.StdEncoding.DecodeString(req.Data)
		if err != nil {
			return response{OK: false, Error: "invalid base64 image data"}
		}
		subdir := req.Directory
		if subdir == "" {
			subdir = "Copy Image File"
		}
		path, err := saveImageBytes(baseDir, subdir, req.Ext, raw)
		if err == nil {
			err = copyFile(path)
		}
		if err != nil {
			return response{OK: false, Error: err.Error()}
		}
		return response{OK: true, Path: path, Mode: "cache"}

	case "download":
		subdir := req.Directory
		if subdir == "" {
			subdir = "Copy Image File"
		}
		dl, err := downloadImageFile(context.Background(), downloadOptions{
			URL:       req.URL,
			Referer:   req.Referer,
			UserAgent: req.UserAgent,
			BaseDir:   baseDir,
			Subdir:    subdir,
			HintExt:   req.Ext,
		})
		if err == nil {
			err = copyFile(dl.Path)
		}
		if err != nil {
			return response{OK: false, Error: err.Error()}
		}
		return response{OK: true, Path: dl.Path, Mode: dl.Mode, Chunks: dl.Chunks}

	case "ping":
		return response{OK: true, Mode: "ping", Version: buildVersion}

	case "delete":
		subdir := req.Directory
		if subdir == "" {
			subdir = "Copy Image File"
		}
		if err := deleteManagedFile(baseDir, subdir, req.Path); err != nil {
			return response{OK: false, Error: err.Error()}
		}
		return response{OK: true, Mode: "delete"}

	default:
		return response{OK: false, Error: fmt.Sprintf("unsupported action: %s", req.Action)}
	}
}

func serve(r io.Reader, w io.Writer, copyFile func(string) error) error {
	return serveWithBase(r, w, "", copyFile)
}

func serveWithBase(r io.Reader, w io.Writer, baseDir string, copyFile func(string) error) error {
	for {
		req, err := readRequest(r)
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		res := handleRequest(req, baseDir, copyFile)
		if err := writeResponse(w, res); err != nil {
			return err
		}
	}
}

func main() {
	var err error
	if len(os.Args) == 2 && os.Args[1] == "--version" {
		fmt.Println(buildVersion)
		return
	}
	if len(os.Args) == 3 && os.Args[1] == "--copy" {
		var path string
		path, err = validatePath(os.Args[2])
		if err == nil {
			err = copyImageFile(path)
		}
	} else {
		err = serve(os.Stdin, os.Stdout, copyImageFile)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
