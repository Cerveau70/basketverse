@echo off
REM Lance le prototype desktop BASKETVERSE (JavaFX + JCEF) - jalon J0
setlocal
where java >nul 2>nul || (echo [BASKETVERSE] Java introuvable : installez un JDK 21 puis relancez. & pause & exit /b 1)
echo [BASKETVERSE] 1/3 Installation des dependances web...
cd /d "%~dp0basketverse-web" || exit /b 1
if exist node_modules\ (echo [BASKETVERSE] Dependances deja installees.) else (call npm.cmd ci || (pause & exit /b 1))
echo [BASKETVERSE] 2/3 Build du frontend...
call npm.cmd run build || (pause & exit /b 1)
echo [BASKETVERSE] 3/3 Demarrage du conteneur desktop (premier lancement : telechargement de Maven et Chromium)...
cd /d "%~dp0basketverse-desktop" || exit /b 1
call mvnw.cmd "-Dbasketverse.devTools=true" javafx:run
pause
