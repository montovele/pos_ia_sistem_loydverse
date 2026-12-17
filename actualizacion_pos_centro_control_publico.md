# Actualización del POS para Centro de Control IA público

Fecha: 5 de diciembre de 2026  
Estado: POS preparado para la conexión por sucursal y la fuente agregada de Back Office. Falta registrar/verificar la operación en la organización SaaS y confirmar que cada organización usa un token distinto.

## Objetivo

Actualizar la integración del punto de venta (POS) para trabajar con el Centro de Control IA publicado, manteniendo los datos y permisos separados por organización. Esta guía describe el flujo recomendado entre el POS Vue 3/Express, el espacio SaaS y el panel público.

El POS implementa el mapeo de credenciales Bearer a una organización y una lista explícita de sucursales, valida el alcance en cada ruta, y no escribe snapshots al responder los GET. La guía para conectar la IA existente está en [GUIA_CONEXION_IA_BACKOFFICE.md](./GUIA_CONEXION_IA_BACKOFFICE.md); el contrato de datos e instrucciones para el modelo están en [CONTRATO_TECNICO_IA_BACKOFFICE.md](./CONTRATO_TECNICO_IA_BACKOFFICE.md). No habilitar uso multiempresa hasta confirmar que Centro de Control IA conserva credenciales distintas por organización.

## Servicios y URL actuales

| Servicio | URL pública | Origen configurado |
|---|---|---|
| Inicio de sesión y espacio SaaS | `https://ia.ssaxxon.com/workspace` | `127.0.0.1:9501` |
| Panel de trabajo Centro de Control | `https://centrodecontrol.ssaxxon.com` | `127.0.0.1:9502` |
| POS / Lloydverse | `https://pandemana.ssaxxon.com` | `127.0.0.1:4174` |
| Panel local heredado | `http://127.0.0.1:9500` | Solo local; no usar como API pública |

Las rutas de `ia.ssaxxon.com`, `centrodecontrol.ssaxxon.com` y `pandemana.ssaxxon.com` están configuradas en el túnel Cloudflare `central-ia`. La ruta del POS no demuestra por sí sola que sus endpoints de reportes estén publicados, autenticados ni operativos: hay que validarlos antes de conectar una organización.

### Cambio de modem, Wi-Fi o dirección IP

La publicación del POS usa **Cloudflare Tunnel**, que establece conexiones salientes desde el equipo Windows hacia Cloudflare. Por eso la IP pública dinámica del modem no debe cambiar la URL ni requiere actualizar el DNS, configurar DDNS o abrir/reenviar puertos entrantes. El origen configurado del POS es `127.0.0.1:4174`: una IP nueva asignada al equipo dentro de la red Wi-Fi tampoco cambia esa dirección de loopback.

Al cambiar de modem o red sí puede interrumpirse temporalmente el acceso a Internet. El túnel debe reconectarse cuando vuelve la conectividad, siempre que `cloudflared` siga ejecutándose y la nueva red permita sus conexiones salientes. La tarea `PandemanaPOS-Publica` debe iniciar al arrancar Windows, incluso antes de iniciar sesión, y recuperarse si el API POS o `cloudflared` se detienen.

Desde la carpeta del proyecto, instala/actualiza la tarea y arráncala ahora:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\install_public_pos_task.ps1" -StartNow
```

El instalador solicita en un diálogo seguro la contraseña de la cuenta actual de Windows. Es necesaria para que el Programador de tareas ejecute el servicio al arrancar el equipo sin una sesión interactiva. No escribas la contraseña en el comando, en un archivo ni en el chat. El Programador de tareas conserva la credencial protegida por Windows; el script la mantiene solo temporalmente en memoria durante el registro. Debe usarse la misma cuenta propietaria de las credenciales DPAPI y de la configuración de Cloudflare. Si la cuenta no tiene contraseña o la contraseña no es válida, el registro falla explícitamente.

La tarea tiene disparadores de inicio de Windows y de inicio de sesión, no se detiene por inactividad, permite ejecución continua y reintenta fallos. `start_public_pos.ps1` evita iniciar supervisores duplicados, comprueba `/api/health` local y vuelve a iniciar el supervisor del API o `cloudflared` con espera incremental cuando no están disponibles. Si el puerto sigue ocupado pero la comprobación de salud falla durante 60 segundos, solo reinicia el proceso API cuando puede confirmar que pertenece a su propio supervisor; nunca termina automáticamente un proceso desconocido. `start_pos_server.ps1` reinicia Express si el proceso termina y solo aplica las contraseñas bootstrap si la base de datos aún no contiene usuarios; las recuperaciones no cambian contraseñas ni invalidan sesiones existentes.

Después de instalar, confirma que `PandemanaPOS-Publica` está `Running`, su principal usa inicio de sesión `Password`, y sus desencadenadores incluyen `At startup` y `At logon`. Prueba `http://127.0.0.1:4174/api/health` y `https://pandemana.ssaxxon.com/api/health`. El supervisor escribe eventos de recuperación en `%LOCALAPPDATA%\LoydversePOS\public-pos-supervisor.log`.

Diagnóstico, en este orden, desde el equipo donde corre el POS:

1. Confirma que el equipo tiene Internet y que Windows muestra la red nueva como conectada.
2. Comprueba el origen local del POS:

   ```powershell
   Test-NetConnection -ComputerName 127.0.0.1 -Port 4174
   Invoke-RestMethod -Uri "http://127.0.0.1:4174/api/health"
   ```

   Si el puerto no escucha o el health check falla, restaura primero el servicio POS; un problema aquí no se corrige cambiando el DNS público.

   Si el navegador reporta que un CSS devuelve `application/json` o un asset JavaScript da HTTP 500, solicita las rutas exactas de `/assets/...` localmente y verifica que respondan con `text/css` o `text/javascript`. Express resuelve ahora `dist` desde la ubicación del módulo del servidor, no desde el directorio de trabajo de la tarea. Confirma también que esos archivos existan en `dist\assets` después de la compilación.

3. Comprueba si `cloudflared` está en ejecución y el estado de las conexiones del túnel:

   ```powershell
   Get-Process -Name cloudflared -ErrorAction SilentlyContinue
   & "C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel info central-ia
   ```

   Si el POS local responde pero no hay una conexión activa del túnel, revisa la tarea `PandemanaPOS-Publica`, su historial y la salida de `cloudflared`. La tarea debe quedar en estado `Running`; si no está instalada o activa, desde la carpeta del proyecto ejecuta `powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\install_public_pos_task.ps1" -StartNow`. No arranques una segunda instancia del túnel si la tarea ya está ejecutándose.

4. Comprueba la URL pública desde el equipo y desde una red externa:

   ```powershell
   Invoke-WebRequest -Uri "https://pandemana.ssaxxon.com/api/health"
   ```

   Un fallo local del POS apunta a Express; POS local sano y túnel sin conexión apunta a `cloudflared`/red; túnel conectado pero fallo público requiere revisar la regla DNS/ruta del túnel y el host de origen. Un `401` de una ruta protegida indica que se alcanzó un servicio que exige autenticación, no que la IP pública deba actualizarse.

La nueva red debe permitir las conexiones salientes de Cloudflare Tunnel (UDP o TCP por el puerto 7844) y la resolución DNS. No abras el puerto 4174 ni los puertos locales de Centro de Control en el modem o firewall. No reemplaces `127.0.0.1` por la IP nueva observada en `ipconfig`: eso cambiaría el origen de la aplicación y no arreglaría una caída del túnel.

## Arquitectura recomendada

```text
Usuario de la organización
  ├─ inicia sesión en ia.ssaxxon.com/workspace
  ├─ selecciona la organización activa
  ├─ configura o usa una conexión POS permitida para esa organización
  └─ consulta los datos autorizados con el asistente SaaS
           │
           └─ solicitud servidor a servidor: HTTPS + Bearer + GET
                    ↓
            pandemana.ssaxxon.com / POS Express
                    ├─ deriva la organización del token Bearer único
                    ├─ valida formato, estado y alcance de la sucursal
                    └─ devuelve reportes agregados del POS

Usuario → centrodecontrol.ssaxxon.com
          Panel de tareas y trabajo de la organización, con sesión SaaS
```

La consulta a datos del POS se configura y ejecuta desde **Conexiones** en el espacio SaaS. El panel `centrodecontrol.ssaxxon.com` es el punto de acceso al trabajo departamental; no es la API de registro de integraciones del POS.

## Cambios requeridos en el POS

### 1. Mantener el POS como fuente oficial

- Vue continúa comunicándose con el Express del POS. No debe conectarse directamente a la base de datos, la carpeta SMB ni a los puertos de Centro de Control IA.
- El backend del POS calcula ventas, impuestos, descuentos, devoluciones, cierres e inventario con las reglas oficiales existentes.
- La IA analiza los resultados; no modifica ventas, precios, inventario, cierres, pagos ni datos de clientes.
- No se debe aceptar desde el navegador una ruta de archivo, consulta SQL, URL o método HTTP arbitrario.

### 2. Publicar operaciones de lectura acotadas

Express expone cinco operaciones GET autenticadas mediante tokens con alcance por sucursal. La tabla distingue las rutas existentes de las propuestas; el aislamiento SaaS entre organizaciones aún requiere credenciales distintas por organización.

| ID | Ruta relativa a la URL base | Parámetros requeridos | Estado y limitación actual |
|---|---|---|---|
| `sales-daily` | `sales-daily` | `date`, `store_id` | Existe. El GET lee un snapshot diario y responde 404 si falta; al consultar desde el asistente del POS, la interfaz lo genera antes mediante el POST autenticado de reportes. Separa monedas; `by_area` devuelve actualmente una sola fila genérica, no un desglose real por área. |
| `cash-closures` | `cash-closures` | `date`, `store_id` | Existe. GET consulta la sucursal solicitada sin escribir snapshots y omite nombres de empleados. |
| `inventory-status` | `inventory-status` | `date`, `store_id` | Existe. GET consulta las existencias de la sucursal solicitada sin escribir snapshots. |
| `operations-status` | `operations-status` | `date`, `store_id` | Existe. GET calcula turnos abiertos y productos con bajo inventario para la sucursal solicitada, sin escribir snapshots. |
| `backoffice-summary` | `backoffice-summary` | `date`, `store_id` | Existe. GET devuelve agregados de ventas, caja, inventario, compras, traspasos, personal, recuentos, descuentos y lealtad; excluye datos personales y no escribe. |
| `sales-by-area` | `sales-by-area` | `date`, `store_id` | No implementada. No registrarla hasta crear y probar su endpoint. |

Alcance y limitaciones para el uso multiempresa:

- `POS_AI_READ_CREDENTIALS` vincula cada token único con `organization_id` y `store_ids` numéricos. Cada GET valida el token, el formato y el alcance de sucursal, y rechaza sucursales inactivas.
- El token heredado `POS_AI_READ_TOKEN` por sí solo ya no autoriza lecturas; debe existir una credencial coincidente en `POS_AI_READ_CREDENTIALS`. `configure-pos` también comprueba que esa credencial cubra las sucursales autorizadas de la cuenta administradora.
- El POS no recibe un identificador de tenant confiable desde Centro de Control IA: la identidad de organización se deriva exclusivamente del token. Por ello, si Centro de Control IA entrega el mismo token a dos organizaciones, el POS no puede distinguirlas. Registrar un token único por organización y validar el aislamiento en el servicio SaaS es requisito previo para multiempresa.
- Los IDs de sucursal con formato incorrecto ya no se mapean a la sucursal 1. `inventory-status` y `operations-status` ahora filtran por la sucursal autorizada.

Requisitos de cada endpoint:

- Validar `date` como fecha real `YYYY-MM-DD`; aplicar y documentar la zona horaria del POS.
- Validar `store_id` contra la lista autorizada del token. Esta validación está implementada en POS; el aislamiento entre organizaciones también debe conservarse en Centro de Control IA.
- Devolver JSON con fecha de generación, periodo, moneda, sucursal, unidades, estados y valores faltantes explícitos. `sales-daily` separa los totales por moneda; `backoffice-summary` también agrupa los importes por moneda donde corresponde.
- Devolver errores HTTP no exitosos ante falta de autenticación, filtros inválidos, tienda no autorizada, reporte inexistente o falla del POS.
- Responder con datos agregados; excluir datos personales y de pago que no sean necesarios. `cash-closures` ya no incluye el nombre de empleado.
- Aplicar límites de tamaño y tiempo de respuesta. Los cinco GET de IA son lecturas sin escrituras. `sales-daily` lee un snapshot previamente generado por el flujo operativo explícito.

La guía técnica existente describe el contrato JSON, la carpeta de reportes y validaciones del POS: [integracion_punto_venta_vue3_express_reportes.md](./integracion_punto_venta_vue3_express_reportes.md).

### 3. Separar credenciales y datos por organización

Para una sola organización, usar un token de lectura dedicado. Si el mismo POS sirve a varias organizaciones:

1. Asignar credenciales distintas por organización o credenciales OAuth con alcance equivalente.
2. En Express, asociar cada credencial con el tenant y las sucursales que puede consultar.
3. Derivar el alcance de la credencial validada; nunca autorizar una organización usando únicamente un `tenant_id` o `store_id` enviado por el cliente.
4. Probar que una credencial de la organización A no pueda obtener datos de la organización B, aunque cambie los parámetros.
5. Rotar y revocar credenciales sin afectar a otras organizaciones.

Configurar los secretos en el gestor de secretos o entorno del servicio Express, nunca en Vue, en archivos de configuración públicos, en OpenAPI ni en los logs. La cuenta Express debe tener acceso mínimo a la carpeta POS que necesita.

### 4. Registrar la conexión en el SaaS

Un administrador de la organización debe:

1. Iniciar sesión en [ia.ssaxxon.com/workspace](https://ia.ssaxxon.com/workspace).
2. Seleccionar la organización correcta y confirmar que su membresía permite **Conexiones**. En la configuración actual, los planes `pilot`, `equipo`, `empresa` y `enterprise` la incluyen; `inicio` no.
3. Abrir **Conexiones** y registrar el POS con la URL base:

   ```text
   https://pandemana.ssaxxon.com/api/ai/reports
   ```

   Usar esa URL solo después de comprobar que es el host correcto y que responde con HTTPS válido desde el servidor de Centro de Control IA.

4. Introducir el token Bearer único para esa organización en el formulario HTTPS. El mismo token debe aparecer en una credencial de `POS_AI_READ_CREDENTIALS` con sus sucursales permitidas. Elegir **Compartida con la organización** solo si el aislamiento de conexiones del SaaS está confirmado; **Privada para mi usuario** limita la conexión a su propietario.
5. Registrar únicamente las cinco operaciones implementadas. Para la sección de IA Back Office, incluir `backoffice-summary`. No registrar `sales-by-area`: su ruta no existe todavía. Todas las rutas actuales requieren `date` y `store_id`.
6. Probar cada operación con una fecha y sucursal autorizadas. Revisar el resultado y validar sus totales contra el POS.

Las conexiones SaaS se guardan por organización; el token se cifra en el servidor y no vuelve a mostrarse en la lista. No copiar el mismo registro a otra organización sin revisar el alcance de sus credenciales.

Ejemplo de las cinco operaciones implementadas:

```json
[
  {
    "id": "sales-daily",
    "name": "Ventas del día",
    "description": "Totales diarios de venta por tienda",
    "path": "sales-daily",
    "query_params": ["date", "store_id"]
  },
  {
    "id": "cash-closures",
    "name": "Cierres de caja",
    "description": "Estado y diferencias de cierres por tienda",
    "path": "cash-closures",
    "query_params": ["date", "store_id"]
  },
  {
    "id": "inventory-status",
    "name": "Estado de inventario",
    "description": "Existencias y productos bajo mínimo por tienda",
    "path": "inventory-status",
    "query_params": ["date", "store_id"]
  },
  {
    "id": "operations-status",
    "name": "Estado operativo",
    "description": "Incidentes y procesos pendientes por tienda",
    "path": "operations-status",
    "query_params": ["date", "store_id"]
  },
  {
    "id": "backoffice-summary",
    "name": "Resumen agregado de Back Office",
    "description": "Agregados diarios sin datos personales para los módulos operativos de la sucursal",
    "path": "backoffice-summary",
    "query_params": ["date", "store_id"]
  }
]
```

### 5. Consultar y revisar

Desde el espacio SaaS, seleccionar las operaciones POS necesarias, proporcionar filtros aprobados y formular una pregunta concreta. La respuesta debe identificar sus fuentes, periodo y limitaciones. Revisar los datos contra el POS antes de usarlos para decisiones financieras u operativas.

El panel público `centrodecontrol.ssaxxon.com` requiere una sesión SaaS activa. Si se abre sin sesión, un `401` es esperado. El inicio de sesión comienza en el espacio SaaS; no crear una segunda contraseña para el panel. Esto es independiente de la autenticación Bearer que el POS debe validar en sus rutas de reportes.

## Cambios que no se deben hacer

- No cambiar `CENTRAL_AI_URL` a `https://centrodecontrol.ssaxxon.com` ni al puerto `9502` para registrar el POS.
- No exponer `127.0.0.1:9500`, `9501` o `9502` directamente a Internet ni abrirlos en el firewall.
- No usar desde el POS el antiguo registro automático en `POST /api/integrations` para el flujo público multiempresa. Ese API pertenece al panel local heredado; la instancia pública bloquea las integraciones globales para impedir filtraciones entre organizaciones.
- No guardar el token Bearer en el cliente Vue ni enviarlo en solicitudes desde el navegador.
- No usar el token de lectura para escrituras. Reembolsos, ajustes de inventario, cambios de precio, cierres o publicaciones de reportes requieren un diseño separado, permisos explícitos, confirmación humana y auditoría.

## Precaución con la sesión entre subdominios

El código SaaS solo añade el atributo `Domain` a la cookie cuando `CENTRAL_COOKIE_DOMAIN` está configurado y coincide con el host de la solicitud. Si se configura `ssaxxon.com`, el navegador puede enviar esa cookie a subdominios como el POS; no se debe asumir que está configurado así sin revisar la respuesta `Set-Cookie` del entorno publicado. La cookie es `HttpOnly`, `Secure` por defecto y `SameSite=Strict`. En cualquier configuración, Express del POS debe:

- No usar la cookie SaaS como autenticación del POS ni aceptar sus valores como prueba de identidad.
- No registrar ni devolver encabezados `Cookie` en logs, errores, respuestas o telemetría.
- Mantener la autenticación propia del POS y validar su sesión con sus mecanismos actuales.
- No reenviar cookies recibidas a otros servicios.

Si se necesita inicio de sesión único entre el POS y SaaS, diseñar una integración OIDC/OAuth con validación de emisor, audiencia, firma y expiración. No implementar SSO confiando directamente en la cookie del navegador.

## Pruebas de aceptación antes de habilitar datos reales

- [ ] `https://pandemana.ssaxxon.com` presenta certificado válido y llega al Express esperado.
- [ ] `PandemanaPOS-Publica` inicia al arrancar Windows antes del inicio de sesión y conserva los disparadores de inicio de sesión como respaldo.
- [ ] Si Express o `cloudflared` terminan, el supervisor registra el fallo y los vuelve a iniciar con espera incremental, sin crear instancias duplicadas.
- [ ] Tras reconectar el equipo a otra red o cambiar la IP pública, la URL permanece igual y Cloudflare Tunnel recupera sus conexiones salientes sin abrir puertos entrantes.
- [ ] Cada operación devuelve JSON correcto para fechas y tiendas autorizadas.
- [ ] Token ausente o inválido produce `401`; si no hay credenciales con alcance configuradas, la API informa explícitamente el error de configuración (`503`).
- [ ] Una sucursal fuera del alcance o inactiva produce `403`; el formato inválido produce `400`.
- [ ] Un token de una organización no puede leer sucursales fuera de su lista configurada.
- [ ] Fechas inválidas se rechazan; los endpoints solo sirven las rutas registradas.
- [ ] Los `GET` no escriben snapshots ni modifican el POS.
- [ ] Los totales se comparan con el POS, incluidos descuentos, devoluciones, impuestos, cierres, moneda y zona horaria.
- [ ] La conexión está asociada a la organización correcta y es visible según su alcance compartido/privado.
- [ ] Los registros no contienen tokens, cookies de sesión ni datos personales innecesarios.
- [ ] Se han definido rotación de token, monitoreo, respaldo y procedimiento de revocación.

## Estado conocido y pendientes

- La configuración documentada del túnel dirige `pandemana.ssaxxon.com` a `127.0.0.1:4174`; confirmar que esa aplicación sea el POS previsto. Una IP pública nueva no requiere cambiar ese origen ni la URL del SaaS.
- En la última verificación, el API local y `https://pandemana.ssaxxon.com/api/health` respondieron HTTP 200. Sin embargo, la tarea instalada aún usaba un disparador interactivo de inicio de sesión, por lo que un reinicio de Windows sin inicio de sesión no garantizaba la publicación. Ejecutar el instalador actualizado con `-StartNow` es necesario para registrar el inicio al arrancar y habilitar la recuperación supervisada.
- La integración local anterior se registró contra `http://127.0.0.1:4174/api/ai/reports`. Esa dirección no es válida como URL base para una conexión SaaS compartida.
- La documentación previa reportó que `POS_AI_READ_TOKEN` no estaba configurado en el proceso Windows de IA y que `\\FS01\Operaciones\POS\reportes` no estaba accesible en la última comprobación. Esos estados deben revisarse; no se consideran resueltos por la publicación del nuevo subdominio.
- El mapeo acepta únicamente `SUC<número>` con ID positivo y seguro. Cada respuesta valida que el token incluya ese ID y que la sucursal esté activa.
- `sales-daily` conserva su GET de solo lectura y devuelve `404` si falta el snapshot. El asistente del POS genera explícitamente el snapshot con `POST /api/reports/daily/generate` antes de consultar esa fuente. `sales-by-area` no tiene endpoint implementado, y el campo `by_area` de `sales-daily` no es un desglose por área.
- No se deben migrar datos históricos de `C:\AI` al POS ni a una organización SaaS sin una solicitud y un plan de migración aprobados.

## Referencias

- [Publicación y acceso al Centro de Control IA](./publicacion_ia_ssaxxon.md)
- [Integración técnica POS Vue 3 + Express](./integracion_punto_venta_vue3_express_reportes.md)
- [Conectar sistemas Vue 3 + Express](./conectar_sistemas_vue3_express.md)
