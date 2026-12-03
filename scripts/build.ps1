[CmdletBinding()]
param([string]$Version = 'dev')
$ErrorActionPreference = 'Stop'
if ($Version -notmatch '^[a-zA-Z0-9._-]+$') { throw 'Invalid version' }
$root = Split-Path $PSScriptRoot -Parent
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$oldOS = $env:GOOS; $oldArch = $env:GOARCH; $oldCGO = $env:CGO_ENABLED
try {
    foreach ($os in @('windows', 'linux')) {
        $stage = Join-Path $dist "copy-image-file-$Version-$os-amd64"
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
        foreach ($file in @('manifest.json', 'background.js', 'core.js', 'settings.js', 'options.html', 'options.js', 'options.css')) {
            Copy-Item -LiteralPath (Join-Path $root "extension/$file") -Destination $extensionStage -Force
        }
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
