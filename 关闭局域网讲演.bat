@echo off
setlocal

echo Stopping LAN Presentation Sync on TCP 3000...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$conn=Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; if($conn){$conn | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }; 'Stopped.'} else {'No service is listening on TCP 3000.'}"

pause
endlocal
