$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $RootDir

$Exe = Join-Path $RootDir "src-tauri\target\release\coinrecover.exe"
if (-not (Test-Path $Exe)) {
    Write-Error "未找到 $Exe，请先运行打包（npm run tauri build）。"
}

Write-Host "启动 CoinRecover 桌面端（含 Python 后端）..." -ForegroundColor Cyan
Start-Process -FilePath $Exe -WorkingDirectory $RootDir
