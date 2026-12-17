$ErrorActionPreference = "Stop"

Set-Location -LiteralPath $PSScriptRoot

$stateDirectory = Join-Path $env:LOCALAPPDATA "LoydversePOS"
$secretFile = Join-Path $stateDirectory "public-pos-secrets.dpapi.json"
$databasePath = Join-Path $PSScriptRoot "server\pos.sqlite"
$logFile = Join-Path $stateDirectory "public-pos-api-supervisor.log"
$null = New-Item -ItemType Directory -Path $stateDirectory -Force

function Write-ApiSupervisorLog([string]$message) {
  if ((Test-Path -LiteralPath $logFile -PathType Leaf) -and (Get-Item -LiteralPath $logFile).Length -gt 2097152) {
    $previousLog = "$logFile.1"
    if (Test-Path -LiteralPath $previousLog -PathType Leaf) {
      Remove-Item -LiteralPath $previousLog -Force
    }
    Move-Item -LiteralPath $logFile -Destination $previousLog
  }

  Add-Content -LiteralPath $logFile -Value ("{0} {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $message)
}

function Unprotect-Secret([string]$value) {
  $secureValue = ConvertTo-SecureString -String $value
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureValue)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  }
}

function Get-PosUserCount {
  if (-not (Test-Path -LiteralPath $databasePath -PathType Leaf)) {
    return 0
  }

  $query = @'
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync(process.argv[2]);
try {
  const usersTable = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'").get();
  const count = usersTable ? db.prepare("SELECT COUNT(*) AS count FROM users").get().count : 0;
  console.log(count);
} finally {
  db.close();
}
'@
  $encodedQuery = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($query))
  $nodeLoader = "eval(Buffer.from(process.argv[1],'base64').toString('utf8'))"
  $result = & node.exe -e $nodeLoader $encodedQuery $databasePath
  if ($LASTEXITCODE -ne 0) {
    throw "No se pudo comprobar el estado de inicializacion de la base de datos POS."
  }

  $countText = [string]($result | Select-Object -Last 1)
  $count = 0
  if (-not [int]::TryParse($countText.Trim(), [ref]$count)) {
    throw "La consulta de usuarios de la base de datos POS devolvio un resultado invalido."
  }

  return $count
}

$env:NODE_ENV = "production"
$env:POS_ALLOW_SQLITE_PRODUCTION = "true"
$env:POS_COOKIE_SECURE = "true"
$env:POS_CORS_ORIGINS = "https://pandemana.ssaxxon.com"

$readToken = [Environment]::GetEnvironmentVariable("POS_AI_READ_TOKEN", "User")
if (-not [string]::IsNullOrWhiteSpace($readToken)) {
  if ($readToken -notmatch "^[!-~]{20,256}$") {
    throw "POS_AI_READ_TOKEN is invalid in the Windows user environment."
  }
  $env:POS_AI_READ_TOKEN = $readToken
}
Remove-Variable readToken

$readCredentials = [Environment]::GetEnvironmentVariable("POS_AI_READ_CREDENTIALS", "User")
if (-not [string]::IsNullOrWhiteSpace($readCredentials)) {
  $env:POS_AI_READ_CREDENTIALS = $readCredentials
}
Remove-Variable readCredentials

$serviceToken = [Environment]::GetEnvironmentVariable("POS_CENTRAL_SERVICE_TOKEN", "User")
if (-not [string]::IsNullOrWhiteSpace($serviceToken)) {
  if ($serviceToken -notmatch "^[!-~]{32,256}$") {
    throw "POS_CENTRAL_SERVICE_TOKEN is invalid in the Windows user environment."
  }
  $env:POS_CENTRAL_SERVICE_TOKEN = $serviceToken
}
Remove-Variable serviceToken

$retryDelaySeconds = 5
Write-ApiSupervisorLog "Supervisor del API POS iniciado."
while ($true) {
  $userCount = Get-PosUserCount
  if ($userCount -eq 0) {
    if (-not (Test-Path -LiteralPath $secretFile -PathType Leaf)) {
      throw "No existen credenciales publicas DPAPI para inicializar la base de datos POS."
    }

    $stored = Get-Content -LiteralPath $secretFile -Raw | ConvertFrom-Json
    $env:POS_BOOTSTRAP_ADMIN_PASSWORD = Unprotect-Secret $stored.admin_password
    $env:POS_BOOTSTRAP_CASHIER_PASSWORD = Unprotect-Secret $stored.cashier_password
    Write-ApiSupervisorLog "Se habilito el bootstrap inicial; la base de datos aun no tiene usuarios."
  } else {
    $env:POS_BOOTSTRAP_ADMIN_PASSWORD = $null
    $env:POS_BOOTSTRAP_CASHIER_PASSWORD = $null
  }

  Write-ApiSupervisorLog "Iniciando Express."
  Write-Host "Iniciando el servicio API POS."
  & npm run start
  $exitCode = $LASTEXITCODE
  Write-ApiSupervisorLog "Express termino con codigo $exitCode."
  Write-Warning "El servicio API POS termino con codigo $exitCode."

  if ((Get-PosUserCount) -gt 0) {
    $env:POS_BOOTSTRAP_ADMIN_PASSWORD = $null
    $env:POS_BOOTSTRAP_CASHIER_PASSWORD = $null
  }

  Write-ApiSupervisorLog "Express se reiniciara en $retryDelaySeconds segundos."
  Write-Warning "El servicio API POS se reiniciara en $retryDelaySeconds segundos."
  Start-Sleep -Seconds $retryDelaySeconds
  $retryDelaySeconds = [Math]::Min($retryDelaySeconds * 2, 60)
}
