@echo off
setlocal
title Game Studio Lite - Workbench
cd /d "%~dp0" || exit /b 1
where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 24+ with npm 11+ first.
  goto failed
)
set "install="
if not exist "node_modules\@game-studio-lite\workbench\package.json" set "install=1"
if not exist "node_modules\@game-studio-lite\developer\package.json" set "install=1"
if not exist "node_modules\@game-studio-lite\tester\package.json" set "install=1"
if not exist "node_modules\@game-studio-lite\publisher\package.json" set "install=1"
if not exist "node_modules\fflate\package.json" set "install=1"
if not exist "node_modules\game-framework-lite\runtime\index.ts" set "install=1"
if defined install (
  echo Installing Game Studio Lite dependencies...
  call npm.cmd install --no-audit --no-fund || goto failed
)
call npm.cmd run workbench || goto failed
exit /b 0

:failed
pause
exit /b 1
