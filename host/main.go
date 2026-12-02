package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

const maxMessage = 64 * 1024

type request struct {
	Path string `json:"path"`
}
type response struct {
	OK    bool   `json:"ok"`
	Error string `json:"error,omitempty"`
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

func serve(r io.Reader, w io.Writer, copyFile func(string) error) error {
	for {
		req, err := readRequest(r)
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		path, err := validatePath(req.Path)
		if err == nil {
			err = copyFile(path)
		}
		res := response{OK: err == nil}
		if err != nil {
			res.Error = err.Error()
		}
		if err := writeResponse(w, res); err != nil {
			return err
		}
	}
}

func main() {
	var err error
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
