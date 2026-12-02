[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$target = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'CopyImageFile'))
$manifest = Join-Path $target 'ink.pachi.copy_image_file.json'
$key = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\ink.pachi.copy_image_file'
if (Test-Path $key) {
    if ((Get-Item $key).GetValue('') -eq $manifest) { Remove-Item -LiteralPath $key }
}
# Remove only installed files. Retain unknown user files and downloaded images.
foreach ($name in @('copy-image-file.exe', 'ink.pachi.copy_image_file.json', 'uninstall.ps1', 'Uninstall.cmd')) {
    $path = Join-Path $target $name
    if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path }
}
Write-Host "Native host removed. Remove Copy Image File from chrome://extensions."
Write-Host "Extension files remain at $target\extension. Delete that folder after removing the extension. Downloaded images are untouched."
