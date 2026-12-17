$ErrorActionPreference = "Stop"

Set-Location -LiteralPath $PSScriptRoot

$cloudflared = "C:\Program Files (x86)\cloudflared\cloudflared.exe"
$tunnelConfig = Join-Path $env:USERPROFILE ".cloudflared\config.yml"
$posScript = Join-Path $PSScriptRoot "start_pos_server.ps1"
$stateDirectory = Join-Path $env:LOCALAPPDATA "LoydversePOS"
$logFile = Join-Path $stateDirectory "public-pos-supervisor.log"
$lockFile = Join-Path $stateDirectory "public-pos-supervisor.lock"

if (-not (Test-Path -LiteralPath $cloudflared -PathType Leaf)) {
  throw "No se encontro cloudflared: $cloudflared"
}

if (-not (Test-Path -LiteralPath $tunnelConfig -PathType Leaf)) {
  throw "No existe la configuracion del tunel Cloudflare en $env:USERPROFILE\.cloudflared\config.yml"
}

if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot "dist\index.html") -PathType Leaf)) {
  throw "No existe dist\index.html. Ejecuta npm run build antes de publicar."
}

$null = New-Item -ItemType Directory -Path $stateDirectory -Force
try {
  $lockStream = [System.IO.File]::Open(
    $lockFile,
    [System.IO.FileMode]::OpenOrCreate,
    [System.IO.FileAccess]::ReadWrite,
    [System.IO.FileShare]::None
  )
} catch [System.IO.IOException] {
  Write-Output "El supervisor del POS publico ya esta ejecutandose."
  exit 0
}

function Write-SupervisorLog([string]$message) {
  if ((Test-Path -LiteralPath $logFile -PathType Leaf) -and (Get-Item -LiteralPath $logFile).Length -gt 2097152) {
    $previousLog = "$logFile.1"
    if (Test-Path -LiteralPath $previousLog -PathType Leaf) {
      Remove-Item -LiteralPath $previousLog -Force
    }
    Move-Item -LiteralPath $logFile -Destination $previousLog
  }

  Add-Content -LiteralPath $logFile -Value ("{0} {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $message)
}

function Test-PosHealth {
  try {
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:4174/api/health" -TimeoutSec 5
    if ($health.status -eq "ok" -and $health.service -eq "lloydverse-pos-api") {
      $script:lastHealthError = ""
      return $true
    }

    $script:lastHealthError = "El endpoint devolvio una respuesta de salud inesperada."
    return $false
  } catch {
    $script:lastHealthError = $_.Exception.Message
    return $false
  }
}

function Get-PosListener {
  return @(Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 4174 -State Listen -ErrorAction SilentlyContinue)
}

function Test-ProcessDescendant([int]$candidateProcessId, [int]$ancestorProcessId) {
  if ($ancestorProcessId -le 0) {
    return $false
  }

  $parentByProcessId = @{}
  foreach ($process in Get-CimInstance -ClassName Win32_Process -ErrorAction Stop) {
    $parentByProcessId[[int]$process.ProcessId] = [int]$process.ParentProcessId
  }

  $currentProcessId = $candidateProcessId
  for ($depth = 0; $depth -lt 12; $depth++) {
    if (-not $parentByProcessId.ContainsKey($currentProcessId)) {
      return $false
    }

    $parentProcessId = $parentByProcessId[$currentProcessId]
    if ($parentProcessId -eq $ancestorProcessId) {
      return $true
    }
    if ($parentProcessId -le 0 -or $parentProcessId -eq $currentProcessId) {
      return $false
    }
    $currentProcessId = $parentProcessId
  }

  return $false
}

function Get-PosSupervisorProcess {
  $scriptPattern = [Regex]::Escape($posScript)
  return Get-CimInstance -ClassName Win32_Process -Filter "Name = 'powershell.exe' OR Name = 'pwsh.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine -match $scriptPattern } |
    Select-Object -First 1
}

function Get-CentralTunnelProcesses {
  $configPath = $tunnelConfig.ToLowerInvariant()
  return @(Get-CimInstance -ClassName Win32_Process -Filter "Name = 'cloudflared.exe'" |
    Where-Object {
      $_.CommandLine -and
      $_.CommandLine.ToLowerInvariant().Contains($configPath) -and
      $_.CommandLine -match '(^|\s)central-ia(\s|$)'
    })
}

$powershell = Join-Path $PSHOME "powershell.exe"
$posSupervisor = Get-PosSupervisorProcess
$posSupervisorPid = if ($posSupervisor) { [int]$posSupervisor.ProcessId } else { $null }
$posRetryDelaySeconds = 5
$nextPosStart = Get-Date
$apiUnhealthySince = $null
$lastHealthWarning = $null
$lastHealthRecoveryAttempt = $null
$tunnelRetryDelaySeconds = 5
$nextTunnelStart = Get-Date
$tunnelWasRunning = $false

Write-SupervisorLog "Supervisor del servicio publico iniciado."
while ($true) {
  $healthy = Test-PosHealth
  if ($healthy) {
    if ($apiUnhealthySince) {
      Write-SupervisorLog "El API POS recupero su estado saludable."
      $apiUnhealthySince = $null
      $lastHealthWarning = $null
      $lastHealthRecoveryAttempt = $null
    }
    $posRetryDelaySeconds = 5
  } else {
    $now = Get-Date
    if (-not $apiUnhealthySince) {
      $apiUnhealthySince = $now
      $lastHealthWarning = $now
      Write-SupervisorLog "La comprobacion de salud local fallo: $script:lastHealthError"
    } elseif (($now - $lastHealthWarning).TotalSeconds -ge 60) {
      $lastHealthWarning = $now
      Write-SupervisorLog "El API POS sigue sin responder saludablemente: $script:lastHealthError"
    }

    if (-not $posSupervisorPid) {
      $posSupervisor = Get-PosSupervisorProcess
      if ($posSupervisor) {
        $posSupervisorPid = [int]$posSupervisor.ProcessId
      }
    }

    $listener = Get-PosListener
    if ($listener.Count -eq 0) {
      $worker = $null
      if ($posSupervisorPid) {
        $worker = Get-Process -Id $posSupervisorPid -ErrorAction SilentlyContinue
      }
      if (-not $worker) {
        $posSupervisor = Get-PosSupervisorProcess
        if ($posSupervisor) {
          $posSupervisorPid = [int]$posSupervisor.ProcessId
          $worker = Get-Process -Id $posSupervisorPid -ErrorAction SilentlyContinue
        }
      }

      if (-not $worker -and $now -ge $nextPosStart) {
        $arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $posScript
        $worker = Start-Process -FilePath $powershell -ArgumentList $arguments -WindowStyle Hidden -PassThru
        $posSupervisorPid = $worker.Id
        $nextPosStart = $now.AddSeconds($posRetryDelaySeconds)
        Write-SupervisorLog "Se inicio el supervisor del API POS (PID $posSupervisorPid)."
        $posRetryDelaySeconds = [Math]::Min($posRetryDelaySeconds * 2, 60)
      }
    } else {
      $nextPosStart = $now.AddSeconds($posRetryDelaySeconds)
      $recoveryDue = $apiUnhealthySince -and
        ($now - $apiUnhealthySince).TotalSeconds -ge 60 -and
        (-not $lastHealthRecoveryAttempt -or ($now - $lastHealthRecoveryAttempt).TotalSeconds -ge 60)
      if ($recoveryDue) {
        $lastHealthRecoveryAttempt = $now
        $listenerProcessIds = @($listener | Select-Object -ExpandProperty OwningProcess -Unique)
        foreach ($listenerProcessId in $listenerProcessIds) {
          if (Test-ProcessDescendant -candidateProcessId ([int]$listenerProcessId) -ancestorProcessId ([int]$posSupervisorPid)) {
            $ownedProcess = Get-Process -Id ([int]$listenerProcessId) -ErrorAction SilentlyContinue
            if ($ownedProcess) {
              Write-SupervisorLog "El API no respondio durante 60 segundos; se reiniciara el proceso propio PID $listenerProcessId."
              Stop-Process -Id ([int]$listenerProcessId) -Force
            }
          } else {
            Write-SupervisorLog "El puerto 4174 sigue abierto pero el proceso no pertenece al supervisor; no se detendra automaticamente."
          }
        }
      }
    }
  }

  $tunnelProcesses = Get-CentralTunnelProcesses
  if ($tunnelProcesses.Count -gt 0) {
    if (-not $tunnelWasRunning) {
      Write-SupervisorLog "Se detecto un proceso activo de Cloudflare Tunnel."
    }
    $tunnelWasRunning = $true
    $tunnelRetryDelaySeconds = 5
  } else {
    if ($tunnelWasRunning) {
      Write-SupervisorLog "Cloudflare Tunnel termino; se reintentara la conexion."
      $tunnelWasRunning = $false
    }

    $now = Get-Date
    if ($now -ge $nextTunnelStart) {
      $arguments = 'tunnel --config "{0}" run central-ia' -f $tunnelConfig
      try {
        $null = Start-Process -FilePath $cloudflared -ArgumentList $arguments -WindowStyle Hidden -PassThru
        Write-SupervisorLog "Se inicio Cloudflare Tunnel; se comprobara el proceso nuevamente."
      } catch {
        Write-SupervisorLog "No se pudo iniciar Cloudflare Tunnel: $($_.Exception.Message)"
      }
      $nextTunnelStart = $now.AddSeconds($tunnelRetryDelaySeconds)
      $tunnelRetryDelaySeconds = [Math]::Min($tunnelRetryDelaySeconds * 2, 60)
    }
  }

  Start-Sleep -Seconds 10
}
