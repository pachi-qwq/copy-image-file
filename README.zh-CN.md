# Copy Image File

[English](README.md) · [MIT 许可](LICENSE)

这个扩展将网页图片下载为文件，再交给 Go 本地工具写入系统剪贴板。用户可以切到支持文件粘贴的桌面应用粘贴。复制过程不解码、不缩放，也不重新编码图片。

目前通过开发者模式加载扩展，没有上架 Chrome 商店。接收应用决定粘贴后的显示方式和图片编码。桌面应用的实际粘贴效果尚未验证，分享文件时可能发生重新编码。

## Windows 安装

[Releases](https://github.com/pachi-qwq/copy-image-file/releases) 提供 Windows amd64 压缩包。源码包不包含可执行程序。自行构建的方法见后文。

1. 安装前需要完整解压 ZIP。
2. 双击 `scripts/Install.cmd` 后，安装程序把小工具和扩展复制到 `%LOCALAPPDATA%\CopyImageFile`，并为当前 Windows 用户注册小工具。无需管理员权限。
3. Chrome 的扩展管理页面为 `chrome://extensions`。
4. 加载扩展需要开启页面右上角的「开发者模式」。
5. 「加载已解压的扩展程序」对应的目录为 `%LOCALAPPDATA%\CopyImageFile\extension`。
6. 图片右键菜单中的「Copy image file」用于复制图片文件。
7. 扩展显示复制成功后，文件即可粘贴到接收应用。

可执行程序未签名。Windows 或安全软件可能显示提醒。运行前应核对源码和安装包来源。受单位策略管理的浏览器可能禁止加载未打包扩展或本地小工具。

## 下载目录和保留期限

扩展工具栏图标和 `chrome://extensions` 中的「扩展程序选项」都可以打开设置页。

- 「下载子目录」默认为 Chrome 下载目录下的 `Copy Image File`。支持 `Images/Shared` 这样的嵌套目录。不支持 `D:/Images` 这样的绝对路径。下载到其他磁盘需要先修改 Chrome 的下载位置。图片地址没有已知后缀时，仍由 Chrome 决定文件名和位置。
- 「保留天数」默认为 `0`，表示永久保留。设置 1 至 3650 天可启用自动清理。修改目录只影响后续下载。保留期限适用于此版本记录的全部下载，包括旧目录中的文件。

扩展后台启动时会检查过期文件，Chrome 运行期间约每天检查一次。删除前，扩展会核对自己保存的记录与浏览器下载记录、扩展 ID 和文件名。清理只处理下载完成且记录一致的文件。不删除旧版本下载的文件、无关文件或已移动文件。删除失败时稍后重试。清空浏览器下载历史可能使自动清理无法继续。

清理始终保留最近成功复制的文件和正在下载的文件。剪贴板引用磁盘上的文件，其他应用也可能保留旧文件的引用。以后仍需使用的文件适合设置为永久保留。清理不会重新编码图片，也不删除 Chrome 下载历史条目。设置页显示最近复制和清理的状态。

扩展下载右键所选图片地址对应的文件。X 页面中的图片可能经过缩放，扩展不会自动请求最高分辨率的原图。

## 更新和卸载

新版安装包解压并运行 `scripts/Install.cmd` 后，`chrome://extensions` 中的「重新加载」会启用新版扩展。扩展清单中的公开密钥用于保持扩展 ID 一致。

`%LOCALAPPDATA%\CopyImageFile\Uninstall.cmd` 用于卸载本地工具，Chrome 或 Firefox 中的扩展需要单独移除（`chrome://extensions` / `about:addons`）。之后可以删除剩余的 `%LOCALAPPDATA%\CopyImageFile` 文件夹。下载图片不会被删除。

## Firefox 支持

安装脚本（Windows 的 `scripts/Install.cmd`、Linux 的 `scripts/install-linux.sh`）会自动同时为 Chrome 和 Firefox 注册本地通信清单（Gecko ID：`copy-image-file@pachi.ink`）。

- **永久安装（推荐）**：从 [Releases](https://github.com/pachi-qwq/copy-image-file/releases) 下载已签名的 `copy-image-file-<version>-firefox.xpi`，直接拖进 Firefox（`about:addons`）即可永久使用。
- **临时测试**：在 Firefox 打开 `about:debugging#/runtime/this-firefox`，点「临时载入附加组件」，选择 `%LOCALAPPDATA%\CopyImageFile\extension-firefox\manifest.json`（Windows）或 `~/.local/share/copy-image-file/extension-firefox/manifest.json`（Linux）。临时加载会在重启 Firefox 后失效。

需要 Firefox 140 及以上版本。Firefox 桌面端实测尚待验证。

## Linux 支持

Linux 支持仍处于实验阶段。Wayland 下通过 `wl-copy` 写入 `text/uri-list`，X11 下通过 `xclip` 写入文件 URI。所需的 `wl-clipboard` 或 `xclip` 由发行版包管理器安装。安装脚本还需要 Python 3。

Linux amd64 安装包解压后，通过 `sh scripts/install-linux.sh` 安装。Chrome 或 Chromium 需要加载 `~/.local/share/copy-image-file/extension`。设置过 `XDG_DATA_HOME` 时，扩展位于该目录下的对应路径。

安装器为 Chrome 和 Chromium 注册本地通信清单，位置在 `XDG_CONFIG_HOME` 指定的目录，默认是 `~/.config`。暂不支持其他浏览器，以及通过 Flatpak 或 Snap 安装的浏览器。接收应用可能把文件 URI 当成图片，也可能当成附件。Linux 剪贴板工具可能需要后台进程持续提供剪贴板内容。Linux 桌面的实际粘贴效果尚未验证。

Linux 卸载包括移除浏览器扩展，以及删除配置目录内 `google-chrome/NativeMessagingHosts` 和 `chromium/NativeMessagingHosts` 下的 `ink.pachi.copy_image_file.json`。剩余的 `copy-image-file` 安装目录可以在核对内容后删除。下载图片不会被删除。

## 隐私和权限

扩展无需账户，不收集使用统计或遥测数据，也不上传图片。Chrome 从图片原有服务器下载图片。小工具只接收本地图片路径并写入文件剪贴板，不提供 HTTP 服务。

扩展需要以下权限。

| 权限 | 用途 |
| --- | --- |
| `contextMenus` | 添加图片右键菜单。 |
| `downloads` | 下载图片并获取本地文件名。 |
| `storage` | 保存设置、待处理任务和本扩展的下载记录。 |
| `alarms` | 启用清理后，约每天检查过期文件。 |
| `nativeMessaging` | 调用已安装的小工具复制文件。 |

扩展不申请访问全部网站的权限。下载记录和图片文件保留在本机。Chrome 自身的下载历史和正常网络请求仍然存在。

## 常见问题

- 鼠标悬停在扩展图标上时会显示复制状态。复制失败可能与本地工具未安装，或本地通信清单中的扩展 ID 不一致有关。
- Chrome 下载页面会显示下载失败的记录。登录状态、下载拦截、临时链接和网站限制都可能导致失败。
- 接收应用可能将文件粘贴为图片或附件。扩展不能控制应用如何处理粘贴的文件。
- 粘贴需要下载文件仍然存在。文件删除后，剪贴板中的记录会失效。

## 本地开发

需要 Go 1.23 或更新版本、Node.js 22 或更新版本。跨平台构建脚本需要 PowerShell 7。没有第三方 Go 和 Node 依赖。

```powershell
cd host
go test ./...
go vet ./...
cd ..
node --test extension/core.test.js
./scripts/build.ps1 -Version dev
```

安装包输出到 `dist/`。Git 不提交构建产物、可执行文件、密钥和编辑器本地配置。构建出的 Windows 安装包可以用于本机安装。安装会修改当前用户的本地通信注册信息。执行复制操作会替换当前剪贴板内容。

组件边界见[架构说明](docs/architecture.md)。提交信息使用英文 [Conventional Commits](https://www.conventionalcommits.org/)，例如 `fix(host): reject missing image files`。

## 自动构建与发布

GitHub Actions 在每次推送和拉取请求后运行测试，并构建 Windows 和 Linux 安装包。CI 运行页面提供 ZIP 文件下载。

Actions 页面的 Release 工作流支持手动运行。手动运行只生成安装包和 SHA256SUMS 校验文件，不创建 Release。

`v0.3.0` 这类版本标签会触发发布构建。标签版本必须与 `extension/manifest.json` 和 `extension/manifest.firefox.json` 中的版本一致。测试和构建通过后，工作流会在配置了 AMO 密钥时自动签出 Firefox 的 `.xpi`，并创建 GitHub Release 草稿，附带各平台压缩包、`.xpi` 和 SHA-256 校验文件。维护者检查草稿后发布。工作流不会覆盖已有 Release。
