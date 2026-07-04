@echo off
setlocal
cd /d "%~dp0"

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Created .env. Edit it if you need a custom port or data directory.
)

echo Building application...
call npm.cmd run build
if errorlevel 1 (
  echo Build failed.
  pause
  exit /b 1
)

echo.
echo Starting service on http://127.0.0.1:3000
echo If LAN clients cannot connect, run this command as Administrator:
echo netsh advfirewall firewall add rule name="LAN Presentation Sync" dir=in action=allow protocol=TCP localport=3000
echo.
call npm.cmd run start
pause
endlocal
