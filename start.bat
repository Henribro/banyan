@echo off
rem Windows: double-click this file to start Banyan.
rem Windows : double-cliquez sur ce fichier pour lancer Banyan.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Banyan needs Node.js. Install it from https://nodejs.org, then try again.
  echo Banyan a besoin de Node.js. Installez-le depuis https://nodejs.org puis relancez.
  pause
  exit /b 1
)
node server\index.mjs
pause
