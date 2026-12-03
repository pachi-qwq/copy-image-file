package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

var (
	invalidSegmentChar = regexp.MustCompile(`[<>:\\|?*\x00-\x1f]`)
	reservedWinName    = regexp.MustCompile(`(?i)^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)`)
)

var allowedImageExts = map[string]bool{
	".jpg":  true,
	".jpeg": true,
	".png":  true,
	".webp": true,
	".gif":  true,
	".bmp":  true,
	".avif": true,
	".tif":  true,
	".tiff": true,
}

func normalizeExt(ext string) string {
	ext = strings.ToLower(strings.TrimSpace(ext))
	if ext == "" {
		return ""
	}
	if !strings.HasPrefix(ext, ".") {
		ext = "." + ext
	}
	if allowedImageExts[ext] {
		return ext
	}
	return ""
}

func sniffImageExt(data []byte) string {
	if len(data) >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF {
		return ".jpg"
	}
	if len(data) >= 8 && bytes.Equal(data[:8], []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'}) {
		return ".png"
	}
	if len(data) >= 6 && (bytes.Equal(data[:6], []byte("GIF87a")) || bytes.Equal(data[:6], []byte("GIF89a"))) {
		return ".gif"
	}
	if len(data) >= 12 && bytes.Equal(data[:4], []byte("RIFF")) && bytes.Equal(data[8:12], []byte("WEBP")) {
		return ".webp"
	}
	if len(data) >= 2 && data[0] == 'B' && data[1] == 'M' {
		return ".bmp"
	}
	if len(data) >= 12 && bytes.Equal(data[4:8], []byte("ftyp")) {
		brand := string(data[8:12])
		if brand == "avif" || brand == "avis" || brand == "mif1" {
			return ".avif"
		}
	}
	if len(data) >= 4 && (bytes.Equal(data[:4], []byte{0x49, 0x49, 0x2A, 0x00}) || bytes.Equal(data[:4], []byte{0x4D, 0x4D, 0x00, 0x2A})) {
		return ".tif"
	}
	ct := http.DetectContentType(data)
	return extFromContentType(ct)
}

func extFromContentType(ct string) string {
	ct = strings.ToLower(strings.TrimSpace(strings.Split(ct, ";")[0]))
	switch ct {
	case "image/jpeg", "image/jpg":
		return ".jpg"
	case "image/png":
		return ".png"
	case "image/webp":
		return ".webp"
	case "image/gif":
		return ".gif"
	case "image/bmp", "image/x-ms-bmp":
		return ".bmp"
	case "image/avif":
		return ".avif"
	case "image/tiff":
		return ".tif"
	default:
		return ""
	}
}

func extFromURL(rawURL string) string {
	u, err := url.Parse(rawURL)
	if err != nil {
		return ""
	}
	if format := u.Query().Get("format"); format != "" {
		if ext := normalizeExt(format); ext != "" {
			return ext
		}
	}
	return normalizeExt(filepath.Ext(u.Path))
}

func validateSubdir(dir string) ([]string, error) {
	if dir == "" || len(dir) > 180 {
		return nil, errors.New("invalid download directory")
	}
	parts := strings.Split(dir, "/")
	for _, part := range parts {
		if part == "" || part == "." || part == ".." ||
			invalidSegmentChar.MatchString(part) ||
			strings.HasSuffix(part, ".") || strings.HasSuffix(part, " ") ||
			reservedWinName.MatchString(part) {
			return nil, errors.New("invalid download directory")
		}
	}
	return parts, nil
}

func resolveTargetDir(baseDir, subdir string) (string, error) {
	if baseDir == "" {
		var err error
		baseDir, err = defaultDownloadsDir()
		if err != nil {
			return "", err
		}
	}
	baseAbs, err := filepath.Abs(baseDir)
	if err != nil {
		return "", err
	}
	parts, err := validateSubdir(subdir)
	if err != nil {
		return "", err
	}
	elems := append([]string{baseAbs}, parts...)
	target := filepath.Join(elems...)
	rel, err := filepath.Rel(baseAbs, target)
	if err != nil || rel == "." || strings.HasPrefix(rel, "..") {
		return "", errors.New("target directory escapes downloads root")
	}
	return target, nil
}

func randomHexName(ext string) (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(b[:]) + ext, nil
}

func saveImageBytes(baseDir, subdir, hintExt string, data []byte) (string, error) {
	if len(data) == 0 {
		return "", errors.New("empty image payload")
	}
	ext := sniffImageExt(data)
	if ext == "" {
		ext = normalizeExt(hintExt)
	}
	if ext == "" {
		return "", errors.New("unsupported image format")
	}
	targetDir, err := resolveTargetDir(baseDir, subdir)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(targetDir, 0755); err != nil {
		return "", err
	}
	name, err := randomHexName(ext)
	if err != nil {
		return "", err
	}
	tmp, err := os.CreateTemp(targetDir, ".cif-*.tmp")
	if err != nil {
		return "", err
	}
	tmpPath := tmp.Name()
	cleanupTmp := true
	defer func() {
		if cleanupTmp {
			_ = os.Remove(tmpPath)
		}
	}()
	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		return "", err
	}
	if err := tmp.Close(); err != nil {
		return "", err
	}
	finalPath := filepath.Join(targetDir, name)
	if err := os.Rename(tmpPath, finalPath); err != nil {
		return "", err
	}
	cleanupTmp = false
	return validatePath(finalPath)
}

func deleteManagedFile(baseDir, subdir, targetPath string) error {
	if !filepath.IsAbs(targetPath) {
		return errors.New("image path must be absolute")
	}
	cleanTarget := filepath.Clean(targetPath)
	targetDir, err := resolveTargetDir(baseDir, subdir)
	if err != nil {
		return err
	}
	rel, err := filepath.Rel(targetDir, cleanTarget)
	if err != nil || rel == "." || strings.HasPrefix(rel, "..") {
		return errors.New("refusing to delete file outside managed directory")
	}
	info, err := os.Stat(cleanTarget)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() {
		return errors.New("refusing to delete non-regular file")
	}
	if !allowedImageExts[strings.ToLower(filepath.Ext(cleanTarget))] {
		return fmt.Errorf("refusing to delete non-image file: %s", filepath.Ext(cleanTarget))
	}
	return os.Remove(cleanTarget)
}
