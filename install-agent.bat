@echo off
rem Installs the agent into a project folder. Double-click, then paste the project folder path.
setlocal
set "TARGET="
set /p TARGET=Project folder (for example D:\Projects\MyApp):
if "%TARGET%"=="" (
  echo No folder given.
  pause
  exit /b 1
)
node "%~dp0.agent\tools\install-agent.js" "%TARGET%"
echo.
pause
