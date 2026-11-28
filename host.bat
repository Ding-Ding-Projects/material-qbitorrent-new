@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Material qBittorrent host
rem One-click host for the Material qBittorrent web app (with FTP harvest).
rem   host.bat              menu
rem   host.bat --detached   start in the background, print the LAN URL, exit
rem   host.bat --logs       start, then follow live logs (keys: F follow, S service, Q quit)
rem   add --vpn             run behind NordVPN with kill switch (sign in from Settings > VPN)
rem   host.bat --stop       stop the containers (data is kept)
cd /d "%~dp0"

set MODE=
set COMPOSE=compose.yaml
for %%A in (%*) do (
  if /i "%%~A"=="--detached" set MODE=detached
  if /i "%%~A"=="--logs" set MODE=logs
  if /i "%%~A"=="--stop" set MODE=stop
  if /i "%%~A"=="--vpn" set COMPOSE=compose.vpn.yaml
)

where docker >nul 2>nul || (echo [x] Docker is not installed. Install Docker Desktop, then run this again. & exit /b 2)
docker info >nul 2>nul || (echo [x] Docker is installed but not running. Start Docker Desktop, then run this again. & exit /b 3)
docker compose version >nul 2>nul || (echo [x] Docker Compose v2 is missing. Update Docker Desktop. & exit /b 4)

if "%MODE%"=="" (
  echo.
  echo   Material qBittorrent
  echo   [1] Start in the background
  echo   [2] Start and watch live logs
  echo   [3] Start behind NordVPN, background
  echo   [4] Stop
  echo   [Q] Quit
  choice /c 1234Q /n /m "  Choose: "
  if errorlevel 5 exit /b 0
  if errorlevel 4 (set MODE=stop) else if errorlevel 3 (set MODE=detached& set COMPOSE=compose.vpn.yaml) else if errorlevel 2 (set MODE=logs) else set MODE=detached
)

if "%MODE%"=="stop" (
  docker compose -f %COMPOSE% stop
  echo Stopped. Your downloads and settings are kept.
  exit /b 0
)

rem Detect this computer's LAN IPv4 so FTP clients on the network can connect back.
for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "(Get-NetIPConfiguration ^| Where-Object { $_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq 'Up' } ^| Select-Object -First 1).IPv4Address.IPAddress"`) do set LANIP=%%I
if "%LANIP%"=="" set LANIP=127.0.0.1
set MQB_PUBLIC_HOST=%LANIP%
if not exist downloads mkdir downloads

echo [1/3] Pulling the published image...
docker compose -f %COMPOSE% pull || (echo [x] Pull failed. Check your internet connection. & exit /b 5)
echo [2/3] Starting...
docker compose -f %COMPOSE% up -d || (echo [x] Start failed. See: docker compose -f %COMPOSE% logs & exit /b 6)
echo [3/3] Waiting for the health check...
set /a TRIES=0
:wait
set /a TRIES+=1
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 http://127.0.0.1:8080/healthz; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul && goto healthy
if %TRIES% GEQ 40 (echo [x] Not healthy after 2 minutes. Showing the last logs: & docker compose -f %COMPOSE% logs --tail 40 & exit /b 7)
timeout /t 3 /nobreak >nul
goto wait

:healthy
echo.
echo   Material qBittorrent is running.
echo   Web UI:  http://%LANIP%:8080/
echo   FTP:     ftp://%LANIP%:2121/   (sign in with your owner account)
if /i "%COMPOSE%"=="compose.vpn.yaml" echo   VPN:     open Settings ^> VPN to sign in to NordVPN. The kill switch is on.
echo   First visit: create the owner account.
echo.
if "%MODE%"=="detached" exit /b 0

set SVC=material-qbittorrent
:logs
cls
echo Live logs for %SVC%   [F] follow  [S] switch service  [Q] back (keeps running)
docker compose -f %COMPOSE% logs --tail 30 %SVC%
choice /c FSQ /n /m "> "
if errorlevel 3 exit /b 0
if errorlevel 2 (
  if /i "%COMPOSE%"=="compose.vpn.yaml" (if "%SVC%"=="vpn" (set SVC=material-qbittorrent) else set SVC=vpn)
  goto logs
)
echo Following. Press Ctrl+C once to return here.
docker compose -f %COMPOSE% logs -f --tail 0 %SVC%
goto logs
