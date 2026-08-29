@echo off
REM Programa las tareas del sistema de email de ISYRA MX en Windows.
REM Ejecutar como ADMINISTRADOR (clic derecho > Ejecutar como administrador).

setlocal
set PROY=%~dp0
set NODE="C:\Program Files\nodejs\node.exe"

if not exist %NODE% (
  echo No encuentro Node.js en %NODE%
  echo Edita este archivo y corrige la ruta.
  pause
  exit /b 1
)

echo.
echo Programando tareas para %PROY%
echo.

REM El robot: revisa Notion cada 15 minutos y actua segun el Status
schtasks /Create /F /TN "ISYRA Email - Robot" ^
  /TR "cmd /c cd /d \"%PROY%\" && %NODE% worker.js >> worker.log 2>&1" ^
  /SC MINUTE /MO 15

REM Metricas de Klaviyo a Notion, todos los dias a las 9:00
schtasks /Create /F /TN "ISYRA Email - Metricas" ^
  /TR "cmd /c cd /d \"%PROY%\" && %NODE% metricas.js >> metricas.log 2>&1" ^
  /SC DAILY /ST 09:00

REM Buzon de la competencia, todos los dias a las 7:00
schtasks /Create /F /TN "ISYRA Email - Competencia" ^
  /TR "cmd /c cd /d \"%PROY%\" && %NODE% ingesta-competencia.js >> competencia.log 2>&1" ^
  /SC DAILY /ST 07:00

REM Planificacion quincenal: domingos a las 8:00, cada 2 semanas
schtasks /Create /F /TN "ISYRA Email - Quincena" ^
  /TR "cmd /c cd /d \"%PROY%\" && %NODE% plan-quincena.js >> quincena.log 2>&1" ^
  /SC WEEKLY /D SUN /MO 2 /ST 08:00

REM Destilado de tono y metricas: dia 1 de cada mes
schtasks /Create /F /TN "ISYRA Email - Aprendizaje" ^
  /TR "cmd /c cd /d \"%PROY%\" && %NODE% destilar-tono.js >> tono.log 2>&1" ^
  /SC MONTHLY /D 1 /ST 08:30

echo.
echo Listo. Tareas programadas:
schtasks /Query /TN "ISYRA Email - Robot" /FO LIST | findstr /C:"Nombre de tarea" /C:"TaskName" /C:"Prox" /C:"Next"
echo.
echo Para verlas todas:   schtasks /Query ^| findstr "ISYRA Email"
echo Para probar una ya:  schtasks /Run /TN "ISYRA Email - Robot"
echo Para borrarlas:      schtasks /Delete /TN "ISYRA Email - Robot" /F
echo.
pause
