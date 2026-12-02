param([Parameter(Mandatory=$true)][string]$HostBinary)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$previous = [System.Windows.Forms.Clipboard]::GetDataObject()
$saved = New-Object System.Windows.Forms.DataObject
if ($null -ne $previous) {
    foreach ($format in $previous.GetFormats($false)) {
        $saved.SetData($format, $false, $previous.GetData($format, $false))
    }
}
$fixture = Join-Path $env:TEMP ('copy-image-file-' + [guid]::NewGuid().ToString() + '.jpg')
function Get-ImageHash([string]$Path) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try { return [Convert]::ToBase64String($sha.ComputeHash([System.IO.File]::ReadAllBytes($Path))) }
    finally { $sha.Dispose() }
}
try {
    $bitmap = New-Object System.Drawing.Bitmap 2,2
    try { $bitmap.Save($fixture, [System.Drawing.Imaging.ImageFormat]::Jpeg) }
    finally { $bitmap.Dispose() }
    $before = Get-ImageHash $fixture
    $process = Start-Process -FilePath (Resolve-Path -LiteralPath $HostBinary).Path -ArgumentList @('--copy', ('"' + $fixture + '"')) -Wait -PassThru -WindowStyle Hidden
    if ($process.ExitCode -ne 0) { throw 'Native host failed' }
    $files = [System.Windows.Forms.Clipboard]::GetFileDropList()
    if ($files.Count -ne 1 -or $files[0] -cne $fixture) { throw 'CF_HDROP does not match fixture' }
    if ([System.Windows.Forms.Clipboard]::ContainsImage()) { throw 'Unexpected bitmap on clipboard' }
    if ((Get-ImageHash $fixture) -ne $before) { throw 'Source bytes changed' }
    Write-Output 'PASS real CF_HDROP contains exact JPEG path; no bitmap; SHA256 unchanged'
} finally {
    [System.Windows.Forms.Clipboard]::SetDataObject($saved, $true)
    if (Test-Path -LiteralPath $fixture) { Remove-Item -LiteralPath $fixture }
}
