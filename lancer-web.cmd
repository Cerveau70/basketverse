@echo off
REM Lance l'interface web en developpement (http://localhost:5173) ; le backend doit tourner (lancer-backend.cmd).
setlocal
cd /d "%~dp0basketverse-web" || exit /b 1
echo [BASKETVERSE] Synchronisation des dependances web...
call npm.cmd install --no-audit --no-fund || (echo [BASKETVERSE] Echec : fermez les autres fenetres "npm run dev" et suspendez OneDrive, puis relancez. & pause & exit /b 1)
call npm.cmd run dev
