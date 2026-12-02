$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'messages.ps1')
foreach ($case in @(
    @('zh-CN', 'en-US', 244, $true),
    @('zh-TW', 'en-US', 244, $true),
    @('en-US', 'zh-HK', 244, $true),
    @('en-US', 'en-SG', 244, $true),
    @('en-US', 'en-US', 45, $true),
    @('en-US', 'en-US', 237, $true),
    @('en-US', 'en-US', 104, $true),
    @('en-US', 'en-US', 151, $true),
    @('en-US', 'en-US', 215, $true),
    @('en-US', 'en-US', 244, $false),
    @('ja-JP', 'ja-JP', 122, $false),
    @('en-US', '', -1, $false)
)) {
    $actual = Test-ChineseSetupLocale -UILanguage $case[0] -Culture $case[1] -GeoId $case[2]
    if ($actual -ne $case[3]) { throw "Incorrect language selection for $case" }
}
$script:ChineseSetup = $true
if ((Get-SetupText 'English' '中文') -cne "中文`nEnglish") { throw 'Missing bilingual output' }
$script:ChineseSetup = $false
if ((Get-SetupText 'English' '中文') -cne 'English') { throw 'Unexpected Chinese output' }
foreach ($name in @('install.ps1', 'uninstall.ps1', 'messages.ps1')) {
    $path = Join-Path $PSScriptRoot $name
    $tokens = $null
    $errors = $null
    [void][Management.Automation.Language.Parser]::ParseFile($path, [ref]$tokens, [ref]$errors)
    if ($errors) { throw ($errors | Out-String) }
    $bytes = [IO.File]::ReadAllBytes($path)
    if ($bytes[0] -ne 239 -or $bytes[1] -ne 187 -or $bytes[2] -ne 191) { throw "Missing UTF-8 BOM in $name" }
}
Write-Output 'PASS locale selection, bilingual output, English-only output, and Windows PowerShell parsing'
