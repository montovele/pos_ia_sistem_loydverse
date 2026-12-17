# Análisis funcional de Loyverse Back Office

**Fecha de revisión:** 28 de noviembre de 2026  
**Alcance:** estructura, módulos visibles y configuración observada en el Back Office. La navegación fue de solo lectura: no se crearon ni editaron registros.

## Revisión técnica final — 28 de noviembre de 2026

### Estado general del desarrollo

**Estado: MVP funcional avanzado endurecido para demostración controlada y despliegue local seguro.**

**Publicación remota: activo en `https://pandemana.ssaxxon.com` mediante Cloudflare Tunnel.**

El proyecto local implementa un POS demostrativo y operativo con Vue 3, Express y SQLite. Existe una base funcional completa para venta, catálogo, clientes, inventario básico, empleados, turnos, proveedores, compras, traspasos, reembolsos, auditoría, respaldos, exportaciones e integración opcional con Centro de Control IA. La compilación y las pruebas automatizadas actuales pasan.

**Revisión final aplicada a las 10:40 PST del 28 de noviembre de 2026:**

- `npm test`: 8 pruebas aprobadas, 0 fallidas.
- `npx tsc --noEmit`: aprobado sin errores.
- `npm run build`: compilación de producción aprobada con Vite 7.3.8.
- API local: `/api/health` responde `status: ok`.
- Publicación HTTPS: `https://pandemana.ssaxxon.com` responde HTTP 200.
- Cloudflare sigue reenviando hacia el servicio Express local en `127.0.0.1:4174`; no se abrió el puerto Express directamente a Internet.

Se incorporaron cuentas de arranque configurables, bloqueo de intentos de inicio de sesión, cookies HttpOnly, soporte HTTPS/Secure, orígenes CORS configurables, cabeceras mínimas de seguridad y revocación de sesiones al cambiar contraseñas o desactivar usuarios. También se añadió la restauración SQLite con comprobación de integridad.

Persisten límites: la aplicación todavía escribe en SQLite, PostgreSQL está preparado mediante scripts pero no integrado como motor principal, faltan pruebas HTTP y de concurrencia completas, y no se ha validado hardware ni reglas fiscales reales.

### Publicación remota aplicada

- **URL pública:** `https://pandemana.ssaxxon.com`
- **Dominio:** `ssaxxon.com`
- **Túnel:** `central-ia`
- **Puerto local:** `127.0.0.1:4174`
- **Origen:** Express sirve el frontend construido desde `dist` y la API en el mismo puerto.
- **TLS:** Cloudflare administrado.
- **Arranque:** tarea programada `PandemanaPOS-Publica`.
- **Credenciales:** almacenadas cifradas con DPAPI en `%LOCALAPPDATA%\LoydversePOS`.
- **Estado:** página pública HTTP 200, API local saludable y inicio de sesión administrativo HTTPS aceptado.
- **Arranque antes de iniciar sesión:** requiere ejecutar `install_public_pos_task.ps1 -StartNow` y confirmar la contraseña actual de Windows en el diálogo seguro; la tarea instalada anteriormente solo tenía un disparador interactivo de inicio de sesión.

El servidor sigue sin abrir el puerto `4174` hacia Internet. Cloudflare mantiene conexiones salientes al equipo Windows y reenviaba las solicitudes al servicio local.

### Validación ejecutada

| Comprobación | Resultado |
|---|---|
| Prueba unitaria de validaciones y respaldos | **8/8 aprobadas** |
| `npx tsc --noEmit` | **Sin errores TypeScript detectados** |
| `npm run build` | **Compilación de producción aprobada** |
| API Express | **Responde `status: ok` en `/api/health`** |
| Inicio combinado Vue + Express | **Verificado; Vue 4173 y Express 4174** |
| Persistencia SQLite local | **Activa y con datos de demostración** |
| Credenciales de arranque | **Verificadas con variables `POS_BOOTSTRAP_*`** |
| Sesión autenticada | **Verificada con `/api/auth/login` y `/api/auth/me`** |
| Restauración SQLite | **Verificada: respaldo restaurado e `integrity_check` aprobado** |
| Publicación HTTPS pública | **HTTP 200 en `https://pandemana.ssaxxon.com`** |
| Inicio de sesión público | **Verificado con sesión HttpOnly/Secure** |

Se inició y detuvo el entorno local después de la comprobación. Al consultar la API no había ningún servidor activo antes de arrancarlo.

### Datos persistidos observados

| Área | Registros |
|---|---:|
| Usuarios | 3 |
| Tiendas | 3 |
| Productos | 16 |
| Categorías | 4 |
| Clientes | 3 |
| Ventas | 14 |
| Líneas de venta | 33 |
| Pagos | 6 |
| Movimientos de inventario | 39 |
| Turnos | 2 |
| Proveedores | 1 |
| Órdenes de compra | 0 |
| Traspasos de stock | 0 |
| Reembolsos | 3 |
| Auditorías | 81 |
| Ejecuciones de respaldo | 4 |

Estas cifras son instantáneas de la base local revisada y no representan necesariamente datos de Loyverse ni datos fiscales oficiales.

### Estado por módulo local

| Módulo | Estado | Evaluación |
|---|---|---|
| Punto de venta | Implementado | Venta con carrito, variantes, modificadores, clientes, notas, pagos divididos, impuestos configurables, reembolsos e idempotencia. |
| Catálogo y categorías | Implementado | CRUD y archivo básico de productos y categorías. |
| Variantes y modificadores | Implementado | Gestión y asignación a productos. |
| Inventario | Parcialmente implementado | Ajustes, recepciones simples, movimientos y valoración básica; faltan recuentos físicos avanzados, recetas y lote de producción. |
| Compras y proveedores | Implementado a nivel básico | Alta de proveedores, órdenes, envío, recepción y cancelación. |
| Traspasos de stock | Implementado a nivel básico | Creación, despacho, recepción y cancelación entre tiendas. |
| Clientes | Implementado | Alta, edición, eliminación, consulta y puntos básicos. |
| Lealtad | Implementado a nivel básico | Configuración y movimientos de puntos. |
| Personal y autenticación | Implementado a nivel básico | Usuarios, roles admin/manager/cashier, sesiones HTTP y contraseña cifrada. |
| Turnos de caja | Implementado | Apertura, movimientos de efectivo y cierre. |
| Tickets y reembolsos | Implementado | Consulta, reimpresión y reembolsos parciales/totales. |
| Reportes | Implementado a nivel básico | Resumen, exportación CSV/JSON y snapshots diarios. |
| Respaldos | Implementado | Configuración, ejecución manual, retención y respaldos SQLite. |
| Integración con IA | Implementado a nivel básico | Estado, modelos, consultas, exportaciones y configuración de integraciones hacia el Centro de Control IA. |
| PostgreSQL | Preparado, no activo como persistencia principal | Existen scripts de migración, respaldo y verificación, pero el sistema continúa usando SQLite. |
| Seguridad empresarial | Incompleto | Falta MFA, control granular por recurso/tienda, cifrado de secretos y endurecimiento de despliegue externo. |
| Pruebas integrales | Insuficiente | Solo existen pruebas unitarias focalizadas; faltan pruebas API, concurrencia, ventas, reembolsos e inventario. |

### Hallazgos técnicos de esta revisión

- La interfaz local contiene once áreas principales: punto de venta, artículos, compras y traspasos, tickets, sucursales, clientes, personal, reportes, respaldos, turnos y asistente de IA.
- La base contiene 31 tablas, incluyendo ventas, pagos, reembolsos, inventario, usuarios, sesiones, proveedores, órdenes de compra, traspasos, auditoría y respaldos.
- La cantidad de órdenes de compra y líneas de traspaso es cero en los datos actuales; esos módulos existen, pero no están validados con operación real acumulada.
- El sistema registra 81 acciones en auditoría y tiene configuración y historial de respaldos.
- Las contraseñas de demostración ya no deben considerarse credenciales de producción. Se debe configurar `POS_BOOTSTRAP_ADMIN_PASSWORD` y, opcionalmente, `POS_BOOTSTRAP_CASHIER_PASSWORD` antes del primer arranque o al rotar una contraseña conocida.
- El servidor admite `http://127.0.0.1:4173` por defecto y puede limitar orígenes adicionales mediante `POS_CORS_ORIGINS`.
- La sesión usa cookie HttpOnly y puede marcarse como Secure mediante `POS_COOKIE_SECURE=true`; una publicación HTTPS debe activar ambas opciones.
- El repositorio incluye `.env.example`, pero no es válido asumir que una instalación contiene el token compartido con el Centro de Control IA ni PostgreSQL. Deben verificarse secretamente sin publicar sus valores.
- Los procesos Node/Vite no estaban activos antes de cada arranque controlado.
- La restauración SQLite reemplaza la base destino después de superar `integrity_check`; debe ejecutarse con Express detenido.
- No se realizó una venta real ni una operación financiera real durante esta revisión.

### Riesgos antes de puesta en línea

1. **Credenciales de demostración:** garantizar que el usuario inicial tenga una contraseña conocida y segura o reemplazarla mediante configuración segura.
2. **Persistencia:** decidir PostgreSQL como base principal o declarar SQLite solo para instalación local. Actualmente existe migración preparada, pero no persistencia dual ni arranque dual completo.
3. **Integridad financiera:** ampliar pruebas de ventas simultáneas, reintentos, pagos mixtos, reembolsos parciales y redondeo. Evitar operaciones en producción hasta completar validación concurrente.
4. **Inventario:** agregar recuentos físicos, reservas, stock por tienda y pruebas atómicas para compras, traspasos y devoluciones.
5. **Autorización:** confirmar que todos los permisos se exigen en API, no solo en la interfaz; validar alcance por tienda y rutas administrativas.
6. **Respaldos:** validar periódicamente la restauración SQLite y completar una restauración PostgreSQL; una copia sin restauración probada no constituye recuperación.
7. **Configuración fiscal:** definir moneda, impuestos, redondeo, recibos, anulaciones y conservación fiscal según la operación local.
8. **Despliegue:** poner el frontend y backend detrás de HTTPS, bloquear puertos innecesarios, proteger el token de IA y definir RPO/RTO.

### Decisión recomendada

**Apto para demostración remota controlada y capacitación en `pandemana.ssaxxon.com`.**

**Todavía requiere cierre operativo antes de venta comercial multiusuario**, centrado en persistencia objetivo, pruebas HTTP/concurrencia, hardware, recuperación, Cloudflare Access y reglas fiscales.

## 1. Resumen ejecutivo

Loyverse Back Office centraliza la operación de los puntos de venta: catálogo y precios, inventario, personal, clientes, informes, integraciones y preferencias del sistema. La aplicación conecta esas funciones con los dispositivos TPV de cada tienda.

La cuenta revisada muestra dos tiendas —Bodega y Panaderia Manà— y un TPV activado en Panaderia Manà. La cuenta también presenta una suscripción de gestión avanzada de inventario para las tiendas. No se incluyen aquí datos de contacto, pago ni facturación.

### Hallazgos principales

- El informe de ventas revisado abarca del 26 de octubre al 24 de noviembre de 2026. Las ventas netas visibles son **$154,963.51** (-2.5% frente al período comparado); el beneficio bruto es **$117,661.18** (+3.57%).
- La pantalla de valoración de inventario muestra un valor total de inventario de **$49,938.72**. Al menos un artículo aparece con stock negativo (**Abanico de Crema: -2**), por lo que conviene validar el conteo y los movimientos recientes.
- La pantalla de artículos mostraba “—” en la columna de stock para las filas visibles, mientras que la valoración sí mostraba cantidades. Puede depender del artículo, tienda o seguimiento de inventario; es recomendable comprobarlo antes de usar esa columna para decidir reposiciones.
- La configuración de impuestos ofrecía “Agregar impuestos” y no mostraba reglas existentes en la vista revisada. En las filas visibles del informe de ventas, los impuestos aparecen en $0.00. Conviene verificar que sea intencional y adecuado para la operación fiscal del negocio.
- La lealtad está configurada con **0.00%** de acumulación de puntos.
- El reloj de asistencia está habilitado, pero no se encontraron tarjetas de asistencia ni horas trabajadas para el período consultado.
- La interfaz muestra vencimientos de períodos de prueba para historial de ventas y gestión del personal. Revisar **Configuración → Facturación y suscripciones** antes de esas fechas; la pantalla consultada indica 28 de noviembre de 2026 para el historial y 3 de diciembre de 2026 para gestión del personal.

## 2. Mapa general de navegación

La navegación lateral agrupa el Back Office en ocho áreas:

1. **Informes:** analiza ventas, recibos, impuestos, descuentos, caja, artículos y personal.
2. **Artículos:** mantiene el catálogo que se ofrece en el TPV.
3. **Administración de inventario:** controla compras, movimientos, conteos, producción y valoración.
4. **Empleados:** administra usuarios, permisos y registros de asistencia.
5. **Clientes:** administra la base de clientes.
6. **Integraciones:** conecta aplicaciones y ofrece fichas de acceso para integraciones.
7. **Configuración:** reúne funciones operativas, preferencias, tiendas y dispositivos.
8. **Ayuda:** da acceso al centro de asistencia, comunidad y chat en vivo.

En varias pantallas de informes se repiten filtros de fecha, tienda y colaborador, además de gráficos, tablas y opciones de exportación. La disponibilidad de algunas funciones puede depender de la suscripción.

## 3. Análisis por sección y módulo

### 3.1 Informes

El área contiene los siguientes informes:

| Módulo | Función |
|---|---|
| **Resumen de ventas** | Presenta una vista agregada de ventas brutas y netas, reembolsos, descuentos y beneficio bruto. Incluye comparación con otro período, gráfico temporal y tabla por fecha con costo, margen e impuestos. Es el punto de partida para revisar tendencias generales. |
| **Ventas por artículo** | Desglosa unidades vendidas, ventas netas, costo de los bienes y beneficio bruto por producto. Incluye un ranking de los cinco artículos principales y permite observar el rendimiento por período. |
| **Ventas por categoría** | Agrupa el desempeño comercial por categoría para comparar familias de productos sin revisar cada artículo individualmente. |
| **Ventas por empleado** | Permite comparar actividad y ventas atribuidas a cada colaborador; útil para revisar desempeño con el filtro de tienda y fechas. |
| **Ventas por tipo de pago** | Separa las ventas según el método de cobro y ayuda a conciliar efectivo, tarjeta y otros métodos habilitados. |
| **Recibos** | Permite revisar transacciones individuales y sus datos asociados, en lugar de limitarse a totales agregados. |
| **Ventas por modificador** | Analiza opciones o complementos seleccionados en los productos, como variantes o extras. Ayuda a identificar preferencias y ventas asociadas a esas opciones. |
| **Descuentos** | Muestra el uso e impacto de descuentos aplicados en las ventas. Debe leerse junto con ventas netas para evaluar el efecto promocional. |
| **Impuestos** | Presenta el importe de impuestos asociado a las ventas para control y conciliación. Su exactitud depende de que las reglas estén configuradas correctamente. |
| **Caja** | Reúne datos de caja y movimientos relacionados con el efectivo para apoyar la conciliación y el control de caja. |

**Uso recomendado:** revisar primero el resumen; luego investigar cambios por producto, categoría, empleado o pago. Confirmar siempre el período y la tienda seleccionados antes de comparar cifras. En la pantalla consultada, el período seleccionado es de 30 días y el filtro de tienda abarca todas las tiendas.

**Detalle validado — Ventas por empleado:** el informe presenta una tabla con empleado, ventas brutas, reembolsos, descuentos, ventas netas, recibos, venta promedio, propinas y clientes registrados. Comparte los filtros de período, horario, tienda y colaborador; permite exportar y navegar páginas, sin gráfica ni selector de columnas.

**Implementación local:** el reporte ahora agrega todos los tickets del periodo en el servidor, separa monedas, permite búsqueda, orden y paginación, y exporta el conjunto filtrado. Las ventas netas excluyen impuestos. Propinas y nuevas altas de clientes se muestran como no registradas porque el sistema aún no conserva esos datos con atribución al empleado.

**Detalle validado — Ventas por tipo de pago:** Loyverse muestra transacciones e importes de pagos y reembolsos por método, y un total; sus filtros incluyen período, horario, tienda y colaborador, con exportación CSV. No presenta gráfica, selector de columnas ni paginación. En el rango observado (8 nov.–7 dic. de 2026), efectivo registró 1.031 pagos por $123.429,51 y 23 reembolsos por $2.844,00; tarjeta, 269 pagos por $50.409,45 y 5 reembolsos por $935,00. El total fue 1.300 pagos por $173.838,96, 28 reembolsos por $3.779,00 y $170.059,96 netos.

**Segunda comparación visual — 7 dic. 2026:** se volvió a leer la tabla de Loyverse y la página Pandemana activa. Loyverse conserva 6 columnas de importes/conteos y una fila total, con los mismos valores indicados arriba. Pandemana todavía muestra el reporte anterior basado en hasta 500 tickets: 19 tickets en las sucursales Bodega y Tienda Matris, efectivo 9 / $91,80 y tarjeta 7 / $90,99, sin columnas de reembolsos ni total. Los filtros y el alcance no coinciden con Loyverse (todas las tiendas), por lo que esas cifras no son conciliables. La página activa no refleja aún el código fuente local actualizado.

**Implementación local:** el informe agrega pagos y reembolsos desde el servidor, separa monedas, admite rango/horario, sucursales, colaborador y búsqueda, permite navegar periodos y exportar CSV; no pagina ni agrega gráfica o selector de columnas. El flujo de reembolso permite distribuir el importe entre efectivo, tarjeta y otro, registra cada parte y valida que sumen el reembolso. El periodo aplica a la fecha del ticket para pagos y a la fecha del evento para devoluciones; los registros históricos sin desglose siguen estimándose proporcionalmente según los pagos originales y la vista explica esa limitación. La página activa de Pandemana requiere despliegue para recibir esta implementación.

**Detalle validado — Recibos:** Loyverse permite ver todos los recibos, filtrar ventas o reembolsos, buscar, exportar CSV y paginar (10 filas por página); la tabla muestra folio, fecha, tienda, empleado, cliente, tipo e importe. Los filtros observados fueron rango 8 nov.–7 dic. de 2026, día entero, todas las tiendas y colaboradores. Aparecieron 1.323 eventos: 1.296 ventas y 27 reembolsos. Abrir una venta muestra el total, empleado, terminal, tipo de pedido, líneas, cantidades y método(s) de pago; abrir un reembolso muestra las líneas devueltas, fecha, importe, colaborador y método de devolución.

**Segunda comparación visual — 7 dic. 2026:** la vista Tickets de Pandemana y el Recibos local público mostraron cero datos; este último todavía presentaba la lista antigua de tickets cargados (máximo 500), sin pestañas separadas para ventas/reembolsos, paginación ni detalle de reembolso. Pandemana estaba limitada a Bodega, mientras Loyverse mostraba todas las tiendas, así que los recuentos no son comparables. La versión pública no refleja el código local y requiere despliegue.

**Implementación local y segundo ciclo:** Recibos consulta ventas y eventos de reembolso con paginación de servidor, filtros por fechas, horario, sucursales y colaborador, búsqueda por folio/cliente/empleado/tienda/método/artículo, pestañas con conteos, detalle de venta/devolución y exportación CSV filtrada. La segunda revisión encontró que buscar un artículo podía incluir un reembolso aunque ese artículo no se hubiera devuelto; la búsqueda ahora acota los reembolsos a sus líneas devueltas e incluye variante y modificadores. El detalle de la venta también señala cantidades ya reembolsadas. Como la base local no guarda un folio independiente de devolución, la vista genera una referencia `DEV-<id>` y mantiene visible el folio del recibo original. La identidad del empleado solo se expone a administradores. La exportación admite hasta 10.000 eventos por solicitud; cuatro pruebas cubren filtros, paginación, búsqueda precisa, detalle y privacidad. La validación E2E autenticada y el despliegue siguen pendientes.

**Detalle validado — Ventas por modificador:** la vista Loyverse consultada para 8 nov.–7 dic. de 2026 tenía los filtros de periodo, horario, todas las tiendas y todos los colaboradores. Sus columnas visibles por defecto son modificador, cantidad vendida y ventas brutas; el selector permite mostrar también cantidad reembolsada, reembolsos y ventas netas. La tabla estaba vacía y la exportación deshabilitada, por lo que no fue posible conciliar importes reales ni observar la paginación con registros.

**Implementación local:** el reporte ahora agrega los modificadores de los tickets directamente en el servidor, separa monedas, filtra por periodo/horario/sucursal/colaborador y búsqueda, pagina y ordena los resultados, permite elegir columnas, navegar periodos y exportar el conjunto filtrado a CSV. Incluye ventas completas, parciales y totalmente reembolsadas; el importe reembolsado del modificador se calcula usando las cantidades devueltas en sus líneas. Dos pruebas verifican agregados y reembolsos parciales/totales, selección de sucursal/colaborador, búsqueda y paginación. No se pudo cotejar un caso real de Loyverse por la ausencia de modificadores en el periodo; la vista pública de Pandemana requiere despliegue para recibir los cambios locales.

**Segundo ciclo — 7 dic. 2026:** se volvió a inspeccionar Loyverse con el periodo 8 nov.–7 dic., día entero, todas las tiendas y colaboradores. El informe seguía vacío; se confirmó que activar “Cantidad reembolsado” añade esa columna, y se restauró la selección inicial. En Pandemana pública seguía visible la tabla antigua (0 tickets, columnas genéricas y CSV deshabilitado) y solo Bodega estaba seleccionada. No se pueden conciliar ambas vistas: además de no haber filas en Loyverse, el alcance de sucursales difiere. La fuente local ya contiene el informe paginado y sus columnas/filtros; este ciclo no encontró una diferencia funcional adicional reproducible que justifique otro cambio de código. La publicación/despliegue sigue siendo el paso pendiente para que la página pública use esa implementación.

**Detalle validado — Descuentos (informe):** Loyverse presenta Nombre, Descuentos aplicados e Importe del descuento, con filtros de periodo, horario, tienda y colaborador, exportación y paginación. En el periodo 8 nov.–7 dic. de 2026, día entero y todas las tiendas, el total observado fue 163 aplicaciones / $10,075.00. Las filas nombradas visibles fueron “Del 20” (25 / $2,576.80), “Del 60” (5 / $180.00), “15%” (6 / $39.75), “MITAD DE PRECIO” (2 / $50.00) y “33” (1 / $49.50). Sus 39 aplicaciones / $2,896.05 no explican el total mostrado; la captura no permite atribuir de forma fiable la diferencia de 124 / $7,178.95. Pandemana pública mostraba cero tickets y la tabla genérica anterior, así que no hay conciliación numérica ni de alcance.

**Implementación local:** `/api/reports/discounts` agrega en servidor todas las ventas, agrupa las reglas configuradas por nombre y moneda y separa descuentos de ticket sin nombre de descuentos de línea sin nombre. La vista incluye total por moneda, filtros de fecha/horario/sucursal/colaborador/búsqueda, orden, navegación y presets de periodo, paginación con entrada directa y exportación CSV. Las aplicaciones originales se conservan aunque el ticket esté reembolsado; el informe no prorratea descuentos con reembolsos. La base no registra el nombre histórico de descuentos manuales o de línea y `sales.discount` no separa el valor monetario de canjes de puntos, por lo que estos quedan dentro del descuento de ticket sin nombre. Dos pruebas verifican agrupación, filtros, búsqueda, paginación y tickets reembolsados. La vista pública aún requiere despliegue y queda pendiente validar una conciliación con una venta que contenga descuentos reales.

**Segundo ciclo — 8 dic. 2026:** se volvió a leer Loyverse en el mismo periodo y alcance. La tabla sigue en página 1 de 1, con total de 163 / $10,075.00 y las mismas cinco filas nombradas; el total no se puede reconstruir a partir de las filas visibles. Pandemana pública conserva las fechas 8 nov.–7 dic. de 2026, solo Bodega seleccionada, cero tickets y la tabla anterior basada en hasta 500 tickets; su interfaz no muestra navegación de periodo, horario, paginación ni agregación por nombre. La fuente local sí implementa el endpoint agregado y esos controles, por lo que esta revisión no confirma una nueva brecha de código que amerite otra modificación. Pendientes: desplegar la versión local y comparar con una venta de prueba o un rango con datos disponibles y alcance de sucursales coincidente.

**Detalle validado — Impuestos:** en Loyverse, del 9 nov. al 8 dic. de 2026, las ventas gravables y la tabla de tasas mostraban $0.00/sin filas; las no gravables y netas totalizaban $164,528.96. Al ampliar el periodo del 1 ene. al 8 dic., las ventas no gravables totalizaban $618,489.26 y seguían sin aparecer ventas gravables. Se restauró el filtro de últimos 30 días. En la instalación pública de Pandemana seguía visible el informe genérico anterior, cero tickets y solo Bodega seleccionada; por tanto, el alcance no coincide y no permite una conciliación.

**Implementación local:** `/api/reports/taxes` agrega por moneda las ventas gravables, no gravables, netas, impuestos y bases históricas sin tasa. La tabla ofrece tasa, base gravable y cuota, además de búsqueda, orden, filtro por fecha/horario/sucursal/colaborador, navegación de periodo, paginación con entrada directa y CSV. Las ventas nuevas guardan instantáneas de la tasa y base imponible; cambiar la tasa de Configuración no recalcula ventas anteriores. El sistema local solo tiene una tasa global, no las reglas múltiples/jurisdicciones de Loyverse. Ventas históricas con impuesto y sin tasa quedan explícitamente sin clasificar; tickets totalmente reembolsados se excluyen y los parcialmente reembolsados conservan la base, venta neta e impuesto originales sin prorrateo. La captura de Loyverse no permitió verificar cómo prorratea devoluciones, así que esa regla sigue pendiente de conciliación. Pruebas unitarias, compilación y tipos pasan; la pantalla pública requiere despliegue y falta E2E autenticada.

**Segundo análisis — 8 dic. 2026:** se confirmó de nuevo en Loyverse el periodo 9 nov.–8 dic., día entero, todas las tiendas y colaboradores. Se mantienen $0.00 en ventas gravables, $164,528.96 en no gravables y netas, tabla sin filas y exportación deshabilitada. Pandemana pública sigue sirviendo la vista genérica antigua: muestra 0 tickets, tabla de concepto/moneda/cantidad/tickets-líneas/importe y CSV deshabilitado. Su filtro está en 8 nov.–7 dic. y solo Bodega; no coincide ni el rango ni el alcance de tiendas, por lo que los resultados no se pueden conciliar. La página indica explícitamente que consulta la API local y no sincroniza con Loyverse.

La comparación confirma que el código local ya contiene el informe dedicado, pero la publicación no lo refleja. No se encontró una brecha nueva de interfaz en la fuente local; lo pendiente inmediato es desplegar y repetir con rango y sucursales coincidentes. Como diferencias de modelo todavía por resolver o validar están el uso local de una sola tasa global (en vez de filas por tasa) y el tratamiento de reembolsos parciales. La captura de Loyverse permanece sin ventas gravables, así que no aporta evidencia para decidir cómo conciliar esas reglas.

### 3.2 Artículos

Gestiona el catálogo comercial disponible para la venta:

- **Lista de artículos:** permite consultar y buscar productos, filtrar por tienda, categoría y alertas de inventario, y revisar nombre, categoría, precio, costo, margen y stock. Incluye acciones de agregar, importar, exportar e imprimir etiquetas.
- **Categorías:** organiza los artículos en grupos para facilitar su administración, presentación y análisis de ventas.
- **Modificadores:** define opciones o complementos que pueden seleccionarse al vender un artículo.
- **Descuentos:** administra reducciones de precio reutilizables en las operaciones de venta.

La lista observada tiene varias páginas y contiene tanto productos con precio fijo como artículos de precio variable. Los costos y márgenes son relevantes para interpretar la rentabilidad, pero conviene confirmar que los costos estén actualizados.

### 3.3 Administración de inventario

Esta área gestiona el ciclo de existencias, desde la compra hasta la valoración:

| Módulo | Función |
|---|---|
| **Órdenes de compra** | Registra pedidos de reposición a proveedores y permite dar seguimiento a las compras. |
| **Órdenes de transferencia** | Documenta el movimiento de artículos entre tiendas o ubicaciones. |
| **Ajustes de stock** | Corrige cantidades por diferencias, pérdidas, daños u otras causas operativas. |
| **Recuentos de inventario** | Compara el conteo físico con el saldo del sistema y permite reconciliar discrepancias. |
| **Producciones** | Registra la elaboración o transformación de productos, particularmente útil cuando se consumen ingredientes para producir artículos terminados. |
| **Proveedores** | Mantiene los datos de proveedores asociados a las compras y el abastecimiento. |
| **Historial de inventario** | Permite rastrear movimientos y cambios de stock para investigar cómo se llegó al saldo actual. |
| **Valoración de inventario** | Resume cantidades, costos, valor de inventario, valor de venta potencial, beneficio potencial y margen. Se puede consultar por fecha, tienda y categoría, y exportar. |

La valoración consultada muestra **$49,938.72** de valor de inventario, **$11,032.00** de valor de venta, **$8,378.43** de beneficio potencial y **75.94%** de margen. También aparece al menos un saldo negativo de **-2** para Abanico de Crema. Estos valores corresponden a la vista consultada y deben contrastarse con un recuento físico; un saldo negativo puede resultar de ventas registradas antes de una entrada o de movimientos pendientes.

### 3.4 Empleados

Se observan cuatro módulos:

- **Lista de empleados:** administra los usuarios que trabajan con el sistema y muestra campos de nombre, correo, teléfono y rol. La cuenta consultada muestra dos registros: propietario y cajero.
- **Derechos de acceso:** configura roles y permisos para Back Office y TPV. Es el control principal para limitar qué puede ver o ejecutar cada empleado.
- **Tarjetas de asistencia:** registra entradas y salidas por colaborador. En el período consultado no aparecían tarjetas.
- **Total de horas trabajadas:** consolida horas por empleado y tienda; en el período consultado no había datos disponibles.

El reloj de asistencia figura habilitado en las funciones. Si se espera controlar jornadas, conviene comprobar que el personal esté marcando entradas y salidas y que se haya elegido el período adecuado.

### 3.5 Clientes

La **Base de clientes** sirve para administrar registros de clientes. La vista ofrece acciones para agregar e importar clientes. La revisión no abrió ni modificó registros personales, por lo que no se concluye aquí cuántos clientes existen ni qué datos contienen.

En conjunto con la configuración de **Lealtad**, esta sección puede apoyar la identificación de clientes y programas de puntos. En la cuenta revisada, el porcentaje de puntos ganados está en 0.00%; por tanto, se debe confirmar esa configuración si se espera que las compras acumulen puntos.

### 3.6 Integraciones

- **Apps:** conecta aplicaciones de contabilidad, comercio electrónico, marketing y otros servicios mediante el marketplace de Loyverse.
- **Fichas de acceso:** área destinada a gestionar credenciales de integración/API. No se abrieron ni copiaron fichas. Deben tratarse como secretos: no compartirlas en documentos, chats ni capturas.

Antes de habilitar una integración, conviene revisar permisos solicitados, alcance de los datos compartidos y quién conservará sus credenciales.

### 3.7 Configuración

La configuración se divide en opciones del sistema y opciones de tiendas/TPV.

#### Configuración del sistema

- **Funciones:** activa o desactiva capacidades operativas. En la pantalla observada aparecían habilitados:
  - cierres de caja por turnos;
  - reloj de asistencia;
  - tickets abiertos;
  - impresoras de cocina;
  - pantalla para clientes;
  - tipos de pedido;
  - notificaciones de stock bajo;
  - alertas de stock negativo;
  - códigos de barras con peso variable.
- **Facturación y suscripciones:** muestra productos contratados, períodos de prueba, fechas de facturación y facturas. Se observaron avisos de vencimiento para historial de ventas y gestión del personal; verificar esta sección para evitar interrupciones.
- **Métodos de pago:** mantiene los métodos disponibles en el TPV. En la vista consultada aparecían Efectivo y Tarjeta.
- **Lealtad:** configura el porcentaje de compra que se acredita como puntos al cliente. El valor observado es 0.00%.
- **Impuestos:** permite crear reglas que se aplican a artículos y se calculan durante la venta. No se mostraban reglas configuradas en la pantalla revisada.
- **Recibo:** configura por tienda el logotipo y contenido de recibos impresos o enviados por correo, encabezado, pie, inclusión de datos del cliente, comentarios, código QR e idioma.
- **Tickets abiertos:** permite mantener pedidos sin cobrar para editarlos y completarlos después. También contempla nombres predefinidos, por ejemplo, para identificar mesas.
- **Impresoras de cocina:** permite crear grupos de impresoras para dirigir comandas a cocina.
- **Tipo de pedido:** gestiona modalidades como comer dentro, para llevar y a domicilio. Las tres aparecían habilitadas en las dos tiendas visibles.

#### Tiendas y dispositivos

- **Tiendas:** administra ubicaciones, datos y configuración operativa por tienda. En la cuenta se ven Bodega y Panaderia Manà.
- **Dispositivos TPV:** vincula terminales con tiendas y muestra su estado. Se observó un dispositivo, POS 1, activado en Panaderia Manà; Bodega aparece sin TPV asignado.

### 3.8 Ayuda

- **Centro de asistencia:** documentación y guías oficiales.
- **Comunidad:** espacio para consultar a otros usuarios.
- **Chat en vivo:** canal de contacto con soporte.

Es la vía adecuada para confirmar dudas de configuración que puedan afectar datos históricos, facturación o funcionamiento del TPV.

## 4. Cómo se relacionan los módulos

1. **Catálogo:** se crean artículos y se organizan con categorías, modificadores y descuentos.
2. **Operación en TPV:** el personal selecciona artículos, registra tipo de pedido, aplica descuentos e impuestos y cobra con un método configurado. Los tickets abiertos permiten continuar pedidos antes del pago.
3. **Inventario:** las compras, transferencias, ajustes, conteos y producciones alimentan las cantidades disponibles y el historial de movimientos.
4. **Clientes y empleados:** los registros se asocian a ventas, permisos y actividad operativa según la configuración.
5. **Análisis:** los informes reúnen los resultados de ventas, personal, pagos, artículos, impuestos y caja; la valoración analiza las existencias y su valor.
6. **Administración:** las tiendas, dispositivos, suscripciones, integraciones y funciones determinan el alcance de lo que cada ubicación y usuario puede hacer.

## 5. Prioridades recomendadas

1. **Resolver el stock negativo:** revisar el historial de inventario y hacer un recuento del artículo con saldo -2 antes de ajustar cantidades.
2. **Aclarar el seguimiento de stock:** comparar la columna “En stock” de la lista de artículos con la valoración, verificando tienda y seguimiento por artículo.
3. **Confirmar impuestos:** validar reglas, asignación a artículos y tratamiento fiscal con la persona responsable de contabilidad; no asumir que $0.00 es correcto solo porque aparece así en el informe.
4. **Revisar renovaciones:** confirmar si se desea mantener historial de ventas ilimitado y gestión del personal antes de las fechas que muestra la cuenta.
5. **Verificar asistencia y lealtad:** comprobar si la ausencia de registros de horas y el 0.00% de puntos son intencionales.
6. **Revisar permisos:** conceder acceso mínimo necesario a cada rol y evitar compartir credenciales de propietario o fichas de integración.

## 6. Límites de esta revisión

El análisis describe los módulos y controles visibles en la interfaz el 24 de noviembre de 2026. Se revisaron pantallas de consulta, pero no se probaron flujos de importación, exportación, compra, transferencia, ajuste, producción, cobro ni cambios de configuración. Las funciones descritas se basan en sus nombres y textos de interfaz; los resultados concretos pueden variar según permisos, suscripción, tienda y filtros seleccionados.

## 7. Especificación funcional para un sistema más avanzado

Esta sección convierte el análisis anterior en requisitos para diseñar otro sistema. Las funciones visibles se toman como alcance mínimo; las mejoras sugeridas se identifican como capacidades avanzadas. La especificación no implica que Loyverse tenga todos los comportamientos propuestos aquí.

### 7.1 Organización, tiendas y terminales

**Acciones**

- Crear, editar, activar, suspender y archivar una organización.
- Crear tiendas bajo una organización; configurar nombre, dirección, zona horaria, moneda, idioma y datos fiscales por ubicación.
- Asignar terminales a una tienda, nombrarlos, activarlos, revocarlos y ver su última conexión, versión y estado de sincronización.
- Consultar información de una tienda o de todas las tiendas, según permisos.
- Configurar perfiles de operación por tienda: métodos de pago, tipos de pedido, impuestos, recibos, impresoras, funciones y empleados autorizados.

**Reglas recomendadas**

- Cada registro operacional debe incluir `organization_id` y, cuando corresponda, `store_id` y `terminal_id`.
- La separación entre organizaciones debe ser obligatoria en cada consulta y operación; nunca depender únicamente de ocultar datos en la interfaz.
- El cierre de una tienda no debe borrar su historial ni impedir consultar reportes históricos.
- Los cambios de zona horaria, moneda o impuestos deben guardar quién los hizo y desde cuándo aplican, sin recalcular ventas cerradas.

### 7.2 Catálogo: artículos, categorías, modificadores y descuentos

#### Artículos

**Acciones**

- Crear, consultar, editar, duplicar, archivar y restaurar artículos.
- Buscar por nombre, SKU, código de barras o categoría; ordenar y paginar resultados.
- Mantener nombre, descripción, imagen, categoría, SKU, códigos de barras, unidad, precio, costo, margen, disponibilidad por tienda y seguimiento de stock.
- Admitir artículos de precio fijo y precio variable, y diferenciar productos vendibles de ingredientes o insumos.
- Asignar códigos de barras y configurar prefijos/pesos para códigos variables cuando se use báscula.
- Asociar impuestos, modificadores, disponibilidad por canal/tienda y alertas de stock bajo.
- Imprimir etiquetas con nombre, precio, SKU y código de barras.
- Importar y exportar archivos con previsualización, validación, reporte de errores y opción de cancelar antes de aplicar cambios en lote.

**Validaciones**

- Rechazar SKU o código de barras duplicado dentro del ámbito definido por la organización.
- No aceptar precio, costo o cantidad negativos salvo que el tipo de operación lo permita expresamente.
- Mostrar el margen calculado y su fórmula; si costo o precio no existen, presentar “no calculable” en vez de un porcentaje engañoso.
- Advertir antes de archivar un producto usado en recetas, existencias o ventas; no eliminar en cascada el historial.

#### Categorías

- Crear, renombrar, ordenar, anidar opcionalmente y archivar categorías.
- Asignar varios artículos y filtrar catálogo e informes por categoría.
- Impedir que archivar una categoría elimine sus artículos; solicitar categoría de reemplazo o dejar los productos sin categoría.

#### Modificadores

- Crear grupos de opciones con nombre, opciones, precio adicional, límites mínimo/máximo y selección obligatoria u opcional.
- Asociar grupos a uno o más artículos.
- En el TPV, calcular el precio final por la combinación seleccionada y guardar la selección en la línea de venta.
- Evitar que se elimine una opción ya usada en ventas históricas; permitir desactivarla para ventas futuras.

#### Descuentos

- Crear descuentos porcentuales o de importe fijo, globales o por artículo/categoría; definir disponibilidad, vigencia, tiendas y permisos.
- Aplicar automáticamente según reglas o manualmente por un empleado autorizado.
- Mostrar importe original, descuento, precio final, motivo y usuario que lo aplicó.
- Validar que el descuento no deje una línea por debajo del mínimo configurado, salvo autorización de gerente.
- Revertir proporcionalmente el descuento al reembolsar artículos y conservar el descuento original en el recibo histórico.

### 7.3 TPV y ventas

El TPV debe funcionar como interfaz rápida de venta, vinculada a catálogo, empleados, clientes, inventario y configuración.

**Crear una venta**

1. Abrir o seleccionar turno de caja y empleado.
2. Elegir tienda, tipo de pedido y, opcionalmente, cliente.
3. Buscar o escanear productos; cambiar cantidad o precio variable si el rol lo permite.
4. Seleccionar modificadores y mostrar cualquier requisito pendiente.
5. Aplicar descuentos autorizados y calcular impuestos según reglas vigentes.
6. Mostrar subtotal, descuentos, impuestos, total y método(s) de pago antes de confirmar.
7. Registrar uno o varios pagos, calcular cambio para efectivo y validar que la suma cubra el total.
8. Confirmar la venta una sola vez, asignar número único, actualizar inventario, puntos y reportes, y emitir/mostrar el recibo.

**Controles de la venta**

- Una venta completada es inmutable en lo financiero. Las correcciones deben registrarse como anulación, devolución o ajuste con motivo, autorización y vínculo a la venta original.
- Usar claves de idempotencia para que reintentar un pago o sincronización no duplique ventas.
- Soportar pagos divididos, pago mixto, ventas sin cliente y métodos configurables.
- Guardar precios, costos, descuentos e impuestos como valores históricos en la línea de venta; cambiar el catálogo no debe alterar ventas anteriores.
- Mostrar advertencias claras para artículos sin precio, sin costo, sin disponibilidad o con stock insuficiente.
- Permitir continuar pedidos no cobrados como tickets abiertos, editarlos, asignarles nombre/mesa y cerrarlos o cancelarlos.
- Mantener sincronización segura si el TPV pierde conexión: cola local cifrada, identificadores únicos, reintentos y resolución visible de conflictos. No confirmar dos veces la misma transacción.

**Devoluciones y reembolsos**

- Buscar la venta original y seleccionar artículos/cantidades a devolver.
- Validar la cantidad devuelta contra lo vendido y lo devuelto previamente.
- Permitir reembolso total o parcial, motivo y método de reembolso, respetando los permisos.
- Registrar el impacto en ventas netas, caja, inventario, impuestos y puntos de lealtad.
- Reingresar stock solo cuando la condición del producto y la política lo permitan.

### 7.4 Recibos, caja y turnos

#### Recibos

- Configurar encabezado, pie, logo, idioma y campos opcionales por tienda y tipo de recibo.
- Emitir recibos impresos, por correo o digitales con número, fecha, tienda, artículos, modificadores, descuentos, impuestos, pagos y cambio.
- Permitir reenviar o reimprimir, marcando la acción en el historial sin crear una nueva venta.
- Respetar consentimiento y permisos al incluir datos personales o enviar por correo.

#### Caja y turnos

- Abrir turno con saldo inicial declarado y empleado responsable.
- Registrar ventas en efectivo, ingresos, retiros, pagos de caja, reembolsos y correcciones con motivo.
- Cerrar turno con efectivo esperado, efectivo contado, diferencia y comentario.
- Exigir autorización para reabrir o corregir un turno cerrado.
- Separar cobros electrónicos de efectivo y conciliar contra el total por método de pago.
- Registrar el historial de cada movimiento como libro de eventos; no sobrescribir el saldo anterior.

### 7.5 Inventario y abastecimiento

El sistema debe mantener un **libro de movimientos** como fuente de verdad. El stock actual por artículo y tienda se deriva de movimientos confirmados; una edición directa no debe borrar el origen del saldo.

#### Órdenes de compra y proveedores

- Crear proveedor con datos de contacto, moneda y condiciones; limitar datos personales a roles autorizados.
- Crear orden con tienda destino, proveedor, artículos, cantidades, costo esperado, impuestos, fecha y notas.
- Manejar estados como borrador, enviada, parcialmente recibida, recibida, cancelada y cerrada.
- Recibir total o parcialmente; generar movimientos de entrada únicamente al confirmar recepción.
- Comparar cantidad y costo recibidos con lo pedido; permitir registrar faltantes o diferencias con motivo.
- Evitar recibir dos veces la misma línea mediante idempotencia y estado de recepción.

#### Transferencias

- Crear transferencia entre tiendas con artículos y cantidades.
- Usar estados borrador, enviada/en tránsito, parcialmente recibida, recibida y cancelada.
- Reducir stock de origen al despachar y aumentar el destino al recibir; mostrar stock en tránsito para evitar doble contabilización.
- Registrar discrepancias, daños y responsable de cada paso.
- Impedir origen igual a destino y validar disponibilidad según la política de stock.

#### Ajustes y recuentos

- Crear ajuste positivo o negativo con tienda, artículo, cantidad, motivo, usuario y fecha.
- Exigir permisos y, para ajustes grandes, aprobación adicional configurable.
- Crear un recuento por tienda/categoría, congelar o versionar el saldo de referencia, capturar conteos físicos, revisar diferencias y aprobar la conciliación.
- Aplicar diferencia como movimiento auditable, sin reemplazar el historial.
- Permitir conteos parciales y guardar borradores para reanudarlos.
- Activar alertas ante stock negativo, cambios inusuales o diferencias por encima de umbral.

#### Producciones

- Definir recetas/listas de materiales con componentes, cantidades, unidades, rendimiento esperado y costo.
- Registrar lote producido, cantidad, fecha, tienda, responsable, desperdicio y lote/fecha de caducidad cuando aplique.
- Al confirmar, consumir componentes y crear existencias del producto terminado en una transacción atómica.
- Validar disponibilidad de ingredientes; permitir excepciones solo con permiso y motivo.
- Calcular costo del producto terminado desde costos vigentes y conservar el costo histórico del lote.

#### Valoración, historial y alertas

- Consultar existencia por artículo y tienda con stock disponible, reservado, en tránsito y comprometido.
- Mostrar costos, valor de inventario, precio de venta potencial, beneficio potencial y margen con fórmulas documentadas.
- Filtrar por fecha, tienda, categoría y proveedor; exportar con permisos.
- Ver el historial cronológico de ventas, compras, producción, transferencia, recuento y ajuste, con vínculo al documento origen.
- Configurar umbral mínimo por artículo/tienda, alertas por correo o dentro del sistema y frecuencia para evitar notificaciones duplicadas.
- Mostrar claramente stock negativo, artículos sin costo y artículos sin seguimiento, distinguiéndolos de cantidad cero.

### 7.6 Empleados, permisos y asistencia

#### Empleados y roles

- Invitar, activar, suspender y desactivar empleados; asignar tienda(s), rol, PIN o método seguro de autenticación.
- No reutilizar la contraseña del propietario para personal; soportar MFA para roles administrativos.
- Definir permisos granulares por módulo y acción: ver, crear, editar, aprobar, exportar, reembolsar, cerrar caja y administrar usuarios.
- Asignar roles predefinidos y crear roles propios; mostrar una vista previa de los permisos efectivos antes de guardar.
- Revocar sesiones inmediatamente al suspender una cuenta y guardar auditoría de cambios de rol.

#### Tarjetas de asistencia y horas

- Registrar entrada, salida, pausas y regreso con empleado, tienda, terminal, hora y zona horaria.
- Impedir dos entradas abiertas simultáneas; detectar salida sin entrada y turnos excesivamente largos.
- Permitir correcciones justificadas por un supervisor, guardando valor anterior, nuevo valor, motivo y aprobador.
- Calcular horas regulares, pausas y horas extra conforme a reglas configurables; no asumir legislación laboral sin configuración local.
- Filtrar por empleado, tienda y período; exportar reporte con acceso restringido.

### 7.7 Clientes y lealtad

#### Base de clientes

- Crear y editar perfiles con nombre, medios de contacto, notas y consentimiento; deduplicar por identificadores verificados.
- Buscar, filtrar, importar/exportar y fusionar duplicados con vista previa y registro de auditoría.
- Asociar una venta a un cliente en caja sin bloquear una venta anónima.
- Permitir al cliente solicitar corrección o eliminación de datos conforme a la política aplicable, preservando registros que deban conservarse legalmente.
- Minimizar la información solicitada y limitar exportaciones a usuarios autorizados.

#### Puntos de lealtad

- Configurar tasa de acumulación, tiendas, productos elegibles, redondeo, vencimiento y reglas de canje.
- Acreditar puntos solo al completar el pago; revertirlos proporcionalmente en una devolución.
- Mostrar saldo antes y después de la compra y permitir canje dentro de límites.
- Prevenir saldo negativo o doble acreditación durante sincronizaciones repetidas.
- Mantener un libro de movimientos de puntos con venta origen, fecha, motivo y saldo resultante.

### 7.8 Informes y analítica

Todos los informes deben usar filtros consistentes: rango de fechas, tienda, empleado, categoría, artículo y método de pago cuando aplique. Deben indicar moneda, zona horaria, hora de actualización, filtros activos y si los datos están completos o pendientes de sincronización.

**Informes mínimos**

- **Resumen de ventas:** ventas brutas, descuentos, reembolsos, ventas netas, impuestos, costo de ventas, beneficio y margen; comparación con período anterior.
- **Por artículo/categoría:** unidades, ventas, descuentos, devoluciones, costo, beneficio y margen.
- **Por empleado:** ventas netas, operaciones, reembolsos y descuentos atribuidos, sujeto a permisos.
- **Por método de pago:** importes cobrados, reembolsados y diferencias de conciliación.
- **Recibos:** búsqueda por número, fecha, cliente, empleado, importe y estado.
- **Por modificador:** cantidad y ventas atribuidas a opciones seleccionadas.
- **Descuentos:** uso por tipo, empleado, producto y motivo.
- **Impuestos:** base imponible e importe por tasa, jurisdicción, tienda y período.
- **Caja:** saldos inicial/final, ventas por efectivo, entradas, retiros, reembolsos y diferencias.
- **Personal:** horas por empleado, ausencias de marcaje y horas extra conforme a la regla configurada.
- **Inventario:** existencias, movimientos, rotación, faltantes, stock negativo y valoración.

**Definiciones financieras obligatorias**

- Fijar y documentar una fórmula única para ventas brutas, descuentos, reembolsos y ventas netas; el informe consultado refleja netas = brutas - descuentos - reembolsos.
- Definir si los impuestos se incluyen o no en cada subtotal y evitar sumarlos o restarlos dos veces.
- Definir costo de ventas desde costos históricos de las unidades vendidas, no desde el costo actual del catálogo.
- Definir beneficio bruto = ventas netas - costo de ventas y margen = beneficio bruto / ventas netas; mostrar N/D cuando ventas netas sean cero.
- Tratar reembolsos, anulaciones, pagos mixtos, propinas y redondeos explícitamente.
- Permitir desglosar cada agregado hasta las transacciones fuente; no presentar una cifra sin ruta de auditoría.

**Exportación y rendimiento**

- Exportar CSV/XLSX con filtros y zona horaria reflejados en el archivo.
- Aplicar las mismas reglas de permisos y alcance por tienda en exportaciones que en la interfaz.
- Procesar reportes grandes de manera asíncrona con estado, descarga autenticada y vencimiento de enlace.
- Mostrar valores y tendencias sin exponer datos de clientes o empleados a roles no autorizados.

### 7.9 Configuración, integraciones y soporte

- Centralizar funciones activables mediante banderas configurables por organización o tienda; mostrar dependencias y efecto antes de desactivar una función.
- Configurar métodos de pago, impuestos, recibos, impresoras, tipos de pedido, pantalla de cliente, alertas y preferencias por tienda.
- Mantener versión y fecha efectiva de las configuraciones para explicar con qué regla se procesó una venta histórica.
- Gestionar integraciones con OAuth o fichas de acceso de alcance limitado, fecha de expiración, rotación y revocación.
- Proporcionar webhooks para ventas, clientes e inventario con firma, reintentos, registro de entrega y protección contra repetición.
- Mostrar documentación contextual, estado del servicio y canales de soporte sin exponer información interna de otras organizaciones.

## 8. Modelo de datos inicial

Entidades recomendadas (los nombres son conceptuales; pueden ajustarse al diseño técnico):

| Entidad | Responsabilidad principal |
|---|---|
| Organización | Propietario lógico de tiendas, usuarios, datos y configuración. |
| Tienda | Ubicación operativa, moneda/zona horaria y preferencias locales. |
| Terminal TPV | Dispositivo autorizado, tienda asignada y estado de sincronización. |
| Empleado | Identidad, estado, tiendas y credenciales de acceso. |
| Rol y permiso | Política de acceso y asignaciones por usuario. |
| Artículo, categoría y modificador | Catálogo, precio/costo, opciones y clasificación. |
| Descuento e impuesto | Regla comercial o fiscal con vigencia y ámbito. |
| Cliente y consentimiento | Perfil, preferencias y autorizaciones de contacto. |
| Venta y línea de venta | Cabecera transaccional y detalle con instantáneas de precio/costo/impuesto. |
| Pago y reembolso | Cobros, métodos, estados y vínculo a operación original. |
| Recibo | Representación emitida de una venta; no debe ser la fuente financiera primaria. |
| Turno y movimiento de caja | Apertura, cierre y libro de efectivo. |
| Movimiento de inventario | Libro inmutable de entradas, salidas, reservas y correcciones. |
| Orden de compra y recepción | Abastecimiento y entrada confirmada de mercancía. |
| Transferencia | Despacho, tránsito y recepción entre tiendas. |
| Recuento y ajuste | Conteo físico y movimiento de conciliación aprobado. |
| Receta y lote de producción | Consumo de insumos y creación de producto terminado. |
| Proveedor | Datos de abastecimiento y relación con compras. |
| Tarjeta de asistencia | Marcajes y correcciones con trazabilidad. |
| Integración y credencial | Conector externo, alcance, estado y secreto cifrado. |
| Auditoría | Actor, acción, entidad, instante, motivo y cambios relevantes. |

**Invariantes de datos**

- Usar identificadores internos estables; no depender del nombre visible como clave.
- Guardar fechas en UTC y conservar la zona horaria de la tienda para presentación y cierres.
- Guardar moneda e importes en unidades menores enteras o decimal de precisión explícita; evitar coma flotante para dinero.
- Guardar instantáneas de nombres, precios, impuestos y costos en transacciones cerradas.
- Confirmar ventas, pagos e inventario dentro de transacciones consistentes; publicar eventos externos después del commit.
- No borrar en cascada ventas, pagos, movimientos ni auditoría.

## 9. Seguridad, confiabilidad y operación

- **Aislamiento multiempresa:** validar el ámbito de organización en API, trabajos en segundo plano, exportaciones y caché.
- **Autorización:** aplicar permisos en servidor, no solo en botones de interfaz; validar también alcance por tienda.
- **Credenciales:** cifrar contraseñas y secretos con mecanismos adecuados; no registrar claves, PIN, datos completos de tarjetas ni tokens en logs.
- **Pagos:** delegar datos de tarjeta a un proveedor de pago compatible; almacenar solo referencias/tokenización y metadatos necesarios.
- **Auditoría:** registrar cambios de configuración, ajustes, anulaciones, devoluciones, cambios de permisos y exportaciones.
- **Consistencia:** utilizar idempotencia en ventas/pagos, transacciones atómicas, reintentos con backoff y una bandeja de errores para operaciones que requieran intervención.
- **Respaldo y recuperación:** definir RPO/RTO, probar restauraciones y mantener retención compatible con obligaciones legales.
- **Monitoreo:** métricas de sincronización, errores de pago, retrasos de inventario, exportaciones y disponibilidad de terminales.
- **Privacidad:** minimizar datos personales, controlar retención, registrar consentimiento y limitar descargas.
- **Accesibilidad y operación:** interfaz móvil/tableta, teclado, lectores de pantalla, estados claros, confirmación para acciones irreversibles y soporte multidioma.

## 10. Criterios de aceptación sugeridos

1. Un empleado sin permiso de administración no puede cambiar precios, roles ni configuración, aunque invoque directamente la API.
2. Una venta completada aparece una sola vez en recibos, reportes, pagos e inventario, incluso si el TPV reintenta tras perder conexión.
3. Un reembolso parcial no puede superar la cantidad restante reembolsable y actualiza los totales e inventario según la política configurada.
4. Una recepción parcial de compra aumenta stock solo por la cantidad realmente recibida y deja el resto pendiente.
5. Una transferencia despachada no aparece disponible simultáneamente en origen y destino; el tránsito es visible hasta la recepción.
6. Un recuento aprobado produce movimientos trazables y conserva el saldo previo y la diferencia.
7. Los cálculos de ventas netas, impuestos, costos, beneficio y margen coinciden entre tabla, gráfico, exportación y detalle fuente.
8. Los informes respetan filtros de tienda, fechas, zona horaria y permisos, también al exportar.
9. Los cambios de precio, costo, impuesto o nombre no alteran ventas históricas.
10. Toda acción sensible identifica usuario, fecha, entidad y motivo; las acciones de alto riesgo admiten aprobación adicional.

## 11. Secuencia de implementación recomendada

1. **Fundación:** organizaciones, tiendas, autenticación, permisos, auditoría y configuración regional.
2. **Catálogo y TPV:** artículos, categorías, modificadores, descuentos, venta, pagos, recibos, turnos y devoluciones.
3. **Inventario básico:** libro de movimientos, proveedores, compras, recuentos, ajustes y alertas.
4. **Operación avanzada:** transferencias, producción/recetas, stock en tránsito y costos históricos.
5. **Personal y clientes:** asistencia, reportes laborales, CRM y lealtad con consentimiento.
6. **Analítica e integraciones:** informes conciliables, exportación segura, API/webhooks y controles de credenciales.
7. **Escala y resiliencia:** operación offline, sincronización multi-terminal, monitoreo, recuperación y pruebas de carga.

Antes de construir todo el alcance, conviene validar con usuarios los flujos prioritarios, requisitos fiscales locales, proveedor de pagos, dispositivos, modo offline, número de tiendas y reglas de producción. Esas decisiones afectan el modelo de datos y no deben suponerse.
