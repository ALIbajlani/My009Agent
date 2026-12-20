@echo off
rem Builds the first approved project request. Schedule this file (see AGENT_GUIDE.md, section 13).
node "%~dp0worker.js" run-once
