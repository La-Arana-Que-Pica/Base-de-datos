@echo off
cd /d "%~dp0"
python administrar.py
if errorlevel 1 pause
