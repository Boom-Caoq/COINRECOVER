$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Exe = Join-Path $RootDir "release-electron\win-unpacked\CoinRecover.exe"

if (-not (Test-Path $Exe)) {
    Write-Error "未找到 $Exe，请先运行 npm run build:electron。"
}

Write-Host "启动 CoinRecover 桌面端（Electron，内置 Python 后端）..." -ForegroundColor Cyan
Start-Process -FilePath $Exe -WorkingDirectory (Split-Path -Parent $Exe)
