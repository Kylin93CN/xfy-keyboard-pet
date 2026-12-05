@echo off
setlocal EnableExtensions
cd /d "%~dp0" || exit /b 1
title Xiaofeiyu and Doubao - development

where node.exe >nul 2>&1
if errorlevel 1 goto :missing_node
where npm.cmd >nul 2>&1
if errorlevel 1 goto :missing_node
node.exe -e "const [major, minor] = process.versions.node.split('.').map(Number); process.exitCode = major < 22 || (major === 22 && minor < 12) ? 1 : 0" >nul 2>&1
if errorlevel 1 goto :missing_node

if not exist "assets\xiaofeiyu\idle.webm" goto :missing_assets
if not exist "assets\doubao\idle.webm" goto :missing_assets

where cargo.exe >nul 2>&1
if errorlevel 1 goto :missing_rust
where rustc.exe >nul 2>&1
if errorlevel 1 goto :missing_rust

call :load_msvc
if errorlevel 1 goto :failed

node.exe -e "const fs = require('node:fs'); if (!fs.existsSync('node_modules/.bin/tauri.cmd') || fs.statSync('node_modules/.package-lock.json').mtimeMs < fs.statSync('package-lock.json').mtimeMs) process.exitCode = 1" >nul 2>&1
if errorlevel 1 (
    echo Installing development dependencies...
    call npm.cmd ci --no-audit --no-fund
    if errorlevel 1 goto :failed
)

echo Building and starting the Tauri desktop pet...
call npm.cmd start
if errorlevel 1 goto :failed
exit /b 0

:load_msvc
where cl.exe >nul 2>&1
if not errorlevel 1 exit /b 0
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if not exist "%VSWHERE%" goto :missing_msvc
set "VCVARS="
for /f "usebackq delims=" %%I in (`"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "VCVARS=%%I\VC\Auxiliary\Build\vcvars64.bat"
if not defined VCVARS goto :missing_msvc
if not exist "%VCVARS%" goto :missing_msvc
call "%VCVARS%" >nul
if errorlevel 1 exit /b 1
where cl.exe >nul 2>&1
exit /b %errorlevel%

:missing_msvc
echo Visual Studio C++ build tools were not found. Install the Desktop development with C++ workload.
exit /b 1

:missing_node
echo Node.js 22.12 or newer with npm is required.
goto :failed

:missing_rust
echo Install Rust with rustup and select the stable MSVC toolchain.
goto :failed

:missing_assets
echo The character assets are missing. Check out the repository's assets directory.

:failed
echo The desktop pet could not start. See the message above.
pause
exit /b 1
