@echo off
setlocal
set "ROOT=%~dp0..\.."
for %%I in ("%ROOT%") do set "ROOT=%%~fI"
cd /d "%ROOT%"
rem Los ejecutables quedan fuera del proyecto.
set "SALIDAS=%ROOT%\..\..\LAqP-externo\Programas-compilados"

py -m PyInstaller --version >nul 2>&1
if errorlevel 1 (
  echo PyInstaller no esta instalado.
  echo Ejecuta: py -m pip install pyinstaller
  pause
  exit /b 1
)

echo Creando LAqP Website Generator.exe...
py -m PyInstaller ^
  --noconfirm ^
  --clean ^
  --onefile ^
  --windowed ^
  --name "LAqP Website Generator" ^
  --distpath "%SALIDAS%\dist" ^
  --workpath "%SALIDAS%\build" ^
  --specpath "Herramientas\Empaquetado" ^
  --add-data "Herramientas\Generadores\templates;templates" ^
  Herramientas\Generadores\generar_web.py

if errorlevel 1 (
  echo.
  echo No se pudo crear el ejecutable.
  pause
  exit /b 1
)

echo.
echo Ejecutable creado en:
echo %SALIDAS%\dist\LAqP Website Generator.exe
pause
