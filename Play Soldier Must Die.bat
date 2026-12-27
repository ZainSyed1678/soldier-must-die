@echo off
title Soldier Must Die
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   This game needs Node.js, which is free.
  echo   Install it from https://nodejs.org and then open this file again.
  echo.
  pause
  exit /b 1
)
if not exist "node_modules\three\build\three.module.js" (
  echo   First run: fetching three small libraries...
  call npm install --omit=dev --no-fund --no-audit
  if errorlevel 1 (
    echo.
    echo   That did not work. Check your internet connection and try again.
    pause
    exit /b 1
  )
)
node server.js --open
if errorlevel 1 pause
