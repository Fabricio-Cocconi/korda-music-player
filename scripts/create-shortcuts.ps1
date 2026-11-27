$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$exePath = Join-Path $root 'release\Korda-win32-x64\Korda.exe'
$icoPath = Join-Path $root 'build\icon.ico'

if (-not (Test-Path $exePath)) {
  throw "No se encontró el ejecutable en: $exePath"
}

$wsh = New-Object -ComObject WScript.Shell
$desktopDir = [Environment]::GetFolderPath('Desktop')
$programsDir = [Environment]::GetFolderPath('Programs')

# Remove legacy Podium shortcuts if present
foreach ($oldName in @('Podium.lnk')) {
  foreach ($base in @($desktopDir, $programsDir)) {
    $oldLnk = Join-Path $base $oldName
    if (Test-Path $oldLnk) { Remove-Item -Force $oldLnk }
  }
}

$targets = @(
  (Join-Path $desktopDir 'Korda.lnk'),
  (Join-Path $programsDir 'Korda.lnk')
)

foreach ($lnkPath in $targets) {
  $shortcut = $wsh.CreateShortcut($lnkPath)
  $shortcut.TargetPath = $exePath
  $shortcut.WorkingDirectory = Split-Path -Parent $exePath
  if (Test-Path $icoPath) {
    $shortcut.IconLocation = "$icoPath,0"
  } else {
    $shortcut.IconLocation = "$exePath,0"
  }
  $shortcut.Description = 'Korda Music Player'
  $shortcut.Save()
  Write-Output "SHORTCUT_CREATED: $lnkPath"
}
