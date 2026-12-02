$ErrorActionPreference = "Stop"
$Url = "https://openimageeditor.onkars.workers.dev/downloads/OpenImageEditor-win-x64.zip"
$InstallDir = Join-Path $env:LOCALAPPDATA "OpenImageEditor"
$ZipPath = Join-Path $env:TEMP "OpenImageEditor-win-x64.zip"

Write-Host "Downloading OpenImageEditor for Windows..."
Invoke-WebRequest -Uri $Url -OutFile $ZipPath -UseBasicParsing

if (Test-Path $InstallDir) {
  Remove-Item -Path $InstallDir -Recurse -Force
}
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null

Write-Host "Extracting to $InstallDir..."
Expand-Archive -Path $ZipPath -DestinationPath $InstallDir -Force
Remove-Item -Path $ZipPath -Force -ErrorAction SilentlyContinue

$Desktop = [Environment]::GetFolderPath("Desktop")
$StartMenu = Join-Path ([Environment]::GetFolderPath("Programs")) "OpenImageEditor.lnk"
$IconPath = Join-Path $InstallDir "AppIcon.ico"
$WshShell = New-Object -ComObject WScript.Shell

foreach ($ShortcutPath in @((Join-Path $Desktop "OpenImageEditor.lnk"), $StartMenu)) {
  $Shortcut = $WshShell.CreateShortcut($ShortcutPath)
  $Shortcut.TargetPath = Join-Path $InstallDir "start-windows.bat"
  $Shortcut.WorkingDirectory = $InstallDir
  if (Test-Path $IconPath) {
    $Shortcut.IconLocation = "$IconPath,0"
  }
  $Shortcut.Save()
}

# Auto-connect local Coding Agents (Antigravity, Claude Code, Codex, OpenCode)
$NodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($NodeCmd) {
  Write-Host "Connecting local Coding Agents..."
  & $NodeCmd.Source (Join-Path $InstallDir "bin\openimageeditor.mjs") install-skill 2>$null | Out-Null
}

Write-Host "Launching OpenImageEditor..."
Start-Process -FilePath (Join-Path $InstallDir "start-windows.bat") -WorkingDirectory $InstallDir
Write-Host "Done! Shortcut with icon added to Desktop & Start Menu."
