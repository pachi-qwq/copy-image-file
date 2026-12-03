package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
)

type byteReader struct{ io.Reader }

func (r byteReader) Read(p []byte) (int, error) {
	if len(p) > 1 {
		p = p[:1]
	}
	return r.Reader.Read(p)
}

func frame(data []byte) []byte {
	var b bytes.Buffer
	binary.Write(&b, binary.LittleEndian, uint32(len(data)))
	b.Write(data)
	return b.Bytes()
}

func makeFakeJPEG(size int) []byte {
	if size < 16 {
		size = 16
	}
	data := make([]byte, size)
	_, _ = rand.Read(data)
	data[0], data[1], data[2], data[3] = 0xFF, 0xD8, 0xFF, 0xE0
	data[len(data)-2], data[len(data)-1] = 0xFF, 0xD9
	return data
}

func TestRequestPartialReads(t *testing.T) {
	req, err := readRequest(byteReader{bytes.NewReader(frame([]byte(`{"path":"test.png"}`)))})
	if err != nil || req.Path != "test.png" {
		t.Fatalf("%+v %v", req, err)
	}
}

func TestBadFrames(t *testing.T) {
	huge := make([]byte, 4)
	binary.LittleEndian.PutUint32(huge, maxMessage+1)
	for _, b := range [][]byte{{0, 0, 0, 0}, huge, {1, 0, 0, 0}, frame([]byte("bad"))} {
		if _, err := readRequest(bytes.NewReader(b)); err == nil {
			t.Fatal("accepted invalid frame")
		}
	}
}

func TestServePreservesFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "original.jpg")
	original := []byte("original compressed bytes")
	if err := os.WriteFile(path, original, 0600); err != nil {
		t.Fatal(err)
	}
	payload, _ := json.Marshal(request{Path: path})
	var out bytes.Buffer
	called := false
	err := serve(bytes.NewReader(frame(payload)), &out, func(got string) error {
		called = true
		b, err := os.ReadFile(got)
		if err != nil || !bytes.Equal(b, original) {
			t.Fatal("file changed")
		}
		return nil
	})
	if err != nil || !called {
		t.Fatalf("%v, called %v", err, called)
	}
	var size uint32
	binary.Read(&out, binary.LittleEndian, &size)
	var res response
	if err := json.Unmarshal(out.Bytes(), &res); err != nil || !res.OK {
		t.Fatalf("%+v %v", res, err)
	}
}

func TestValidation(t *testing.T) {
	for _, path := range []string{"relative.jpg", t.TempDir(), filepath.Join(t.TempDir(), "missing.jpg")} {
		if _, err := validatePath(path); err == nil {
			t.Fatalf("accepted %s", path)
		}
	}
	path := filepath.Join(t.TempDir(), "script.exe")
	os.WriteFile(path, []byte("test"), 0600)
	if _, err := validatePath(path); err == nil {
		t.Fatal("accepted executable")
	}
}

func TestSaveActionAndDelete(t *testing.T) {
	base := t.TempDir()
	img := makeFakeJPEG(4096)
	var copiedPath string
	res := handleRequest(request{
		Action:    "save",
		Data:      base64.StdEncoding.EncodeToString(img),
		Directory: "Copy Image File/sub",
		Ext:       "jpg",
	}, base, func(p string) error {
		copiedPath = p
		return nil
	})
	if !res.OK || res.Path == "" || res.Path != copiedPath || res.Mode != "cache" {
		t.Fatalf("unexpected save response: %+v", res)
	}
	got, err := os.ReadFile(res.Path)
	if err != nil || !bytes.Equal(got, img) {
		t.Fatalf("saved bytes mismatch: err=%v len=%d", err, len(got))
	}
	if !strings.HasPrefix(res.Path, filepath.Join(base, "Copy Image File", "sub")) {
		t.Fatalf("unexpected path: %s", res.Path)
	}

	// Refuse directory traversal.
	bad := handleRequest(request{
		Action:    "save",
		Data:      base64.StdEncoding.EncodeToString(img),
		Directory: "../escape",
		Ext:       "jpg",
	}, base, func(string) error { return nil })
	if bad.OK {
		t.Fatal("accepted traversal directory")
	}

	// Refuse deleting outside managed directory.
	outside := filepath.Join(base, "other.jpg")
	_ = os.WriteFile(outside, img, 0600)
	delBad := handleRequest(request{
		Action:    "delete",
		Path:      outside,
		Directory: "Copy Image File/sub",
	}, base, func(string) error { return nil })
	if delBad.OK {
		t.Fatal("deleted file outside managed dir")
	}

	// Delete managed file succeeds.
	delOK := handleRequest(request{
		Action:    "delete",
		Path:      res.Path,
		Directory: "Copy Image File/sub",
	}, base, func(string) error { return nil })
	if !delOK.OK {
		t.Fatalf("delete failed: %+v", delOK)
	}
	if _, err := os.Stat(res.Path); !os.IsNotExist(err) {
		t.Fatalf("expected file removed, err=%v", err)
	}
}

func TestDownloadIDMMultiConnection(t *testing.T) {
	payload := makeFakeJPEG(512 * 1024) // 512 KB
	var rangeHits atomic.Int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/jpeg")
		w.Header().Set("Accept-Ranges", "bytes")
		rng := r.Header.Get("Range")
		if strings.HasPrefix(rng, "bytes=") {
			rangeHits.Add(1)
			spec := strings.TrimPrefix(rng, "bytes=")
			parts := strings.Split(spec, "-")
			start, _ := strconv.Atoi(parts[0])
			end, _ := strconv.Atoi(parts[1])
			if end >= len(payload) {
				end = len(payload) - 1
			}
			chunk := payload[start : end+1]
			w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, end, len(payload)))
			w.Header().Set("Content-Length", strconv.Itoa(len(chunk)))
			w.WriteHeader(http.StatusPartialContent)
			_, _ = w.Write(chunk)
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(payload)
	}))
	defer srv.Close()

	base := t.TempDir()
	res, err := downloadImageFile(context.Background(), downloadOptions{
		URL:          srv.URL + "/photo.jpg",
		BaseDir:      base,
		Subdir:       "Copy Image File",
		MinMultiSize: 64 * 1024,
		MaxWorkers:   4,
		Client:       srv.Client(),
	})
	if err != nil {
		t.Fatalf("download failed: %v", err)
	}
	if res.Mode != "idm" || res.Chunks != 4 {
		t.Fatalf("expected idm 4 chunks, got %+v", res)
	}
	if rangeHits.Load() < 5 { // 1 probe + 4 chunk requests
		t.Fatalf("expected >=5 range requests, got %d", rangeHits.Load())
	}
	got, err := os.ReadFile(res.Path)
	if err != nil || !bytes.Equal(got, payload) {
		t.Fatalf("downloaded bytes mismatch: err=%v len=%d", err, len(got))
	}
}

func TestDownloadSingleFallbackAndRejectHTML(t *testing.T) {
	payload := makeFakeJPEG(2048)
	var hits atomic.Int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if r.URL.Path == "/html" {
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte("<html><body>login required</body></html>"))
			return
		}
		// Server ignores Range and sends 200 directly.
		w.Header().Set("Content-Type", "image/jpeg")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(payload)
	}))
	defer srv.Close()

	base := t.TempDir()
	res, err := downloadImageFile(context.Background(), downloadOptions{
		URL:     srv.URL + "/small",
		BaseDir: base,
		Subdir:  "Copy Image File",
		Client:  srv.Client(),
	})
	if err != nil {
		t.Fatalf("single download failed: %v", err)
	}
	if res.Mode != "single" || hits.Load() != 1 {
		t.Fatalf("expected single mode with 1 hit, got mode=%s hits=%d", res.Mode, hits.Load())
	}
	got, _ := os.ReadFile(res.Path)
	if !bytes.Equal(got, payload) {
		t.Fatal("single download bytes mismatch")
	}

	// HTML response must be rejected.
	if _, err := downloadImageFile(context.Background(), downloadOptions{
		URL:     srv.URL + "/html",
		BaseDir: base,
		Subdir:  "Copy Image File",
		Client:  srv.Client(),
	}); err == nil {
		t.Fatal("accepted HTML error page as image")
	}
}

func TestPingReturnsBuildVersion(t *testing.T) {
	orig := buildVersion
	buildVersion = "0.2.3-test"
	defer func() { buildVersion = orig }()

	res := handleRequest(request{Action: "ping"}, t.TempDir(), func(string) error { return nil })
	if !res.OK || res.Mode != "ping" || res.Version != "0.2.3-test" {
		t.Fatalf("unexpected ping response: %+v", res)
	}
}
