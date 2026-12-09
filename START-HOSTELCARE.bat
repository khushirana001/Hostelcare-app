@echo off
cd /d "%~dp0backend"
if not exist node_modules call npm install
start "" http://localhost:4000/pages/login.html
call npm start
pause
