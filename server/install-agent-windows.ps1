<#
  Agent de numérisation ARMP — installation sur un poste Windows 10/11.
  - Copie l'agent dans %LOCALAPPDATA%\ARMP\AgentNumerisation
  - Installe ses dépendances
  - Le lance automatiquement à l'ouverture de session (tâche planifiée, fenêtre masquée)
  - Vérifie qu'il répond sur http://127.0.0.1:3001

  Utilisation (PowerShell, dans le dossier « server ») :
    powershell -ExecutionPolicy Bypass -File .\install-agent-windows.ps1
    powershell -ExecutionPolicy Bypass -File .\install-agent-windows.ps1 -Desinstaller
#>
param([switch]$Desinstaller, [int]$Port = 3001)

$ErrorActionPreference = 'Stop'
$TaskName = 'ARMP Agent de numerisation'
$Target = Join-Path $env:LOCALAPPDATA 'ARMP\AgentNumerisation'

function Stop-Agent {
  Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue | Stop-ScheduledTask -ErrorAction SilentlyContinue
  $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($listener) {
    $process = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
    if ($process -and $process.ProcessName -eq 'node') { Stop-Process -Id $process.Id -Force }
  }
}

if ($Desinstaller) {
  Stop-Agent
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  if (Test-Path $Target) { Remove-Item -Recurse -Force $Target }
  Write-Host 'Agent de numérisation désinstallé.' -ForegroundColor Green
  exit 0
}

# 1. Node.js 20 ou plus
$node = Get-Command node -ErrorAction SilentlyContinue
$major = 0
# Version lue avec « node -v » (ex. v24.11.0) : aucun argument entre guillemets, que Windows
# PowerShell 5.1 transmettrait mal à node (« split(.) », puis expression Null).
if ($node) {
  $version = & $node.Source -v 2>$null
  if ("$version" -match '^v(\d+)') { $major = [int]$Matches[1] }
}
if ($major -lt 20) {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Write-Host 'Node.js 20+ est requis : installez-le depuis https://nodejs.org (version LTS), puis relancez cet installateur.' -ForegroundColor Red
    exit 1
  }
  Write-Host 'Node.js 20+ est requis. Installation via winget…' -ForegroundColor Yellow
  winget install --id OpenJS.NodeJS.LTS --exact --silent --accept-source-agreements --accept-package-agreements
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) {
    Write-Host "L'installation de Node.js a échoué : installez-le depuis https://nodejs.org (version LTS), puis relancez cet installateur." -ForegroundColor Red
    exit 1
  }
}
$NodeExe = $node.Source

# 2. Copie des fichiers (sans node_modules ni journaux)
Stop-Agent
New-Item -ItemType Directory -Force -Path $Target | Out-Null
$Source = $PSScriptRoot
Get-ChildItem -Path $Source -Force | Where-Object { $_.Name -notin @('node_modules', 'agent.log', '.DS_Store') -and $_.Extension -ne '.md' } |
  ForEach-Object { Copy-Item -Path $_.FullName -Destination $Target -Recurse -Force }

# 3. Dépendances
Push-Location $Target
try { & npm ci --omit=dev --no-audit --no-fund | Out-Host; $npmCode = $LASTEXITCODE } finally { Pop-Location }
if ($npmCode -ne 0) {
  Write-Host "L'installation des dépendances a échoué (npm ci, code $npmCode). Vérifiez la connexion Internet, puis relancez cet installateur." -ForegroundColor Red
  exit 1
}

# 4. Lancement à l'ouverture de session, fenêtre masquée, journal dans agent.log
# Les apostrophes (ex. compte « N'Diaye ») sont doublées pour rester valides entre guillemets simples.
function Quote-Single([string]$Text) { "'" + $Text.Replace("'", "''") + "'" }
$command = "Set-Location -LiteralPath $(Quote-Single $Target); `$env:PORT='$Port'; & $(Quote-Single $NodeExe) server.js *> agent.log"
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command `"$command`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName $TaskName

# 5. Vérification
$ok = $false
Write-Host "Démarrage de l'agent (jusqu'à 2 minutes la première fois)…"
for ($i = 0; $i -lt 120 -and -not $ok; $i++) {
  Start-Sleep -Seconds 1
  try { $ok = (Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2).status -eq 'ok' } catch { }
}
if ($ok) {
  Write-Host "Agent de numérisation installé et démarré (http://127.0.0.1:$Port)." -ForegroundColor Green
  Write-Host "Ouvrez l'application : Paramètres > Scanners, puis cliquez sur Rafraîchir."
} else {
  Write-Host "L'agent ne répond pas. Consultez $Target\agent.log" -ForegroundColor Red
  exit 1
}
