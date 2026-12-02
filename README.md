# Copy Image File

[简体中文](README.zh-CN.md) · [MIT license](LICENSE)

Copy a web image as a file, then paste it into QQ or another desktop app. The Chrome extension downloads the image and asks a small Go program to put its file path on the system clipboard. It does not decode, resize, or re-encode the image.

This project is an unpacked extension with a native helper. It is not published in the Chrome Web Store. QQ can choose how to display or encode a pasted file. End-to-end QQ behavior has not been verified. Preserving the downloaded file does not guarantee the size of a message sent by QQ.

## Install on Windows

Use a Windows amd64 package from [Releases](https://github.com/pachi-qwq/copy-image-file/releases), when available. Source downloads do not contain the executable. To build from source, see [Development](#development).

1. Extract the complete ZIP.
2. Run `scripts/Install.cmd`. The installer copies the helper and extension into `%LOCALAPPDATA%\CopyImageFile` and registers the helper for your Windows account. Administrator access is not required.
3. Open `chrome://extensions` in Chrome.
4. Enable **Developer mode**.
5. Choose **Load unpacked** and select `%LOCALAPPDATA%\CopyImageFile\extension`.
6. Right-click an image and choose **Copy image file**.
7. Wait for the extension's success status, then switch to QQ and paste.

The executable is unsigned. Windows or your security software can show a warning. Review the source and package provenance before running it. Managed browsers can prohibit unpacked extensions or native helpers.

## Download settings and retention

Click the extension toolbar icon, or choose **Extension options** on its card in `chrome://extensions`.

- **Download subfolder** defaults to `Copy Image File` inside Chrome's download directory. Nested paths such as `Images/QQ` are supported. Absolute paths such as `D:/Images` are not supported. Change Chrome's download location to use a different drive. For an unknown image suffix, Chrome still chooses the filename and location.
- **Keep files for days** defaults to `0`, which keeps files forever. Set 1–3650 days to enable cleanup. Changing the folder applies to future downloads. The retention policy applies to all downloads recorded by this version, including files in previously selected folders.

Cleanup runs when the extension worker starts and about once a day while Chrome is running. It deletes only completed downloads in its own ledger whose browser download identity, extension ID, and filename still match. Files downloaded by older versions, unrelated files, and moved files are not deleted. Failed removals are retried later. Removing browser download history can prevent automatic cleanup.

The last successfully copied file and an active download are always kept. The clipboard refers to a file on disk. Other apps can retain references to older files, so choose permanent retention if you need them later. Cleanup does not rewrite images or remove Chrome's download-history entries. The settings page shows the latest copy and cleanup status.

The downloaded bytes come from the clicked image URL. On X, that URL can refer to a site-selected image variant. This extension does not promise the site's highest-resolution original.

## Update or uninstall

To update, extract the new package and run `scripts/Install.cmd` again. Then click **Reload** on the extension card in `chrome://extensions`. The public manifest key keeps the extension ID stable across installs.

To uninstall, run `%LOCALAPPDATA%\CopyImageFile\Uninstall.cmd` with PowerShell and remove the extension from `chrome://extensions`. After removing the extension, delete the remaining `%LOCALAPPDATA%\CopyImageFile` folder. Downloaded images remain untouched.

## Linux support

Linux support is experimental. The helper writes a `text/uri-list` selection through `wl-copy` on Wayland or `xclip` on X11. Install `wl-clipboard` or `xclip` with your distribution's package manager. Installation also requires Python 3.

Extract the Linux amd64 package and run `sh scripts/install-linux.sh`. Load `~/.local/share/copy-image-file/extension` as an unpacked extension in Chrome or Chromium. If you set `XDG_DATA_HOME`, use that directory instead of `~/.local/share`.

Native host manifests are registered for Google Chrome and Chromium under `XDG_CONFIG_HOME`, or `~/.config` by default. Other browsers and Flatpak or Snap isolation are not covered. Desktop apps differ in whether they accept a file URI as an image or attachment. A clipboard utility can retain a background process to own the selection. Linux desktop and QQ integration still require manual verification.

To uninstall on Linux, remove the extension in the browser. Remove `ink.pachi.copy_image_file.json` from the `google-chrome/NativeMessagingHosts` and `chromium/NativeMessagingHosts` directories under your configuration directory. Delete your `copy-image-file` installation directory after checking its contents. Downloads remain untouched.

## Privacy and permissions

The extension has no analytics, account, telemetry, or upload service. Chrome downloads the clicked image from its existing server. The helper receives a local image path and writes a file clipboard entry. It has no HTTP server.

The extension uses these permissions:

| Permission | Purpose |
| --- | --- |
| `contextMenus` | Add the image context menu. |
| `downloads` | Download the image and obtain its local filename. |
| `storage` | Save settings, pending work, and the managed download ledger. |
| `alarms` | Run the daily expired-file cleanup when enabled. |
| `nativeMessaging` | Ask the installed helper to copy the file. |

The extension requests no broad website access. Download metadata and image files remain on your computer. Chrome's own download history and normal website requests still apply.

## Troubleshooting

- If copying fails, hover over the extension action to read its status. Check that the helper is installed and that the extension ID matches the native host's allowed origin.
- If the image download fails, check Chrome's download page. Authentication, blocked downloads, temporary URLs, and site restrictions can prevent a download.
- If QQ pastes an attachment, that is the receiving app's behavior. This project cannot force an app to use its image-message mode.
- If pasting stops working, check that the downloaded file still exists.

## Development

Install Go 1.23 or newer, Node.js 22 or newer, and PowerShell 7 for cross-platform package builds. No third-party Go or Node dependencies are required.

```powershell
cd host
go test ./...
go vet ./...
cd ..
node --test extension/core.test.js
./scripts/build.ps1 -Version dev
```

Packages appear under `dist/`. Build outputs, executables, secrets, and local editor files are excluded from Git. Use the Windows package's installer to load the built version. The installer changes your per-user native messaging registration and clipboard operations replace the current clipboard content.

Read [Architecture](docs/architecture.md) for the component boundaries. Contributions use English [Conventional Commits](https://www.conventionalcommits.org/), such as `fix(host): reject missing image files`.
