# Copy Image File

[English](README.md) · [MIT 许可](LICENSE)

在网页上复制图片文件，再切到 QQ 或其他桌面应用粘贴。Chrome 扩展负责下载图片，Go 小工具负责把文件路径放进系统剪贴板。整个过程不解码、不缩图、不重新编码图片。

目前通过开发者模式加载扩展，没有上架 Chrome 商店。QQ 可以自行决定粘贴后的展示和编码方式。QQ 端到端收发尚未验证。保留下载文件的原始字节，并不保证 QQ 最终发送的消息体积。

## Windows 安装

从 [Releases](https://github.com/pachi-qwq/copy-image-file/releases) 下载可用的 Windows amd64 压缩包。源码包不包含可执行程序。自行构建的方法见后文。

1. 完整解压 ZIP。
2. 双击 `scripts/Install.cmd`。安装器把小工具和扩展复制到 `%LOCALAPPDATA%\CopyImageFile`，并为当前 Windows 用户注册小工具。无需管理员权限。
3. 在 Chrome 打开 `chrome://extensions`。
4. 打开右上角的「开发者模式」。
5. 点击「加载已解压的扩展程序」，选择 `%LOCALAPPDATA%\CopyImageFile\extension`。
6. 在图片上右键，选择「Copy image file」。
7. 等扩展显示成功，再切到 QQ 粘贴。

可执行程序未签名。Windows 或安全软件可能显示提醒。运行前应核对源码和安装包来源。受单位策略管理的浏览器可能禁止加载未打包扩展或本地小工具。

## 下载目录和保留期限

点击扩展工具栏图标，或在 `chrome://extensions` 的扩展卡片中打开「扩展程序选项」。

- 「下载子目录」默认为 Chrome 下载目录下的 `Copy Image File`。支持 `Images/QQ` 这样的嵌套目录。不支持 `D:/Images` 这样的绝对路径。需要换盘时，请修改 Chrome 的下载位置。图片地址没有已知后缀时，仍由 Chrome 决定文件名和位置。
- 「保留天数」默认为 `0`，表示永久保留。设置 1 至 3650 天可启用自动清理。修改目录只影响后续下载。保留期限适用于此版本记录的全部下载，包括旧目录中的文件。

扩展后台启动和 Chrome 运行期间约每天清理一次。只删除扩展自己记录的、下载已完成且浏览器下载身份、扩展 ID 和文件名仍一致的文件。不删除旧版本下载的文件、无关文件或已移动文件。删除失败时稍后重试。清空浏览器下载历史可能使自动清理无法继续。

始终保留最近成功复制的文件和当前下载。剪贴板引用磁盘上的文件，其他应用也可能保留旧文件的引用。需要以后继续使用时，请选择永久保留。清理不会重新编码图片，也不删除 Chrome 下载历史条目。设置页显示最近复制和清理的状态。

下载内容来自你右键点击的图片地址。X 页面可能使用网站选择的图片尺寸。本扩展不保证取得网站最高分辨率的原图。

## 更新和卸载

更新时，解压新版安装包，再运行 `scripts/Install.cmd`。然后到 `chrome://extensions` 点击扩展卡片上的「重新加载」。扩展清单中的公开密钥用于保持扩展 ID 一致。

卸载时，用 PowerShell 运行 `%LOCALAPPDATA%\CopyImageFile\Uninstall.cmd`，再从 Chrome 移除扩展。之后可以删除剩余的 `%LOCALAPPDATA%\CopyImageFile` 文件夹。下载图片不会被删除。

## Linux 支持

Linux 支持仍处于实验阶段。Wayland 下通过 `wl-copy` 写入 `text/uri-list`，X11 下通过 `xclip` 写入文件 URI。请用发行版包管理器安装 `wl-clipboard` 或 `xclip`。安装脚本还需要 Python 3。

解压 Linux amd64 安装包，执行 `sh scripts/install-linux.sh`。随后在 Chrome 或 Chromium 中加载 `~/.local/share/copy-image-file/extension`。设置过 `XDG_DATA_HOME` 时，使用该目录下的对应路径。

安装器为 Chrome 和 Chromium 注册本地通信清单，位置在 `XDG_CONFIG_HOME` 指定的目录，默认是 `~/.config`。其他浏览器及 Flatpak、Snap 隔离环境暂未覆盖。接收应用可能把文件 URI 当成图片，也可能当成附件。Linux 剪贴板工具可能保留后台进程来持有选择区。真实 Linux 桌面和 QQ 的配合仍需手动验证。

卸载时，先从浏览器移除扩展，再删除配置目录内 `google-chrome/NativeMessagingHosts` 和 `chromium/NativeMessagingHosts` 下的 `ink.pachi.copy_image_file.json`。检查安装目录内容后，删除 `copy-image-file` 安装目录。下载图片不会被删除。

## 隐私和权限

项目没有分析统计、账户、遥测或上传服务。Chrome 从图片原有服务器下载图片。小工具只接收本地图片路径并写入文件剪贴板，不提供 HTTP 服务。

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

- 复制失败时，把鼠标放到扩展图标上查看状态。检查小工具是否安装，以及本地通信清单允许的扩展 ID 是否一致。
- 下载失败时，查看 Chrome 下载页面。登录状态、下载拦截、临时链接和网站限制都可能导致失败。
- QQ 粘贴为附件时，说明接收应用选择了附件模式。本项目不能强制它使用图片消息模式。
- 之前能粘贴、后来失败时，先确认下载文件仍然存在。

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

安装包输出到 `dist/`。Git 不提交构建产物、可执行文件、密钥和编辑器本地配置。使用构建出的 Windows 安装包完成安装。安装会修改当前用户的本地通信注册信息。执行复制操作会替换当前剪贴板内容。

组件边界见[架构说明](docs/architecture.md)。提交信息使用英文 [Conventional Commits](https://www.conventionalcommits.org/)，例如 `fix(host): reject missing image files`。
