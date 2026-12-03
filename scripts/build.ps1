[CmdletBinding()]
param([string]$Version = 'dev')
$ErrorActionPreference = 'Stop'
if ($Version -notmatch '^[a-zA-Z0-9._-]+$') { throw 'Invalid version' }
$root = Split-Path $PSScriptRoot -Parent
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$sharedExtensionFiles = @('background.js', 'core.js', 'settings.js', 'options.html', 'options.js', 'options.css')
$oldOS = $env:GOOS; $oldArch = $env:GOARCH; $oldCGO = $env:CGO_ENABLED
try {
    $firefoxStage = Join-Path $dist "copy-image-file-$Version-firefox"
    if (Test-Path -LiteralPath $firefoxStage) { Remove-Item -LiteralPath $firefoxStage -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $firefoxStage | Out-Null
    Copy-Item -LiteralPath (Join-Path $root 'extension/manifest.firefox.json') -Destination (Join-Path $firefoxStage 'manifest.json') -Force
    foreach ($file in $sharedExtensionFiles) {
        Copy-Item -LiteralPath (Join-Path $root "extension/$file") -Destination $firefoxStage -Force
    }
    Copy-Item -LiteralPath (Join-Path $root 'extension/icons') -Destination $firefoxStage -Recurse -Force
    Compress-Archive -Path (Join-Path $firefoxStage '*') -DestinationPath "$firefoxStage.zip" -Force
    Write-Host "$firefoxStage.zip"

    foreach ($os in @('windows', 'linux')) {
        $stage = Join-Path $dist "copy-image-file-$Version-$os-amd64"
        if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
        New-Item -ItemType Directory -Force -Path $stage | Out-Null
        $env:GOOS = $os; $env:GOARCH = 'amd64'; $env:CGO_ENABLED = '0'
        $name = if ($os -eq 'windows') { 'copy-image-file.exe' } else { 'copy-image-file' }
        Push-Location (Join-Path $root 'host')
        try {
            $flags = if ($os -eq 'windows') { "-s -w -H=windowsgui -X main.buildVersion=$Version" } else { "-s -w -X main.buildVersion=$Version" }
            go build -trimpath -ldflags $flags -o (Join-Path $stage $name) .
            if ($LASTEXITCODE -ne 0) { throw 'Go build failed' }
        } finally { Pop-Location }
        $extensionStage = Join-Path $stage 'extension'
        New-Item -ItemType Directory -Force -Path $extensionStage | Out-Null
        Copy-Item -LiteralPath (Join-Path $root 'extension/manifest.json') -Destination $extensionStage -Force
        foreach ($file in $sharedExtensionFiles) {
            Copy-Item -LiteralPath (Join-Path $root "extension/$file") -Destination $extensionStage -Force
        }
        Copy-Item -LiteralPath (Join-Path $root 'extension/icons') -Destination $extensionStage -Recurse -Force
        $firefoxExtensionStage = Join-Path $stage 'extension-firefox'
        New-Item -ItemType Directory -Force -Path $firefoxExtensionStage | Out-Null
        Copy-Item -LiteralPath (Join-Path $root 'extension/manifest.firefox.json') -Destination (Join-Path $firefoxExtensionStage 'manifest.json') -Force
        foreach ($file in $sharedExtensionFiles) {
            Copy-Item -LiteralPath (Join-Path $root "extension/$file") -Destination $firefoxExtensionStage -Force
        }
        Copy-Item -LiteralPath (Join-Path $root 'extension/icons') -Destination $firefoxExtensionStage -Recurse -Force
        $scriptStage = Join-Path $stage 'scripts'
        New-Item -ItemType Directory -Force -Path $scriptStage | Out-Null
        foreach ($file in @('Install.cmd', 'install.ps1', 'Uninstall.cmd', 'uninstall.ps1', 'messages.ps1', 'install-linux.sh')) {
            Copy-Item -LiteralPath (Join-Path $root "scripts/$file") -Destination $scriptStage -Force
        }
        Copy-Item -LiteralPath (Join-Path $root 'docs') -Destination $stage -Recurse -Force
        foreach ($file in @('README.md','README.zh-CN.md','LICENSE')) { Copy-Item -LiteralPath (Join-Path $root $file) -Destination $stage -Force }
        Compress-Archive -Path (Join-Path $stage '*') -DestinationPath "$stage.zip" -Force
        Write-Host "$stage.zip"
    }
} finally { $env:GOOS = $oldOS; $env:GOARCH = $oldArch; $env:CGO_ENABLED = $oldCGO }
