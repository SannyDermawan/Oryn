@echo off
setlocal
cd /d "%~dp0"
set "ORYN_PYTHON=%~dp0.venv\Scripts\python.exe"
if not exist "%ORYN_PYTHON%" set "ORYN_PYTHON=%USERPROFILE%\anaconda3\python.exe"
if not exist "%ORYN_PYTHON%" set "ORYN_PYTHON=python"
"%ORYN_PYTHON%" scripts\open_local.py
if errorlevel 1 pause
