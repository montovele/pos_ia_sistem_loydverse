@echo off
setlocal
cd /d "%~dp0"

if not "%~1"=="" (
  set "POS_URL=%~1"
  goto launch_hosted_pos
)

where.exe node >nul 2>&1
if errorlevel 1 goto missing_node
where.exe npm >nul 2>&1
if errorlevel 1 goto missing_npm
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>22||(major===22&&minor>=5)?0:1)" >nul 2>&1
if errorlevel 1 goto old_node

if not exist "node_modules" (
  echo Installing project dependencies...
  call npm install
  if errorlevel 1 goto install_failed
)

call :check_ready
if not errorlevel 1 goto open_app

echo Starting Loydverse POS (Vue + Express)...
start "Loydverse POS - Dev Server" /D "%~dp0" cmd /k "npm run dev"

for /L %%i in (1,1,60) do (
  call :check_ready
  if not errorlevel 1 goto open_app
  timeout /t 1 /nobreak >nul
)

echo The POS API did not become ready within 60 seconds.
echo Check the "Loydverse POS - Dev Server" window for startup errors.
pause
exit /b 1

:check_ready
node -e "fetch('http://127.0.0.1:4173/api/health',{signal:AbortSignal.timeout(1500)}).then(async r=>{if(!r.ok)process.exit(1);const d=await r.json();process.exit(d.service==='lloydverse-pos-api'?0:1)}).catch(()=>process.exit(1))" >nul 2>&1
exit /b %errorlevel%

:open_app
set "POS_URL=http://127.0.0.1:4173/"
goto launch_chrome

:launch_hosted_pos
if /I not "%POS_URL:~0,8%"=="https://" (
  echo The hosted POS URL must use HTTPS.
  echo Example: iniciar_lloydverse.bat https://pos.example.com
  pause
  exit /b 1
)

:launch_chrome
powershell.exe -NoProfile -Command "$p=Get-CimInstance Win32_Printer | Where-Object { $_.Default } | Select-Object -First 1; if ($null -eq $p -or $p.Name -match '(?i)Microsoft Print to PDF|Microsoft XPS Document Writer|OneNote|Fax') { exit 1 }" >nul 2>&1
if errorlevel 1 goto physical_printer_required

set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" goto open_default_browser

if not exist "%LOCALAPPDATA%\Pandemana\ChromeSilentPrint" mkdir "%LOCALAPPDATA%\Pandemana\ChromeSilentPrint"
start "" "%CHROME%" --kiosk-printing "--user-data-dir=%LOCALAPPDATA%\Pandemana\ChromeSilentPrint" "%POS_URL%"
echo Pandemana POS was opened in Chrome.
echo Chrome will print receipts directly to the Windows default printer.
exit /b 0

:open_default_browser
echo Chrome was not found. This launcher requires Chrome to print silently.
echo Install Chrome, then run this launcher again.
pause
exit /b 1

:physical_printer_required
echo No physical Windows printer is set as the default printer.
echo Silent printing requires a physical printer queue with its Windows driver installed.
echo Open Windows printer settings, install or select the printer, set it as default, then run this launcher again.
start "" "ms-settings:printers"
pause
exit /b 1

:missing_node
echo Node.js 22.5 or later is required. Install Node.js, then run this file again.
pause
exit /b 1

:missing_npm
echo npm was not found. Repair or reinstall Node.js, then run this file again.
pause
exit /b 1

:old_node
echo Node.js 22.5 or later is required. Update Node.js, then run this file again.
pause
exit /b 1

:install_failed
echo Dependency installation failed. Review the npm output and try again.
pause
exit /b 1
