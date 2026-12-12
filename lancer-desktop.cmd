@echo off
REM Lance l'application desktop BASKETVERSE (JavaFX + JCEF). Lancer d'abord le backend : lancer-backend.cmd
setlocal
where java >nul 2>nul || (echo [BASKETVERSE] Java introuvable : installez un JDK 21 puis relancez. & pause & exit /b 1)
echo [BASKETVERSE] 1/3 Installation des dependances web...
cd /d "%~dp0basketverse-web" || exit /b 1
call npm.cmd install --no-audit --no-fund || (echo [BASKETVERSE] Echec : fermez les autres fenetres "npm run dev" et suspendez OneDrive, puis relancez. & pause & exit /b 1)
echo [BASKETVERSE] 2/3 Build du frontend...
call npm.cmd run build || (pause & exit /b 1)
echo [BASKETVERSE] 3/3 Demarrage du conteneur desktop (premier lancement : telechargement de Maven et Chromium)...
cd /d "%~dp0basketverse-desktop" || exit /b 1
REM Sortie affichee ET copiee dans basketverse-desktop\desktop.log (diagnostic).
powershell -NoProfile -ExecutionPolicy Bypass -Command "cmd /c 'mvnw.cmd -Dbasketverse.devTools=true javafx:run 2>&1' | Tee-Object -FilePath desktop.log"
pause
