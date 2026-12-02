# Architecture

## Goal

Preserve the downloaded image file's bytes while placing a file reference on the system clipboard. The receiving application controls how pasted files are displayed or encoded.

## Alternatives

One design sends an image URL to the native helper and lets Go download it. That design adds HTTP, authentication, proxy, redirect, and cache behavior to the helper. It also requires rules for which remote URLs the helper can access.

The selected design lets Chrome download the image. The extension passes the completed download's absolute filename to the native helper through native messaging. Chrome owns network requests and download status. The helper owns clipboard writes. No local HTTP server is required.

## Data boundary

The request is a JSON object with a `path` string. The reply contains `ok` and an optional `error` string. Native messaging adds a four-byte length prefix to each JSON message. The host validates the local image path before writing clipboard data.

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
