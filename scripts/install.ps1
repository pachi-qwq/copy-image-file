[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$source = Split-Path $PSScriptRoot -Parent
$target = Join-Path $env:LOCALAPPDATA 'CopyImageFile'
$binary = Join-Path $source 'copy-image-file.exe'
if (-not (Test-Path -LiteralPath $binary -PathType Leaf)) { throw 'Missing copy-image-file.exe. Use a release package or run scripts/build.ps1 first.' }
$manifest = Get-Content -LiteralPath (Join-Path $source 'extension/manifest.json') -Raw | ConvertFrom-Json
$sha = [Security.Cryptography.SHA256]::Create()
try { $digest = $sha.ComputeHash([Convert]::FromBase64String($manifest.key)) } finally { $sha.Dispose() }
$id = -join (($digest[0..15] | ForEach-Object { [char](97 + ($_ -shr 4)); [char](97 + ($_ -band 15)) }))
New-Item -ItemType Directory -Force -Path $target | Out-Null
Copy-Item -LiteralPath $binary -Destination (Join-Path $target 'copy-image-file.exe') -Force
Copy-Item -LiteralPath (Join-Path $source 'extension') -Destination $target -Recurse -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'uninstall.ps1') -Destination $target -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Uninstall.cmd') -Destination $target -Force
$hostManifest = Join-Path $target 'ink.pachi.copy_image_file.json'
$json = @{ name = 'ink.pachi.copy_image_file'; description = 'Copy image files to the clipboard'; path = (Join-Path $target 'copy-image-file.exe'); type = 'stdio'; allowed_origins = @("chrome-extension://$id/") } | ConvertTo-Json
[IO.File]::WriteAllText($hostManifest, $json, [Text.UTF8Encoding]::new($false))
$key = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\ink.pachi.copy_image_file'
New-Item -Path $key -Force | Out-Null
Set-Item -Path $key -Value $hostManifest
Write-Host "Installed for this Windows user. Extension ID: $id"
Write-Host "Open chrome://extensions, enable Developer mode, choose Load unpacked, and select:"
Write-Host (Join-Path $target 'extension')
try { Start-Process 'chrome.exe' -ArgumentList 'chrome://extensions' } catch { Write-Host 'Open chrome://extensions manually in Chrome.' }
