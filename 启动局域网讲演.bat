@echo off
setlocal
cd /d "%~dp0"

if not exist "package.json" (
  echo This script must be placed in the project folder.
  pause
  exit /b 1
)

if not exist ".env" (
  copy ".env.example" ".env" >nul
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$secret=[Convert]::ToHexString((1..32 | ForEach-Object { Get-Random -Maximum 256 })); (Get-Content .env) -replace 'change-this-long-random-string', $secret | Set-Content .env"
)

if not exist "node_modules" (
  echo Installing Node dependencies...
  call npm.cmd install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

if not exist "dist\server\index.js" (
  echo Building application...
  call npm.cmd run build
  if errorlevel 1 (
    echo Build failed.
    pause
    exit /b 1
  )
)

echo.
echo LAN Presentation Sync is starting...
echo.
echo Local URL:
echo   http://127.0.0.1:3000
echo.
echo LAN URLs usually look like:
for /f "usebackq delims=" %%i in (`powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.PrefixOrigin -ne 'WellKnown' } | ForEach-Object { '  http://' + $_.IPAddress + ':3000' }"`) do echo %%i
echo.
echo If other devices cannot connect, run this as Administrator:
echo netsh advfirewall firewall add rule name="LAN Presentation Sync" dir=in action=allow protocol=TCP localport=3000
echo.
echo Keep this window open while presenting. Close it or press Ctrl+C to stop.
echo.

call npm.cmd run start
pause
endlocal
