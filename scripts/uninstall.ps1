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
# Remove only installed files. Retain unknown user files and downloaded images.
foreach ($name in @('copy-image-file.exe', 'ink.pachi.copy_image_file.json', 'uninstall.ps1', 'Uninstall.cmd', 'messages.ps1')) {
    $path = Join-Path $target $name
    if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path }
}
Write-Host (Get-SetupText "Native host removed. Remove Copy Image File from chrome://extensions." "本地工具已卸载。浏览器扩展需要在 chrome://extensions 中单独移除。")
Write-Host (Get-SetupText "Extension files remain at $target\extension. Delete that folder after removing the extension. Downloaded images are untouched." "扩展文件保留在 $target\extension，移除浏览器扩展后可以删除该目录。下载的图片保持不变。")
