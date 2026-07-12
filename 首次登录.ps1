$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$chromeCandidates = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
$chrome = $chromeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

if (-not $chrome) {
    Write-Host '未找到 Google Chrome，请先安装 Chrome。' -ForegroundColor Red
    Read-Host '按回车退出'
    exit 1
}

$profile = Join-Path $PSScriptRoot 'chrome-profile'
Write-Host '即将打开普通 Chrome。请登录 Gmail，确认能看到邮箱后，关闭整个 Chrome 窗口。'
Start-Process -FilePath $chrome -ArgumentList @("--user-data-dir=$profile", 'https://mail.google.com/') -Wait
Write-Host '登录窗口已关闭。现在可以运行 start.ps1。' -ForegroundColor Green
Read-Host '按回车退出'
