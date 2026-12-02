# Architecture

## Goal

Preserve the downloaded image file's bytes while placing a file reference on the system clipboard. The receiving application owns message encoding and presentation.

## Alternatives

One design sends an image URL to the native helper and lets Go download it. That design adds HTTP, authentication, proxy, redirect, and cache behavior to the helper. It also requires rules for which remote URLs the helper can access.

The selected design lets Chrome download the image. The extension passes the completed download's absolute filename to the native helper through native messaging. Chrome owns network requests and download status. The helper owns clipboard writes. No local HTTP server is required.

## Data boundary

The request is a JSON object with a `path` string. The reply contains `ok` and an optional `error` string. Native messaging adds a four-byte length prefix to each JSON message. The host validates the local image path before writing clipboard data.

The extension's manifest contains a public key. Its derived Chrome extension ID remains stable when users load the extension from different directories. The native host manifest permits only that ID. No private signing key is shipped.

Windows uses a file-drop clipboard entry. Linux uses a `text/uri-list` selection through the desktop clipboard utility. Neither path decodes or re-encodes the image. Linux clipboard ownership differs from Windows and can require a clipboard utility process to remain alive.

## Files and lifecycle

Downloaded images remain in the browser download directory. The project does not delete them automatically because a pasted file reference can be read later. Uninstalling the host leaves image downloads untouched.

Installation registers the helper for the current user. Installation does not change browser policies, require administrator access, or install the extension silently.

The extension persists pending work. If its worker stops after a native clipboard write but before clearing that work, recovery can copy the same file again and replace newer clipboard content. The protocol does not provide exactly-once clipboard writes.

## Verification boundary

Unit tests cover native message boundaries and extension orchestration. Package builds cover Windows and Linux amd64 compilation. Desktop clipboard and QQ send behavior need direct integration checks. A successful build alone does not establish that QQ sends the original bytes.
