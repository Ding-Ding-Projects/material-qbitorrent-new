@echo off
setlocal EnableExtensions
rem Build the Windows installer (Squirrel.Windows) and a portable .exe, then print the SHA-256 of each.
rem   build-installer.bat      build everything
rem   build-installer.bat /s   silent: no prompts and quiet output (also --silent or SILENT=1)
rem If Node.js 22 or newer is not installed, a pinned portable copy is downloaded into .tools and checked
rem against the SHASUMS256.txt that nodejs.org publishes. Nothing is installed system-wide.
rem The installers are not code-signed. Nothing here publishes, tags or pushes.
set "ROOT=%~dp0"
set "NODE_PIN=22.12.0"
for %%A in (%*) do (
  if /i "%%~A"=="/s" set "SILENT=1"
  if /i "%%~A"=="--silent" set "SILENT=1"
)
set "NPMQ="
if "%SILENT%"=="1" set "NPMQ=--loglevel=error"

call :say Checking Node.js
set "NEED_NODE=1"
where node >nul 2>nul && (
  for /f "usebackq" %%V in (`node -p "process.versions.node.split('.')[0]"`) do if %%V GEQ 22 set "NEED_NODE=0"
)
if "%NEED_NODE%"=="1" call :fetchnode || exit /b 2

cd /d "%ROOT%desktop"
call :say Installing dependencies
call npm ci --no-audit --no-fund %NPMQ% || exit /b 3
call :say Vendoring fonts
call node scripts\vendor-fonts.mjs || exit /b 4
call :say Running tests
call npm test || exit /b 5
call :say Building the installer and portable app
call npx electron-builder --win squirrel portable || exit /b 6
echo Installer folder: desktop\dist\squirrel-windows\
echo Portable:         desktop\dist\*.exe
call :say SHA-256 of each built installer
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%scripts\hash-files.ps1" "dist\squirrel-windows\*.exe" "dist\squirrel-windows\*.nupkg" "dist\squirrel-windows\RELEASES" "dist\*.exe" || exit /b 7
echo These installers are not code-signed.
exit /b 0

:say
if not "%SILENT%"=="1" echo == %*
exit /b 0

:fetchnode
call :say Node.js 22 or newer not found; fetching portable Node.js %NODE_PIN%
set "NODE_HOME="
for /f "usebackq delims=" %%D in (`powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%scripts\fetch-node.ps1" -Version %NODE_PIN% -Dest "%ROOT%.tools"`) do set "NODE_HOME=%%D"
if not exist "%NODE_HOME%\node.exe" (
  echo [x] Could not set up portable Node.js. See the message above.
  exit /b 2
)
set "PATH=%NODE_HOME%;%PATH%"
exit /b 0
