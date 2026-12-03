@echo off
REM Lance l'interface web en developpement (http://localhost:5173) ; le backend doit tourner (lancer-backend.cmd).
setlocal
cd /d "%~dp0basketverse-web" || exit /b 1
if not exist node_modules\.bin\vite.cmd (call npm.cmd ci || (pause & exit /b 1))
call npm.cmd run dev
