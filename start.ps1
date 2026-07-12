$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host '未检测到 Node.js，请先安装 Node.js LTS：https://nodejs.org/' -ForegroundColor Red
    Read-Host '按回车退出'
    exit 1
}

if (-not (Test-Path -LiteralPath '.\node_modules\playwright')) {
    Write-Host '首次运行，正在安装浏览器自动化组件...'
    npm install
}

node .\gmail-delete.js
Read-Host '程序已结束，按回车关闭窗口'
