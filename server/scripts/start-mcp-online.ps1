$ErrorActionPreference = "Stop"

$workspaceRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$taskNames = @("Pandemana Development MCP", "Pandemana Development MCP Tunnel")

foreach ($taskName in $taskNames) {
  $task = Get-ScheduledTask -TaskName $taskName -ErrorAction Stop
  if ($task.State -ne "Running") {
    Start-ScheduledTask -TaskName $taskName
  }
}

function Get-HttpStatusCode([string]$Uri) {
  try {
    $response = Invoke-WebRequest -Uri $Uri -Method Get -UseBasicParsing -TimeoutSec 5
    return [int]$response.StatusCode
  }
  catch {
    if ($_.Exception.Response) {
      return [int]$_.Exception.Response.StatusCode
    }
    return $null
  }
}

$localStatus = $null
for ($attempt = 0; $attempt -lt 30; $attempt += 1) {
  $localStatus = Get-HttpStatusCode "http://127.0.0.1:4176/mcp"
  if ($localStatus -eq 401) {
    break
  }
  Start-Sleep -Seconds 2
}
if ($localStatus -ne 401) {
  throw "El MCP local no responde con el 401 esperado. Revisa los logs en %LOCALAPPDATA%\Pandemana\development-mcp."
}

$publicStatus = $null
for ($attempt = 0; $attempt -lt 30; $attempt += 1) {
  $publicStatus = Get-HttpStatusCode "https://mcp.ssaxxon.com/mcp"
  if ($publicStatus -eq 401) {
    break
  }
  Start-Sleep -Seconds 2
}
if ($publicStatus -ne 401) {
  throw "El endpoint HTTPS público no responde con el 401 esperado. Estado recibido: $publicStatus."
}

$codeCommand = Get-Command code.cmd -ErrorAction SilentlyContinue
if (-not $codeCommand) {
  throw "No se encontró el comando code.cmd para abrir VS Code."
}

Start-Process -FilePath $codeCommand.Source -ArgumentList ('--new-window "{0}"' -f $workspaceRoot)
Write-Host "MCP en línea: https://mcp.ssaxxon.com/mcp (401 sin credenciales es esperado)."
Write-Host "VS Code abrió el worktree $workspaceRoot en una ventana nueva."
