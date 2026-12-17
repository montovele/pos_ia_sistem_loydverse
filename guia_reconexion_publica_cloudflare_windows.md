# Guía: recuperar el acceso público tras cambiar de IP, módem o Wi-Fi

## Alcance

Esta guía aplica a una aplicación alojada en Windows y publicada con **Cloudflare Tunnel** (`cloudflared`). Está pensada para el caso en que el dominio público deja de responder después de cambiar de red o de IP.

No aplica directamente a servidores publicados mediante redirección de puertos del módem, IP fija o un proveedor de túnel distinto. Primero confirma cómo se publica el sistema.

## Causa y principio de la solución

Cloudflare Tunnel inicia conexiones **salientes** desde el servidor hacia Cloudflare. La IP pública dinámica del módem no debe formar parte de la URL pública ni de la dirección del origen local. Cuando cambia la IP, `cloudflared` normalmente restablece sus conexiones por sí solo.

Una causa frecuente de una caída persistente en Windows es que la tarea programada que mantiene el túnel se detiene por inactividad, tiene un límite de ejecución o no se reinicia después de que el proceso termina. En ese estado el DNS puede seguir correcto, pero no queda un túnel activo que lleve las solicitudes al servidor.

La solución consiste en:

1. Mantener el origen de la aplicación en loopback cuando `cloudflared` y la aplicación corren en el mismo equipo.
2. Ejecutar el túnel de forma persistente, sin detenerlo por inactividad.
3. Volver a iniciar `cloudflared` si su proceso termina.
4. No abrir puertos entrantes ni cambiar el DNS a la IP que entrega el módem.

## Datos que hay que adaptar

Antes de copiar los ejemplos, identifica y reemplaza:

| Variable | Ejemplo | Descripción |
|---|---|---|
| `$ProjectRoot` | `C:\Apps\MiSistema` | Carpeta del sistema y del script de arranque |
| `$TunnelName` | `mi-tunel` | Nombre o identificador del túnel existente |
| `$OriginPort` | `8080` | Puerto local en el que escucha la aplicación |
| `$PublicHost` | `app.example.com` | Dominio público ya asignado al túnel |
| `$Cloudflared` | `C:\Program Files\cloudflared\cloudflared.exe` | Ruta real de `cloudflared.exe` |

No inventes un túnel nuevo ni sustituyas la configuración DNS existente sin verificar primero la cuenta y el nombre del túnel correcto.

## 1. Confirmar la configuración del origen

En el archivo `config.yml` del túnel, la regla para el dominio público debe apuntar al servicio local correcto. Si la aplicación está en el mismo equipo:

```yaml
ingress:
  - hostname: app.example.com
    service: http://127.0.0.1:8080
  - service: http_status:404
```

Conserva las reglas existentes para otros hostnames. Cambia el hostname, protocolo y puerto solo para que coincidan con el sistema real. No reemplaces `127.0.0.1` por la IP nueva del Wi-Fi: loopback siempre apunta al mismo equipo.

## 2. Asegurar que el proceso del túnel se recupere

El script que inicia el túnel puede volver a ejecutarlo si el proceso termina. Integra este bloque en el script existente **después** de validar que la aplicación local está escuchando. No ejecutes una segunda copia si ya hay una instancia administrada por una tarea programada.

```powershell
$ErrorActionPreference = "Stop"

$Cloudflared = "C:\Program Files\cloudflared\cloudflared.exe"
$TunnelConfig = Join-Path $env:USERPROFILE ".cloudflared\config.yml"
$TunnelName = "mi-tunel"

foreach ($requiredFile in @($Cloudflared, $TunnelConfig)) {
  if (-not (Test-Path -LiteralPath $requiredFile -PathType Leaf)) {
    throw "Falta un archivo requerido para iniciar el túnel: $requiredFile"
  }
}

$retryDelaySeconds = 5
while ($true) {
  & $Cloudflared tunnel --config $TunnelConfig run $TunnelName
  $exitCode = $LASTEXITCODE
  Write-Warning "cloudflared terminó con código $exitCode. Se reintentará en $retryDelaySeconds segundos."
  Start-Sleep -Seconds $retryDelaySeconds
  $retryDelaySeconds = [Math]::Min($retryDelaySeconds * 2, 60)
}
```

`cloudflared` normalmente mantiene y recupera sus conexiones durante una interrupción de red. El bucle cubre el caso distinto en que el proceso sale; usa una espera incremental para evitar un ciclo de reinicios rápido si la configuración está mal.

## 3. Instalar una tarea persistente de Windows

La tarea debe ejecutarse con el usuario propietario de la configuración del túnel y de cualquier secreto protegido con DPAPI. Para que el servicio esté disponible antes de iniciar sesión, Task Scheduler puede ejecutar la tarea al arrancar Windows usando la contraseña de esa misma cuenta. La contraseña se solicita mediante `Get-Credential` y Task Scheduler la conserva protegida; no la escribas en el script ni en los argumentos.

Adapta `$ProjectRoot` y el nombre del script. Ejecuta el bloque en PowerShell con el usuario que ejecutará la aplicación:

```powershell
$ProjectRoot = "C:\Apps\MiSistema"
$TaskName = "MiSistema-Tunel-Publico"
$StartScript = Join-Path $ProjectRoot "start_public.ps1"
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$powershell = Join-Path $PSHOME "powershell.exe"
$credential = Get-Credential -UserName $user

if (-not $credential -or -not [string]::Equals($credential.UserName, $user, [StringComparison]::OrdinalIgnoreCase)) {
  throw "Usa la cuenta de Windows actual para mantener acceso a la configuración DPAPI."
}
$plainPassword = $credential.GetNetworkCredential().Password
if ([string]::IsNullOrWhiteSpace($plainPassword)) {
  throw "Se requiere una contraseña de Windows para ejecutar la tarea antes del inicio de sesión."
}

if (-not (Test-Path -LiteralPath $StartScript -PathType Leaf)) {
  throw "No existe el script de arranque: $StartScript"
}

$action = New-ScheduledTaskAction `
  -Execute $powershell `
  -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $StartScript) `
  -WorkingDirectory $ProjectRoot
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
    -TaskName $TaskName `
    -Description "Mantiene la aplicación publicada mediante Cloudflare Tunnel." `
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

Start-ScheduledTask -TaskName $TaskName
```

La cuenta debe tener una contraseña válida y ser la misma que posee la configuración del túnel y los secretos DPAPI. No cambies a `SYSTEM` si la aplicación depende de DPAPI del usuario. Si el equipo usa directivas que impiden registrar tareas con contraseña, consulta al administrador antes de cambiar de identidad o migrar secretos.

## 4. Diagnosticar después de cambiar de red

Ejecuta estas comprobaciones **en el servidor Windows**, en orden. Sustituye el puerto y las URLs por los valores de la instalación.

### A. Verificar el origen local

```powershell
Test-NetConnection -ComputerName 127.0.0.1 -Port 8080
Invoke-WebRequest -Uri "http://127.0.0.1:8080/health" -UseBasicParsing -TimeoutSec 10
```

Si la aplicación no responde localmente, corrige primero su servicio de Windows o su script de arranque. Un cambio de DNS no arregla un origen local apagado.

### B. Verificar tarea y proceso

```powershell
Get-ScheduledTask -TaskName "MiSistema-Tunel-Publico" |
  Select-Object TaskName, State

Get-ScheduledTaskInfo -TaskName "MiSistema-Tunel-Publico" |
  Select-Object LastRunTime, LastTaskResult

Get-Process -Name cloudflared -ErrorAction SilentlyContinue
```

La tarea debe permanecer en estado `Running`. `LastTaskResult` igual a cero junto con una tarea `Ready` puede indicar que el proceso finalizó normalmente, por ejemplo, porque una configuración anterior lo detuvo por inactividad.

Si la tarea no está activa, después de revisar su historial y corregir el problema, usa `Start-ScheduledTask`. No inicies el script manualmente a la vez que la tarea: la configuración `IgnoreNew` evita instancias duplicadas de la tarea, pero no impide que alguien abra otra instancia fuera del Programador.

### C. Verificar el acceso público

```powershell
Invoke-WebRequest -Uri "https://app.example.com/health" -UseBasicParsing -TimeoutSec 20
```

Repite la comprobación desde un dispositivo conectado a una red externa, como datos móviles:

- **El origen local falla:** problema de la aplicación o del servicio local.
- **El origen local funciona y `cloudflared` no está activo:** problema de tarea, proceso o configuración del túnel.
- **El túnel está activo, pero el dominio falla:** revisar hostname, DNS de Cloudflare, regla `ingress`, certificado y registros del túnel.
- **El dominio responde `401` o `403`:** se alcanzó un servicio que exige autenticación; investigar permisos y sesión, no cambiar la IP.

La red nueva debe permitir conectividad saliente a Internet, resolución DNS y el tráfico que requiere Cloudflare Tunnel (normalmente UDP o TCP en el puerto 7844). Si la red bloquea ese tráfico, solicita al administrador de red permitirlo. No abras puertos entrantes del POS en el módem como sustituto del túnel.

## Reglas para no degradar la conectividad ni la seguridad

- Mantén la URL pública basada en el hostname; no la sustituyas por la IP WAN o la IP privada del Wi-Fi.
- No habilites port forwarding para el puerto de la aplicación ni publiques directamente el puerto local.
- No cambies registros DNS al cambiar de proveedor de Internet cuando el hostname ya apunta al túnel Cloudflare configurado.
- No compartas tokens, archivos de credenciales de túnel ni contenido secreto de `config.yml`.
- Mantén la autenticación de la aplicación. Un túnel activo solo proporciona conectividad; no sustituye los controles de acceso.
- Si la instalación no usa Cloudflare Tunnel, detén este procedimiento y adapta el diagnóstico al mecanismo real de publicación.

## Criterios de aceptación

- [ ] La aplicación responde en su origen local.
- [ ] La tarea arranca al iniciar Windows antes de iniciar sesión, y su principal conserva las credenciales del usuario propietario de la configuración.
- [ ] La tarea permanece `Running` durante inactividad normal y tiene tiempo límite de ejecución deshabilitado.
- [ ] El script vuelve a iniciar `cloudflared` si el proceso termina.
- [ ] El dominio público responde por HTTPS desde una red externa.
- [ ] Después de reconectar el servidor a otra red, se recupera el acceso sin cambiar la URL pública.
- [ ] No se abrió ningún puerto entrante ni se expusieron credenciales.
