@echo off
setlocal
cd /d "%~dp0"

if not exist ".env" (
  copy ".env.example" ".env" >nul
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$secret=[Convert]::ToHexString((1..32 | ForEach-Object { Get-Random -Maximum 256 })); (Get-Content .env) -replace 'change-this-long-random-string', $secret | Set-Content .env"
  echo Created .env
)

echo Installing Node dependencies...
call npm.cmd install
if errorlevel 1 exit /b 1

echo Installing Python dependencies...
python -m pip install -r requirements.txt
if errorlevel 1 exit /b 1

echo.
echo Install complete.
echo Run start.bat to build and start the LAN presentation service.
endlocal
