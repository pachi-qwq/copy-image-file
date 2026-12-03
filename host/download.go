package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	defaultMinMultiSize = 256 * 1024        // 256 KB threshold for IDM-style multi-connection
	maxDownloadBytes    = 100 * 1024 * 1024 // 100 MB safety limit
	defaultUserAgent    = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

type downloadOptions struct {
	URL          string
	Referer      string
	UserAgent    string
	BaseDir      string
	Subdir       string
	HintExt      string
	MinMultiSize int64
	MaxWorkers   int
	Client       *http.Client
}

type downloadResult struct {
	Path   string
	Mode   string // "idm" or "single"
	Chunks int
	Bytes  int64
}

func newDownloadClient() *http.Client {
	transport := &http.Transport{
		Proxy:                 systemProxyFunc,
		MaxIdleConns:          16,
		MaxIdleConnsPerHost:   16,
		IdleConnTimeout:       30 * time.Second,
		TLSHandshakeTimeout:   10 * time.Second,
		ResponseHeaderTimeout: 20 * time.Second,
		ForceAttemptHTTP2:     true,
	}
	return &http.Client{
		Transport: transport,
		Timeout:   60 * time.Second,
	}
}

func chooseWorkers(total int64, maxWorkers int) int {
	if maxWorkers <= 0 {
		maxWorkers = 8
	}
	w := 4
	if total >= 2*1024*1024 {
		w = 8
	}
	if w > maxWorkers {
		w = maxWorkers
	}
	if w < 1 {
		w = 1
	}
	return w
}

func parseContentRangeTotal(header string) (int64, bool) {
	// Expected: "bytes 0-0/123456"
	if !strings.HasPrefix(strings.ToLower(strings.TrimSpace(header)), "bytes ") {
		return 0, false
	}
	idx := strings.LastIndex(header, "/")
	if idx < 0 || idx+1 >= len(header) {
		return 0, false
	}
	totalStr := strings.TrimSpace(header[idx+1:])
	if totalStr == "*" {
		return 0, false
	}
	n, err := strconv.ParseInt(totalStr, 10, 64)
	if err != nil || n <= 0 {
		return 0, false
	}
	return n, true
}

func newImageRequest(ctx context.Context, rawURL, referer, userAgent, rangeHeader string) (*http.Request, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	ua := userAgent
	if ua == "" {
		ua = defaultUserAgent
	}
	req.Header.Set("User-Agent", ua)
	req.Header.Set("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8")
	if referer != "" {
		req.Header.Set("Referer", referer)
	}
	if rangeHeader != "" {
		req.Header.Set("Range", rangeHeader)
	}
	return req, nil
}

func downloadImageFile(ctx context.Context, opts downloadOptions) (downloadResult, error) {
	parsed, err := url.Parse(opts.URL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return downloadResult{}, errors.New("only http(s) URLs are supported")
	}
	targetDir, err := resolveTargetDir(opts.BaseDir, opts.Subdir)
	if err != nil {
		return downloadResult{}, err
	}
	if err := os.MkdirAll(targetDir, 0755); err != nil {
		return downloadResult{}, err
	}
	client := opts.Client
	if client == nil {
		client = newDownloadClient()
	}
	minMulti := opts.MinMultiSize
	if minMulti <= 0 {
		minMulti = defaultMinMultiSize
	}

	tmp, err := os.CreateTemp(targetDir, ".cif-*.tmp")
	if err != nil {
		return downloadResult{}, err
	}
	tmpPath := tmp.Name()
	cleanupTmp := true
	defer func() {
		_ = tmp.Close()
		if cleanupTmp {
			_ = os.Remove(tmpPath)
		}
	}()

	// Probe with Range: bytes=0-0.
	// - 206 gives exact Content-Range total size and confirms Range support.
	// - 200 streams the full image right away with zero wasted round-trip.
	probeReq, err := newImageRequest(ctx, opts.URL, opts.Referer, opts.UserAgent, "bytes=0-0")
	if err != nil {
		return downloadResult{}, err
	}
	probeResp, err := client.Do(probeReq)
	if err != nil {
		return downloadResult{}, err
	}

	var (
		mode        = "single"
		chunks      = 1
		written     int64
		contentType = probeResp.Header.Get("Content-Type")
	)

	switch probeResp.StatusCode {
	case http.StatusPartialContent:
		total, ok := parseContentRangeTotal(probeResp.Header.Get("Content-Range"))
		_, _ = io.Copy(io.Discard, io.LimitReader(probeResp.Body, 4096))
		_ = probeResp.Body.Close()

		if ok && total > maxDownloadBytes {
			return downloadResult{}, fmt.Errorf("image exceeds size limit (%d bytes)", total)
		}
		if ok && total >= minMulti {
			workers := chooseWorkers(total, opts.MaxWorkers)
			if err := downloadChunked(ctx, client, opts, tmp, total, workers); err != nil {
				return downloadResult{}, err
			}
			mode = "idm"
			chunks = workers
			written = total
		} else {
			n, ct, err := downloadSingle(ctx, client, opts, tmp)
			if err != nil {
				return downloadResult{}, err
			}
			if ct != "" {
				contentType = ct
			}
			written = n
		}

	case http.StatusOK:
		n, err := copyLimited(tmp, probeResp.Body, maxDownloadBytes)
		_ = probeResp.Body.Close()
		if err != nil {
			return downloadResult{}, err
		}
		written = n

	case http.StatusRequestedRangeNotSatisfiable:
		_ = probeResp.Body.Close()
		n, ct, err := downloadSingle(ctx, client, opts, tmp)
		if err != nil {
			return downloadResult{}, err
		}
		if ct != "" {
			contentType = ct
		}
		written = n

	default:
		status := probeResp.StatusCode
		_ = probeResp.Body.Close()
		return downloadResult{}, fmt.Errorf("remote server returned HTTP %d", status)
	}

	if written == 0 {
		return downloadResult{}, errors.New("downloaded image is empty")
	}

	// Sniff actual image bytes from the downloaded file to prevent saving HTML error pages.
	header := make([]byte, 512)
	hn, _ := tmp.ReadAt(header, 0)
	sniffedExt := sniffImageExt(header[:hn])
	ctExt := extFromContentType(contentType)
	if sniffedExt == "" && ctExt == "" {
		return downloadResult{}, errors.New("downloaded response is not a supported image")
	}

	ext := sniffedExt
	if ext == "" {
		ext = ctExt
	}
	if ext == "" {
		ext = normalizeExt(opts.HintExt)
	}
	if ext == "" {
		ext = extFromURL(opts.URL)
	}
	if ext == "" {
		return downloadResult{}, errors.New("could not determine image extension")
	}

	if err := tmp.Close(); err != nil {
		return downloadResult{}, err
	}
	name, err := randomHexName(ext)
	if err != nil {
		return downloadResult{}, err
	}
	finalPath := filepath.Join(targetDir, name)
	if err := os.Rename(tmpPath, finalPath); err != nil {
		return downloadResult{}, err
	}
	cleanupTmp = false

	validPath, err := validatePath(finalPath)
	if err != nil {
		_ = os.Remove(finalPath)
		return downloadResult{}, err
	}
	return downloadResult{
		Path:   validPath,
		Mode:   mode,
		Chunks: chunks,
		Bytes:  written,
	}, nil
}

func copyLimited(dst io.Writer, src io.Reader, limit int64) (int64, error) {
	n, err := io.Copy(dst, io.LimitReader(src, limit+1))
	if err != nil {
		return n, err
	}
	if n > limit {
		return n, fmt.Errorf("image exceeds size limit (%d bytes)", limit)
	}
	return n, nil
}

func downloadSingle(ctx context.Context, client *http.Client, opts downloadOptions, dst *os.File) (int64, string, error) {
	req, err := newImageRequest(ctx, opts.URL, opts.Referer, opts.UserAgent, "")
	if err != nil {
		return 0, "", err
	}
	resp, err := client.Do(req)
	if err != nil {
		return 0, "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 0, "", fmt.Errorf("remote server returned HTTP %d", resp.StatusCode)
	}
	n, err := copyLimited(dst, resp.Body, maxDownloadBytes)
	return n, resp.Header.Get("Content-Type"), err
}

func downloadChunked(ctx context.Context, client *http.Client, opts downloadOptions, dst *os.File, total int64, workers int) error {
	if err := dst.Truncate(total); err != nil {
		return err
	}
	chunkSize := (total + int64(workers) - 1) / int64(workers)

	runCtx, cancel := context.WithCancel(ctx)
	defer cancel()

	var (
		wg       sync.WaitGroup
		errOnce  sync.Once
		firstErr error
	)
	setErr := func(err error) {
		errOnce.Do(func() {
			firstErr = err
			cancel()
		})
	}

	for i := 0; i < workers; i++ {
		start := int64(i) * chunkSize
		if start >= total {
			break
		}
		end := start + chunkSize - 1
		if end >= total {
			end = total - 1
		}
		wg.Add(1)
		go func(start, end int64) {
			defer wg.Done()
			if err := fetchChunkWithRetry(runCtx, client, opts, dst, start, end); err != nil {
				setErr(err)
			}
		}(start, end)
	}
	wg.Wait()
	return firstErr
}

func fetchChunkWithRetry(ctx context.Context, client *http.Client, opts downloadOptions, dst *os.File, start, end int64) error {
	expected := end - start + 1
	var lastErr error
	for attempt := 0; attempt < 3; attempt++ {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		err := fetchChunkOnce(ctx, client, opts, dst, start, end, expected)
		if err == nil {
			return nil
		}
		lastErr = err
		if attempt < 2 {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(time.Duration(attempt+1) * 150 * time.Millisecond):
			}
		}
	}
	return lastErr
}

func fetchChunkOnce(ctx context.Context, client *http.Client, opts downloadOptions, dst *os.File, start, end, expected int64) error {
	req, err := newImageRequest(ctx, opts.URL, opts.Referer, opts.UserAgent, fmt.Sprintf("bytes=%d-%d", start, end))
	if err != nil {
		return err
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusPartialContent {
		return fmt.Errorf("chunk %d-%d expected HTTP 206, got %d", start, end, resp.StatusCode)
	}

	buf := make([]byte, 32*1024)
	offset := start
	var totalRead int64
	for {
		n, rerr := resp.Body.Read(buf)
		if n > 0 {
			if totalRead+int64(n) > expected {
				return fmt.Errorf("chunk %d-%d exceeded expected length", start, end)
			}
			if _, werr := dst.WriteAt(buf[:n], offset); werr != nil {
				return werr
			}
			offset += int64(n)
			totalRead += int64(n)
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			return rerr
		}
	}
	if totalRead != expected {
		return fmt.Errorf("chunk %d-%d short read: got %d, want %d", start, end, totalRead, expected)
	}
	return nil
}
