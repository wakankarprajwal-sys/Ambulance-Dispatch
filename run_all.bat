@echo off
REM ============================================================
REM  run_all.bat — Start both C++ Backend and React Frontend
REM  Smart Emergency Ambulance Management System — Pune
REM ============================================================
setlocal

set "ROOT=%~dp0"
set "ROOT=%ROOT:~0,-1%"

echo ============================================================
echo   Smart Emergency Ambulance Management and Dispatch System
echo   Pune, Maharashtra, India [Academic Prototype]
echo ============================================================
echo.
echo [1/2] Launching C++ Backend on http://localhost:8080 ...
start "Pune Emergency C++ Backend" cmd /k "cd /d "%ROOT%\backend_cpp" && run.bat"

echo [2/2] Launching React Frontend on http://localhost:5173 ...
start "Pune Emergency React Frontend" cmd /k "cd /d "%ROOT%\frontend" && npm run dev"

echo.
echo ============================================================
echo  Both services launched in separate windows!
echo  - Backend API: http://localhost:8080/api/health
echo  - Frontend UI: http://localhost:5173
echo ============================================================
echo.
pause
