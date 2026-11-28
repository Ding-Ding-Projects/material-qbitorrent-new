@echo off
setlocal
rem Build the Windows installer (Squirrel.Windows) and a portable .exe.
cd /d "%~dp0desktop"
where node >nul 2>nul || (echo [x] Node.js 22 or newer is required: https://nodejs.org/ & exit /b 2)
call npm ci --no-audit --no-fund || exit /b 3
call node scripts\vendor-fonts.mjs || exit /b 4
call npm test || exit /b 5
call npx electron-builder --win squirrel portable || exit /b 6
echo Installer: desktop\dist\squirrel-windows\
echo Portable:  desktop\dist\*.exe
exit /b 0
