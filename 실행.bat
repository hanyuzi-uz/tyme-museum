@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo TYME 미술관을 시작합니다. 이 창을 닫으면 종료됩니다.
start "" http://localhost:8080
where python >nul 2>nul
if %errorlevel%==0 (
  python -m http.server 8080
) else (
  py -m http.server 8080
)
pause
