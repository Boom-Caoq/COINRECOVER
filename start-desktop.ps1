$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $RootDir

Write-Host "Starting CoinRecover Local Python Bridge (127.0.0.1:18420)..." -ForegroundColor Cyan
$BackendProc = Start-Process -FilePath "python" -ArgumentList "python_backend/main.py" -WorkingDirectory $RootDir -PassThru -WindowStyle Hidden

try {
    $Ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        try {
            $resp = Invoke-RestMethod -Uri "http://127.0.0.1:18420/api/health" -TimeoutSec 2
            if ($resp.ok) {
                $Ready = $true
                break
            }
        } catch {
            Start-Sleep -Milliseconds 400
        }
    }

    if (-not $Ready) {
        throw "Python bridge failed to start on 127.0.0.1:18420."
    }

    Write-Host "Python bridge is ready (PID: $($BackendProc.Id))." -ForegroundColor Green

    if (Get-Command "cargo" -ErrorAction SilentlyContinue) {
        Write-Host "Launching Tauri Desktop Window..." -ForegroundColor Cyan
        npm run tauri dev
    } else {
        Write-Warning "Rust/Cargo is not installed on this machine, so native Tauri compilation cannot run yet."
        Write-Host "Install Rust (https://rustup.rs/) + VS C++ Build Tools, then run: npm run tauri dev" -ForegroundColor Yellow
        Write-Host "Local Python bridge will stay running until you press Enter."
        Read-Host "Press Enter to stop Python bridge"
    }
} finally {
    if ($BackendProc -and -not $BackendProc.HasExited) {
        Stop-Process -Id $BackendProc.Id -Force
    }
}
