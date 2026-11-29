@echo off
"C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe" -D "%~dp0pgdata" stop -m fast
