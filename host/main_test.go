package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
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
