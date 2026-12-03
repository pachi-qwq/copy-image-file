[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'messages.ps1')
$source = Split-Path $PSScriptRoot -Parent
$target = Join-Path $env:LOCALAPPDATA 'CopyImageFile'
$binary = Join-Path $source 'copy-image-file.exe'
if (-not (Test-Path -LiteralPath $binary -PathType Leaf)) { throw (Get-SetupText 'Missing copy-image-file.exe. Use a release package or run scripts/build.ps1 first.' '缺少 copy-image-file.exe。发行版安装包包含该文件，也可以通过 scripts/build.ps1 构建。') }
$manifest = Get-Content -LiteralPath (Join-Path $source 'extension/manifest.json') -Raw | ConvertFrom-Json
$sha = [Security.Cryptography.SHA256]::Create()
try { $digest = $sha.ComputeHash([Convert]::FromBase64String($manifest.key)) } finally { $sha.Dispose() }
$id = -join (($digest[0..15] | ForEach-Object { [char](97 + ($_ -shr 4)); [char](97 + ($_ -band 15)) }))
$firefoxSource = Join-Path $source 'extension-firefox'
$firefoxManifestPath = if (Test-Path -LiteralPath (Join-Path $firefoxSource 'manifest.json') -PathType Leaf) {
    Join-Path $firefoxSource 'manifest.json'
} else {
    Join-Path $source 'extension/manifest.firefox.json'
}
$geckoId = 'copy-image-file@pachi.ink'
if (Test-Path -LiteralPath $firefoxManifestPath -PathType Leaf) {
    $firefoxManifest = Get-Content -LiteralPath $firefoxManifestPath -Raw | ConvertFrom-Json
    if ($firefoxManifest.browser_specific_settings.gecko.id) { $geckoId = $firefoxManifest.browser_specific_settings.gecko.id }
}
New-Item -ItemType Directory -Force -Path $target | Out-Null
Copy-Item -LiteralPath $binary -Destination (Join-Path $target 'copy-image-file.exe') -Force
Copy-Item -LiteralPath (Join-Path $source 'extension') -Destination $target -Recurse -Force
if (Test-Path -LiteralPath $firefoxSource -PathType Container) {
    Copy-Item -LiteralPath $firefoxSource -Destination $target -Recurse -Force
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'uninstall.ps1') -Destination $target -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'messages.ps1') -Destination $target -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Uninstall.cmd') -Destination $target -Force
$hostManifest = Join-Path $target 'ink.pachi.copy_image_file.json'
$json = @{ name = 'ink.pachi.copy_image_file'; description = 'Copy image files to the clipboard'; path = (Join-Path $target 'copy-image-file.exe'); type = 'stdio'; allowed_origins = @("chrome-extension://$id/") } | ConvertTo-Json
[IO.File]::WriteAllText($hostManifest, $json, [Text.UTF8Encoding]::new($false))
$key = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\ink.pachi.copy_image_file'
New-Item -Path $key -Force | Out-Null
Set-Item -Path $key -Value $hostManifest
$firefoxHostManifest = Join-Path $target 'ink.pachi.copy_image_file.firefox.json'
$firefoxJson = @{ name = 'ink.pachi.copy_image_file'; description = 'Copy image files to the clipboard'; path = (Join-Path $target 'copy-image-file.exe'); type = 'stdio'; allowed_extensions = @($geckoId) } | ConvertTo-Json
[IO.File]::WriteAllText($firefoxHostManifest, $firefoxJson, [Text.UTF8Encoding]::new($false))
$firefoxKey = 'HKCU:\Software\Mozilla\NativeMessagingHosts\ink.pachi.copy_image_file'
New-Item -Path $firefoxKey -Force | Out-Null
Set-Item -Path $firefoxKey -Value $firefoxHostManifest
Write-Host (Get-SetupText "Installed for this Windows user. Chrome Extension ID: $id | Firefox ID: $geckoId" "已为当前 Windows 用户安装。Chrome 扩展 ID：$id | Firefox ID：$geckoId")
Write-Host (Get-SetupText "Chrome: Open chrome://extensions, enable Developer mode, choose Load unpacked, and select:" "Chrome：打开 chrome://extensions，开启开发者模式，点击「加载已解压的扩展程序」并选择以下目录：")
Write-Host (Join-Path $target 'extension')
if (Test-Path -LiteralPath (Join-Path $target 'extension-firefox') -PathType Container) {
    Write-Host (Get-SetupText "Firefox: Install the signed .xpi, or load temporarily in about:debugging using:" "Firefox：安装已签名的 .xpi，或在 about:debugging 中临时加载以下文件：")
    Write-Host (Join-Path $target 'extension-firefox\manifest.json')
}
try { Start-Process 'chrome.exe' -ArgumentList 'chrome://extensions' } catch { Write-Host (Get-SetupText 'Open chrome://extensions manually in Chrome.' 'Chrome 扩展管理页为 chrome://extensions，需要手动打开。') }
