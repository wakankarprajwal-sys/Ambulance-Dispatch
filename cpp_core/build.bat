@echo off
REM Build script for Smart Emergency Ambulance Management System - C++ Core
REM Handles spaces in path via short paths

setlocal

REM Get the directory of this script
set "BASE=%~dp0"
set "BASE=%BASE:~0,-1%"

if not exist "%BASE%\build" mkdir "%BASE%\build"

REM All source files
set SOURCES="%BASE%\src\Person.cpp" ^
 "%BASE%\src\Patient.cpp" ^
 "%BASE%\src\Driver.cpp" ^
 "%BASE%\src\Ambulance.cpp" ^
 "%BASE%\src\Hospital.cpp" ^
 "%BASE%\src\Graph.cpp" ^
 "%BASE%\src\EmergencyRequest.cpp" ^
 "%BASE%\src\Trip.cpp" ^
 "%BASE%\src\Route.cpp" ^
 "%BASE%\src\EmergencyManagementSystem.cpp"

set FLAGS=-std=c++17 -Wall -O2
set INC="-I%BASE%\include"

if "%1"=="demo" goto build_demo
if "%1"=="tests" goto build_tests
if "%1"=="cli" goto build_cli
if "%1"=="run_tests" goto run_tests
if "%1"=="run_demo" goto run_demo
if "%1"=="run_cli" goto run_cli

REM Default: build all
:build_all
echo === Building Demo ===
g++ %FLAGS% %INC% -o "%BASE%\build\demo.exe" %SOURCES% "%BASE%\src\main.cpp" 2>&1
if %ERRORLEVEL% NEQ 0 ( echo DEMO BUILD FAILED & goto end )
echo Demo built: build\demo.exe

echo === Building Tests ===
g++ %FLAGS% %INC% -o "%BASE%\build\tests.exe" %SOURCES% "%BASE%\tests\test_dispatch.cpp" 2>&1
if %ERRORLEVEL% NEQ 0 ( echo TESTS BUILD FAILED & goto end )
echo Tests built: build\tests.exe

echo === Building Dispatch CLI ===
g++ %FLAGS% %INC% -o "%BASE%\build\dispatch_cli.exe" %SOURCES% "%BASE%\dispatch_cli.cpp" 2>&1
if %ERRORLEVEL% NEQ 0 ( echo CLI BUILD FAILED & goto end )
echo CLI built: build\dispatch_cli.exe

echo.
echo === All targets built successfully ===
goto end

:build_demo
g++ %FLAGS% %INC% -o "%BASE%\build\demo.exe" %SOURCES% "%BASE%\src\main.cpp" 2>&1
goto end

:build_tests
g++ %FLAGS% %INC% -o "%BASE%\build\tests.exe" %SOURCES% "%BASE%\tests\test_dispatch.cpp" 2>&1
goto end

:build_cli
g++ %FLAGS% %INC% -o "%BASE%\build\dispatch_cli.exe" %SOURCES% "%BASE%\dispatch_cli.cpp" 2>&1
goto end

:run_tests
call "%~f0" tests
if %ERRORLEVEL% NEQ 0 goto end
echo.
echo === Running Unit Tests ===
"%BASE%\build\tests.exe"
goto end

:run_demo
call "%~f0" demo
if %ERRORLEVEL% NEQ 0 goto end
echo.
echo === Running Demo ===
"%BASE%\build\demo.exe"
goto end

:run_cli
call "%~f0" cli
if %ERRORLEVEL% NEQ 0 goto end
echo.
echo === Dispatch CLI: System Info ===
"%BASE%\build\dispatch_cli.exe" info
echo.
echo === Dispatch CLI: Route N06 to H03 ===
"%BASE%\build\dispatch_cli.exe" route N06 H03
echo.
echo === Dispatch CLI: Recommend for CRITICAL CARDIAC ===
"%BASE%\build\dispatch_cli.exe" recommend 18.5362 73.8946 CRITICAL CARDIAC
goto end

:end
endlocal
