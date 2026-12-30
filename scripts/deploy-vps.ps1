$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root

function Invoke-CheckedCommand {
  param(
    [Parameter(Mandatory = $true)][string]$Name,
    [Parameter(Mandatory = $true)][scriptblock]$Command
  )

  & $Command
  if ($LASTEXITCODE -ne 0) {
    throw "$Name failed with exit code $LASTEXITCODE."
  }
}

try {
  $nodeVersion = [version](node -p "process.versions.node")
  if ($LASTEXITCODE -ne 0 -or $nodeVersion -lt [version]"22.13") {
    throw "Node.js 22.13 or newer is required."
  }

  if ((git branch --show-current).Trim() -ne "main") {
    throw "Deploy only from the synchronized main branch."
  }
  if ($LASTEXITCODE -ne 0) {
    throw "Could not determine the current Git branch."
  }
  $trackedChanges = @(git status --porcelain --untracked-files=no)
  if ($LASTEXITCODE -ne 0) {
    throw "Could not verify the Git worktree."
  }
  if ($trackedChanges.Count -gt 0) {
    throw "Tracked files have local changes. Synchronize a clean commit before deployment."
  }

  $envFile = Join-Path $root ".env"
  if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
    throw "The VPS .env file is missing. Keep it on the VPS; it is not synchronized from Git."
  }
  $dotenv = @{}
  foreach ($line in Get-Content -LiteralPath $envFile) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith("#")) { continue }
    $separator = $trimmed.IndexOf("=")
    if ($separator -lt 1) { continue }
    $key = $trimmed.Substring(0, $separator).Trim()
    $value = $trimmed.Substring($separator + 1).Trim()
    if ($value.Length -ge 2 -and
      (($value.StartsWith('"') -and $value.EndsWith('"')) -or
       ($value.StartsWith("'") -and $value.EndsWith("'")))) {
      $value = $value.Substring(1, $value.Length - 2)
    }
    $dotenv[$key] = $value
  }

  $stripeKeys = @("STRIPE_SECRET_KEY")
  foreach ($key in $stripeKeys) {
    if (-not $dotenv.ContainsKey($key) -or [string]::IsNullOrWhiteSpace($dotenv[$key])) {
      throw "The VPS .env file is missing $key."
    }
  }
  $priceKeys = @(
    "STRIPE_PRICE_STARTER_MONTHLY",
    "STRIPE_PRICE_PROFESSIONAL_MONTHLY",
    "STRIPE_PRICE_BUSINESS_MONTHLY",
    "STRIPE_PRICE_ENTERPRISE_MONTHLY"
  )
  foreach ($key in $priceKeys) {
    if ($dotenv.ContainsKey($key) -and -not [string]::IsNullOrWhiteSpace($dotenv[$key]) -and
      -not $dotenv[$key].StartsWith("price_")) {
      throw "$key must contain a Stripe Price ID when configured."
    }
  }
  if ([string]::IsNullOrWhiteSpace($dotenv["STRIPE_PRICE_ENTERPRISE_MONTHLY"])) {
    throw "Configure STRIPE_PRICE_ENTERPRISE_MONTHLY because Enterprise has a custom price."
  }
  if (-not $dotenv["STRIPE_SECRET_KEY"].StartsWith("sk_live_")) {
    throw "STRIPE_SECRET_KEY must be a live Stripe secret for production."
  }
  $webhookSecret = $dotenv["STRIPE_SUBSCRIPTION_WEBHOOK_SECRET"]
  if ([string]::IsNullOrWhiteSpace($webhookSecret)) {
    $webhookSecret = $dotenv["STRIPE_WEBHOOK_SECRET"]
  }
  if ([string]::IsNullOrWhiteSpace($webhookSecret) -or -not $webhookSecret.StartsWith("whsec_")) {
    throw "Configure a live Stripe webhook signing secret in the VPS .env file."
  }
  $pm2EnvironmentJson = node -e "const app = require('./ecosystem.config.cjs').apps.find((entry) => entry.name === 'lloydverse-pos'); if (!app) process.exit(1); process.stdout.write(JSON.stringify(app.env));"
  if ($LASTEXITCODE -ne 0) {
    throw "Could not read the PM2 application configuration."
  }
  $pm2Environment = $pm2EnvironmentJson | ConvertFrom-Json
  if ($pm2Environment.NODE_ENV -ne "production" -or
      $pm2Environment.PORT -ne "4081" -or
      $pm2Environment.POS_ALLOW_SQLITE_PRODUCTION -ne "true" -or
      $pm2Environment.POS_COOKIE_SECURE -ne "true" -or
      $pm2Environment.FRONTEND_URL -ne "https://posdinamic.ssaxxon.com" -or
      $pm2Environment.POS_CORS_ORIGINS -notmatch "(^|,)https://posdinamic\.ssaxxon\.com($|,)") {
    throw "PM2 configuration does not match the approved production domain and port."
  }
  if ($dotenv.ContainsKey("POS_DATABASE_URL")) {
    Write-Warning "The Express application still uses SQLite; POS_DATABASE_URL does not switch it to PostgreSQL."
  }
  if (-not (Get-Command pm2 -ErrorAction SilentlyContinue)) {
    throw "PM2 is not installed for this Windows account."
  }

  Invoke-CheckedCommand "SQLite backup" { npm run db:backup }
  $latestBackup = Get-ChildItem -LiteralPath (Join-Path $root "server\backups") -Filter "pos-*.sqlite" -File |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if (-not $latestBackup) {
    throw "The SQLite backup command completed without producing a backup file."
  }
  Invoke-CheckedCommand "SQLite restore dry-run" {
    npm run db:restore:sqlite -- $latestBackup.FullName
  }

  & pm2 describe lloydverse-pos *> $null
  $pm2Registered = $LASTEXITCODE -eq 0
  if ($pm2Registered) {
    Invoke-CheckedCommand "Stop existing PM2 service" { pm2 stop lloydverse-pos }
  }

  try {
    Invoke-CheckedCommand "Install synchronized dependencies" { npm ci }
    Invoke-CheckedCommand "Run automated tests" { npm test }
    Invoke-CheckedCommand "Check TypeScript" { npx tsc --noEmit }
    Invoke-CheckedCommand "Build production frontend" { npm run build }
    Invoke-CheckedCommand "Start or reload PM2 service" {
      pm2 startOrReload ecosystem.config.cjs --update-env
    }

    $healthy = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
      try {
        $health = Invoke-RestMethod -Uri "http://127.0.0.1:4081/api/health" -TimeoutSec 3
        if ($health.status -eq "ok") {
          $healthy = $true
          break
        }
      } catch {
        Start-Sleep -Seconds 2
      }
    }
    if (-not $healthy) {
      throw "The service did not become healthy at 127.0.0.1:4081."
    }
    Invoke-CheckedCommand "Save PM2 process list" { pm2 save }
    Write-Output "Deployment completed. The VPS SQLite database and .env were preserved."
  } catch {
    if ($pm2Registered) {
      Write-Warning "Deployment failed; attempting to bring the PM2 service back up with the synchronized files."
      & pm2 startOrReload ecosystem.config.cjs --update-env
    }
    throw
  }
} finally {
  Pop-Location
}
