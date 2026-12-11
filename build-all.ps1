$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

Write-Host "[1/3] Installing Python backend dependencies..." -ForegroundColor Cyan
$ErrorActionPreference = "Continue"
$py = $null
foreach ($c in @("python", "python3")) {
    $cmd = Get-Command $c -ErrorAction SilentlyContinue
    if ($cmd) {
        & $cmd.Source -c "import sys" 2>$null
        if ($LASTEXITCODE -eq 0) { $py = $cmd.Source; break }
    }
}
if (-not $py) { Write-Host "No working Python found in PATH" -ForegroundColor Red; Read-Host "Press Enter to exit"; exit 1 }
Write-Host "Using Python: $py"
& $py -m pip install -r python_backend\requirements.txt
if ($LASTEXITCODE -ne 0) { Write-Host "pip install failed" -ForegroundColor Red; Read-Host "Press Enter to exit"; exit 1 }
$ErrorActionPreference = "Stop"

Write-Host "[2/3] Checking llvm-mingw libgcc stubs..." -ForegroundColor Cyan
$lib = "C:\Users\const\.local\llvm-mingw-20261202-ucrt-x86_64\x86_64-w64-mingw32\lib"
if (Test-Path "$lib\libunwind.a") {
    if (-not (Test-Path "$lib\libgcc_eh.a")) { Copy-Item "$lib\libunwind.a" "$lib\libgcc_eh.a" }
    if (-not (Test-Path "$lib\libgcc.a"))    { Copy-Item "$lib\libunwind.a" "$lib\libgcc.a" }
}

Write-Host "[3/3] Building installer (npm run tauri build)..." -ForegroundColor Cyan
$ErrorActionPreference = "Continue"
$log = Join-Path $PSScriptRoot "build.log"
cmd /c "npm run tauri build > `"$log`" 2>&1"
$buildCode = $LASTEXITCODE
Get-Content $log -Tail 15
if ($buildCode -ne 0) {
    Write-Host "Build failed. See build.log" -ForegroundColor Red
} else {
    Write-Host "Done. Installers:" -ForegroundColor Green
    Get-ChildItem "src-tauri\target\release\bundle\nsis\*.exe", "src-tauri\target\release\bundle\msi\*.msi" |
        Select-Object FullName, @{n="MB";e={[math]::Round($_.Length/1MB,1)}}, LastWriteTime | Format-Table -AutoSize
}
Read-Host "Press Enter to exit"
