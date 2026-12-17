$ErrorActionPreference = "Stop"

$secretPath = Join-Path $env:USERPROFILE ".cloudflared\pos-development-mcp-token.dpapi"
$secureToken = $null
$tokenPointer = [IntPtr]::Zero
$token = $null

try {
  if (-not (Test-Path -LiteralPath $secretPath -PathType Leaf)) {
    throw "The DPAPI-protected development MCP token is missing."
  }

  $encryptedToken = (Get-Content -LiteralPath $secretPath -Raw).Trim()
  $secureToken = ConvertTo-SecureString -String $encryptedToken
  $tokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
  $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPointer)
  Set-Clipboard -Value $token
  Write-Output "Development MCP token copied to the clipboard. Paste it into Claude within 120 seconds."
  Start-Sleep -Seconds 120
  if ((Get-Clipboard -Raw) -ceq $token) {
    Set-Clipboard -Value ""
  }
}
finally {
  if ($tokenPointer -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPointer)
  }
  if ($secureToken) {
    $secureToken.Dispose()
  }
  $encryptedToken = $null
  $token = $null
}
