@echo off
REM run.bat — Start the C++ API server
setlocal
set "BASE=%~dp0"
set "BASE=%BASE:~0,-1%"
if not exist "%BASE%\data" mkdir "%BASE%\data"
if not exist "%BASE%\build\server.exe" (
    echo server.exe not found. Run build.bat first.
    pause & exit /b 1
)
echo ============================================================
echo   Smart Emergency Ambulance Management System
echo   C++ REST API Server starting on http://localhost:8080
echo   [ACADEMIC PROTOTYPE - Not a real emergency service]
echo ============================================================
"%BASE%\build\server.exe"
endlocal
