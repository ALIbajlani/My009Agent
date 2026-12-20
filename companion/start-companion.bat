@echo off
rem Starts the agent 009 desktop companion. Add --demo to preview every state.
rem ELECTRON_RUN_AS_NODE is cleared because, when set, Electron runs as plain Node with no window.
set ELECTRON_RUN_AS_NODE=
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0." %*
