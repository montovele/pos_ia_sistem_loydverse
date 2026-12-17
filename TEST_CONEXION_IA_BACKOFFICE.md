# Prueba de conexión IA → Lloydverse Back Office

Fecha: 5 de diciembre de 2026

## Objetivo

Validar, sin alterar datos, que Centro de Control IA puede obtener `backoffice-summary` desde Lloydverse POS mediante HTTPS.

La prueba confirma:

- disponibilidad del POS público;
- configuración de credenciales de lectura;
- autenticación Bearer;
- alcance de sucursal;
- formato y límites del reporte;
- registro de la operación en la conexión SaaS;
- disponibilidad de la vista **IA Back Office**.

## Datos necesarios

Antes de iniciar, prepara estos datos:

- organización SaaS autorizada;
- host público: `https://pandemana.ssaxxon.com`;
- URL base SaaS: `https://pandemana.ssaxxon.com/api/ai/reports`;
- código real de sucursal activo, por ejemplo `SUC001`;
- fecha real en formato `YYYY-MM-DD`;
- token Bearer único de la organización;
- ID numérico de la sucursal incluido en `store_ids`.

No publiques el token en tickets, capturas, registros, chats ni variables `VITE_*`.

## 1. Configurar las credenciales del POS

En el entorno privado de Express configura `POS_AI_READ_CREDENTIALS`:

```dotenv
POS_AI_READ_CREDENTIALS=[{"organization_id":"id-de-organizacion","token":"TOKEN_SECRETO_UNICO_DE_AL_MENOS_32_CARACTERES","store_ids":[1]}]
```

El token debe:

- tener al menos 32 caracteres;
- coincidir con el Bearer almacenado en la conexión SaaS;
- ser único por organización;
- aparecer solamente en el entorno privado del servidor.

Reinicia Express después de guardar el entorno.

Para una comprobación segura en Windows PowerShell sin imprimir el secreto:

```powershell
$credentials = $env:POS_AI_READ_CREDENTIALS
if ([string]::IsNullOrWhiteSpace($credentials)) {
  throw "POS_AI_READ_CREDENTIALS no está configurado."
}

$entries = $credentials | ConvertFrom-Json
$entries.Count
$entries | ForEach-Object {
  [PSCustomObject]@{
    organization_id = $_.organization_id
    store_count = $_.store_ids.Count
    token_configured = (-not [string]::IsNullOrWhiteSpace($_.token))
  }
}
```

Resultado esperado:

- una entrada o más;
- `store_count` con al menos una sucursal;
- `token_configured` igual a `True`.

No ejecutes el script si sus parámetros requieren imprimir el valor de `token`.

## 2. Confirmar los servicios locales

Desde la máquina que ejecuta Lloydverse:

```powershell
curl.exe -sS -i --max-time 10 http://127.0.0.1:4174/api/health
curl.exe -sS -i --max-time 10 http://127.0.0.1:9500/
```

Esperado:

- POS Express: HTTP `200` y servicio `lloydverse-pos-api`;
- Central IA: HTTP distinto de `503`; una respuesta `401` en raíz puede ser normal si exige sesión.

Comprueba además que los puertos locales estén escuchando:

```powershell
Get-NetTCPConnection -State Listen |
  Where-Object LocalPort -In 4174,9500,9501,9502 |
  Select-Object LocalAddress,LocalPort,OwningProcess
```

Los puertos `4174`, `9500`, `9501` y `9502` deben permanecer en loopback o en el alcance privado autorizado. No los publiques directamente en Internet.

## 3. Confirmar la ruta pública

```powershell
curl.exe -sS -i --max-time 10 https://pandemana.ssaxxon.com/api/health
```

Resultado esperado: HTTP `200`.

Si responde otro estado, detén la prueba y revisa DNS, Cloudflare, túnel y el servicio Express público.

## 4. Confirmar el rechazo seguro sin credenciales

```powershell
curl.exe -sS -i --max-time 10 "https://pandemana.ssaxxon.com/api/ai/reports/backoffice-summary?date=2026-12-05&store_id=SUC001"
```

Resultados posibles:

- `503`: Express no tiene credenciales de IA configuradas;
- `401`: falta el token Bearer o no coincide;
- `400`: la fecha o `store_id` tiene formato incorrecto;
- `403`: la sucursal no está autorizada o no está activa.

Cuando se probó sin credenciales antes de configurar el entorno, el estado esperado era `503`.

## 5. Ejecutar la prueba Bearer

La forma preferida es ejecutar la prueba desde el servidor privado. El siguiente PowerShell obtiene el primer token configurado sin imprimirlo:

```powershell
$entries = ($env:POS_AI_READ_CREDENTIALS | ConvertFrom-Json)
$entry = $entries | Select-Object -First 1

$date = "2026-12-05"
$storeId = "SUC001"
$url = "https://pandemana.ssaxxon.com/api/ai/reports/backoffice-summary?date=$date&store_id=$storeId"

$response = Invoke-RestMethod `
  -Uri $url `
  -Headers @{ Authorization = "Bearer $($entry.token)"; Accept = "application/json" } `
  -Method Get `
  -SkipHttpErrorCheck

$response
```

`-SkipHttpErrorCheck` no imprime el Bearer en la salida. Si la versión de PowerShell no admite esta opción, usa `curl.exe` y conserva el token fuera de scripts versionados.

Resultado esperado:

- HTTP `200`;
- `report_type` igual a `backoffice_summary`;
- `store_id` igual a la sucursal probada;
- `period.date` igual a la fecha solicitada;
- `period.timezone` informado;
- objeto `modules`;
- arreglo vacío o datos agregados, según actividad.

Ejemplo esperado de estructura:

```json
{
  "schema_version": 1,
  "report_type": "backoffice_summary",
  "store_id": "SUC001",
  "period": {
    "date": "2026-12-05",
    "timezone": "America/Mexico_City"
  },
  "modules": {}
}
```

Los datos anteriores son ilustrativos. `modules` debe contener los módulos documentados en el contrato técnico.

## 6. Probar desde Centro de Control IA

En `https://ia.ssaxxon.com/workspace`:

1. inicia sesión en la organización que corresponde al token;
2. abre **Conexiones**;
3. selecciona la conexión POS existente o crea una conexión privada;
4. configura la URL base:

   ```text
   https://pandemana.ssaxxon.com/api/ai/reports
   ```

5. configura la autenticación **Bearer** con el token de esa organización;
6. confirma la operación:

   ```json
   {
     "id": "backoffice-summary",
     "name": "Resumen agregado de Back Office",
     "description": "Indicadores diarios agregados y sin datos personales por sucursal",
     "path": "backoffice-summary",
     "query_params": ["date", "store_id"]
   }
   ```

7. guarda y prueba con una sucursal autorizada;
8. abre Lloydverse POS;
9. inicia sesión;
10. selecciona **IA Back Office**.

En la interfaz, la operación debe aparecer como fuente disponible.

## 7. Probar una consulta real

En **IA Back Office**:

1. selecciona la sucursal correspondiente;
2. introduce la fecha real;
3. selecciona `backoffice-summary`;
4. usa una pregunta rápida compatible;
5. revisa que la respuesta cite sucursal, fecha, zona horaria y moneda;
6. confirma que no solicita ni identifica personas;
7. confirma que no afirma haber aplicado cambios.

Una prueba válida puede preguntar:

```text
Resume ventas netas, tickets, descuentos y devoluciones por moneda para esta sucursal y fecha.
```

## Matriz de resultados

| Estado | Resultado del test | Acción |
|---|---|---|
| `503` | Credenciales no configuradas | Configurar `POS_AI_READ_CREDENTIALS` y reiniciar Express |
| `401` | Token ausente o inválido | Coincidir el Bearer SaaS con el token privado |
| `400` | Fecha o sucursal mal formadas | Usar `YYYY-MM-DD` y `SUC` seguido del ID numérico |
| `403` | Sucursal fuera de alcance o inactiva | Revisar `store_ids` y la tabla `stores` |
| `413` | Respuesta superior a 128 KiB | Revisar límites o densidad de categorías |
| `200` | Conexión correcta | Continuar con pruebas SaaS e interfaz |

## Criterio de aprobación

La prueba se considera aprobada únicamente si:

- el POS público responde `200`;
- el endpoint de salud y el reporte funcionan;
- el token coincide sin aparecer en registros o capturas;
- la sucursal solicitada pertenece a `store_ids`;
- la sucursal está activa;
- `backoffice-summary` devuelve `200`;
- la operación aparece en la conexión SaaS;
- Lloydverse muestra la operación en **IA Back Office**;
- la IA separa monedas y limita sus conclusiones al resumen agregado;
- no se realizó ninguna escritura ni se identificó una persona individual.

Para los campos exactos y las reglas de interpretación, usa [CONTRATO_TECNICO_IA_BACKOFFICE.md](./CONTRATO_TECNICO_IA_BACKOFFICE.md).
