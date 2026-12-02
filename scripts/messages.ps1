function Test-ChineseSetupLocale {
    param(
        [string]$UILanguage = (Get-UICulture).Name,
        [string]$Culture = (Get-Culture).Name,
        [int]$GeoId = -1
    )
    if ($UILanguage -match '^zh(?:-|$)' -or $Culture -match '^zh(?:-|$)') { return $true }
    try { if ([Globalization.RegionInfo]::new($Culture).TwoLetterISORegionName -in @('CN', 'TW', 'HK', 'MO', 'SG')) { return $true } } catch {}
    return $GeoId -in @(45, 237, 104, 151, 215)
}

function Get-SetupText {
    param([string]$English, [string]$Chinese)
    if ($script:ChineseSetup) { return "$Chinese`n$English" }
    return $English
}

$setupGeoId = -1
try { $setupGeoId = (Get-WinHomeLocation -ErrorAction Stop).GeoId } catch {}
$script:ChineseSetup = Test-ChineseSetupLocale -GeoId $setupGeoId

function Invoke-Setup {
    param([ValidateSet('install', 'uninstall')][string]$Operation)
    $code = 0
    try { & (Join-Path $env:COPY_IMAGE_FILE_SETUP "$Operation.ps1") }
    catch {
        Write-Host (Get-SetupText 'Setup failed.' '操作失败。')
        Write-Host $_.Exception.Message
        $code = 1
    }
    Read-Host (Get-SetupText 'Press Enter to close' '按回车关闭') | Out-Null
    exit $code
}