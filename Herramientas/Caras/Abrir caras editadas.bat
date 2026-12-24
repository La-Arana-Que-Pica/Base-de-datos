@echo off
cd /d "%~dp0"
python gestionar_caras.py
if errorlevel 1 pause
