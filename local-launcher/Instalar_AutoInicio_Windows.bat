@echo off
title Instalador Auto-Inicio SIRS MECHARV S.A.
echo ============================================================
echo   SIRS MECHARV S.A. - Configuracion en Disco C:\
echo ============================================================
echo.

if not exist "C:\SIRS_MECHARV" mkdir "C:\SIRS_MECHARV"
if not exist "C:\SIRS_MECHARV\database" mkdir "C:\SIRS_MECHARV\database"
if not exist "C:\SIRS_MECHARV\database\backups" mkdir "C:\SIRS_MECHARV\database\backups"
if not exist "C:\SIRS_MECHARV\uploads" mkdir "C:\SIRS_MECHARV\uploads"

echo [1/3] Copiando iniciador VBS a C:\SIRS_MECHARV\ ...
copy /Y "%~dp0Iniciar_SIRS_MECHARV.vbs" "C:\SIRS_MECHARV\Iniciar_SIRS_MECHARV.vbs" >nul 2>&1

echo [2/3] Creando acceso directo en Inicio de Windows (Startup)...
set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('%STARTUP_DIR%\SIRS_MECHARV.lnk'); $s.TargetPath = 'wscript.exe'; $s.Arguments = '\"C:\SIRS_MECHARV\Iniciar_SIRS_MECHARV.vbs\"'; $s.WorkingDirectory = 'C:\SIRS_MECHARV'; $s.Save()"

echo [3/3] Creando acceso directo en el Escritorio...
powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\SIRS MECHARV S.A.lnk'); $s.TargetPath = 'wscript.exe'; $s.Arguments = '\"C:\SIRS_MECHARV\Iniciar_SIRS_MECHARV.vbs\"'; $s.WorkingDirectory = 'C:\SIRS_MECHARV'; $s.Save()"

echo.
echo Instalacion completada. El sistema se iniciara automaticamente con Windows.
echo Puede iniciarlo ahora haciendo doble clic en "SIRS MECHARV S.A" en su Escritorio.
pause
