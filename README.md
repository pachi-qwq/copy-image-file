# Copy Image File

[简体中文](README.zh-CN.md) · [MIT license](LICENSE)

Copy images from your browser and paste them as files into desktop apps that support file pasting. The Chrome extension downloads the image. A Go native messaging host adds the downloaded file to the system clipboard without decoding, resizing, or re-encoding it.

The extension requires a native host and must be loaded in developer mode. It is not published in the Chrome Web Store. The receiving app controls how a pasted file is displayed or encoded. Desktop app integration has not been tested. Files may be re-encoded when shared.

## Install on Windows

Download the Windows amd64 ZIP from [Releases](https://github.com/pachi-qwq/copy-image-file/releases). Source archives do not include the executable. To build from source, see [Development](#development).

1. Extract the complete ZIP.
2. Run `scripts/Install.cmd`. The installer copies the helper and extension into `%LOCALAPPDATA%\CopyImageFile` and registers the helper for your Windows account. Administrator access is not required.
3. Open `chrome://extensions` in Chrome.
4. Enable **Developer mode**.
5. Choose **Load unpacked** and select `%LOCALAPPDATA%\CopyImageFile\extension`.
6. Right-click an image and choose **Copy image file**.
7. Wait for the extension's success status, then switch to the receiving app and paste.

The executable is unsigned. Windows or your security software can show a warning. Review the source and package provenance before running it. Managed browsers can prohibit unpacked extensions or native helpers.

## Download settings and retention

Click the extension toolbar icon, or choose **Extension options** on its card in `chrome://extensions`.

- **Download subfolder** defaults to `Copy Image File` inside Chrome's download directory. Nested paths such as `Images/Shared` are supported. Absolute paths such as `D:/Images` are not supported. Change Chrome's download location to use a different drive. For an unknown image suffix, Chrome still chooses the filename and location.
- **Keep files for days** defaults to `0`, which keeps files forever. Set 1–3650 days to enable cleanup. Changing the folder applies to future downloads. The retention policy applies to all downloads recorded by this version, including files in previously selected folders.

Cleanup runs when the extension worker starts and about once a day while Chrome is running. Cleanup deletes only completed downloads that match its saved records. It checks the browser download record, extension ID, and filename before deleting a file. Files downloaded by older versions, unrelated files, and moved files are not deleted. Failed removals are retried later. Removing browser download history can prevent automatic cleanup.

Cleanup always keeps the most recently copied file and any active download. The clipboard refers to a file on disk. Other apps can retain references to older files, so choose permanent retention if you need them later. Cleanup does not rewrite images or remove Chrome's download-history entries. The settings page shows the latest copy and cleanup status.

The extension downloads the image at the URL you right-clicked. On X, that URL may point to a resized version. The extension does not automatically request the highest-resolution original.

## Update or uninstall

To update, extract the new package and run `scripts/Install.cmd` again. Then click **Reload** on the extension card in `chrome://extensions`. The public manifest key keeps the extension ID stable across installs.

To uninstall, run `%LOCALAPPDATA%\CopyImageFile\Uninstall.cmd` and remove the extension from `chrome://extensions` (or `about:addons` in Firefox). After removing the extension, delete the remaining `%LOCALAPPDATA%\CopyImageFile` folder. Downloaded images remain untouched.

## Firefox support

The native host installer (`scripts/Install.cmd` on Windows, `scripts/install-linux.sh` on Linux) registers the helper for both Chrome and Firefox automatically (`copy-image-file@pachi.ink`).

- **Permanent install (recommended)**: Download the signed `copy-image-file-<version>-firefox.xpi` from [Releases](https://github.com/pachi-qwq/copy-image-file/releases) and drag it into Firefox (`about:addons`).
- **Temporary testing**: Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and select `%LOCALAPPDATA%\CopyImageFile\extension-firefox\manifest.json` (Windows) or `~/.local/share/copy-image-file/extension-firefox/manifest.json` (Linux). Temporary add-ons are removed when Firefox restarts.

Firefox 140 or newer is required. Firefox desktop integration still requires manual verification.

## Linux support

Linux support is experimental. The helper writes a `text/uri-list` selection through `wl-copy` on Wayland or `xclip` on X11. Install `wl-clipboard` or `xclip` with your distribution's package manager. Installation also requires Python 3.

Extract the Linux amd64 package and run `sh scripts/install-linux.sh`. Load `~/.local/share/copy-image-file/extension` as an unpacked extension in Chrome or Chromium. If you set `XDG_DATA_HOME`, use that directory instead of `~/.local/share`.

Native host manifests are registered for Google Chrome and Chromium under `XDG_CONFIG_HOME`, or `~/.config` by default. Other browsers and Flatpak or Snap installations are not supported. Desktop apps differ in whether they accept a file URI as an image or attachment. The clipboard utility may keep a background process running to serve the clipboard contents. Linux desktop clipboard integration still requires manual verification.

To uninstall on Linux, remove the extension in the browser. Remove `ink.pachi.copy_image_file.json` from the `google-chrome/NativeMessagingHosts` and `chromium/NativeMessagingHosts` directories under your configuration directory. Delete your `copy-image-file` installation directory after checking its contents. Downloads remain untouched.

## Privacy and permissions

The extension requires no account and collects no analytics or telemetry. It does not upload images. Chrome downloads the clicked image from its existing server. The helper receives a local image path and writes a file clipboard entry. It has no HTTP server.

The extension uses these permissions:

| Permission | Purpose |
| --- | --- |
| `contextMenus` | Add the image context menu. |
| `downloads` | Download the image and obtain its local filename. |
| `storage` | Save settings, pending work, and download records. |
| `alarms` | Run the daily expired-file cleanup when enabled. |
| `nativeMessaging` | Ask the installed helper to copy the file. |

The extension requests no broad website access. Download metadata and image files remain on your computer. Chrome's own download history and normal website requests still apply.

## Troubleshooting

- If copying fails, hover over the extension icon to read its status. Check that the helper is installed and that the extension ID matches the native host's allowed origin.
- If the image download fails, check Chrome's download page. Authentication, blocked downloads, temporary URLs, and site restrictions can prevent a download.
- The receiving app may paste a file as an image or an attachment. The extension cannot control how an app handles pasted files.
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

Packages appear under `dist/`. Build outputs, executables, secrets, and local editor files are excluded from Git. Use the Windows package's installer to load the built version. The installer registers the native host for your user account. Copying a file replaces the current clipboard contents.

Read [Architecture](docs/architecture.md) for the component boundaries. Contributions use English [Conventional Commits](https://www.conventionalcommits.org/), such as `fix(host): reject missing image files`.

## Automated builds and releases

GitHub Actions tests and builds Windows and Linux packages on each push and pull request. The CI run stores the ZIP files as workflow artifacts.

The Release workflow supports manual runs from the Actions tab. Manual runs build packages and a SHA256SUMS file without creating a release.

A tag such as `v0.3.0` starts a release build. It must match the version in both `extension/manifest.json` and `extension/manifest.firefox.json`. After tests and builds pass, the workflow signs the Firefox `.xpi` via AMO when credentials are configured, and creates a draft GitHub Release with the archives, `.xpi`, and SHA-256 checksums. Maintainers review the draft before publishing it. Existing releases are not overwritten.
