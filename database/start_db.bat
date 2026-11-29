@echo off
"C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe" -D "%~dp0pgdata" -l "%~dp0postgres.log" -o "-p 5433" start
