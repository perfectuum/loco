@echo off
rem При первом аргументе -NoBrowser скрипт вернёт код ошибки без паузы.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop.ps1"
set "result=%errorlevel%"
if not "%result%"=="0" if /I not "%~1"=="-NoBrowser" pause
exit /b %result%
