@echo off
rem Передайте -NoBrowser первым аргументом для запуска без браузера и паузы при ошибке.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1" %*
set "result=%errorlevel%"
if not "%result%"=="0" if /I not "%~1"=="-NoBrowser" pause
exit /b %result%
