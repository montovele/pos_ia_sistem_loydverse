param(
  [Parameter(Mandatory = $true)][string]$AdminPassword,
  [Parameter(Mandatory = $true)][string]$CashierPassword
)

$ErrorActionPreference = "Stop"

if ($AdminPassword.Length -lt 12) { throw "La contraseña administrativa debe tener al menos 12 caracteres." }
if ($CashierPassword.Length -lt 12) { throw "La contraseña del cajero debe tener al menos 12 caracteres." }

function Protect-Secret([string]$value) {
  $secureValue = ConvertTo-SecureString -String $value -AsPlainText -Force
  return ConvertFrom-SecureString -SecureString $secureValue
}

$stateDirectory = Join-Path $env:LOCALAPPDATA "LoydversePOS"
New-Item -ItemType Directory -Path $stateDirectory -Force | Out-Null

$directorySecurity = New-Object System.Security.AccessControl.DirectorySecurity
$directorySecurity.SetAccessRuleProtection($true, $false)
$currentUser = [Security.Principal.WindowsIdentity]::GetCurrent().User
$inheritanceFlags = [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit
$accessRule = [System.Security.AccessControl.FileSystemAccessRule]::new(
  $currentUser,
  [Security.AccessControl.FileSystemRights]::FullControl,
  $inheritanceFlags,
  [Security.AccessControl.PropagationFlags]::None,
  [Security.AccessControl.AccessControlType]::Allow
)
$directorySecurity.AddAccessRule($accessRule)
Set-Acl -LiteralPath $stateDirectory -AclObject $directorySecurity

$stored = [ordered]@{
  admin_password = Protect-Secret $AdminPassword
  cashier_password = Protect-Secret $CashierPassword
}
$secretFile = Join-Path $stateDirectory "public-pos-secrets.dpapi.json"
$stored | ConvertTo-Json -Compress | Set-Content -LiteralPath $secretFile -Encoding UTF8

Write-Host "Credenciales publicas configuradas y protegidas con DPAPI."
