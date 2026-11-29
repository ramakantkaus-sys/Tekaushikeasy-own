@echo off
title Teckausigy - Self-Hosted Platform (PostgreSQL + Node + Groq + R2 + Firebase)
cd /d "%~dp0"
echo Starting dedicated PostgreSQL 18 cluster (port 5433)...
call "%~dp0database\start_db.bat" >nul 2>&1
timeout /t 2 /nobreak >nul
echo Starting Teckausigy Server on http://localhost:8080/app/ ...
start "" http://localhost:8080/app/
cd /d "%~dp0backend"
node src\server.js
pause
