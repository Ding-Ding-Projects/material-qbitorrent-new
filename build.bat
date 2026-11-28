@echo off
setlocal
rem Build the Material qBittorrent desktop app.
rem   build.bat          install dependencies, test, build the unpacked app
rem   build.bat --run    build, then launch it
cd /d "%~dp0desktop"
where node >nul 2>nul || (echo [x] Node.js 22 or newer is required: https://nodejs.org/ & exit /b 2)
call npm ci --no-audit --no-fund || exit /b 3
call node scripts\vendor-fonts.mjs || exit /b 4
call npm test || exit /b 5
call npx electron-builder --dir --win || exit /b 6
echo Built: desktop\dist\win-unpacked\Material qBittorrent.exe
if /i "%~1"=="--run" start "" "dist\win-unpacked\Material qBittorrent.exe"
exit /b 0
