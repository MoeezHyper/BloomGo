@echo off
title Smart Home Gardening and Decoration System - Web App
cd /d "%~dp0"
set PATH=%~dp0frontend\node_modules\.bin;%PATH%

echo ====================================================
echo    Smart Home Gardening ^& Decoration System (Web)
echo ====================================================
echo.
echo Builds the web app (about a minute), starts MongoDB and the API,
echo then opens http://localhost:4000. Press Ctrl+C to stop.
echo.

node scripts/dev.js --web

echo.
pause
