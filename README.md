# Loydverse POS

Sistema POS de demostración desarrollado con Vue 3, TypeScript, Express y SQLite. Incluye punto de venta, catálogo, inventario, ventas, reembolsos, clientes, turnos, tiendas, empleados, informes, auditoría y conexión segura con Centro de Control IA.

En **Back Office → Configuración → Funciones** se resumen las capacidades locales y sus limitaciones. No es una comparación de planes o licencias de Loyverse: sus módulos están organizados por separado. Los respaldos de esa vista son snapshots operativos JSON por sucursal, no una copia completa de la base ni una herramienta de restauración.

Los errores de ejecución de la aplicación (Vue/JavaScript, avisos de error nativos y fallos de carga o impresión en Android) se envían al servidor cuando existe una sesión autenticada. Los reportes pendientes se conservan localmente y se reintentan al recuperar la conexión o la sesión. Los administradores pueden revisarlos en **Back Office → Logs → Errores de la app**. Se sanean credenciales, no se adjuntan recibos ni payloads de ventas y los logs se conservan hasta 90 días.

Los errores HTTP y las excepciones de cualquier endpoint `/api/` se registran en **Superadministrador → Logs**. El registro guarda método, ruta sin parámetros de consulta, estado, duración, mensaje de error y, cuando existe, stack saneado; no guarda cuerpos de solicitudes/respuestas, cookies ni credenciales. Los eventos se eliminan después de 7 días y solo el superadministrador puede consultarlos.

En **Superadministrador → Logs → Correo** se consultan los intentos de envío de códigos de alta, verificación de correo y recuperación de acceso, con resultado SMTP y códigos diagnósticos acotados. No se guardan destinatarios, códigos de verificación, mensajes ni contenido del correo; los eventos se conservan 30 días y solo el superadministrador puede consultarlos.

## Planes y facturación SaaS

Cuando una función no está incluida en el plan, se muestra un aviso global con acceso a **Planes y facturación**; el aviso se cierra automáticamente. Los administradores de organización pueden abrir el Stripe Billing Portal desde esa vista. Configura Billing Portal en Stripe para permitir los cambios de suscripción que quieras ofrecer y define `STRIPE_SECRET_KEY` y `FRONTEND_URL` en el servidor. El portal requiere una suscripción vinculada a un cliente de Stripe; las pruebas locales sin cliente de Stripe no pueden abrirlo.

Las cuentas nuevas reciben 11 productos de prueba con existencias para explorar el POS y el Back Office; al iniciar la prueba de 14 días también se aprovisiona el catálogo si aún no existe. Cuando se cargue el catálogo real, un administrador puede retirarlos en **Back Office → Configuración → Productos de prueba**. La acción requiere confirmación, afecta únicamente los productos demo de esa cuenta y conserva ventas e historial.

## Producciones

En **Back Office → Administración de inventario → Producciones** se administran recetas locales y se registran operaciones de producción o desmontaje, cada una con hasta 100 artículos distintos. La producción consume ingredientes y suma productos terminados; el desmontaje consume un producto terminado y devuelve los componentes definidos por su receta. Cada operación y sus movimientos de inventario se guardan atómicamente. El historial incluye búsqueda por número, artículo o nota; filtros por sucursal, estado y tipo; paginación; detalle de artículos, SKU, movimientos y costos estimados; exportación CSV; impresión o guardado en PDF; duplicado de operaciones e impresión de etiquetas. Los SKU se guardan como snapshot en operaciones nuevas; los registros históricos previos conservan el SKU vacío cuando no se puede recuperar el valor de forma fiable. El costo unitario del producto terminado se estima con los últimos costos de recepción conocidos de sus ingredientes en esa sucursal y se conserva como snapshot; no es una valoración contable. Las reversiones solo se permiten cuando se conserva el desglose original y hay existencias suficientes para restaurar el inventario.

Las migraciones agregan transacciones para agrupar órdenes anteriores y las vinculan como operaciones de producción. Las producciones, desmontajes y recetas siguen siendo locales: no hay un recurso de producción en la API de Loyverse y estas operaciones no se envían a esa plataforma.

## Proveedores

En **Back Office → Administración de inventario → Proveedores** se pueden registrar el nombre, persona de contacto, teléfono, correo, sitio web, dirección estructurada y notas. La búsqueda incluye esos datos y el listado pagina los resultados. El domicilio de proveedores existentes se conserva y se muestra como dirección principal; los proveedores vinculados a órdenes de compra se archivan en lugar de eliminarse para preservar el historial.

## Órdenes de transferencia

En **Back Office → Administración de inventario → Órdenes de transferencia** se pueden filtrar órdenes por estado, sucursal de origen y destino, y buscar por número, referencia, anotaciones, nombre o SKU de artículo. El listado permite ordenar y paginar, y muestra fecha de la orden, última recepción, estado y cantidades agrupadas por unidad para no sumar unidades incompatibles. Cada orden tiene una ficha con quién la creó, sucursales, anotaciones, fechas y desglose de artículos. La sucursal de destino puede registrar recepciones parciales indicando cantidades por artículo; el servidor valida que no excedan lo enviado y registra inventario y movimientos de forma transaccional.

Al crear un borrador se puede indicar fecha, destino, referencia, notas y artículos. La importación CSV acepta una columna de SKU o nombre de artículo y una de cantidad; las filas se validan contra el catálogo y las cantidades repetidas del mismo producto se consolidan. La vista previa muestra existencias actuales en origen y destino, pero no reserva inventario: las existencias del origen vuelven a validarse al enviar el traspaso.

## Ajustes de stock

En **Back Office → Administración de inventario → Ajustes de stock** se pueden registrar varios artículos en un mismo ajuste para la sucursal activa. Los motivos disponibles son recibir artículos, recuento de inventario, pérdida y daño; recibir suma cantidades, pérdida/daño retiran stock y el recuento registra el stock físico contado. Cada documento conserva sus notas, usuario, fecha, tienda, cantidades anterior/final y movimientos vinculados. La búsqueda incluye número de ajuste, motivo, anotaciones, artículo y SKU. Los movimientos antiguos que no estaban agrupados permanecen consultables como historial individual. Crear ajustes requiere el permiso `manage_inventory` y las existencias no pueden quedar negativas.

## Historial de inventario

En **Back Office → Administración de inventario → Historial de inventario** se consultan movimientos con rango de fechas, búsqueda por artículo/SKU y paginación. Los administradores pueden filtrar por sucursales accesibles y colaborador; los movimientos se filtran por categorías de motivo. Las entradas recibidas, incluidos proveedor y costo, solo están disponibles con `manage_inventory`. Cada listado permite exportar los resultados filtrados a CSV, hasta 10,000 filas por exportación. Los movimientos y entradas nuevos guardan la unidad y existencia final como snapshots; los registros históricos previos conservan esos campos vacíos cuando no se pueden reconstruir con fiabilidad. La búsqueda no incluye código de barras porque el esquema local no lo conserva.

## Valoración de inventario

En **Back Office → Administración de inventario → Valoración de inventario** se consulta el inventario actual de la sucursal activa. La vista incluye búsqueda por artículo, SKU y categoría; filtro por categoría; exportación CSV; y paginación. Muestra existencias, último costo de compra conocido, valor estimado del inventario, valor de venta, beneficio potencial y margen. El inventario se valora solo con costos registrados y agrupados por moneda; el beneficio se calcula únicamente cuando el costo está en la moneda de venta y el artículo tiene precio fijo. Las existencias negativas y los precios variables se excluyen de los cálculos correspondientes.

Las variantes con existencias se muestran por separado y heredan el costo más reciente del artículo principal, porque las recepciones locales no registran costos específicos por variante. La valoración usa existencias actuales y el último costo conocido: no reconstruye valores por fecha, no convierte monedas ni representa un costo promedio ponderado o una valoración contable.

## Recuentos de inventario

En **Back Office → Administración de inventario → Recuentos de inventario**, los usuarios con `manage_inventory` pueden iniciar recuentos completos o parciales para la sucursal activa, y cancelar un recuento abierto sin modificar existencias. Los recuentos parciales permiten seleccionar artículos por búsqueda, categoría o proveedor asociado a órdenes de compra; ambos tipos admiten notas de hasta 500 caracteres. El inventario esperado, SKU, unidad y último costo de recepción con moneda se guardan como snapshot al iniciar. Las diferencias de existencias se aplican de forma transaccional al finalizar, solo después de guardar todas las cantidades. La diferencia de coste se estima por línea como variación física por último costo conocido; en artículos con variantes se usa el costo del producto base y se omite si no hay costo/moneda disponible. El historial permite buscar y paginar hasta 200 recuentos recientes, consultar el detalle de recuentos finalizados o cancelados y exportarlo como CSV o imprimirlo/guardarlo en PDF desde el navegador.

## Tarjetas de asistencia

En **Back Office → Personal → Tarjetas de asistencia**, los usuarios consultan sus propios marcajes; los administradores pueden filtrar por fechas, sucursal y empleado, paginar los resultados y ver totales del periodo completo, independientes de la página visible. Los administradores también pueden registrar tarjetas manuales cerradas. El servidor valida que la salida sea posterior a la entrada y no futura, que el empleado tenga acceso a la sucursal y que el intervalo no se traslape con otro marcaje; la creación se audita y no hay edición ni borrado manual desde esta vista.

En **Back Office → Personal → Total de horas trabajadas**, el informe se filtra por periodo, sucursal y empleado; muestra los totales agrupados por empleado y sucursal, con conteo de marcajes, total del periodo, paginación y exportación CSV. Las entradas abiertas se calculan hasta la última actualización. Los usuarios no administradores solo consultan sus propios marcajes de la sucursal activa. Estas vistas no modifican ni sincronizan registros con Loyverse.

## Integración con Loyverse

En **Back Office → Integraciones → Loyverse**, un administrador puede autorizar una conexión OAuth 2.0 de solo lectura y ejecutar una sincronización completa bajo demanda. La copia local incluye los recursos públicos de la API v1.0: comercio, tiendas, artículos y variantes, categorías, modificadores, descuentos, clientes, empleados, impuestos, proveedores, inventario, métodos de pago, dispositivos TPV, recibos, turnos y webhooks. La paginación, los límites de API y las respuestas parciales se controlan en el servidor; un recurso que falla no provoca que se borren sus registros. Al completar correctamente la lectura de clientes, los registros que Loyverse ya no devuelve se eliminan del espejo para respetar su política de datos personales. Las respuestas de recibos no conservan detalles de pago ni datos de tarjeta.

Además del espejo, las categorías, tiendas, artículos, variantes y existencias compatibles se proyectan al catálogo operativo del POS. Las tiendas se vinculan por nombre; si no existe una coincidencia, se crea la tienda y se concede acceso al administrador que inició la sincronización. Los artículos existentes se vinculan por SKU y se actualizan en precio/stock; los no coincidentes se agregan y los artículos locales ausentes en Loyverse se conservan. Se registra un vínculo estable por ID externo para que futuras sincronizaciones actualicen el mismo registro. Los artículos con precio variable permanecen en el espejo. Los artículos vendidos por peso solo se proyectan si ya coinciden con un producto local cuya unidad base sea de masa; así no se asigna `kg` o `lb` por suposición. Los niveles fraccionarios de inventario se proyectan cuando son válidos para la unidad base configurada. Los artículos de Loyverse sin control de stock se importan marcados para permitir ventas sin reducir existencias. Los recibos, clientes, empleados, turnos, impuestos y otros recursos incompatibles permanecen en el espejo y no alteran las operaciones locales.

## Unidades y cantidades fraccionarias

El catálogo permite unidades de masa (`mg`, `g`, `kg`, `oz`, `lb`), volumen (`mL`, `L`, cucharadita, cucharada, taza, `fl oz`) y conteo (`pieza`, `unidad`, `docena`). Bolsas, paquetes, cajas, charolas, moldes y lotes se configuran como empaques alternativos indicando cuántas unidades base contienen. Las conversiones automáticas solo se realizan dentro de la misma dimensión o mediante el factor explícito de un empaque; no se convierten masa y volumen entre sí. Las cantidades admiten hasta cinco decimales en el POS y en inventario, recepciones, ajustes, conteos, variantes, compras, traspasos, recetas, producción, desmontajes y reembolsos. Las unidades discretas siguen requiriendo cantidades enteras. Los precios e importes monetarios conservan dos decimales. La unidad base no puede cambiarse mientras haya existencias, el artículo forme parte de una receta o esté en un recuento abierto.

Antes de la primera importación operativa desde una base SQLite en archivo, el servidor crea una copia consistente en `server/backups/loyverse/`. Conserva esa copia y protege la carpeta con los mismos permisos que la base de datos.

La sincronización es manual (pull); no configura webhooks entrantes ni replica automáticamente cambios futuros. Desconectar OAuth conserva la copia ya descargada. El POS no escribe datos en Loyverse y las producciones/desmontajes permanecen locales.

Para habilitar la conexión, registra una aplicación en el [portal de desarrolladores de Loyverse](https://developer.loyverse.com/apps), configura como URL de retorno la misma que tendrá `LOYVERSE_REDIRECT_URI` y agrega al `.env` del servidor. En desarrollo con Vite, la URL de retorno suele ser `http://127.0.0.1:4173/api/loyverse/oauth/callback`; en producción registra exactamente la URL HTTPS pública:

```dotenv
LOYVERSE_CLIENT_ID=<id-de-la-aplicacion>
LOYVERSE_CLIENT_SECRET=<secreto-de-la-aplicacion>
LOYVERSE_REDIRECT_URI=https://pandemana.ssaxxon.com/api/loyverse/oauth/callback
LOYVERSE_TOKEN_ENCRYPTION_KEY=<clave-aleatoria-de-32-bytes-en-base64>
```

Genera la clave de cifrado en el servidor con `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. Guarda `client_secret` y la clave únicamente en el entorno del servidor; nunca uses variables `VITE_*` ni las compartas en el chat. Los tokens OAuth se guardan cifrados con AES-256-GCM. Mantén una copia segura de la clave: cambiarla sin volver a autorizar impide descifrar los tokens guardados. Los datos sincronizados quedan en la base SQLite del POS, visibles solo mediante rutas de administrador; protege también el archivo y sus respaldos con los permisos del servidor. Reinicia Express al modificar `.env`. El administrador debe conceder los permisos de lectura solicitados por OAuth para los recursos que desea sincronizar.

## Requisitos

- Windows 10 o Windows 11.
- Node.js 22.5 o posterior (requerido por `node:sqlite`).
- npm.
- Navegador moderno.
- Opcional: Centro de Control IA ejecutándose en `127.0.0.1:9500`.
- Opcional: carpeta SMB/UNC para reportes compartidos.

Comprobar Node.js:

```powershell
node --version
npm --version
```

## Instalación

Desde PowerShell, situado en la carpeta del proyecto:

```powershell
cd "C:\Users\ANUNCIO E IMAGEN\Documents\lloydverse"
npm install
```

## Configuración

La configuración del servidor se guarda en `.env`, ubicado en la raíz del proyecto:

```text
C:\Users\ANUNCIO E IMAGEN\Documents\lloydverse\.env
```

No pongas secretos en variables `VITE_*`: Vite las incluye en el navegador. `VITE_COMMUNITY_URL` es una dirección HTTPS pública opcional para habilitar el enlace Comunidad; se fija al compilar el cliente. Las demás variables siguientes son consumidas únicamente por Express.

```dotenv
PORT=4174
CENTRAL_AI_URL=http://127.0.0.1:9500
POS_REPORTS_ROOT=C:\lloydverse\reportes
POS_AI_READ_TOKEN=<secreto-aleatorio>
POS_BOOTSTRAP_ADMIN_PASSWORD=<contraseña-administrador-12-caracteres>
POS_BOOTSTRAP_CASHIER_PASSWORD=<contraseña-cajero-12-caracteres>
POS_COOKIE_SECURE=true
POS_CORS_ORIGINS=https://pos.example.com
NODE_ENV=production
```

### Recuperación de acceso por correo

`MailEngine` se ejecuta como módulo interno del servidor POS; no requiere iniciar ni desplegar un backend aparte. Para enviar los códigos, configura `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` y `SMTP_PASS` en el `.env` de la raíz, tomando los nombres de `.env.example`. `SMTP_FROM` es opcional y, si falta, se usa `SMTP_USER` como remitente. Sin la configuración SMTP, la solicitud devuelve un aviso de servicio no configurado y no consulta cuentas. No guardes estas credenciales en el frontend ni las publiques.

La página pública permite solicitar el alta de una organización SaaS. El usuario verifica el correo con un código antes de crear la cuenta propietaria y su primera sucursal; después inicia sesión automáticamente. Para cuentas ya existentes, **Verificar mi correo** permite confirmar el correo ingresado por un administrador. Cambiar el correo de un empleado reinicia su estado de verificación. Los códigos duran 10 minutos, tienen un máximo de cinco intentos y las solicitudes de reenvío están limitadas. Si una cuenta tiene varias sucursales asignadas, se elige una después de validar usuario y contraseña.

El flujo de recuperación solicita usuario y correo, envía un código de un solo uso y, al cambiar la contraseña, revoca las sesiones existentes. Las solicitudes responden con un mensaje genérico para no revelar si una cuenta existe. Endpoints públicos: `POST /api/auth/register`, `/api/auth/register/resend`, `/api/auth/register/verify`, `/api/auth/email-verification/request`, `/api/auth/email-verification/confirm`, `/api/auth/recovery/request` y `/api/auth/recovery/reset`.

### Moneda del sistema

Un administrador puede elegir **MXN** o **USD** desde **Configuración** en el panel. Antes de aplicar el cambio, el POS consulta la cotización USD/MXN de Frankfurter y muestra su fecha; se requiere conexión a Internet. La cotización puede consultarse aunque haya turnos abiertos, pero es necesario cerrarlos y actualizar la cotización antes de aplicar el cambio. Al confirmar, convierte en una transacción los precios vigentes de productos, variantes y modificadores. Las ventas, compras, costos recibidos y turnos históricos conservan su importe y moneda original, y los reportes separan los totales por moneda.

### Variables

#### `PORT`

Puerto HTTP de Express.

Valor predeterminado:

```text
4174
```

Si se cambia, actualiza el proxy de `vite.config.ts` y reinicia el proyecto.

#### `CENTRAL_AI_URL`

URL loopback del motor de Centro de Control IA.

```text
CENTRAL_AI_URL=http://127.0.0.1:9500
```

No publiques el puerto `9500` ni habilites CORS para él.

#### `POS_REPORTS_ROOT`

Directorio absoluto donde Express escribe snapshots JSON.

Para una carpeta local:

```dotenv
POS_REPORTS_ROOT=C:\lloydverse\reportes
```

Para una carpeta SMB administrada por TI:

```dotenv
POS_REPORTS_ROOT=\\FS01\Operaciones\POS\reportes
```

La cuenta de servicio que ejecuta Express debe tener permisos de lectura y escritura únicamente sobre esta carpeta.

Si no se configura la variable, Express usa:

```text
server\reports
```

#### `POS_AI_READ_TOKEN`

Token secreto compartido entre Express POS y Centro de Control IA. Debe almacenarse en ambos procesos, sin agregarlo al navegador ni al repositorio.

Generar un token nuevo en PowerShell:

```powershell
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$rng.Dispose()
[Convert]::ToBase64String($bytes)
```

Este comando imprime un token. Copia el resultado solamente en el archivo `.env` del POS y en la variable de entorno de proceso `POS_AI_READ_TOKEN` de Centro de Control IA.

Ejemplo:

```dotenv
POS_AI_READ_TOKEN=EL_VALOR_GENERADO
```

Después de cambiar el token, reinicia Express y Centro de Control IA.

#### `POS_AI_READ_CREDENTIALS`

Configura un arreglo JSON con credenciales únicas, cada una vinculada a un identificador de organización y a una lista explícita de IDs numéricos de sucursales:

```dotenv
POS_AI_READ_CREDENTIALS=[{"organization_id":"mi-organizacion","token":"EL_MISMO_TOKEN_SECRETO","store_ids":[1,2]}]
```

El elemento que contiene el mismo token de `POS_AI_READ_TOKEN` se utiliza al registrar la integración desde el POS. Incluye ahí todas las sucursales autorizadas de la cuenta administradora que la registra. Las sucursales se validan nuevamente en cada consulta; un formato de sucursal no numérico o un ID fuera del alcance se rechaza.

Los endpoints GET de reportes construyen sus resultados desde la base de datos y no escriben snapshots ni otros datos. El reporte de ventas diarias continúa leyendo el snapshot creado por el flujo operativo de reportes. `backoffice-summary` entrega agregados por sucursal para ventas, caja, inventario, compras, traspasos, personal (solo conteos/horas), recuentos, descuentos y lealtad; excluye nombres, contactos, IDs personales y notas libres. Para usarlo desde la vista del POS, registra la operación `backoffice-summary` con `date` y `store_id` en la integración local `POS Operaciones`; para consultas desde el asistente SaaS, agrégala a la conexión de esa organización. Reinicia Express después de cambiar variables de entorno y guarda los secretos únicamente en el servidor.

### Servidor MCP del POS

Express ofrece un endpoint MCP con transporte Streamable HTTP en `http://127.0.0.1:4174/mcp`. Usa el SDK oficial, escucha solo en loopback y exige un Bearer independiente por cliente. El asistente actual no se conecta automáticamente: usa el servicio independiente `CENTRAL_AI_URL` y no se ha configurado como cliente MCP. Para conectar un cliente MCP remoto, usa un proxy HTTPS administrado que reenvíe `/mcp` a este backend; no expongas directamente el puerto Express ni abras el servidor a todas las interfaces.

Los administradores también pueden configurar clientes desde **Back Office → Integraciones → Aprobaciones MCP**: la pantalla muestra el endpoint y el transporte, permite elegir un usuario, sucursales y permisos, y genera una credencial revocable. El token se muestra una sola vez; la base de datos conserva únicamente su hash. La pantalla nunca devuelve tokens de clientes existentes. Los clientes creados por entorno siguen siendo compatibles y se muestran como configuración de solo lectura.

La sección **Back Office → Integraciones → Métricas MCP** presenta solicitudes autenticadas, llamadas de herramientas, actividad por cliente y día, errores/rechazos, propuestas, filtros por fechas/cliente y un historial paginado. Solo registra metadatos de actividad (sin bearer tokens ni payloads). Por el transporte HTTP sin sesión persistente, “Activo reciente” indica actividad observada durante los últimos cinco minutos, no una conexión abierta. El historial nuevo comienza desde la publicación de esta función; no reconstruye llamadas anteriores.

Como alternativa, configura `POS_MCP_CLIENTS` en el entorno de Express como una lista JSON. Vincula cada token a un usuario POS activo, sucursales autorizadas y permisos explícitos que también estén concedidos al usuario:

```dotenv
POS_MCP_CLIENTS=[{"id":"cliente-local","token":"REEMPLAZAR_POR_UN_SECRETO_ALEATORIO_DE_32_CARACTERES_O_MAS","user_id":1,"store_ids":[1],"permissions":["view_reports","process_sales","refund_sales","manage_inventory","manage_catalog"]}]
```

Genera un token único en PowerShell y guárdalo de forma segura, tanto en el `.env` del POS como en la configuración Bearer del cliente MCP:

```powershell
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$token = [Convert]::ToBase64String($bytes)
$token
```

No uses el token de reportes IA, no incluyas credenciales en el código fuente, bundles estáticos, chats o logs, y no las compartas. El panel autenticado de administración solo muestra el token recién generado una vez; no vuelve a entregar tokens guardados. Usa IDs numéricos de `users` y `stores`; concede solo las sucursales y permisos indispensables. Las herramientas `get_sales_summary`, `get_inventory_status` y `list_products` son de lectura. `call_pos_api` habilita operaciones CRUD, reportes, exportaciones, ventas, inventario, clientes, recetas, producciones y ajustes POS mediante una lista explícita de rutas; cada llamada requiere el permiso del cliente y del usuario, y valida la sucursal elegida y los filtros de sucursal. También conserva los validadores, controles de rol y auditoría de la API POS. Operaciones financieras/destructivas se ejecutan directamente solo cuando la ruta está permitida y el cliente tiene el permiso explícito correspondiente; `propose_action` sigue disponible para solicitar aprobación humana en Back Office. Los ajustes globales requieren una cuenta administradora y `manage_system_settings`. Solicitudes JSON se limitan a 256 KiB y las respuestas a 512 KiB. Las exportaciones se devuelven al cliente MCP; esta herramienta no envía trabajos a una impresora física.

Los permisos MCP disponibles son `process_sales`, `save_open_tickets`, `refund_sales`, `view_reports`, `manage_catalog`, `manage_inventory`, `manage_customers`, `import_customers`, `delete_customers`, `manage_discounts`, `manage_employees`, `manage_recipes`, `manage_order_types`, `manage_printers` y `manage_system_settings`. Los permisos de clientes y datos maestros siguen las reglas del modelo de datos POS, que en algunos casos comparte datos entre sucursales. La administración de empleados desde una cuenta administradora exige conceder todas sus sucursales y no permite crear ni promover administradores.

Una persona debe revisar las acciones enviadas con `propose_action` en **Back Office → Integraciones → Aprobaciones MCP**. La aprobación vuelve a comprobar la sucursal, el acceso a Back Office y el permiso de negocio del aprobador; solo entonces se invoca la ruta POS existente. Las propuestas caducan a las 24 horas. Si el servidor se interrumpe durante una ejecución, una propuesta puede quedar como **En ejecución**: comprueba primero los registros del POS antes de proponer de nuevo. Las credenciales creadas desde el Back Office se activan o revocan al instante; reinicia Express después de modificar `POS_MCP_CLIENTS`.

### MCP remoto para desarrollo de código

El MCP de desarrollo está separado del MCP operativo del POS. No se monta en Express ni comparte su token, base de datos o permisos. Inicia en loopback y solo se publica a través de un proxy HTTPS administrado; no expongas directamente su puerto.

Antes de iniciarlo, configura en el entorno del proceso (no en el frontend ni en el `.env` operativo):

- `POS_DEV_MCP_WORKSPACE`: ruta absoluta a un Git worktree dedicado, limpio y en una rama de funcionalidad distinta de `main`/`master`. El directorio debe contener `package.json`, `src/` y `server/`.
- `POS_DEV_MCP_TOKEN`: secreto aleatorio único de al menos 40 caracteres.
- `POS_DEV_MCP_ALLOWED_ORIGINS`: uno o más origins HTTPS exactos, separados por comas. Las solicitudes que incluyan `Origin` y no coincidan se rechazan.
- `POS_DEV_MCP_PORT`: opcional; por defecto `4176`. El puerto `4175` está ocupado por la aplicación web Printly en este equipo y no debe reutilizarse.

Con dependencias instaladas en ese worktree, ejecuta `npm run dev:mcp:development`. El servicio falla cerrado si falta la configuración, la rama es `main`/`master` o el worktree tiene cambios al iniciar. El endpoint permite enumerar, leer y buscar archivos de `src/` y `server/`, editar archivos de texto de esas áreas y `README.md` con comparación SHA-256 para evitar sobrescribir cambios concurrentes, y ejecutar únicamente `tsc --noEmit`. No ofrece shell, pruebas arbitrarias, Git push/merge ni despliegue. Los cambios se escriben directamente en la rama aislada y deben revisarse antes de integrarlos. Ejecuta build y pruebas en el entorno de desarrollo controlado.

En Windows, `server/scripts/start-development-mcp.ps1` carga el token protegido con DPAPI desde `%USERPROFILE%\.cloudflared\pos-development-mcp-token.dpapi`, define el workspace, el origin `https://claude.ai` y el puerto `4176`, y guarda logs locales bajo `%LOCALAPPDATA%\Pandemana\development-mcp`. Ejecuta ese script con la misma cuenta Windows que protegió el token. `server/scripts/copy-development-mcp-token.ps1` copia temporalmente el token descifrado al portapapeles por 120 segundos para introducirlo en la configuración de Claude; no imprime el secreto. En esta instalación, las tareas `Pandemana Development MCP` y `Pandemana Development MCP Tunnel` inician ambos servicios al iniciar sesión de Windows.

Ejecuta `server/scripts/start-mcp-online.bat` para iniciar si es necesario las dos tareas, comprobar el `401` esperado sin credenciales en el endpoint local y público, y abrir el worktree en una ventana nueva de VS Code.

El endpoint activo de esta instalación es `https://mcp.ssaxxon.com/mcp`. El túnel dedicado `pos-development-mcp` enruta únicamente `/mcp` a `http://127.0.0.1:4176`; las demás rutas responden 404. No modifica ni reinicia el túnel operativo `central-ia`.

Para Claude web, agrega la URL como conector personalizado y selecciona el método **API key**, enviado como `Authorization: Bearer`. Este servidor no implementa OAuth; no registres un cliente OAuth ni autorices una ventana que muestre un `redirect_uri` inesperado. Guarda el token en el almacén seguro del cliente y del servidor; no lo incluyas en este repositorio, comandos compartidos, prompts o logs.

Para copiar el token existente del `.env` al entorno persistente del usuario de Windows sin mostrarlo en pantalla, ejecuta esto desde la raíz del POS:

```powershell
$tokenLine = Get-Content .env | Where-Object { $_ -match '^\s*POS_AI_READ_TOKEN=(.*)$' } | Select-Object -Last 1
if (-not $tokenLine) { throw "POS_AI_READ_TOKEN no está configurado en .env" }
$token = ($tokenLine -replace '^\s*POS_AI_READ_TOKEN=', '').Trim()
if ($token.Length -ge 2 -and (($token.StartsWith('"') -and $token.EndsWith('"')) -or ($token.StartsWith("'") -and $token.EndsWith("'")))) {
  $token = $token.Substring(1, $token.Length - 2)
}
[Environment]::SetEnvironmentVariable("POS_AI_READ_TOKEN", $token, "User")
$env:POS_AI_READ_TOKEN = $token
Remove-Variable token,tokenLine
```

En esta instalación, inicia o reinicia Centro de Control IA con `IAADVANCEDDIRECTORY\central-app\start_central_app.bat`. Este lanzador usa `start_central_server.ps1` para cargar la variable persistente del usuario al iniciar el proceso, incluso si el entorno heredado está desactualizado. Evita iniciar `py server.py` directamente. No copies el secreto a comandos, scripts versionados ni al frontend.

### Crear o actualizar `.env`

Se puede iniciar desde la plantilla:

```powershell
Copy-Item .env.example .env
```

Si `.env` ya existe, edítalo con:

```powershell
notepad .env
```

No confirmes `.env` en Git. El proyecto incluye `.env` en `.gitignore`.

## Migración de base de datos

La migración inicial de SQLite a PostgreSQL está disponible mediante scripts versionados.

Agrega esta variable al archivo `.env` de la raíz del proyecto. `.env.example` es solo una
plantilla y no se carga automáticamente:

```dotenv
POS_DATABASE_URL=postgresql://lloydverse:CHANGE_ME@127.0.0.1:5433/lloydverse
```

Comandos:

```powershell
npm run db:backup
npm run db:migrate:postgres
npm run db:verify:postgres
npm run db:backup:postgres
```

`db:backup` genera y valida una copia consistente de `server\pos.sqlite` mediante la API de
respaldo en línea de SQLite, incluida la información pendiente en WAL. `db:migrate:postgres` crea
el esquema y copia las filas faltantes sin sobrescribir datos en PostgreSQL, luego compara los conteos por tabla.
La migración versionada `005-customer-profiles` agrega los campos extendidos de clientes y su índice
de códigos activos sin alterar la migración base.
`db:verify:postgres` valida que SQLite y PostgreSQL conservan el mismo número de filas por tabla. `db:backup:postgres` y
`db:restore:postgres` usan el contenedor local `lloydverse-postgres`.

La restauración SQLite primero valida el respaldo sin modificar la base destino:

```powershell
npm run db:restore:sqlite -- ".\server\backups\pos-2026-11-26T00-25-53-350Z.sqlite"
```

Para aplicarla, detén Express y cualquier proceso que use la base, confirma la restauración de forma
explícita y ejecuta:

```powershell
$env:POS_RESTORE_CONFIRM = "replace-pos-database"
npm run db:restore:sqlite -- ".\server\backups\pos-2026-11-26T00-25-53-350Z.sqlite" --apply
Remove-Item Env:POS_RESTORE_CONFIRM
```

El respaldo debe pasar `PRAGMA integrity_check`. Antes de aplicarlo, el script conserva y valida
una copia de recuperación de la base destino en `server\backups`; si la copia restaurada no supera
la validación, intenta recuperar automáticamente ese respaldo anterior.

### Restaurar un respaldo PostgreSQL

`db:backup:postgres` imprime la ruta completa del archivo `.sql` creado dentro de
`server\backups`. La ruta `C:\ruta\al\respaldo.sql` que aparece en ejemplos es solo un marcador:
reemplázala por la ruta real del respaldo. Para seleccionar automáticamente el respaldo más
reciente desde PowerShell:

```powershell
$backup = Get-ChildItem .\server\backups\postgres-*.sql |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
if (-not $backup) { throw "No se encontró un respaldo PostgreSQL en server\backups" }
npm run db:restore:postgres -- "$($backup.FullName)"
```

La restauración usa `pg_dump --clean` y reemplaza los objetos existentes en la base PostgreSQL
destino. Comprueba cuidadosamente el archivo y la base destino antes de ejecutarla.

Detén el POS antes de migrar para evitar que SQLite cambie mientras se copia.
La migración no elimina filas adicionales ni actualiza filas que ya existen en PostgreSQL.

La aplicación continúa ejecutándose sobre SQLite hasta completar la capa de persistencia dual
para PostgreSQL. No cambies esta variable ni migres datos en producción sin una copia probada
y un plan de corte.

## Inicio

Iniciar Vue y Express al mismo tiempo:

```powershell
npm run dev
```

### Inicio con doble clic

En Windows, abre `iniciar_lloydverse.bat` desde el Explorador de archivos. El lanzador instala dependencias solo si falta `node_modules`, inicia Vue y Express en una ventana de consola, espera a que la API responda y abre el POS en el navegador. Si el POS ya está activo, solo abre la página existente. El archivo no modifica `.env` ni inicia/reinicia Centro de Control IA.

Servicios disponibles:

- Aplicación Vue: http://127.0.0.1:4173/
- API Express: http://127.0.0.1:4174/
- Estado de API: http://127.0.0.1:4174/api/health
- Centro de Control IA, si está instalado: http://127.0.0.1:9500/

El frontend debe abrirse en `127.0.0.1:4173`. Express acepta peticiones autenticadas mediante la sesión HttpOnly configurada para el origen local.

## Inicio de sesión y sucursales

Al abrir la aplicación aparece una página pública con información del sistema y el formulario de acceso.
Selecciona la sucursal y usa las credenciales asignadas por el administrador; la página no publica usuarios
ni contraseñas de demostración.

Cada cuenta no administrativa debe tener al menos una sucursal autorizada. El administrador asigna esas
sucursales desde `Employees`; una persona solo puede iniciar sesión o cambiar a una sucursal que tenga
asignada. Ventas, turnos, informes, órdenes de compra, traspasos y existencias se consultan y registran en
la sucursal activa. El catálogo de productos, clientes y proveedores se comparte entre sucursales, mientras
que el saldo de inventario se mantiene por separado.

La base de clientes conserva nombre, teléfono, correo, código de cliente, dirección, ciudad, estado o región,
código postal, país y nota. El listado permite buscar en esos datos y paginar; la importación y exportación
CSV admiten los mismos campos, mientras que los puntos de lealtad existentes no se alteran al importar.
La migración añade estos campos sin reemplazar los registros existentes. La administración y exportación
requieren `manage_customers`; la importación requiere `import_customers`.

Al generar métricas predictivas, se muestra una alerta animada con artículos cuya demanda proyectada
pone en riesgo las existencias o cuyo inventario está por debajo del umbral operativo de 15 unidades.
Las notificaciones de traspasos son persistentes y se limitan a la sucursal activa: la sucursal de destino
recibe avisos al crearse, enviarse o cancelarse un traspaso; la de origen recibe avisos al registrarse una
recepción parcial o completa. La bandeja se actualiza automáticamente mientras la aplicación está abierta.

Al iniciar el servidor, las cuentas existentes sin sucursal asignada se vinculan a la primera sucursal activa.
Antes de poner una actualización en servicio, verifica las asignaciones del personal en `Employees` y haz
una copia de seguridad de la base de datos.

En una instalación nueva, `POS_BOOTSTRAP_ADMIN_PASSWORD` y `POS_BOOTSTRAP_CASHIER_PASSWORD` inicializan las
cuentas. Configurarlas sobre una base existente reemplaza sus contraseñas y cierra sus sesiones activas.
Usa contraseñas únicas en despliegues compartidos y no reutilices credenciales locales de prueba.

Base de datos local:

```text
server\pos.sqlite
```

Para restablecer completamente los datos locales:

1. Detén los servidores.
2. Crea una copia de seguridad de `server\pos.sqlite`.
3. Elimina `server\pos.sqlite`, `server\pos.sqlite-wal` y `server\pos.sqlite-shm`.
4. Reinicia con `npm run dev`.

Esta operación elimina ventas, productos modificados, clientes, turnos y auditoría.

## Compilación y ejecución

Verificar tipos:

```powershell
npx tsc --noEmit
```

Crear compilación de producción:

```powershell
npm run build
```

Los archivos se generan en `dist`.

Ejecutar únicamente Express:

```powershell
npm run start
```

### Arranque con PM2 en Windows

PM2 ejecuta un único proceso Express, que también sirve los archivos de `dist`. Desde la
carpeta del proyecto, instala dependencias, compila el cliente e instala PM2:

```powershell
npm install
npm run build
npm install -g pm2
```

Configura las variables necesarias en `.env` y arranca el proceso:

```powershell
pm2 start ecosystem.config.cjs
pm2 status
pm2 logs lloydverse-pos
pm2 save
```

Para el virtual host `posdinamic.ssaxxon.com` del Nginx de producción, PM2 escucha en
`127.0.0.1:4081`, que debe coincidir con el destino de `proxy_pass` para `/api/`; Nginx sirve el
frontend desde `dist` y termina HTTPS. La configuración activa cookies seguras, `FRONTEND_URL`
y el origin `https://posdinamic.ssaxxon.com`. No expongas directamente el puerto. `pm2 save` guarda la
lista de procesos, pero PM2 no instala por sí solo un servicio de inicio de Windows: configura
el Programador de tareas para ejecutar `pm2 resurrect` al iniciar sesión con la misma cuenta
Windows que ejecutó `pm2 save`.

#### Despliegue después de sincronizar cambios

En el VPS, sincroniza el commit a `main` y ejecuta desde la raíz:

```powershell
.\scripts\deploy-vps.ps1
```

El script exige un árbol Git limpio, Node.js 22.13 o superior, PM2 y configuración de Stripe Live
en el `.env` **local al VPS**. Comprueba dominio, puerto, HTTPS y la Price personalizada de Enterprise
sin imprimir valores secretos. Starter, Professional y Business crean su Price recurrente al primer
checkout desde el importe del plan; sus variables `STRIPE_PRICE_*` son overrides opcionales. Crea y valida un respaldo SQLite, ensaya la restauración en modo dry-run, instala
dependencias, ejecuta pruebas y TypeScript, construye `dist`, reinicia PM2 y comprueba
`/api/health`. El endpoint de webhook que debe configurarse en Stripe es
`https://posdinamic.ssaxxon.com/api/stripe/subscriptions/webhook`, con eventos
`checkout.session.completed`, `customer.subscription.created`,
`customer.subscription.updated` y `customer.subscription.deleted`.

La sincronización **no copia** `.env` ni `server\pos.sqlite`: los secretos y los datos operativos
permanecen en el VPS. `POS_DATABASE_URL` no cambia el motor de Express; este despliegue conserva
SQLite y aplica las migraciones de la aplicación al arrancar. La configuración PM2 habilita
explícitamente SQLite en producción, por lo que conserva los respaldos fuera del VPS y ejecuta el
ensayo de restauración antes de cada reinicio. No expongas directamente el puerto.

## Uso del POS

### Punto de venta

1. Selecciona una categoría o busca un artículo.
2. Presiona los productos para agregarlos al carrito.
3. Usa los botones `+` y `-` para modificar cantidades.
4. Opcionalmente aplica el descuento disponible.
5. Selecciona cliente y agrega una nota si corresponde.
6. Presiona `Charge`.
7. Elige efectivo, tarjeta u otro método.
8. Para efectivo, escribe el importe recibido.
9. Completa la venta.

Una venta exitosa:

- Registra el recibo.
- Actualiza las existencias.
- Añade el movimiento de inventario.
- Registra la acción en auditoría.
- Abre el diálogo de impresión del sistema con un recibo optimizado para papel térmico.
- Permite consultar, reimprimir y reembolsar el recibo.

### Métodos de pago

En **Back Office → Métodos de pago**, los administradores pueden habilitar los métodos integrados
para todas las sucursales y crear métodos personalizados con tipo Tarjeta, Cheque u Otro,
disponibles en una o varias sucursales. Los métodos inactivos o no asignados a la sucursal activa
no se pueden usar en nuevas ventas. Los pagos divididos y los reembolsos conservan el nombre del
método utilizado. Estas categorías solo clasifican el registro: no conectan terminales, Zettle ni
servicios externos.

### Lealtad

En **Back Office → Configuración → Lealtad**, los administradores configuran la regla global de
acumulación y el valor de canje. La tasa equivalente de puntos ganados se muestra como porcentaje
para compararla con Loyverse; el sistema local también permite configurar la conversión de canje.
El POS limita el canje al saldo del cliente y al subtotal elegible antes de impuestos. La sección
Lealtad muestra el saldo agregado y permite consultar hasta 500 movimientos recientes por cliente
a quienes tengan `manage_customers`. Los reembolsos registran la reversión o restauración
proporcional de puntos; no hay ajustes manuales desde esta vista.

### Impuestos

En **Back Office → Configuración → Impuestos**, los administradores pueden conservar la tasa
global heredada y crear impuestos nombrados con tasa entre cero y cincuenta por ciento. Cada
impuesto puede agregarse al precio o estar incluido en él, depender del tipo de pedido y
disponibilizarse en todas las tiendas o en sucursales seleccionadas. Las nuevas ventas aplican
las definiciones nombradas asignadas al artículo y disponibles para el tipo de pedido y la
sucursal; los impuestos sin asignación explícita actúan de forma general. Si no coincide ningún
impuesto nombrado, se conserva la tasa global. Las ventas históricas no se recalculan cuando
cambia la configuración.

### Recibo

En **Back Office → Configuración → Recibo**, los administradores pueden configurar una plantilla
por sucursal con cabecera, pie de página e idioma. La plantilla puede mostrar u ocultar la
información del cliente, los comentarios y un código QR con el número de recibo. El mismo ajuste
se incluye en las impresiones del navegador y en la carga enviada a clientes de impresión nativos;
no se cargan ni almacenan logotipos ni imágenes externas.

### Tickets abiertos

En **Back Office → Configuración → Tickets abiertos**, los administradores pueden activar o
desactivar la función. Cuando está activa, los usuarios con `save_open_tickets` pueden guardar,
actualizar, listar, recuperar y eliminar pedidos por sucursal antes de cobrarlos. Al finalizar
una venta recuperada, el ticket se elimina dentro de la misma transacción; al desactivarse,
las operaciones relacionadas quedan bloqueadas en el servidor y ocultas en el TPV.

### Dispositivos TPV

En **Back Office → Configuración → Dispositivos TPV**, los administradores pueden consultar las
sesiones web activas iniciadas en el TPV o en el Back Office. Cada entrada muestra usuario,
sucursal, nombre del dispositivo, fechas de creación y última actividad, y vencimiento. Puede
cerrarse una sesión individual o todas las demás sesiones, conservando la sesión actual del
administrador. Estas entradas representan sesiones web; no crean ni vinculan hardware físico.

### Productos e inventario

La sección `Items` permite:

- Crear artículos.
- Establecer precio, categoría y existencias iniciales.
- Consultar existencias.
- Eliminar artículos.

Los movimientos de ventas, reembolsos y ajustes se registran en el inventario.

#### Importación inicial por sucursal

Un administrador puede abrir **Importar inventario** desde el sidebar y cargar un CSV UTF-8 (máximo 1 MB y 5,000 filas). La vista previa detecta errores, duplicados y coincidencias antes de permitir cualquier escritura; toda la carga se aplica en una transacción.

- Se importa una sucursal a la vez: solo cambia el stock de la sucursal activa.
- Las cantidades de las filas incluidas reemplazan su conteo actual (no se suman); los productos ausentes no cambian. Los cambios quedan en el historial de movimientos.
- El SKU identifica productos y es único en el catálogo compartido. Si no hay SKU, se empareja por nombre solo cuando existe una coincidencia única.
- Para productos existentes se conservan precio, nombre y categoría (un SKU vacío puede completarse). Un producto nuevo necesita precio; su categoría debe existir previamente.
- La IA puede sugerir el mapeo, pero únicamente recibe los encabezados del CSV. La sugerencia se revisa antes de generar la vista previa.
- La plantilla CSV está disponible en la misma sección. Para cargar otra sucursal, cambia la sucursal activa y repite el proceso.

### Recibos

La sección `Receipts` permite:

- Consultar ventas.
- Ver artículos vendidos.
- Consultar método de pago y total.
- Reimprimir un recibo con la impresora disponible en el sistema.
- Reembolsar una venta.

Un reembolso devuelve los artículos al inventario y cambia el estado contable del recibo.

Al completar una venta, el POS envía el ticket a imprimir; también puedes reimprimirlo desde el historial.

En Windows, abre el POS con `iniciar_lloydverse.bat` para imprimir sin mostrar el diálogo. El lanzador abre Chrome con impresión silenciosa y un perfil dedicado de Pandemana; la primera vez tendrás que iniciar sesión en ese perfil. Funciona con cualquier impresora que Windows tenga instalada como cola física y configurada como predeterminada: térmica de 58/80 mm, láser, inyección de tinta o de red, siempre que tenga un controlador Windows compatible. Configura el tamaño de papel/rollo en el controlador. El lanzador detecta si la predeterminada es una impresora virtual PDF/XPS y detiene el modo silencioso para evitar que los tickets se envíen accidentalmente a archivos.

La compatibilidad no depende de la marca, sino de que el sistema operativo exponga una cola de impresión utilizable. Impresoras USB/Bluetooth que solo funcionan dentro de una aplicación del fabricante, sin controlador/cola de Windows, no pueden seleccionarse directamente desde el navegador. El POS tampoco envía comandos ESC/POS crudos por USB.

Si el POS está alojado en un servidor externo, abre la URL pública HTTPS desde el mismo lanzador:

```powershell
.\iniciar_lloydverse.bat https://pos.tu-dominio.com
```

Al recibir una URL, el lanzador no inicia Vue ni Express localmente; abre el POS remoto en Chrome y los trabajos se imprimen desde la PC de caja a la impresora predeterminada de Windows. El servidor externo no accede directamente a la impresora USB. Usa HTTPS y no expongas puertos USB/ESC-POS de la impresora a Internet.

El lanzador requiere Chrome para omitir el diálogo de impresión; si Chrome no está instalado, informa el requisito en vez de abrir otro navegador en modo normal. Si se abre la URL manualmente en otro navegador, ese navegador puede mostrar su diálogo de impresión. En iPad con Safari se conserva el diálogo del sistema (AirPrint): Safari no permite a una página web imprimir en silencio. Para impresión directa en iPad se requiere una integración nativa o un agente de impresión compatible; esta configuración no la habilita.

En tabletas Android, Chrome estándar siempre usa el diálogo/servicio de impresión de Android; una página web no puede elegir una impresora local ni imprimir silenciosamente. Para imprimir tickets directamente, instala y abre **Pandemana Print POS**, que carga el POS dentro de un WebView nativo y envía el ticket a la impresora Bluetooth Classic SPP o USB Host configurada localmente. Cuando haya una versión release firmada publicada, podrás descargar el APK desde **Back Office → Configuración → Impresoras**; la sección indicará si aún no hay paquete disponible. Desde allí también puedes configurar el dispositivo y ancho de papel e imprimir un ticket de prueba. También puedes abrir la opción nativa **Configurar** de la aplicación. Empareja Bluetooth en Ajustes de Android o conecta una impresora USB compatible por OTG y concede los permisos que solicite el sistema. La configuración física se guarda en cada terminal; no se sincroniza entre sucursales ni dispositivos. El contenido del recibo se ajusta en **Configuración → Recibo**. El botón **Impresoras de cocina** sigue administrando destinos por categoría y no selecciona hardware. La impresión física requiere probar la combinación de terminal, conexión e impresora.

La impresión silenciosa de recibos está soportada por el cliente Android Pandemana Print POS y el cliente Windows con WebView2; el lanzador Chrome de Windows imprime a la cola predeterminada del sistema. Los navegadores abiertos normalmente (incluidos Chrome Android y Safari iOS/iPadOS) no permiten impresión silenciosa. No hay compatibilidad universal garantizada entre modelos, conexiones y protocolos.

La aplicación no detecta automáticamente el ancho de papel, no elige la impresora del sistema y no confirma que el trabajo haya salido físicamente. El controlador de la impresora debe tener seleccionado el rollo/tamaño correcto.

El botón del cajón permanece deshabilitado: abrirlo requiere identificar el modelo de impresora USB y verificar el protocolo compatible. No se envía un pulso genérico al hardware.

### Tiendas

La sección `Stores` muestra las tiendas registradas. Los datos iniciales incluyen una tienda predeterminada llamada `Default store`.

### Empleados

La administración de empleados en Back Office requiere el permiso `manage_employees`. Los administradores pueden consultar todas las cuentas; los gerentes solo pueden administrar cajeros asignados exclusivamente a su sucursal. La lista permite buscar por nombre, usuario, rol y sucursal; filtrar por rol, estado y, para administradores, sucursal; y paginar los resultados. Desde cada fila se puede editar o activar/desactivar la cuenta; también se pueden seleccionar los empleados de la página actual para cambiar su estado en lote. El servidor valida el alcance de cada cuenta, aplica el lote en una transacción, conserva al menos un administrador activo y revoca las sesiones al desactivar cuentas.

La vista muestra nombre, usuario de inicio de sesión, perfil de acceso, estado y sucursales autorizadas. Se puede registrar un correo opcional para recuperación; el estado de verificación se muestra al editar la cuenta. Al editarla no se expone la contraseña ni el PIN almacenado.

Los administradores y gerentes pueden configurar para cada cajero un **PIN de acceso al POS** independiente del PIN de descuentos, y deshabilitarlo desde la ficha del empleado. **Acceso rápido POS** solicita el nombre de usuario y el PIN en un teclado numérico táctil; solo después de validarlos, permite elegir entre las sucursales autorizadas de ese usuario. No publica listas de sucursales ni nombres de cajeros antes de autenticar, lo que evita exponer datos entre organizaciones SaaS. Si el cajero aún no tiene un turno abierto, el sistema lo lleva a la apertura de caja; al abrirlo, continúa directamente a ventas. Desde el espacio POS se mantienen disponibles ventas, tickets y turnos, incluidos movimientos de efectivo y cierre/conciliación, con una navegación compacta; Back Office queda fuera de la navegación. En la búsqueda de artículos se puede usar el nombre o SKU, y pulsar Enter agrega la coincidencia única; esto también permite usar lectores de códigos que envían Enter al terminar. El ingreso abre una sesión de ocho horas. Se conservan los permisos de la cuenta y el modo PIN no concede permisos adicionales. Cinco intentos incorrectos bloquean temporalmente nuevos intentos. El acceso habitual con usuario y contraseña permanece disponible.

Al cerrar un turno, el efectivo contado se concilia contra fondo inicial, cobros y reembolsos en efectivo, entradas y salidas; si existe diferencia, el sistema exige registrar un motivo antes de cerrar. La pantalla conserva un comprobante imprimible de apertura o cierre (el diálogo de impresión permite guardarlo como PDF). En **Back Office → Informes → Caja**, el detalle incluye métodos de pago, reembolsos, movimientos y motivo del descuadre; se puede imprimir/guardar el detalle como PDF y exportar el periodo completo a CSV. La importación de documentos externos de caja no está habilitada.

Los roles admitidos son:

```text
admin
manager
cashier
```

### Derechos de acceso

En **Back Office → Derechos de acceso**, los administradores pueden configurar los permisos de acción y acceso independiente al TPV y al Back Office para Gerente y Cajero; ambos accesos permanecen habilitados por defecto. También pueden crear perfiles personalizados con una base de Gerente o Cajero y sus propios permisos. El Administrador conserva acceso total y no puede asignarse un perfil personalizado. Solo los administradores pueden asignar estos perfiles a empleados. No se puede cambiar la base de un perfil personalizado mientras esté asignado ni retirarlo con empleados asignados. Cambiar el perfil de un empleado revoca sus sesiones; los cambios a los permisos de un rol se aplican en las siguientes solicitudes y se reflejan en la navegación de sesiones abiertas al volver a la ventana o cada 30 segundos. Las API de información y acciones protegidas validan los permisos en el servidor.

### Turnos

La sección `Shifts` permite:

- Abrir turno con efectivo inicial.
- Cerrar turno con efectivo contado.

Cada turno queda asociado al usuario autenticado y a la sucursal activa.

### Informes

La sección `Reports` muestra:

- Ingresos completados.
- Cantidad de recibos.
- Impuestos.
- Descuentos.
- Productos con stock bajo.
- Productos principales.

También permite:

- Generar un snapshot diario.
- Exportar ventas como CSV.
- Exportar ventas como JSON.

## Exportaciones

### Exportación desde Vue

El botón `Export CSV` disponible en el encabezado descarga datos según la vista actual.

En la sección `Reports` también están disponibles:

- `Generate snapshot`.
- `Export CSV`.
- `Export JSON`.

Las exportaciones son generadas por Express y no reciben rutas arbitrarias desde el navegador.

### Exportaciones CSV disponibles

```text
/api/exports/sales/csv
/api/exports/products/csv
/api/exports/customers/csv
/api/exports/inventory-movements/csv
/api/exports/users/csv
/api/exports/stores/csv
/api/exports/audit/csv
```

Todas requieren sesión autenticada.

### Exportaciones JSON disponibles

```text
/api/exports/sales/json
/api/exports/products/json
```

## Snapshots JSON

Generar desde Vue:

1. Abre `Reports`.
2. Selecciona fecha.
3. Introduce el identificador de tienda, por ejemplo `SUC001`.
4. Presiona `Generate snapshot`.

El backend genera:

```text
ventas\diario\YYYY-MM-DD\SUC001.json
```

La estructura incluye:

- Versión del esquema.
- Tipo de reporte.
- Tienda.
- Fecha y hora de generación.
- Periodo y zona horaria.
- Moneda.
- Ventas, descuentos, devoluciones, impuestos y tickets.
- Métodos de pago.
- Área y notas.

Los archivos temporales se crean en el mismo directorio y se reemplazan de forma atómica.

### Administración y programación de snapshots

Los administradores tienen una sección **Backups** en la navegación del POS. Desde allí pueden
activar o desactivar la programación diaria, cambiar la hora local, ejecutar snapshots manualmente
y revisar las últimas 50 ejecuciones, incluidos errores y archivos eliminados por retención.

La configuración inicial ejecuta el proceso todos los días a las **23:00**, según la zona horaria
local del servidor, y conserva los snapshots durante **90 días**. Si Express estuvo apagado a la
hora programada, intenta completar la ejecución pendiente al volver a iniciar. El POS debe estar
ejecutándose para que se activen tareas programadas.

Cada ejecución genera ventas, cierres de caja, inventario y estado operativo para cada tienda
activa, usando identificadores `SUC` seguidos por el ID de la tienda con tres dígitos (por ejemplo,
`SUC001`). El inventario todavía es global en el modelo actual y el snapshot lo indica; no implica
que exista aislamiento de stock por tienda. La retención elimina solo snapshots JSON de esos cuatro
tipos con fecha anterior a 90 días. Esta función no crea ni restaura copias completas de la base
SQLite/PostgreSQL.

## Publicación pública remota

La instancia pública usa Cloudflare Tunnel y está disponible en:

```text
https://pandemana.ssaxxon.com
```

Express sirve `dist` y la API en `127.0.0.1:4174`. El puerto no se expone directamente a Internet.

Archivos relacionados:

```text
start_public_pos.ps1
start_pos_server.ps1
setup_public_pos.ps1
install_public_pos_task.ps1
C:\Users\ANUNCIO E IMAGEN\.cloudflared\config.yml
```

Preparar credenciales:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\setup_public_pos.ps1" -AdminPassword "CAMBIA_ESTA_CONTRASEÑA" -CashierPassword "CAMBIA_ESTA_CONTRASEÑA"
```

Las contraseñas se cifran con DPAPI en
`%LOCALAPPDATA%\LoydversePOS\public-pos-secrets.dpapi.json`. No se agregan al repositorio ni al
archivo `.env`.

Publicar manualmente:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\start_public_pos.ps1"
```

Instala o repara la tarea persistente de Windows `PandemanaPOS-Publica`:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\install_public_pos_task.ps1" -StartNow
```

El instalador solicita la contraseña de Windows en un diálogo seguro y registra la tarea para
iniciarse al arrancar el equipo, incluso antes de iniciar sesión, y al iniciar sesión como respaldo.
Windows protege la credencial del Programador de tareas; no la escribas en el comando ni la compartas.
La tarea no se detiene por inactividad y se reintenta tras fallos. El supervisor comprueba la salud
del API, reinicia Express o Cloudflare Tunnel cuando dejan de estar disponibles y evita duplicar
instancias. Los reinicios no vuelven a aplicar las contraseñas bootstrap una vez inicializada la base
de datos. Si la red o la IP pública cambian, Cloudflare Tunnel conserva la misma URL y restablece su
conexión saliente.

Antes de publicar datos reales, configurar PostgreSQL como persistencia primaria, mantener HTTPS,
activar Cloudflare Access si el POS debe ser privado y probar respaldos y restauraciones.

## Conexión con Centro de Control IA

La conexión de datos del POS público se crea desde la organización en **Conexiones** del espacio SaaS de Centro de Control IA; no se configura apuntando `CENTRAL_AI_URL` al dominio público. El asistente del POS no inicia una segunda sesión ni redirige a IA: **Actualizar conexión** vuelve a consultar el estado y las fuentes disponibles. La integración SaaS debe iniciarse y administrarse desde IA. En el asistente autenticado del POS se pueden seleccionar varias sucursales asignadas y pedir un análisis comparativo; esa selección no cambia la sucursal activa de ventas. Cada solicitud conserva el máximo de 10 combinaciones de fuente y sucursal.

El asistente ofrece preguntas rápidas, tablas Markdown, preguntas de seguimiento y exportación. El seguimiento reutiliza las respuestas anteriores solo cuando se mantienen las mismas sucursales, fuentes y filtros. El historial y hasta 20 preguntas favoritas se guardan en el almacenamiento local del navegador, separados por cuenta; no se sincronizan entre dispositivos. La hora mostrada corresponde a la consulta, no necesariamente a la última actualización de los sistemas de origen.

La sección **Métricas predictivas** compara hasta 10 sucursales asignadas y proyecta ventas netas, transacciones, visitas asociadas a clientes registrados, flujo neto de efectivo y demanda de inventario a 7 y 30 días. Utiliza hasta 56 días completos de historial, con tendencia reciente y patrón semanal; muestra cobertura y confianza para no presentar datos escasos como certezas. La IA aporta interpretación y recomendaciones sobre las proyecciones y el inventario actual, pero no altera los valores calculados por el POS. Los resultados son estimaciones, no incluyen eventos futuros no registrados y no sustituyen la revisión operativa.

### Asistente del POS: flujo local

La vista **Asistente de IA** y **IA Back Office** del POS envía sus consultas desde Express a `CENTRAL_AI_URL` (por defecto `http://127.0.0.1:9500`). Registrar una conexión en `ia.ssaxxon.com/workspace` no la agrega al catálogo de ese servicio local. Para estas vistas, registra `POS Operaciones` en el panel local de Centro de Control IA y conserva `POS_CENTRAL_SERVICE_TOKEN` entre POS y Centro local.

La conexión local debe usar `http://127.0.0.1:4174/api/ai/reports`, autenticación `bearer_env` con `POS_AI_READ_TOKEN`, y las cinco operaciones `sales-daily`, `cash-closures`, `inventory-status`, `operations-status` y `backoffice-summary`; todas requieren `date` y `store_id`. En el POS, `POS_AI_READ_CREDENTIALS` debe contener el token y las sucursales permitidas. Reinicia Express y Centro local después de cambiar variables de entorno.

Este flujo local no es multiempresa SaaS. No reutilices una conexión local global para organizaciones distintas. Para las conexiones del workspace SaaS, consulta [actualizacion_pos_centro_control_publico.md](./actualizacion_pos_centro_control_publico.md) y [GUIA_CONEXION_IA_BACKOFFICE.md](./GUIA_CONEXION_IA_BACKOFFICE.md); esas conexiones son independientes de las llamadas del asistente dentro del POS.

### API de reportes y conector local del asistente POS

Las siguientes instrucciones describen la API POS y el conector del panel local heredado. No son el flujo de conexión del espacio SaaS público.

#### Preparación del POS para el conector local

1. Define `CENTRAL_AI_URL`.
2. Define `POS_REPORTS_ROOT`.
3. Define `POS_AI_READ_TOKEN`.
4. Reinicia Express.

Ejemplo local:

```dotenv
CENTRAL_AI_URL=http://127.0.0.1:9500
POS_REPORTS_ROOT=C:\lloydverse\reportes
POS_AI_READ_TOKEN=EL_MISMO_TOKEN_CONFIGURADO_EN_CENTRO_DE_CONTROL_IA
```

El token debe ser idéntico en Express y en la variable de entorno del proceso Windows que ejecuta Centro de Control IA.

#### Integraciones disponibles en la API POS

Express expone únicamente GET con autenticación Bearer:

```text
/api/ai/reports/sales-daily
/api/ai/reports/cash-closures
/api/ai/reports/inventory-status
/api/ai/reports/operations-status
/api/ai/reports/backoffice-summary
```

Ejemplo de parámetros:

```text
date=2026-11-24
store_id=SUC001
```

Ejemplo completo:

```text
http://127.0.0.1:4174/api/ai/reports/sales-daily?date=2026-11-24&store_id=SUC001
```

Si Express está en otro equipo, reemplaza la URL por HTTPS y mantén la validación TLS.

#### Error HTTP 404 en «Ventas diarias»

El endpoint `sales-daily` lee un snapshot ya generado; no lo crea durante la consulta. Si falta
el archivo correspondiente a la combinación exacta de `date` y `store_id`, responde HTTP 404.
Centro de Control IA puede presentar ese fallo de una fuente como HTTP 502 en
`/api/office-systems/query`; no significa necesariamente que el POS o la conexión a IA estén caídos.

Al consultar `Ventas diarias` desde el asistente del POS, la interfaz genera explícitamente el
snapshot mediante `POST /api/reports/daily/generate` para cada sucursal seleccionada antes de enviar
la consulta a IA. El servidor permite generar y consultar únicamente datos de sucursales asignadas a
la cuenta autenticada. Para consumidores directos del endpoint de reportes, sigue estos pasos:

1. En el POS, abre `Reports`.
2. Selecciona la misma fecha y el mismo identificador de tienda que usará la conexión.
3. Presiona `Generate snapshot`.
4. Vuelve a consultar `sales-daily` con esos mismos parámetros.

Por ejemplo, para `date=2026-11-24` y `store_id=SUC001`, el archivo debe existir en
`POS_REPORTS_ROOT\ventas\diario\2026-11-24\SUC001.json`. Comprueba también que Express usa
el mismo `POS_REPORTS_ROOT` donde se guardó el snapshot. Las rutas de cierres, inventario y
estado operativo generan sus snapshots al consultarse; la ruta de ventas diarias requiere la
generación previa.

#### Configuración en el panel local heredado

Desde el panel de IA:

1. Abre `Integraciones`.
2. Registra una integración llamada `POS Operaciones`.
3. Usa la base HTTPS de Express.
4. Configura autenticación de tipo `bearer_env`.
5. Asigna el nombre `POS_AI_READ_TOKEN`.
6. No guardes el valor del token en la base de datos ni en Vue.
7. Registra las operaciones:

```text
sales-daily
cash-closures
inventory-status
operations-status
backoffice-summary
```

Definición conceptual:

```json
{
  "name": "POS Operaciones",
  "base_url": "https://pos-api.interno.example/api/ai/reports",
  "auth": {
    "type": "bearer_env",
    "token_env": "POS_AI_READ_TOKEN"
  },
  "allow_private_network": true,
  "operations": [
    {
      "id": "sales-daily",
      "name": "Ventas del día",
      "path": "sales-daily",
      "query_params": ["date", "store_id"]
    },
    {
      "id": "cash-closures",
      "name": "Cierres de caja",
      "path": "cash-closures",
      "query_params": ["date", "store_id"]
    },
    {
      "id": "inventory-status",
      "name": "Estado de inventario",
      "path": "inventory-status",
      "query_params": ["date", "store_id"]
    },
    {
      "id": "operations-status",
      "name": "Estado operativo",
      "path": "operations-status",
      "query_params": ["date", "store_id"]
    }
  ]
}
```

## Seguridad

- Las contraseñas se almacenan con hash `scrypt`.
- Las sesiones usan cookies `HttpOnly`.
- Las rutas administrativas usan autorización por rol.
- Las ventas se procesan dentro de una transacción de SQLite.
- Los IDs de recibo y ventas se generan aleatoriamente.
- Los snapshots se escriben de forma atómica.
- Las rutas IA usan Bearer con comparación segura.
- MCP usa tokens Bearer independientes, con alcance por usuario, sucursal y permisos.
- Las herramientas MCP reutilizan permisos de negocio, validadores, alcance de sucursal y auditoría de las rutas POS; solo `propose_action` requiere aprobación humana.
- Los reportes IA tienen un límite de 128 KiB.
- Express rechaza rutas fuera de `POS_REPORTS_ROOT`.
- Vue no posee credenciales ni llama al puerto IA.

Para producción:

- Cambia las contraseñas demo.
- Usa HTTPS.
- Limita CORS.
- Habilita copias de seguridad.
- Revisa retención de reportes.
- No expongas SQLite ni `/server/reports`.
- Configura firewall y ACL.
- Migra a PostgreSQL si se requiere concurrencia multiusuario.

## Estructura del proyecto

```text
lloydverse\
  src\
    App.vue
    main.ts
    styles.css
    types.ts
  server\
    index.ts
    pos.sqlite
    reports\
  dist\
  .env
  .env.example
  .gitignore
  package.json
  vite.config.ts
  README.md
  n.md
  integracion_punto_venta_vue3_express_reportes.md
```

## Comprobación rápida

Iniciar:

```powershell
npm run dev
```

Abrir:

```text
http://127.0.0.1:4173/
```

Iniciar sesión:

```text
admin / pandemana2027
```

Comprobar API:

```powershell
Invoke-RestMethod "http://127.0.0.1:4174/api/health"
```

Comprobar que la lectura IA no está abierta sin token:

```powershell
curl.exe "http://127.0.0.1:4174/api/ai/reports/sales-daily?date=2026-11-24&store_id=SUC001"
```

Debe devolver `Unauthorized` o `AI read access is not configured`.

## Solución de problemas

### El POS público muestra un error de conexión con IA

La vista actual usa el espacio SaaS; no depende del panel local `127.0.0.1:9500`. Abre **Asistente de IA** en el POS y sigue el enlace a `https://ia.ssaxxon.com/workspace` para configurar **Conexiones** dentro de la organización. En versiones anteriores, Express convertía respuestas upstream no exitosas (incluido `401 Inicia sesión`) en `503`; cambiar la URL al panel público no corrige esa autenticación.

### La aplicación pide inicio de sesión en cada actualización

Verifica que Vue y Express sean accedidos por el mismo host local y que las cookies no estén bloqueadas.

### `401 Unauthorized`

- Comprueba que inició sesión.
- Comprueba que la cookie `pos_session` existe.
- Reinicia la sesión si el servidor reinició.

### `AI read access is not configured`

- Configura `POS_AI_READ_TOKEN` en `.env`.
- Reinicia Express.

### `Unauthorized` desde Centro de Control IA

- Confirma que el token recibido por Bearer coincide exactamente con `.env`.
- Reinicia ambos procesos después de rotar el secreto.

### `ECONNREFUSED 9500`

- Inicia Centro de Control IA.
- Comprueba `CENTRAL_AI_URL=http://127.0.0.1:9500`.
- Confirma que el puerto escucha en loopback.

### No se genera el reporte

- Comprueba que `POS_REPORTS_ROOT` sea absoluta.
- Comprueba permisos de escritura de la cuenta Express.
- Comprueba la carpeta SMB y la disponibilidad del servidor.
- Verifica que `date` tenga formato `YYYY-MM-DD`.
- Verifica que `store_id` tenga letras, números, guiones o guiones bajos.

### Reporte demasiado grande

Los endpoints GET limitan cada reporte a 128 KiB. Publica un snapshot agregado en lugar de registros individuales.

## Limitaciones conocidas

- SQLite está preparado para un nodo local y no reemplaza PostgreSQL para alta concurrencia.
- Las sesiones se mantienen en memoria y se pierden al reiniciar Express.
- El hardware, pagos reales y modo offline profesional todavía requieren integración.
- El entorno actual es de desarrollo local.

## Archivos de referencia

- Informe de módulos pendientes: [n.md](n.md)
- Integración Vue/Express: [conectar_sistemas_vue3_express.md](../IAADVANCEDDIRECTORY/documentos/conectar_sistemas_vue3_express.md)
- Integración de reportes: [integracion_punto_venta_vue3_express_reportes.md](integracion_punto_venta_vue3_express_reportes.md)
