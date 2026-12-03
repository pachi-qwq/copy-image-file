# Architecture

## Goal

Preserve the downloaded image file's bytes while placing a file reference on the system clipboard. The receiving application controls how pasted files are displayed or encoded.

## Fast-path pipeline

When the user triggers **Copy image file**, the extension runs a four-tier pipeline designed to minimize latency while preserving the original compressed bytes:

1. **Instant URL reuse**: If the same image URL was already downloaded and tracked, the extension asks the native helper to place that existing file back on the clipboard (`{ path }`) without touching the network.
2. **Page cache capture (`save`)**: Using `activeTab` + `scripting`, the extension reads already-cached image bytes from the active page via `fetch(srcUrl, { cache: 'force-cache', credentials: 'include' })` and sends the raw bytes to the native helper (`{ action: 'save', data, directory, ext }`). The helper writes the file atomically inside the configured Downloads subfolder and copies it to the clipboard, bypassing Chrome's download manager and SafeBrowsing delay.
3. **Multi-connection Go download (`download`)**: When page capture is blocked (for example by CORS) or unavailable, the extension delegates the URL to the native helper (`{ action: 'download', url, referer, directory, ext }`). The helper honors environment and Windows system proxy settings, probes `Range` support, and splits files `>= 256 KB` across 4–8 parallel HTTP Range connections (IDM-style) before writing the file and copying it to the clipboard.
4. **Chrome Downloads fallback**: If the native download fails (for example on pages requiring authenticated browser cookies or Cloudflare clearance), the extension falls back to `chrome.downloads.download` and sends the completed absolute filename to the native helper.

## Data boundary

Native messaging uses a four-byte little-endian length prefix before each JSON message (up to 64 MB for `save` payloads from extension to host). Supported actions are `copy` (default, `{ path }`), `save`, `download`, and `delete` (scoped strictly to regular image files inside the configured Downloads subfolder). The reply contains `ok`, optional `path`, `mode`, `chunks`, and `error`.

The extension's manifest contains a public key. Its derived Chrome extension ID remains stable when users load the extension from different directories. The native host manifest permits only that ID. No private signing key is shipped.

Windows uses a file-drop clipboard entry. Linux uses a `text/uri-list` selection through the desktop clipboard utility. Neither path decodes or re-encodes the image. Linux clipboard ownership differs from Windows and can require a clipboard utility process to remain alive.

## Files and lifecycle

Downloaded images remain in the browser download directory. Automatic deletion is disabled by default. Users can choose a retention period in the extension settings. Uninstalling the host leaves image downloads untouched.

Settings and the managed-download ledger belong to extension local storage. Keeping a second configuration in the Go host would require synchronizing paths and retention policy between two processes. Chrome already owns download IDs and file removal, so the host continues to own only clipboard writes.

The configured directory is relative to Chrome's default Downloads directory. Cleanup uses recorded download IDs and verifies the current download identity before removing a file. It never scans a directory. The latest successfully copied file and active download are excluded. Older pasted file references can stop working after their retention period expires. Downloads made before tracking was introduced remain untouched.

Installation registers the helper for the current user. Installation does not change browser policies, require administrator access, or install the extension silently.

The extension persists pending work. If its worker stops after a native clipboard write but before clearing that work, recovery can copy the same file again and replace newer clipboard content. The protocol does not provide exactly-once clipboard writes.

## Verification boundary

Unit tests cover native message boundaries and extension orchestration. Package builds cover Windows and Linux amd64 compilation. Desktop clipboard integration and file sharing in receiving applications need direct integration checks. A successful build alone does not establish that receiving applications preserve the original bytes.
