@echo off
setlocal
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js e npm nao foram encontrados neste computador.
  echo Instale o Node.js LTS e tente abrir este arquivo novamente.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Preparando o ObraFacil pela primeira vez. Isso pode levar alguns minutos...
  call npm install
  if errorlevel 1 goto install_error
)

echo Iniciando ObraFacil em http://localhost:3000/
start "ObraFacil - servidor local" /D "%CD%" cmd /k "npm run dev -- --host 127.0.0.1"

set /a attempts=0
:wait_server
set /a attempts+=1
powershell -NoProfile -Command "try { $response = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 'http://127.0.0.1:3000/'; if ($response.StatusCode -eq 200) { exit 0 }; exit 1 } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 goto open_browser
if %attempts% GEQ 30 goto server_timeout
timeout /t 1 /nobreak >nul
goto wait_server

:open_browser
start "" "http://localhost:3000/"
exit /b 0

:server_timeout
echo O servidor ainda nao respondeu. Confira a janela "ObraFacil - servidor local".
echo O aplicativo continua sendo local e precisa dessa janela aberta para funcionar.
pause
exit /b 1

:install_error
echo Nao foi possivel preparar as dependencias do projeto.
pause
exit /b 1
