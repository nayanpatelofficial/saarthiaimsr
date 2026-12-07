@echo off
cd /d "%~dp0"
title SAARTHI Local Dashboard
echo Starting SAARTHI local dashboard...
start "" /b node server.mjs
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:4173"
echo Keep this window open while using SAARTHI.
echo.
echo Server stopped. Press any key to close this window.
pause >nul
