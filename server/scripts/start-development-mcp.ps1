$ErrorActionPreference = "Stop"

$workspaceRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$secretPath = Join-Path $env:USERPROFILE ".cloudflared\pos-development-mcp-token.dpapi"
$logDirectory = Join-Path $env:LOCALAPPDATA "Pandemana\development-mcp"
$tsxCli = Join-Path $workspaceRoot "node_modules\tsx\dist\cli.mjs"
$entryPoint = Join-Path $workspaceRoot "server\development-mcp.ts"
$secureToken = $null
$tokenPointer = [IntPtr]::Zero

try {
  if (-not (Test-Path -LiteralPath $secretPath -PathType Leaf)) {
    throw "The DPAPI-protected development MCP token is missing."
  }
  if (-not (Test-Path -LiteralPath $tsxCli -PathType Leaf)) {
    throw "The development MCP dependencies are not installed in the feature worktree."
  }

  New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
  $encryptedToken = (Get-Content -LiteralPath $secretPath -Raw).Trim()
  $secureToken = ConvertTo-SecureString -String $encryptedToken
  $tokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
  $env:POS_DEV_MCP_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPointer)
  if ($env:POS_DEV_MCP_TOKEN.Length -lt 40) {
    throw "The protected development MCP token is invalid."
  }

  $env:POS_DEV_MCP_WORKSPACE = $workspaceRoot
  $env:POS_DEV_MCP_ALLOWED_ORIGINS = "https://claude.ai"
  $env:POS_DEV_MCP_PORT = "4176"

  $nodePath = (Get-Command node.exe -ErrorAction Stop).Source
  $stdoutLog = Join-Path $logDirectory "stdout.log"
  $stderrLog = Join-Path $logDirectory "stderr.log"
  & $nodePath $tsxCli $entryPoint 1>> $stdoutLog 2>> $stderrLog
  if ($LASTEXITCODE -ne 0) {
    throw "The development MCP exited with code $LASTEXITCODE. See the local service logs."
  }
}
finally {
  [Environment]::SetEnvironmentVariable("POS_DEV_MCP_TOKEN", $null, "Process")
  if ($tokenPointer -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPointer)
  }
  if ($secureToken) {
    $secureToken.Dispose()
  }
  $encryptedToken = $null
}
