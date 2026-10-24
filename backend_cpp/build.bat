@echo off
REM ============================================================
REM  build.bat — Build the C++ REST API Backend
REM  Smart Emergency Ambulance Management System — Pune
REM  Run from: backend_cpp\ directory
REM ============================================================
setlocal

set "BASE=%~dp0"
set "BASE=%BASE:~0,-1%"
set "CORE=%BASE%\..\cpp_core"
set "OUT=%BASE%\build"

if not exist "%OUT%" mkdir "%OUT%"

REM ── Compiler flags ──────────────────────────────────────────
set FLAGS=-std=c++14 -O2 -Wall
set DEFINES=-DWIN32_LEAN_AND_MEAN -D_WIN32_WINNT=0x0601

REM ── Include paths ────────────────────────────────────────────
set INC=-I"%BASE%\vendor" -I"%BASE%\include" -I"%CORE%\include"

REM ── Source files (cpp_core engine) ──────────────────────────
set CORE_SRCS=^
 "%CORE%\src\Person.cpp" ^
 "%CORE%\src\Patient.cpp" ^
 "%CORE%\src\Driver.cpp" ^
 "%CORE%\src\Ambulance.cpp" ^
 "%CORE%\src\Hospital.cpp" ^
 "%CORE%\src\Graph.cpp" ^
 "%CORE%\src\EmergencyRequest.cpp" ^
 "%CORE%\src\Trip.cpp" ^
 "%CORE%\src\Route.cpp" ^
 "%CORE%\src\EmergencyManagementSystem.cpp"

REM ── Backend source files ─────────────────────────────────────
set BACKEND_SRCS=^
 "%BASE%\src\HttpServer.cpp" ^
 "%BASE%\src\Database.cpp" ^
 "%BASE%\src\AuthService.cpp" ^
 "%BASE%\src\Seeder.cpp" ^
 "%BASE%\src\SmsService.cpp"

REM ── SQLite3 (compiled as C, not C++) ─────────────────────────
set SQLITE_OBJ="%OUT%\sqlite3.o"

REM ── Linker flags (WinSock2 + Windows Crypto + WinINet for SMS) ────
set LIBS=-lws2_32 -lcrypt32 -ladvapi32 -lwininet

if "%1"=="clean" goto clean

REM ── Step 1: Compile SQLite3 as C ─────────────────────────────
echo [1/3] Compiling SQLite3...
gcc -O2 -c "%BASE%\vendor\sqlite3.c" -o %SQLITE_OBJ% 2>&1
if %ERRORLEVEL% NEQ 0 ( echo FAILED: SQLite3 compilation & goto end )
echo       Done.

REM ── Step 2: Compile C++ backend server ───────────────────────
echo [2/3] Compiling C++ backend server...
g++ %FLAGS% %DEFINES% %INC% -o "%OUT%\server.exe" ^
 "%BASE%\src\main.cpp" ^
 %BACKEND_SRCS% ^
 %CORE_SRCS% ^
 %SQLITE_OBJ% ^
 %LIBS% 2>&1
if %ERRORLEVEL% NEQ 0 ( echo FAILED: Server compilation & goto end )
echo       Done.

REM ── Step 3: Verify ───────────────────────────────────────────
echo [3/3] Verifying build...
if exist "%OUT%\server.exe" (
    echo.
    echo ============================================================
    echo  BUILD SUCCESSFUL
    echo  Output: build\server.exe
    echo  Run:    build.bat run
    echo  or:     run.bat
    echo ============================================================
) else (
    echo FAILED: server.exe not found
)
goto end

:run
if not exist "%OUT%\server.exe" (
    echo server.exe not found — run build first
    goto end
)
if not exist "%BASE%\data" mkdir "%BASE%\data"
echo Starting C++ backend server...
"%OUT%\server.exe"
goto end

:clean
echo Cleaning build directory...
if exist "%OUT%" rmdir /s /q "%OUT%"
echo Done.
goto end

:end
endlocal
