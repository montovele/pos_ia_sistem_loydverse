# Análisis de activación segura del servidor MCP remoto

Fecha: 2026-12-10  
Proyecto: Pandemana POS (Vue 3, Express, SQLite)

## Resumen ejecutivo

El servidor MCP ya está implementado en `server/mcp-service.ts` y se registra al iniciar Express. Utiliza el transporte MCP Streamable HTTP y expone `/mcp` únicamente en loopback (`127.0.0.1`). En el entorno revisado, `POS_MCP_CLIENTS` está configurado como una lista vacía (`[]`), por lo que ningún cliente MCP está autorizado.

El sistema no permite que una IA ejecute escrituras directamente. Las operaciones de escritura se validan y guardan como propuestas; una persona autenticada con acceso a Back Office y permisos vigentes debe aprobarlas. La activación remota requiere un cliente autorizado, un proxy HTTPS administrado y una configuración específica para el cliente de IA. No es seguro ni técnicamente correcto abrir el puerto Express a Internet o permitir acceso a “cualquier IA”.

## Estado actual

- `server/index.ts` registra las rutas MCP durante el inicio del servicio.
- Express escucha en `127.0.0.1`; el endpoint local es `http://127.0.0.1:4174/mcp`.
- `POS_MCP_CLIENTS=[]`: no existen clientes MCP autorizados en el `.env` inspeccionado.
- La configuración espera un arreglo JSON propio del servidor: `id`, `token`, `user_id`, `store_ids` y `permissions`. No acepta en ese campo una configuración OAuth (`client_id`, `client_secret`, `redirect_uri`).
- Para conectar desde otra máquina se necesita un proxy HTTPS administrado que reenvíe `/mcp` al backend local. No se debe cambiar Express para escuchar en todas las interfaces ni publicar directamente el puerto 4174.
- Los cambios de configuración requieren reiniciar Express. Una configuración inválida puede impedir que el servidor inicie correctamente.

## Funcionalidades MCP existentes

### Lectura

- `get_sales_summary`: totales diarios por moneda, para un rango de hasta 31 días.
- `get_inventory_status`: agregados de inventario por sucursal.
- `list_products`: hasta 100 productos activos, con búsqueda opcional.

Las herramientas de lectura requieren el permiso `view_reports` y comprueban tanto la sucursal otorgada al cliente como el acceso actual del usuario asociado.

### Escrituras propuestas

`propose_action` admite acciones con esquemas estrictos:

- Crear una venta o solicitar un reembolso.
- Abrir/cerrar turnos y registrar movimientos de caja.
- Ajustar inventario.
- Crear o editar productos.

El endpoint MCP solo registra la propuesta, con estado pendiente y expiración de 24 horas. No ejecuta SQL arbitrario, comandos del sistema ni acciones fuera del conjunto declarado.

### Aprobación humana

La revisión se realiza en **Back Office → Integraciones → Aprobaciones MCP**. Para aprobar, el servidor vuelve a verificar la sesión, el acceso a Back Office, la sucursal y el permiso de negocio del aprobador. La propuesta se reclama de forma atómica para evitar que dos revisores la ejecuten a la vez. Rechazarla no ejecuta la acción.

Si una interrupción deja una acción en estado de ejecución incierta, debe verificarse primero el registro POS antes de proponerla otra vez.

## Controles de seguridad existentes

- Token Bearer independiente por cliente, con mínimo de 32 caracteres.
- El token se compara mediante un digest SHA-256 y comparación de tiempo constante.
- IDs de cliente y tokens únicos; sucursales y permisos explícitos.
- Validación estricta de los argumentos de las propuestas, con rechazo de propiedades no admitidas.
- Validación de usuario activo, permisos actuales y alcance de sucursal en cada solicitud.
- Separación entre autenticación del cliente MCP y sesión humana que aprueba la escritura.
- Bind de Express a loopback, dejando la exposición remota bajo control de un proxy HTTPS.

## Brechas antes de activar el flujo completo

1. **No hay cliente autorizado configurado.** `POS_MCP_CLIENTS=[]` mantiene el endpoint cerrado a clientes no registrados.
2. **Falta el punto de entrada remoto.** Para Claude u otro cliente remoto hay que disponer de un hostname HTTPS y un proxy con acceso restringido que reenvíe `/mcp` al loopback. No se conoce ni se configura desde el código del POS la infraestructura de DNS, TLS o firewall.
3. **La compatibilidad depende del cliente.** Solo puede conectarse una IA que implemente MCP Streamable HTTP y permita configurar autenticación Bearer. “Cualquier IA” no implica interoperabilidad automática.
4. **Compatibilidad del cierre MCP.** Al momento de la inspección, el esquema `shift.close` no admitía `closeReason`, aunque el cierre POS ya lo exige si hay descuadre. Tras generar este análisis, se actualizó el esquema MCP para admitirlo (máximo 500 caracteres); la ruta POS sigue siendo la autoridad que valida si el motivo es obligatorio.
5. **Permisos y usuario de integración deben definirse.** No deben reutilizarse tokens de reportes ni concederse todas las sucursales/permisos por comodidad. Se recomienda una cuenta de integración activa y dedicada, con permisos y tiendas mínimos.
6. **La aprobación humana debe mantenerse.** Quitar el paso de aprobación para hacer “autónoma” a la IA ampliaría el impacto de errores, instrucciones maliciosas o robo de credenciales; no forma parte de una activación segura.

## Plan de implementación recomendado

1. **Completado en el código local:** actualizar el esquema MCP de cierre para aceptar motivo, manteniendo el cierre de caja sujeto a las mismas reglas del POS.
2. Conservar propuestas y aprobación humana para todas las escrituras. No crear una ruta de ejecución directa desde MCP.
3. Registrar un cliente individual con secreto aleatorio de al menos 32 caracteres; guardar el secreto solo en el entorno del servidor y en el almacén seguro de credenciales del cliente aprobado.
4. Asociar el cliente a una cuenta activa dedicada, sucursales concretas y permisos mínimos. Los permisos `process_sales`, `refund_sales`, `manage_inventory` y `manage_catalog` deben concederse solo si el alcance funcional realmente los requiere.
5. Publicar MCP únicamente detrás de un proxy HTTPS administrado, con límite de acceso de red y reenvío exclusivo de `/mcp`. No exponer `/api` completo ni el puerto Express directamente.
6. Configurar por separado cada cliente compatible (por ejemplo, Claude Desktop/Claude Code u otro cliente con MCP Streamable HTTP y Bearer). No compartir tokens en chats, repositorios, frontend ni logs.
7. Validar autenticación, permisos, sucursales fuera de alcance, expiración, rechazo, aprobación y cierre con descuadre antes de habilitar el uso operativo.
8. Documentar rotación/revocación del token y procedimiento para verificar propuestas con resultado incierto.

## Decisiones necesarias para completar la activación

- Cliente MCP objetivo: Claude Desktop, Claude Code u otro cliente concreto.
- Hostname HTTPS y proxy/reverse proxy que controlará la entrada remota.
- Usuario de integración, sucursales autorizadas y permisos mínimos requeridos.
- Confirmar que todas las escrituras seguirán requiriendo aprobación humana en Back Office.

## Cambios realizados después del análisis

- `shift.close` ahora admite `closeReason` opcional con límite de 500 caracteres; el endpoint POS lo requiere cuando el conteo no concilia.
- Se añadieron pruebas para el motivo válido y el rechazo de motivos que exceden el límite.
- Se mantuvo la configuración MCP vacía y el bind de Express en loopback: estos cambios no activan ni publican el servicio.

Hasta definir el cliente, el proxy HTTPS, la cuenta, las sucursales y los permisos, el servidor debe permanecer con `POS_MCP_CLIENTS=[]` y no se debe abrir el backend a Internet. Este análisis no contiene secretos ni habilita acceso remoto.
