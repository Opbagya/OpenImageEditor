@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel%==0 (
  if not exist "dist" (
    if not exist "node_modules" call npm install --no-audit --no-fund
    call npm run build
  )
  echo Starting OpenImageEditor Studio locally...
  node bin\openimageeditor.mjs open .
  if %errorlevel% neq 0 pause
  exit /b %errorlevel%
)

echo.
echo OpenImageEditor is opening in standalone browser app mode.
echo (Tip: Install Node.js only if you want local terminal Coding Agents.)
echo.
where msedge >nul 2>nul
if %errorlevel%==0 (
  start "" msedge --app="https://openimageeditor.onkars.workers.dev/studio/?install=1"
  exit /b 0
)
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app="https://openimageeditor.onkars.workers.dev/studio/?install=1"
  exit /b 0
)
where chrome >nul 2>nul
if %errorlevel%==0 (
  start "" chrome --app="https://openimageeditor.onkars.workers.dev/studio/?install=1"
  exit /b 0
)
start "" "https://openimageeditor.onkars.workers.dev/studio/?install=1"
