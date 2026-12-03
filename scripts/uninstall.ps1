[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'messages.ps1')
$target = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'CopyImageFile'))
$manifest = Join-Path $target 'ink.pachi.copy_image_file.json'
$key = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\ink.pachi.copy_image_file'
if (Test-Path $key) {
    if ((Get-Item $key).GetValue('') -eq $manifest) { Remove-Item -LiteralPath $key }
}
$firefoxManifest = Join-Path $target 'ink.pachi.copy_image_file.firefox.json'
$firefoxKey = 'HKCU:\Software\Mozilla\NativeMessagingHosts\ink.pachi.copy_image_file'
if (Test-Path $firefoxKey) {
    if ((Get-Item $firefoxKey).GetValue('') -eq $firefoxManifest) { Remove-Item -LiteralPath $firefoxKey }
}
# Remove only installed files. Retain unknown user files and downloaded images.
foreach ($name in @('copy-image-file.exe', 'ink.pachi.copy_image_file.json', 'ink.pachi.copy_image_file.firefox.json', 'uninstall.ps1', 'Uninstall.cmd', 'messages.ps1')) {
    $path = Join-Path $target $name
    if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path }
}
Write-Host (Get-SetupText "Native host removed for Chrome and Firefox. Remove Copy Image File from chrome://extensions or about:addons." "已为 Chrome 和 Firefox 卸载本地工具。浏览器扩展需要在 chrome://extensions 或 about:addons 中单独移除。")
Write-Host (Get-SetupText "Extension files remain under $target (extension / extension-firefox). Delete those folders after removing the extension. Downloaded images are untouched." "扩展文件保留在 $target（extension / extension-firefox），移除浏览器扩展后可以删除这些目录。下载的图片保持不变。")
