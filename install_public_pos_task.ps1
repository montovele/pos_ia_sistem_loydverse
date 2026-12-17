param(
  [switch]$StartNow
)

$ErrorActionPreference = "Stop"

$taskName = "PandemanaPOS-Publica"
$cloudflared = "C:\Program Files (x86)\cloudflared\cloudflared.exe"
$tunnelConfig = Join-Path $env:USERPROFILE ".cloudflared\config.yml"
$startScript = Join-Path $PSScriptRoot "start_public_pos.ps1"

foreach ($requiredFile in @($cloudflared, $tunnelConfig, $startScript)) {
  if (-not (Test-Path -LiteralPath $requiredFile -PathType Leaf)) {
    throw "Falta un archivo requerido para publicar el POS: $requiredFile"
  }
}

$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$credential = Get-Credential -UserName $user -Message "Introduzca la contraseña de Windows de $user. Se guardara de forma protegida por el Programador de tareas para iniciar el servicio antes del inicio de sesion."
if (-not $credential) {
  throw "No se recibieron credenciales; no se modifico la tarea de inicio."
}
if (-not [string]::Equals($credential.UserName, $user, [StringComparison]::OrdinalIgnoreCase)) {
  throw "Use la cuenta de Windows actual ($user), que es propietaria de las credenciales DPAPI y del tunel."
}

$plainPassword = $credential.GetNetworkCredential().Password
if ([string]::IsNullOrWhiteSpace($plainPassword)) {
  throw "La cuenta de Windows necesita una contraseña para iniciar la tarea antes del inicio de sesion."
}

$powershell = Join-Path $PSHOME "powershell.exe"
$action = New-ScheduledTaskAction `
  -Execute $powershell `
  -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $startScript) `
  -WorkingDirectory $PSScriptRoot
$triggers = @(
  (New-ScheduledTaskTrigger -AtStartup),
  (New-ScheduledTaskTrigger -AtLogOn -User $user)
)
$settings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 999 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -MultipleInstances IgnoreNew `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -DontStopOnIdleEnd

try {
  Register-ScheduledTask `
    -TaskName $taskName `
    -Description "Inicia y supervisa el POS Pandemana y Cloudflare Tunnel al arrancar Windows." `
    -Action $action `
    -Trigger $triggers `
    -Settings $settings `
    -User $user `
    -Password $plainPassword `
    -RunLevel Limited `
    -Force | Out-Null
} finally {
  $plainPassword = $null
  $credential = $null
}

Write-Host "Tarea $taskName instalada para iniciar al arrancar Windows y al iniciar sesion."
Write-Host "La contraseña no se guardo en archivos ni en el script; el Programador de tareas la protege para ejecutar la tarea sin sesion interactiva."

if ($StartNow) {
  $existingTask = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  if ($existingTask -and $existingTask.State -eq "Running") {
    Stop-ScheduledTask -TaskName $taskName
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
      Start-Sleep -Seconds 1
      $existingTask = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
      if (-not $existingTask -or $existingTask.State -ne "Running") {
        break
      }
    }
    if ($existingTask -and $existingTask.State -eq "Running") {
      throw "La tarea anterior no se detuvo; no se iniciara una segunda instancia."
    }
  }

  Start-ScheduledTask -TaskName $taskName
  Write-Host "Tarea $taskName reiniciada con la nueva configuracion."
}
