# Manual de funcionalidades y capacidades del sistema

Fecha de documentación: 21 de diciembre de 2026

Este manual describe las capacidades implementadas actualmente en el proyecto Loydverse/Pandemana POS. Está basado en la interfaz, la API Express, la base de datos local y los clientes de impresión incluidos en el repositorio.

## 1. Resumen del sistema

El sistema es una solución de punto de venta para sucursales, ventas, inventario y administración operativa.

Componentes principales:

- Frontend web en Vue 3 y TypeScript.
- API de negocio en Express.
- Persistencia principal SQLite mediante `node:sqlite`; el proyecto incluye herramientas de migración y respaldo hacia PostgreSQL.
- Cliente nativo Android basado en WebView y impresión Bluetooth/USB.
- Cliente Windows WPF/WebView2 con impresión mediante el spooler de Windows.
- Integración opcional con Loyverse mediante OAuth de solo lectura.
- Conexión opcional con Centro de Control IA.
- Servidor MCP operativo y servidor MCP separado para desarrollo de código.

Servicios locales predeterminados:

- POS web: `http://127.0.0.1:4173`
- API Express: `http://127.0.0.1:4174`
- Estado de salud: `http://127.0.0.1:4174/api/health`
- Centro de Control IA, si está instalado: `http://127.0.0.1:9500`

## 2. Usuarios, roles y alcance

El sistema admite tres roles base:

- Administrador: acceso total y administración del sistema.
- Gerente: acceso según permisos y sucursales asignadas.
- Cajero: operación POS y funciones expresamente autorizadas.

### Derechos de acceso

Desde **Back Office → Empleados → Derechos de acceso**, un administrador puede:

- Conservar permisos independientes para Gerente y Cajero.
- Dar o retirar acceso al TPV y al Back Office.
- Crear perfiles personalizados basados en Gerente o Cajero.
- Asignar perfiles a empleados.
- Modificar permisos sin ampliar el acceso de cuentas no autorizadas.

La administración de empleados requiere `manage_employees`. Los gerentes solo pueden administrar cajeros asignados exclusivamente a su sucursal.

### Sesiones y autenticación

- Inicio de sesión con usuario y contraseña.
- Inicio rápido opcional mediante PIN POS.
- Sesiones protegidas por cookies HttpOnly.
- Acceso limitado a sucursales asignadas.
- Revocación de sesiones individuales o masiva desde **Configuración → Dispositivos TPV**.
- Bloqueo temporal después de intentos incorrectos del PIN POS.
- Los perfiles personalizados no conceden permisos adicionales fuera de la configuración del servidor.

## 3. Punto de venta

### Catálogo y búsqueda

El TPV permite:

- Buscar artículos por nombre o SKU.
- Filtrar por categorías.
- Agregar artículos al carrito.
- Agregar coincidencias con Enter cuando la búsqueda devuelve un solo resultado.
- Usar lectores de código de barras que emiten Enter.
- Añadir variantes de producto.
- Seleccionar modificadores y opciones requeridas.
- Introducir precios variables, cuando el producto lo admite.
- Trabajar con cantidades fraccionarias o empaques según la unidad del artículo.
- Ver existencias disponibles por sucursal.

### Carrito y venta

El carrito admite:

- Incrementar y reducir cantidades.
- Seleccionar líneas para descuentos masivos.
- Aplicar descuentos configurados o manuales autorizados.
- Seleccionar un cliente.
- Agregar una nota de venta.
- Aplicar puntos de lealtad.
- Aplicar impuestos globales o impuestos nombrados disponibles.
- Seleccionar efectivo, tarjeta u otros métodos definidos.
- Dividir el pago entre métodos.
- Cobrar en MXN o USD.
- Generar recibos con ID aleatorio.
- Imprimir o reimprimir el recibo.

La venta se registra como una transacción: inventario, movimiento, recibo y auditoría deben completarse de forma coherente.

### Productos variables y modificadores

- Los artículos pueden tener variantes con ajuste de precio, SKU y existencias propias.
- Los modificadores pueden ser opcionales o requeridos.
- Los grupos tienen límites mínimo y máximo de selecciones.
- Los modificadores pueden estar disponibles en todas las tiendas o solo en algunas.

### Descuentos

Los descuentos admiten reglas configuradas desde Back Office:

- Porcentaje o importe fijo.
- Aplicación manual o automática según la configuración disponible.
- Restricciones de sucursal.
- Protección mediante PIN de descuento para operaciones con autorización especial.

El cálculo final considera descuentos, impuestos, moneda y puntos de lealtad.

### Tickets abiertos

Cuando la función está activa, los usuarios con `save_open_tickets` pueden:

- Guardar el carrito por sucursal.
- Actualizar, recuperar y eliminar tickets abiertos.
- Continuar la venta posteriormente.
- Eliminar automáticamente el ticket al finalizar la venta recuperada.

Cuando se desactiva, las rutas relacionadas quedan bloqueadas.

### Ventas sin conexión

El TPV incluye una cola local de ventas, configuraciones de catálogo y ventas pendientes. Puede:

- Guardar ventas fuera de línea.
- Registrar ventas que requieren revisión.
- Separar la cola por usuario y sucursal.
- Detectar conflictos al sincronizar.
- Limitar que una venta reenviada sustituya datos después de haberse procesado.

El modo offline no sustituye la coordinación de inventario ni una instalación profesional con alta concurrencia.

## 4. Clientes y lealtad

### Base de clientes

La base de clientes puede contener:

- Nombre.
- Teléfono.
- Correo electrónico.
- Código de cliente.
- Dirección, ciudad, región, código postal y país.
- Nota.

La administración y exportación requieren `manage_customers`; importar requiere `import_customers`.

Funciones disponibles:

- Buscar y paginar.
- Crear y editar.
- Archivar.
- Importar desde CSV.
- Exportar a CSV.
- Asociar clientes a ventas.
- Consultar puntos y movimientos de lealtad.

### Programa de lealtad

El administrador configura:

- Cantidad gastada necesaria para ganar puntos.
- Puntos obtenidos.
- Puntos requeridos para canje.
- Importe obtenido al canjear puntos.

El TPV valida que el cliente tenga suficientes puntos y que el subtotal elegible sea suficiente. Los reembolsos realizan reversión o restauración proporcional; no existe ajuste manual desde la vista de lealtad.

## 5. Turnos y caja

### Turnos

Cada turno pertenece a un usuario y a la sucursal activa.

Acciones:

- Abrir turno con efectivo inicial y moneda.
- Registrar entradas y salidas de efectivo.
- Cerrar turno con efectivo contado.
- Exigir motivo si existe diferencia.
- Consultar ventas, reembolsos y movimientos del turno.
- Mostrar el comprobante imprimible de apertura y cierre.
- Guardar el comprobante como PDF desde el diálogo del navegador.

### Reporte de caja

**Back Office → Informes → Caja** permite consultar:

- Métodos de pago.
- Cobros.
- Reembolsos.
- Movimientos de efectivo.
- Diferencias de cierre.
- Motivos de descuadre.
- Exportación CSV.
- Impresión o guardado PDF del detalle.

## 6. Recibos y reembolsos

### Recibos

**Receipts** permite:

- Consultar ventas.
- Ver artículos, precios, cantidades e importes.
- Consultar cliente, notas y método de pago.
- Reimprimir recibos.
- Reembolsar total o parcialmente.
- Consultar el estado parcial o completo del reembolso.

Un reembolso puede devolver artículos al inventario y registrar movimientos y auditoría.

### Plantilla del recibo

**Configuración → Recibo** permite personalizar por sucursal:

- Cabecera.
- Pie de página.
- Idioma.
- Mostrar u ocultar cliente.
- Mostrar u ocultar notas.
- Mostrar u ocultar código QR.

La configuración se usa en impresión normal y en clientes nativos.

## 7. Productos y catálogo

### Lista de artículos

Los artículos contienen:

- Nombre y categoría.
- SKU.
- Precio.
- Color y imagen predeterminada por categoría.
- Unidad base.
- Empaque opcional.
- Stock.
- Control de existencias.
- Variantes.
- Modificadores.
- Impuestos asignados.
- Disponibilidad por sucursal.

Un producto puede eliminarse solo cuando no se requiere conservarlo en el historial.

### Categorías

Permiten:

- Crear y administrar categorías.
- Asignar color.
- Asociar impresoras de cocina.
- Controlar archivado y uso.

### Modificadores

Permiten administrar grupos, opciones, precios adicionales, obligatoriedad y disponibilidad por sucursal.

### Impuestos

La configuración admite:

- Tasa global heredada.
- Impuestos nombrados.
- Impuesto agregado o incluido.
- Disponibilidad por sucursal.
- Tipo de pedido.
- Tasa entre cero y cincuenta por ciento.

Las ventas históricas no se recalculan al cambiar los impuestos.

### Unidades y cantidades

- Masa: mg, g, kg, oz, lb.
- Volumen: mL, L, cucharadita, cucharada, taza, fl oz.
- Conteo: pieza, unidad, docena.
- Empaques: bolsa, paquete, caja, charola, molde o lote, con factor explícito.

Las cantidades aceptan hasta cinco decimales. Las unidades discretas exigen cantidades enteras. Los importes monetarios usan dos decimales.

La unidad base no puede cambiarse cuando el artículo tiene existencias, forma parte de una receta o participa en un recuento abierto.

## 8. Inventario

### Recepción de inventario

Permite registrar recepción de artículos con:

- Cantidad.
- Unidad.
- Costo unitario.
- Moneda.
- Proveedor.
- Referencia.
- Usuario receptor.
- Fecha.

Las entradas reciben movimientos vinculados y se conservan como costo conocido para valoración.

### Órdenes de compra

Permiten:

- Crear borradores.
- Indicar proveedor, sucursal, referencia y artículos.
- Definir cantidades y costo esperado.
- Enviar la orden.
- Recibir cantidades parciales o totales.
- Cancelar documentos apropiados.
- Importar líneas desde CSV según el flujo disponible.

### Órdenes de transferencia

Permiten:

- Filtrar por estado y sucursales.
- Crear borradores con destino, referencia y notas.
- Importar artículos por SKU o nombre.
- Consolidar cantidades repetidas.
- Visualizar existencias de origen y destino antes del envío.
- Validar existencias al enviar.
- Enviar, recibir parcialmente, recibir completamente o cancelar.
- Registrar movimientos transaccionales.
- Generar avisos persistentes a origen y destino.

### Ajustes de stock

Los ajustes pueden contener varios artículos en una sola sucursal.

Motivos disponibles:

- Recepción.
- Recuento.
- Pérdida.
- Daño.

Se conservan valores anterior y final, usuario, sucursal, notas y movimientos vinculados. No se permiten existencias negativas.

### Recuentos de inventario

Permiten iniciar recuentos:

- Completos.
- Parciales por búsqueda, categoría o proveedor.

El sistema conserva snapshots de inventario esperado, SKU, unidad y último costo al iniciar. Al finalizar, aplica diferencias de forma transaccional.

Los recuentos abiertos pueden cancelarse sin modificar existencias. El historial permite buscar, consultar detalles, exportar CSV e imprimir o guardar PDF.

### Historial de inventario

Permite consultar movimientos por:

- Fecha.
- Artículo o SKU.
- Sucursal.
- Usuario.
- Categoría de motivo.

Los administradores pueden consultar sucursales accesibles y colaboradores. Los costos de entradas solo están disponibles con `manage_inventory`. Las exportaciones pueden limitarse a 10,000 filas.

### Valoración de inventario

La vista estima:

- Existencias.
- Último costo conocido.
- Valor estimado.
- Valor de venta.
- Beneficio potencial.
- Margen.

Las variantes muestran existencias propias y heredan el costo del producto base. La valoración no reconstruye costo promedio ponderado ni convierte monedas automáticamente.

### Importación inicial de inventario

Desde el TPV o Back Office se puede cargar un CSV de hasta 1 MB y 5,000 filas:

- Importación por sucursal activa.
- Vista previa antes de escribir.
- Validación de duplicados y errores.
- Emparejamiento por SKU o nombre único.
- Reemplazo de cantidades incluidas sin modificar productos ausentes.
- Aplicación completa en una transacción.
- Plantilla CSV disponible desde la interfaz.

## 9. Producciones y recetas

### Recetas

Permiten asociar ingredientes a un producto terminado:

- Crear o editar receta.
- Archivar receta.
- Definir cantidades por unidad.
- Impedir cambiar unidades necesarias mientras exista dependencia activa.

### Producciones y desmontajes

Las operaciones pueden contener hasta 100 líneas distintas.

- Producción: consume ingredientes y aumenta producto terminado.
- Desmontaje: consume producto terminado y devuelve componentes.
- Cada operación conserva usuario, sucursal, notas, fechas y estado.
- El costo unitario estimado usa últimos costos conocidos de ingredientes.
- Los movimientos se guardan dentro de una transacción.
- Las operaciones pueden duplicarse e imprimirse.
- Las etiquetas pueden imprimirse o guardarse.
- Las operaciones reversibles solo se revierten con desglose original y existencias suficientes.

Las recetas y operaciones son locales y no se sincronizan con Loyverse.

### Motor IA de producción

Existe un piloto controlado que usa Chrome DevTools Protocol en una dirección loopback. Requiere:

- Sesión iniciada manualmente.
- Confirmación explícita antes de ejecutar.
- No usar la base de Lloydverse.
- Ejecutar solo el flujo permitido en el navegador piloto.

## 10. Proveedores

Permite registrar y consultar:

- Nombre.
- Persona de contacto.
- Teléfono.
- Correo.
- Sitio web.
- Dirección estructurada.
- Notas.

Los proveedores vinculados a órdenes de compra se archivan en lugar de eliminarse para preservar el historial.

## 11. Empleados y asistencias

### Lista de empleados

Permite buscar por nombre, usuario, rol y sucursal; filtrar por estado y sucursal; editar perfiles, activar/desactivar cuentas y cambiar estados en lote.

No se almacenan correo o teléfono como campos separados en el modelo local.

### Tarjetas de asistencia

- Los usuarios consultan sus propios marcajes.
- Los administradores filtran por fecha, sucursal y empleado.
- Los administradores pueden registrar entradas manuales cerradas.
- Se valida salida posterior a entrada, no futura y sin traslapes.
- No hay edición o borrado manual de marcajes desde esta vista.

### Total de horas trabajadas

Muestra conteos y minutos/horas por empleado y sucursal, con periodo, filtros, paginación y exportación CSV. Las entradas abiertas se calculan hasta la última actualización.

## 12. Tiendas y sucursales

- Crear, editar y archivar sucursales.
- Asignar sucursales a empleados.
- Mantener inventario por sucursal.
- Compartir catálogo, clientes y proveedores entre sucursales según el modelo actual.
- Usar la sucursal activa para ventas, turnos, recepciones, ajustes y reportes.

## 13. Informes

**Back Office → Informes** incluye:

- Resumen de ventas.
- Ventas por artículo.
- Ventas por categoría.
- Ventas por empleado.
- Ventas por tipo de pago.
- Recibos.
- Ventas por modificador.
- Descuentos.
- Impuestos.
- Caja.

Los informes permiten rangos de fechas, sucursales accesibles, filtros, paginación y exportación según el módulo.

## 14. Pronósticos y métricas predictivas

Las métricas comparan hasta diez sucursales asignadas y proyectan a 7 y 30 días:

- Ventas netas.
- Transacciones.
- Visitas de clientes registrados.
- Flujo neto de efectivo.
- Demanda de inventario.

La proyección usa hasta 56 días de historial, tendencia reciente y patrón semanal. Las alertas muestran inventario bajo o riesgo de demanda. Las predicciones no sustituyen revisión operativa ni incluyen eventos futuros no registrados.

## 15. Métodos de pago

Los administradores pueden:

- Habilitar efectivo, tarjeta y otro para todas las sucursales.
- Crear métodos personalizados de tipo Tarjeta, Cheque u Otro.
- Activarlos en sucursales específicas.
- Usarlos en pagos divididos.
- Conservarlos en reembolsos y reportes.

Los métodos personalizados son categorías contables; no integran terminales físicos ni Zettle directamente.

## 16. Impresión

### Navegador

- El navegador puede abrir el diálogo de impresión.
- Windows admite modo silencioso con Chrome y cola predeterminada.
- No se garantiza modo silencioso en navegadores Android/iOS.
- El sistema no confirma que el trabajo físico salió de la impresora.

### Android

- Android 8.0 o posterior.
- Bluetooth Classic SPP.
- USB Host.
- Servicio de impresión Android.
- Conservar sesión SPP y reintentar una vez una conexión.
- No implementar impresión directa Bluetooth LE.

### Windows

- WebView2 y .NET 8.
- Impresión mediante una cola instalada como RAW ESC/POS.
- Ancho configurable de 58 o 80 mm.
- Requiere controlador de impresora y cola Windows compatibles.

### Impresoras de cocina

Permite asignar destinos por categoría. No configura por sí misma el hardware ni la impresión universal.

## 17. Integración con Loyverse

La integración es OAuth 2.0 de solo lectura.

Los recursos sincronizables incluyen:

- Comercios y tiendas.
- Categorías.
- Artículos y variantes.
- Modificadores.
- Descuentos.
- Clientes.
- Empleados.
- Impuestos.
- Proveedores.
- Inventario.
- Métodos de pago.
- Dispositivos TPV.
- Recibos.
- Turnos.
- Webhooks registrados en Loyverse.

El espejo local conserva registros sincronizados sin enviar cambios a Loyverse. Los registros pueden proyectarse al catálogo operativo conforme a SKU, nombre y unidades compatibles.

Limitaciones:

- Sincronización manual bajo demanda.
- No replica cambios futuros automáticamente.
- No sincroniza producciones ni desmontajes.
- No escribe datos en Loyverse.
- Desconectar conserva el espejo local.
- Las respuestas de recibos no incluyen detalles completos de pago o tarjeta.

Los tokens se cifran con AES-256-GCM. Se requiere una clave fija de 32 bytes codificada en base64.

## 18. Conexión con IA

El sistema puede consultar Centro de Control IA por dos vías:

- Asistente SaaS público.
- Asistente local a través de Express y `CENTRAL_AI_URL`.

El asistente puede:

- Consultar varias sucursales asignadas.
- Pedir análisis comparativo.
- Mantener hasta diez combinaciones de fuente y sucursal.
- Mostrar tablas y preguntas de seguimiento.
- Exportar análisis.
- Conservar favoritos e historial local del navegador.
- Consultar pronósticos.

Las operaciones locales disponibles son:

- `sales-daily`.
- `cash-closures`.
- `inventory-status`.
- `operations-status`.
- `backoffice-summary`.

Los endpoints requieren autenticación y límite de alcance por sucursal. No usan variables de entorno del navegador para secretos.

## 19. MCP

### MCP operativo

Express ofrece transporte Streamable HTTP en loopback o detrás de un proxy HTTPS administrado.

Herramientas principales:

- `get_sales_summary`.
- `get_inventory_status`.
- `list_products`.
- `call_pos_api`.
- `propose_action`.

Cada cliente MCP tiene:

- Bearer independiente.
- Usuario POS vinculado.
- Sucursales autorizadas.
- Permisos explícitos.
- Auditoría y métricas de actividad.

Las propuestas creadas mediante `propose_action` requieren aprobación humana en **Back Office → Integraciones → Aprobaciones MCP**. Caducan en 24 horas.

### MCP de desarrollo

Está separado del MCP operativo y solo permite un worktree limpio y aislado:

- Leer, buscar y editar archivos permitidos.
- Ejecutar comprobaciones de TypeScript.
- No ofrece shell, Git push, pruebas arbitrarias ni despliegue.

## 20. Registros, auditoría y respaldo

### Auditoría

Las operaciones sensibles generan registros de usuario, acción y entidad. La interfaz exporta auditoría a CSV para administradores.

### Errores de aplicación

Vue y los clientes nativos pueden reportar errores al servidor. Los administradores pueden revisarlos en **Back Office → Logs → Errores de la app**.

Se conservan hasta 90 días y se sanean credenciales. No se adjuntan recibos ni payloads de ventas.

### Respaldos

El proyecto incluye:

- Respaldos SQLite.
- Restauración SQLite.
- Migración SQLite a PostgreSQL.
- Verificación de conteos.
- Respaldo y restauración PostgreSQL.
- Snapshots operativos JSON por sucursal.

Los snapshots no son copias completas de la base ni una herramienta de restauración.

La configuración diaria puede generar ventas, cierres, inventario y estado operativo para todas las sucursales activas y retener 90 días.

## 21. Seguridad y despliegue

Controles implementados:

- Hash `scrypt` para contraseñas.
- Cookies HttpOnly.
- CORS restringido.
- Cabeceras anti-framing y anti-sniff.
- Autorización por rol y permiso.
- Comparación segura de secretos Bearer.
- Ventas, inventario y operaciones críticas dentro de transacciones.
- Tokens Loyverse cifrados.
- Limites de tamaño en API y exportaciones.
- Acceso a reportes restringido por sucursal.

Para producción se requiere:

- HTTPS.
- PostgreSQL para alta concurrencia.
- Contraseñas únicas y rotación inmediata.
- Secretos fuera del repositorio.
- Respaldo y restauración probados.
- Firewall y permisos mínimos.
- Protección de SQLite y archivos de respaldo.
- Variables de entorno únicamente en el servidor.

## 22. Inicio y comprobación

Instalación:

```powershell
npm install
```

Inicio completo:

```powershell
npm run dev
```

Compilación:

```powershell
npm run build
```

Comprobación de tipos:

```powershell
npx tsc --noEmit
```

Ejecutar pruebas:

```powershell
npm test
```

Comprobar API:

```powershell
Invoke-RestMethod "http://127.0.0.1:4174/api/health"
```

## 23. Limitaciones conocidas

- SQLite está diseñado para una operación local y requiere PostgreSQL para alta concurrencia.
- Las sesiones se conservan en memoria y se pierden al reiniciar Express.
- No hay integración bancaria o terminal de tarjetas real.
- No se garantiza impresión silenciosa en todos los navegadores.
- La sincronización Loyverse es manual.
- El modo offline no sustituye un sistema distribuido de alta disponibilidad.
- Los reportes compartidos dependen de permisos de archivo y disponibilidad de red.
- El sistema actual no presenta hardware de cajón abierto genérico; esa función requiere validar el modelo y protocolo.

## 24. Archivos principales

- Interfaz principal: [src/App.vue](src/App.vue)
- Navegación de Back Office: [src/components/BackOfficeView.vue](src/components/BackOfficeView.vue)
- Catálogo de páginas: [src/backoffice-catalog.ts](src/backoffice-catalog.ts)
- Servidor Express: [server/index.ts](server/index.ts)
- Integración Loyverse: [server/loyverse-routes.ts](server/loyverse-routes.ts)
- Servicios MCP: [server/mcp-service.ts](server/mcp-service.ts)
- Base local: [server/pos.sqlite](server/pos.sqlite)
- Configuración de ejemplo: [.env.example](.env.example)
- Documentación técnica anterior: [README.md](README.md)
