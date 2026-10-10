@echo off
REM ============================================================
REM  build_all.bat — Build C++ Core, C++ Backend, and Frontend
REM  Smart Emergency Ambulance Management System — Pune
REM ============================================================
setlocal

set "ROOT=%~dp0"
set "ROOT=%ROOT:~0,-1%"

echo ============================================================
echo   Building Full Smart Emergency Ambulance Dispatch System
echo ============================================================
echo.

echo [1/3] Building & Testing C++ Core Engine...
call "%ROOT%\cpp_core\build.bat" all
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] C++ Core build failed.
    pause
    exit /b 1
)

echo.
echo [2/3] Building C++ REST API Server...
call "%ROOT%\backend_cpp\build.bat"
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] C++ Backend build failed.
    pause
    exit /b 1
)

echo.
echo [3/3] Building React Frontend (TypeScript + Vite)...
cd /d "%ROOT%\frontend"
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Frontend build failed.
    pause
    exit /b 1
)

echo.
echo ============================================================
echo   FULL PROJECT BUILD COMPLETED SUCCESSFULLY!
echo ============================================================
echo.
pause
