@echo off
REM Lance le backend BASKETVERSE (Spring Boot) avec une base H2 locale : aucune installation de base requise.
REM Avec PostgreSQL (docker compose up -d) : lancer-backend.cmd postgres
setlocal
where java >nul 2>nul || (echo [BASKETVERSE] Java introuvable : installez un JDK 21 puis relancez. & pause & exit /b 1)
netstat -ano | findstr /R /C:":8080 .*LISTENING" >nul && (echo [BASKETVERSE] Le backend tourne deja sur le port 8080 : utilisez-le, ou fermez sa fenetre avant de relancer. & pause & exit /b 0)
cd /d "%~dp0basketverse-backend" || exit /b 1
if /i "%~1"=="postgres" (set BV_PROFILES=dev) else (set BV_PROFILES=dev,h2)
echo [BASKETVERSE] Profils : %BV_PROFILES% - API sur http://localhost:8080/api/v1
call mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=%BV_PROFILES%"
pause
