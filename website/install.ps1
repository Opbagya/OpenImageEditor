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
$ShortcutPath = Join-Path $Desktop "OpenImageEditor.lnk"
$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = Join-Path $InstallDir "start-windows.bat"
$Shortcut.WorkingDirectory = $InstallDir
$Shortcut.Save()

Write-Host "Launching OpenImageEditor..."
Start-Process -FilePath (Join-Path $InstallDir "start-windows.bat") -WorkingDirectory $InstallDir
Write-Host "Done! Shortcut added to your Desktop."
