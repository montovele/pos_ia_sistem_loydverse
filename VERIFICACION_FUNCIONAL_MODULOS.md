# Etapa de verificación funcional del Back Office

## Propósito

Verificar exclusivamente las secciones y vistas del **Back Office** para determinar si cada módulo cumple su objetivo operativo, persiste y presenta sus datos correctamente, y respeta permisos y límites de integración. La etapa debe detectar brechas antes de iniciar correcciones o desarrollar funcionalidades nuevas.

Este documento define el alcance, los criterios de aceptación, el método y la evidencia requerida para el Back Office. **La verificación está en curso**; los resultados registrados hasta ahora son una línea base automatizada e inspección estática, no una aprobación funcional de los módulos.

## Alcance

El inventario bajo prueba se limita a las secciones y vistas definidas en `src/backoffice-catalog.ts`: Informes, Artículos, Administración de inventario, Empleados, Clientes, Integraciones, Configuración y Ayuda. El catálogo contiene 43 vistas.

No forman parte de esta etapa las vistas principales del POS, impresión, respaldos, métricas predictivas, asistente de IA ni otros módulos independientes del sidebar. Los datos originados por ventas, turnos, caja o inventario pueden usarse como **fuentes de referencia** para comprobar informes del Back Office, pero no se probarán aquí los flujos operativos de esos módulos.

La existencia de una vista, controles, datos de resumen o enlaces no demuestra por sí misma que el proceso de negocio del Back Office esté operativo. Cada capacidad se debe verificar de extremo a extremo y comparar con su objetivo. Si depende de SaaS, hardware, cuentas externas o servicios no instalados, se registra como integración pendiente o bloqueada; no se marca aprobada solo porque tenga una pantalla.

## Criterios de aceptación

Un módulo se considera **operativo** solo si se verifica todo lo que corresponda:

- Se puede abrir desde la navegación del Back Office y explica claramente su estado, alcance y restricciones.
- Sus flujos principales funcionan con datos válidos y rechazan datos inválidos con mensajes útiles.
- Las operaciones de escritura persisten; la información resultante se muestra correctamente después de actualizar o volver a entrar.
- Los datos pertenecen a la sucursal, periodo, empleado y moneda correspondientes; no se mezclan ámbitos.
- Los permisos de administrador, gerente y cajero se respetan tanto en la interfaz como en el servidor.
- Los errores, estados vacíos, cargas concurrentes y fallas de red se manejan visiblemente, sin simular éxito.
- Las acciones del Back Office tienen efectos coherentes y auditables en los datos del ámbito correspondiente.
- Las vistas relacionadas se actualizan de manera consistente, sin alterar registros históricos que deban permanecer inmutables.
- Cuando una función depende de un servicio o dispositivo externo, se verifica el camino real o se registra explícitamente como no verificado.

## Estados de verificación

Usar uno de estos estados por capacidad:

| Estado | Significado |
| --- | --- |
| Pendiente | Todavía no se ejecutó el caso. |
| Aprobado | Se cumplieron todos los resultados esperados con evidencia. |
| Fallido | El comportamiento observado contradice el resultado esperado. |
| Bloqueado | No se pudo probar por entorno, credenciales, permisos, datos o dispositivo; documentar el bloqueo. |
| No implementado | La capacidad objetivo no existe en el sistema actual; no es un bloqueo de prueba. |
| No aplica | No corresponde al despliegue actual; justificarlo. |

Una vista con una maqueta, resumen informativo o botón sin operación comprobada no puede recibir estado **Aprobado** para el flujo que aparenta ofrecer. Las vistas de consulta se aprueban contra datos fuente conocidos y resultados reconciliados; no se exige que modifiquen datos si su objetivo es solo informar.

## Inventario del Back Office y foco de verificación

El foco es el mínimo que debe cubrir la revisión. Para cada vista, añadir los flujos disponibles en el código y las reglas de negocio confirmadas por el usuario. No inferir funcionalidades que el sistema no promete.

| Sección | Vista | Foco de verificación |
| --- | --- | --- |
| Informes | Resumen de ventas | Totales por moneda, cobros diarios, reembolsos, descuentos, impuestos, productos destacados y límites del conjunto cargado. |
| Informes | Ventas por artículo | Cantidades e importes netos por artículo, descuentos/reembolsos, variantes si aplica y conciliación con tickets. |
| Informes | Ventas por categoría | Asignación de categoría, artículos sin categoría, importes netos y conciliación. |
| Informes | Ventas por empleado | Totales y atribución correctos; acceso restringido por rol. |
| Informes | Ventas por tipo de pago | Pagos divididos, método, moneda y conciliación con cobros y reembolsos. |
| Informes | Recibos | Filtros, detalle de tickets y coherencia de sus importes/estados. |
| Informes | Ventas por modificador | Cantidades, precio adicional, moneda y relación con líneas vendidas. |
| Informes | Descuentos | Descuentos aplicados, límites, moneda y relación con las ventas fuente. |
| Informes | Impuestos | Importes de impuestos y tratamiento de reembolsos; no recalcular historia por cambiar configuración. |
| Informes | Caja | Cobros y reembolsos en efectivo, movimientos manuales y conciliación con los turnos. |
| Artículos | Lista de artículos | Datos del catálogo, filtros y operaciones que ofrece la vista. |
| Artículos | Categorías | Creación/edición, validación de nombres y efectos en el catálogo/reportes. |
| Artículos | Modificadores | Grupos, opciones, precios adicionales, activación y efecto en nuevas ventas. |
| Artículos | Descuentos | Reglas, importes/porcentajes, asignación a sucursal, restricciones PIN y aplicación real en caja. |
| Inventario | Órdenes de compra | Creación, proveedor, artículos, costos, estados y recepción que actualiza existencias. |
| Inventario | Órdenes de transferencia | Origen/destino, despacho, recepción parcial/final, cancelación y movimientos de stock. |
| Inventario | Ajustes de stock | Permisos, cantidad, motivo, movimiento registrado y stock resultante. |
| Inventario | Recuentos de inventario | Fotografía inicial, captura completa, diferencias, finalización única, ajuste e historial. |
| Inventario | Producciones | Determinar si existe modelo/flujo operativo; verificar entradas y consumos o registrar como pendiente/no aplicable con evidencia. |
| Inventario | Proveedores | Alta/edición, validación, referencias desde compras y persistencia. |
| Inventario | Historial de inventario | Trazabilidad de entradas, ventas, ajustes y traspasos; filtros y coherencia de cantidades. |
| Inventario | Valoración de inventario | Fórmula, moneda y fuente de costos; distinguir estimación a precio de venta de costo contable. |
| Empleados | Lista de empleados | Altas, cambios, estado, roles, asignaciones y efecto en acceso. |
| Empleados | Derechos de acceso | Correspondencia de roles/permisos entre frontend y endpoints; probar acceso autorizado y denegado. |
| Empleados | Tarjetas de asistencia | Entrada/salida, entradas abiertas, historial, filtros y zona horaria. |
| Empleados | Total de horas trabajadas | Cálculo de minutos, intervalos y empleados; coherencia con marcajes y periodos. |
| Clientes | Base de clientes | Búsqueda, registro, puntos/historial y relación con ventas. |
| Integraciones | Apps | Identificar integración efectiva, configuración, autenticación, sincronización y errores; no atribuir operación a tarjetas descriptivas. |
| Integraciones | Fichas de acceso | Ciclo de vida y alcance de credenciales/tokens si existe; ocultar secretos y validar revocación. |
| Configuración | Funciones | Confirmar cuáles funciones tienen persistencia y efecto real; documentar las que sean informativas o externas. |
| Configuración | Facturación y suscripciones | Verificar proveedor y transacciones reales o marcar SaaS no implementado; no aceptar formularios sin efecto. |
| Configuración | Métodos de pago | Métodos habilitados para nuevas ventas, validación en servidor e historial intacto. |
| Configuración | Lealtad | Configuración, acumulación/canje, límites y consistencia de puntos del cliente. |
| Configuración | Impuestos | Validación de tasa, aplicación en servidor a ventas nuevas y conservación de históricos. |
| Configuración | Recibo | Ajustes persistentes y presencia de los campos al imprimir/exportar el ticket. |
| Configuración | Tickets abiertos | Determinar si el modelo permite guardar/reabrir pedidos; probar ciclo completo o declarar brecha. |
| Configuración | Impresoras de cocina | Comprobar enrutamiento real por artículos, configuración y errores; no confundir con impresión de recibos RawBT. |
| Configuración | Tipo de pedido | Confirmar que el tipo de pedido se almacena y afecta la operación/reportes o documentar ausencia del modelo. |
| Configuración | Tiendas | Alta/edición/archivo, usuarios asignados, acceso, sucursal Matriz por defecto y persistencia de selección. |
| Configuración | Dispositivos TPV | Registro, estado, asociación y operación real de dispositivos; verificar alcance del soporte. |
| Ayuda | Centro de asistencia | Enlace/contenido válido, disponibilidad y límites de soporte ofrecido. |
| Ayuda | Comunidad | URL HTTPS válida y destino correcto; ocultar si la configuración no existe. |
| Ayuda | Chat en vivo | Comprobar servicio real, conexión y tratamiento de fallas; declarar no disponible si solo es informativo. |

## Registro de ejecución

### Línea base y primera revisión de Informes — 2026-12-05

**Alcance ejecutado:** pruebas automatizadas existentes, comprobación de TypeScript, compilación web y revisión estática del flujo de datos de las vistas de Informes. No se inició sesión ni se modificaron datos; tampoco se ejecutaron pruebas manuales en navegador. Por lo tanto, ningún módulo queda aprobado de extremo a extremo.

| Comprobación | Resultado | Evidencia |
| --- | --- | --- |
| `npm test` | Aprobado: 50 pruebas, 0 fallidas. | Incluye pruebas unitarias de resumen, reportes y catálogo; no es una suite E2E del Back Office. |
| `npx tsc --noEmit` | Aprobado: sin errores de tipos. | Línea base local. |
| `npm run build` | Aprobado: Vite generó el build de producción. | Línea base local. |
| Catálogo y navegación | Aprobado por inspección estática: las 43 vistas están catalogadas y la navegación resuelve la página seleccionada. | `src/backoffice-catalog.ts`, `src/components/BackOfficeView.vue`; el test de catálogo pasó. |
| Informes | En revisión; sin aprobación E2E. | Revisados `src/backoffice-utils.ts`, `src/components/BackOfficeDataPanel.vue`, `server/backoffice-report-utils.ts` y sus pruebas. Los resultados se calculan localmente; el endpoint de resumen requiere sesión y filtra por sucursal. |

#### Brechas observadas en Informes

Estos hallazgos son resultados de inspección de código y pruebas unitarias, no de validación manual contra una instalación en uso. Deben conservarse como pendientes de la etapa; no se corrigieron durante este primer levantamiento.

| ID | Vista / capacidad | Hallazgo y evidencia | Prioridad / estado |
| --- | --- | --- | --- |
| BO-REP-01 | Impuestos | La implementación dedicada conserva el impuesto original en tickets parcialmente reembolsados y excluye tickets totalmente reembolsados. La captura de Loyverse no tenía ventas gravables, por lo que no permitió verificar la regla para devoluciones; la conciliación sigue pendiente. | P2 · Parcialmente resuelto en el informe local; regla fiscal y conciliación E2E pendientes. |
| BO-REP-02 | Resumen de ventas · gráfica | Las columnas usan `role="img"` y `aria-label`, pero no son enfocables. La nota indica que se puede enfocar una barra para conocer el importe; con teclado no se puede alcanzar. En la segunda revisión, las 14 barras tenían `tabIndex=-1`. | P2 · Confirmado en navegador; incumple la interacción anunciada. |
| BO-REP-03 | Resumen de ventas · artículos más vendidos | La consulta calcula `revenue` como cantidad neta por precio unitario, sin descontar descuento de línea ni descuento de venta; verificar si debe presentarse como venta neta por artículo y reconciliar con datos de muestra. | P2 · Pendiente de confirmar definición y probar cálculo. |
| BO-REP-04 | Informes detallados y recibos | Se reciben hasta 500 tickets locales por sucursal; filtros de fecha/colaborador y la vista de recibos operan sobre ese conjunto en cliente. El límite se comunica, pero no se verificó paginación ni comportamiento al superar 500. | P2 · Pendiente de prueba con más de 500 registros o confirmar límite aceptado. |
| BO-REP-05 | Exportación CSV | La generación del Blob, el nombre `reporte-sales-by-item.csv`, la cabecera, el BOM UTF-8 y la aplicación del filtro de búsqueda se comprobaron en Tienda Matris. El evento de descarga no fue observable con la automatización del navegador y no se probaron valores con comas o comillas. | Pendiente (validación parcial) · Confirmar descarga guardada y escape de caracteres especiales. |

**Cobertura automática localizada:** las pruebas cubren cálculos de artículos/categorías, empleados, monedas y cobros diarios; no sustituyen casos de navegador/API por rol. Para completar Informes hacen falta datos controlados con más de 500 tickets, reembolsos parciales/totales, ambas monedas, varios empleados y sucursales, además de verificación visual y descarga CSV.

### Mapeo inicial de vistas operativas, configuración e integraciones

**Alcance ejecutado:** lectura estática de las vistas, eventos emitidos y endpoints relacionados. No se enviaron mutaciones a la base de datos. El estado de estas vistas sigue siendo pendiente de prueba funcional real.

| ID | Vista / capacidad | Hallazgo y evidencia | Estado |
| --- | --- | --- | --- |
| BO-INV-01 | Historial de inventario · recepción desde orden de compra | La recepción de una orden ahora copia el nombre del proveedor asociado en el recibo de inventario. Los registros históricos no se modificaron; falta validar una nueva recepción aislada para comprobar el dato de extremo a extremo. | Corregido en fuente; E2E pendiente · P2. |
| BO-GAP-01 | Producciones | La vista declara que el modelo local no incluye recetas ni órdenes de producción, por lo que no crea consumos ni entradas de existencias. | No implementado. |
| BO-GAP-02 | Integraciones · Apps y Fichas de acceso | La vista declara que no conecta ni administra apps o credenciales externas. | No implementado. |
| BO-GAP-03 | Configuración · Facturación y suscripciones | No hay gestión de planes o cargos de servicio en el sistema local. | No implementado. |
| BO-GAP-04 | Configuración · Recibo | Se usa una plantilla fija; no existe editor de encabezado, pie o formato. | No implementado. |
| BO-GAP-05 | Configuración · Tickets abiertos | No se guardan ni reabren pedidos abiertos entre ventas. | No implementado. |
| BO-GAP-06 | Configuración · Impresoras de cocina | No existe configuración de destinos ni enrutamiento de impresión de cocina. | No implementado. |
| BO-GAP-07 | Configuración · Tipo de pedido | El modelo de venta no almacena tipo de servicio o pedido. | No implementado. |
| BO-GAP-08 | Configuración · Dispositivos TPV | No existe registro de dispositivos TPV vinculados. | No implementado. |
| BO-GAP-09 | Ayuda · Centro de asistencia y Chat en vivo | Ambas vistas son locales; no abren servicio externo ni inician chat. | No implementado. |
| BO-INFO-01 | Configuración · Funciones | Es una lista informativa de disponibilidad, no un panel para habilitar o configurar funciones. | Informativo; no probado como gestión de funciones. |

El enlace de Comunidad sí se habilita si hay una URL HTTPS aprobada; aún falta comprobar su navegación real. Las vistas de Categorías, Modificadores, Artículos, Descuentos, Compras, Traspasos, Personal, Clientes, Sucursales, Lealtad, Métodos de pago e Impuestos conectan sus acciones con formularios/endpoints existentes. La inspección encontró guardas `requireAdmin` en las mutaciones administrativas revisadas y ámbito de sucursal en endpoints de inventario y órdenes, pero esto **no prueba** persistencia E2E, autorización negativa ni todos los estados de error.

### Navegación autenticada de Back Office — 2026-12-05

**Entorno:** staging `https://pandemana.ssaxxon.com/`, cuya base aislada fue confirmada por el usuario. Sesión autenticada con rol Administrador; sucursal activa Rio. La comprobación se limitó a abrir cada vista desde el menú y leer su contenido; no se enviaron formularios, no se cambiaron filtros y no se ejecutaron acciones que escriban datos.

| Comprobación | Resultado | Evidencia |
| --- | --- | --- |
| Navegación y renderizado de vistas | Aprobado como smoke test: 43/43 vistas abrieron desde el menú y mostraron el título y el contenido de su vista. | Recorrido de las 43 opciones del menú de Back Office con sesión activa. |
| Informes con datos disponibles | Renderizado; sin datos de ventas en la sucursal consultada. | Resumen: 0 tickets, moneda MXN y 15 existencias bajas; las vistas de informes indican 0 tickets disponibles. |
| Datos de catálogo, inventario y equipo visibles | Renderizado con datos locales. | 16 artículos, 4 categorías, 1 grupo de modificadores, 2 movimientos de inventario, 3 empleados activos y 2 clientes. |
| Ayuda e integraciones | Renderizado; capacidades externas no conectadas. | Apps/conexiones externas no configuradas; centro de asistencia y chat indican que permanecen locales y no inician servicios externos. |
| Escrituras y flujos funcionales | No ejecutados. | Se evitó crear, editar, recibir, transferir, ajustar o eliminar registros; tampoco se probaron permisos con otros roles. |

Este recorrido **no aprueba funcionalmente** los módulos: valida únicamente acceso a las vistas y renderizado con el usuario y la sucursal disponibles. Los informes requieren datos de prueba con ventas para verificar cálculos, filtros y exportaciones; las operaciones requieren casos controlados para comprobar validación, permisos y persistencia. No se verificó la navegación de Comunidad hacia una URL externa.

#### Cobertura de navegación en Rio

Las 43 vistas cuentan con inspección estática y smoke test de navegación/renderizado en Rio. No se ejecutaron escrituras ni flujos funcionales en esa sucursal.

| Sección | Vistas | Inspección estática | Navegación/renderizado E2E | Flujos funcionales E2E |
| --- | ---: | --- | --- | --- |
| Informes | 10 | Hecha; hallazgos BO-REP-01 a BO-REP-05. | 10/10 | 0 |
| Artículos | 4 | Hecha; formularios y acciones existentes identificados. | 4/4 | 0 |
| Administración de inventario | 8 | Hecha; incluye las brechas BO-INV-01 y BO-GAP-01. | 8/8 | 0 |
| Empleados | 4 | Hecha; asistencia y controles de rol inspeccionados. | 4/4 | 0 |
| Clientes | 1 | Hecha; formulario y endpoints inspeccionados. | 1/1 | 0 |
| Integraciones | 2 | Hecha; capacidades no implementadas registradas en BO-GAP-02. | 2/2 | 0 |
| Configuración | 11 | Hecha; controles locales y pantallas informativas/no implementadas identificadas. | 11/11 | 0 |
| Ayuda | 3 | Hecha; enlace condicional y vistas locales identificados. | 3/3 | 0 |
| **Total** | **43** | **43/43 vistas inspeccionadas estáticamente.** | **43/43** | **0** |

### Verificación autenticada y operaciones controladas en Tienda Matris — 2026-12-05

**Entorno:** staging `https://pandemana.ssaxxon.com/`, cuya base aislada fue confirmada por el usuario. Sesión con rol Administrador y sucursal activa Tienda Matris. Se recorrieron las 43 vistas. Las escrituras se limitaron a una categoría temporal (eliminada tras la prueba) y una orden de compra de prueba (cancelada sin recibir inventario). No se probaron flujos del POS ni se modificaron ventas, reembolsos, existencias, asistencia, clientes existentes o configuración global.

| Comprobación | Resultado | Evidencia |
| --- | --- | --- |
| Navegación y lectura de vistas | Aprobado como smoke test: 43/43 vistas abrieron y mostraron datos de la sucursal activa. | Menú completo de Back Office con sesión autenticada. |
| Informes y recibos | Datos leídos: 18 tickets cargados, 15 completados y 3 reembolsados; moneda MXN. | Resumen: bruto $180.75, reembolsos netos $23.00, descuentos $0.00, ventas netas $157.75, impuestos $12.62, cobro neto $170.37. Existencias bajas: 4. |
| Reconciliación de informes | Artículos y categorías suman $157.75; métodos de pago suman $170.37. | Tarjeta $90.99 + efectivo $79.38 = cobro neto $170.37. El filtro del 26/11/2026 redujo los tickets a 4; al limpiar fechas volvió a 18. |
| Inventario y órdenes | Lectura de 16 artículos, 50 movimientos, 1 orden de compra preexistente y 1 traspaso preexistente. | Antes de la prueba: Americano con 35 unidades; no se modificaron movimientos. |
| Personal, clientes y configuración | Lectura correcta de 3 empleados activos, 0 marcajes, 2 clientes, 120 puntos, lealtad activa, 3 métodos de pago activos e impuesto de 8%. | No se modificaron cuentas, clientes ni parámetros globales. |
| Categoría temporal | Alta, renombrado, lectura y eliminación completados. | `QA-BO-TM-20261205-1135` se renombró y se eliminó; al reabrir el gestor no existía y el catálogo volvió a 4 categorías. |
| Orden de compra de prueba | Creada, leída y cancelada sin envío ni recepción. | Referencia `QA-BO-TM-20261205-1135`, orden n.º 3, 1 unidad a $2.50; permanece como cancelada en historial. Americano continuó en 35 unidades y los movimientos en 50. |
| Integraciones y vistas informativas | Renderizado correcto, sin conexión externa configurada. | Comunidad no tiene destino HTTPS; asistencia y chat permanecen locales. Producciones y otras brechas conocidas siguen sin implementar. |

La orden de compra cancelada permanece en el staging como evidencia auditable; no hay una acción de borrado para órdenes. No se recibió ni envió mercancía. La automatización registró un `ERR_ABORTED` transitorio al resolver la confirmación nativa de eliminación de la categoría, pero la lectura posterior al reabrir el gestor confirmó que la categoría ya no existía y el total volvió a cuatro.

#### Hallazgos observados durante la prueba de Tienda Matris

| ID | Vista / capacidad | Observación y evidencia | Prioridad / estado |
| --- | --- | --- | --- |
| BO-REP-06 | Ventas por empleado | El total mostrado es $170.37, igual al cobro neto con impuestos; ventas por artículo y categoría suman $157.75, que excluye impuestos. El helper usa `sale.total - refundedAmount`, mientras esos informes suman importes netos de líneas. El rótulo “Ventas netas por empleado” no aclara que incluya impuestos. | P2 · Diferencia confirmada; definir si se cambia el cálculo o se aclara la etiqueta. |
| BO-A11Y-01 | Back Office · cierre de diálogos | Al cerrar los diálogos de categorías y orden de compra, el navegador avisó que el foco permanecía dentro de un contenedor `aria-hidden`. Verificar y corregir la devolución del foco del modal. | P2 · Observado en navegador; requiere reproducir con teclado. |

#### Cobertura acumulada por sucursal y sección

La cobertura de navegación/renderizado es 43/43 en cada sucursal. Se ejecutaron cuatro casos funcionales parciales; no se aprueba ninguna sección completa. Quedan pendientes la descarga CSV observable y sus casos de escape, permisos por rol, recepción de órdenes, ajustes/recuentos, flujos de personal/clientes, validaciones y más casos con datos.

| Sección | Vistas | Rio | Tienda Matris | Casos funcionales ejecutados |
| --- | ---: | ---: | ---: | --- |
| Informes | 10 | 10/10 | 10/10 | Filtro de fecha y reconciliación; CSV parcial (contenido/BOM/filtro), descarga y escape pendientes. |
| Artículos | 4 | 4/4 | 4/4 | 1 CRUD de categoría temporal; limpieza confirmada. |
| Administración de inventario | 8 | 8/8 | 8/8 | 1 orden de compra creada/leída/cancelada; sin cambio de stock. |
| Empleados | 4 | 4/4 | 4/4 | 0; solo lectura. |
| Clientes | 1 | 1/1 | 1/1 | 0; solo lectura. |
| Integraciones | 2 | 2/2 | 2/2 | 0; lectura y estado sin conexión. |
| Configuración | 11 | 11/11 | 11/11 | 0; solo lectura, sin cambiar ajustes globales. |
| Ayuda | 3 | 3/3 | 3/3 | 0; solo lectura, sin conexión externa. |
| **Total** | **43** | **43/43** | **43/43** | **4 casos parciales; 0 secciones aprobadas completas.** |

### Segunda revisión y análisis — Tienda Matris — 2026-12-05

**Alcance:** segunda lectura del estado actual, revalidación de los registros temporales y contraste de los hallazgos con los reportes visibles y sus funciones de cálculo. No se hicieron escrituras, no se cambió de sucursal y no se probaron flujos del POS.

| Revisión | Resultado | Análisis |
| --- | --- | --- |
| Estado tras las pruebas anteriores | Sin variación inesperada. | Sigue activa Tienda Matris: 18 tickets, 4 categorías; la categoría QA ya no aparece; la orden QA n.º 3 permanece cancelada; Americano continúa con 35 unidades y el historial con 50 movimientos. |
| Conciliación del resumen | Los importes del resumen cierran aritméticamente. | $180.75 bruto − $23.00 de reembolsos netos = $157.75 de ventas netas; + $12.62 de impuestos = $170.37 de cobro neto. Artículos y categorías suman $157.75; efectivo y tarjeta suman $170.37. |
| Reembolsos de la muestra | 15 tickets completados y 3 completamente reembolsados; no se observaron reembolsos parciales. | La muestra confirma el tratamiento de reembolsos totales, pero no permite validar prorrateo en ventas parcialmente reembolsadas (BO-REP-01). |
| Ventas por empleado | Discrepancia semántica confirmada. | La suma por empleado es $170.37 e incluye impuestos, mientras los reportes por artículo/categoría suman $157.75 sin impuestos. El cálculo usa el total del ticket menos reembolsos; el título no indica esa diferencia (BO-REP-06). |
| Accesibilidad de la gráfica | Defecto confirmado en el árbol accesible. | Las 14 barras tienen `role="img"` pero `tabIndex=-1`; ninguna puede recibir foco mediante teclado, aunque el texto de ayuda indica que sí (BO-REP-02). |
| Límite de tickets y exportación | Límite no concluyente; CSV parcialmente comprobado. | Hay 18 tickets, muy por debajo del límite local de 500 (BO-REP-04). La prueba posterior inspeccionó el contenido del Blob CSV, el BOM y el filtro; no confirmó el evento de descarga del navegador ni casos de escape (BO-REP-05). |
| Recepción de compra | Sigue pendiente. | La orden de prueba se canceló sin recibir mercancía; por tanto, no se validó el historial de recepción ni el campo proveedor señalado en BO-INV-01. |

**Conclusión de segunda revisión:** no se detectó una variación no prevista en stock ni en los registros de prueba. Los totales de Matris son consistentes entre resumen, artículos, categorías y pagos, con la excepción de la definición/etiqueta de ventas por empleado. BO-REP-02 y BO-REP-06 quedan respaldados por evidencia de navegador y código; BO-REP-01, BO-REP-03, BO-REP-04, BO-REP-05 y BO-INV-01 no pueden cerrarse con los datos y operaciones actuales. La cobertura funcional sigue parcial y ninguna sección está aprobada de extremo a extremo.

### Implementación y nueva validación de ventas por empleado — 2026-12-07

Se contrastó Loyverse con el informe local. Loyverse muestra ventas brutas, reembolsos, descuentos, ventas netas, recibos y venta promedio, además de propinas y clientes registrados; dispone de filtros de fecha/horario, tienda y colaborador, exportación y paginación. No presenta gráfica ni selector de columnas.

El informe local se cambió de una agregación de hasta 500 tickets a `/api/reports/sales-by-employee`, con validación de permisos de administrador y acceso por sucursal, búsqueda, orden, filtros y paginación de servidor, navegación de periodo y exportación completa. Ventas netas ahora se calculan sin impuestos: subtotal menos descuentos y reembolsos netos. Propinas y altas de clientes se muestran como “No registrado” porque no existe seguimiento de esos datos atribuido al empleado. Las pruebas automatizadas verifican reembolsos, descuentos, recibos, promedio, sucursal, filtro de empleado y paginación.

La vista autenticada cargó el informe sin error para el rango 8 nov.–7 dic. de 2026. Con Bodega y Tienda Matris seleccionadas aparecieron dos filas, con 16 y 3 recibos respectivamente; Bodega por sí sola no tiene ventas en ese rango. La comparación numérica con Loyverse requiere igualar tiendas y origen de datos.

Esta implementación resuelve BO-REP-06 para el informe: “Ventas netas” excluye impuestos y la definición queda indicada en la vista. La discrepancia documentada anteriormente se conserva como evidencia histórica de la revisión del 5 de diciembre.

### Prueba inicial de exportación CSV — 2026-12-05

**Entorno y alcance:** sesión autenticada de administrador en Tienda Matris, vista Ventas por artículo. Caso de solo lectura; no se modificaron datos.

| Comprobación | Resultado | Evidencia |
| --- | --- | --- |
| Generación y estructura del CSV | Evidencia parcial; pendiente de completar. | Se capturó el Blob generado al pulsar Exportar CSV. Nombre: `reporte-sales-by-item.csv`; cabecera `Concepto,Moneda,Cantidad,Tickets,Importe`; 13 líneas de datos visibles en la tabla. |
| Codificación y valores | Evidencia parcial; pendiente de completar. | Se confirmó BOM UTF-8 (`EF BB BF`) y valores entrecomillados. La fila Americano coincide con la vista: 5 unidades, 5 tickets y $16.25 MXN. |
| Aplicación de búsqueda | Aprobado para este caso. | Al filtrar “Americano”, la exportación contenía solo la cabecera y la fila correspondiente, sin las demás líneas. |
| Descarga en el navegador | Bloqueado para confirmar por automatización. | La automatización ejecutó el clic de exportación, pero no recibió el evento `download` tras esperar 5 segundos. No se puede afirmar que el archivo se haya guardado en el dispositivo; el entorno de navegador puede no exponer ese evento. |
| Escape de datos especiales | Pendiente. | La muestra no incluye nombres con comas o comillas. El código entrecomilla los campos y duplica comillas, pero falta comprobarlo con datos controlados. |

**Estado de BO-REP-05:** Pendiente (validación parcial); no cerrar hasta verificar una descarga de archivo observable y una fila de prueba con caracteres especiales. No se insertaron datos especiales para esta prueba.

### Barrido adicional de lectura y controles — Tienda Matris — 2026-12-05

**Entorno:** sesión autenticada de administrador en Tienda Matris. Barrido posterior a la comprobación CSV: se abrió cada una de las 43 vistas, sin pulsar acciones de escritura ni modificar datos.

| Comprobación | Resultado | Evidencia |
| --- | --- | --- |
| Barrido completo | Aprobado como smoke test. | 43/43 botones de navegación abrieron una vista y un encabezado `h2` correspondiente. Ninguna vista mostró alertas `role="alert"` durante la apertura. |
| Resumen de ventas | Conciliado. | Bruto $180.75, reembolsos $23.00, neto $157.75, impuesto $12.62 y cobro neto $170.37. Existencias bajas: 4. |
| Gráfica de cobros diarios | Fallo de accesibilidad confirmado. | Las 14 barras mantienen `role="img"`; el atributo DOM `tabindex` es `null` y no se observó una vía de teclado para enfocar las barras (BO-REP-02). |
| Venta por artículo | Filtros de búsqueda y fecha operativos. | Filtrar por “Americano” mostró el artículo. La fecha inicial 26/11/2026 mostró 8 tickets en el rango, consistente con una prueba parcial de filtro; al limpiar el filtro se conserva el conjunto completo observado. |
| Categorías | Lectura reconciliada. | 4 categorías y 16 artículos; Coffee, Cold Drinks, Desserts y Food tienen 4 artículos cada una. |
| Órdenes de compra | Estado persistente leído. | 2 órdenes: QA-BO-TM-20261205-1135 permanece cancelada y la orden n.º 2 permanece enviada. No se pulsan Enviar, Recibir ni Cancelar durante el barrido. |
| Órdenes de transferencia | Lectura reconciliada. | 1 traspaso recibido: Matris → Rio, 3 × Avocado Toast, 3 recibidas. |
| Historial de inventario | Lectura detallada disponible. | 50 movimientos cargados; el movimiento más reciente visible corresponde a una salida de 3 Avocado Toast por el traspaso n.º 2. |
| Personal y clientes | Lecturas consistentes. | 3 empleados activos, 0 marcajes y 3 sucursales asignadas en conjunto; 2 clientes y 120 puntos. |
| Métodos de pago | Configuración cargada. | Efectivo, Tarjeta y Otro aparecen activos. Los importes históricos no se modificaron. |
| Impuestos globales | Configuración cargada, sin escritura. | Tasa vigente 8%; campo editable disponible para administradores; 15 tickets históricos suman $12.62 MXN. |
| Sucursales | Lectura consistente. | Rio (paseo de los heroes, #4) y Tienda Matris (Zona gastronomica zona centro, #1). Matris permanece activa. |
| Recuentos de inventario | Estado abierto observado. | Existe un recuento #1 abierto con 16 líneas, iniciado 5/12/2026 a las 11:48:30. No se modificaron conteos ni se finalizó. |
| Comunidad y servicios externos | Sin destino externo. | Comunidad no muestra enlace porque `VITE_COMMUNITY_URL` no está configurada; Centro de asistencia y Chat en vivo siguen locales. |

Este barrido confirma que el menú, los resúmenes y los estados persistentes están disponibles en cada vista. No se considera aprobado ningún flujo de escritura que no haya sido ejecutado y verificado en operación.

### Reducción de redundancias del sidebar — 2026-12-05

Se comparó la navegación principal de `src/App.vue` con las 43 vistas del Back Office. Se retiraron del sidebar los accesos directos a **Compras y traspasos**, **Sucursales**, **Clientes** y **Personal**: sus operaciones correspondientes están disponibles en Administración de inventario, Configuración, Clientes y Empleados del Back Office, respectivamente. Se renombró el grupo **Catálogo y equipo** a **Catálogo**, ya que ya no contiene enlaces a personal ni sucursales.

Se conservaron accesos principales que tienen acciones no sustituidas por el Back Office: **Tickets** permite imprimir y reembolsar; **Artículos** ofrece gestión de variantes y eliminación; **Reportes** conserva la generación de respaldo diario y exportación JSON; **Importar inventario**, **Turnos**, **Métricas predictivas**, **Asistente de IA**, **Respaldos**, **Configuración** e **Impresión móvil** siguen siendo módulos distintos. Los componentes originales y sus funciones se mantienen en el código; este cambio solo elimina enlaces duplicados del sidebar. Los módulos de administración retirados siguen accesibles desde Back Office.

## Análisis detallado por vista y funcionalidad

Este análisis contrasta el objetivo de cada vista con los controles, cálculos, permisos y límites observados en el código. Las 43 vistas se abrieron en Rio y Tienda Matris, pero abrir una vista no prueba sus operaciones. Salvo los casos citados expresamente, las mutaciones y resultados de esta matriz permanecen **Pendientes** de validación E2E. “No implementado” identifica una brecha explícita del producto local, no un fallo de la navegación.

### Informes

| Vista | Funcionalidad y límites observados | Estado y evidencia |
| --- | --- | --- |
| Resumen de ventas | Presenta ventas brutas, reembolsos, descuentos, venta neta, impuestos, cobro neto, existencias bajas, artículos destacados y gráfica diaria de 14 días. Usa los últimos 500 tickets de la sucursal; la gráfica incluye impuestos. Los artículos destacados no restan descuentos (BO-REP-03) y las barras no son enfocables por teclado (BO-REP-02). | Navegación aprobada como smoke test. Lecturas y conciliación de Matris confirmadas; cálculo de productos y accesibilidad siguen abiertos. |
| Ventas por artículo | Agrupa cantidades e importes netos por nombre, resta unidades reembolsadas y asigna descuentos de línea y de venta proporcionalmente. Incluye fechas, búsqueda, filtro de colaborador y exportación CSV; trabaja sobre un máximo de 500 tickets y no prorratea todos los importes de pagos/impuestos en reembolsos parciales. | Importes reconciliados; CSV parcial (Blob, BOM, nombre y búsqueda); evento de descarga, escape especial y reembolso parcial pendientes (BO-REP-04/05). |
| Ventas por categoría | Calcula importes netos como el informe por artículo y agrupa por categoría actual del producto. No conserva la categoría histórica en cada línea; cambiar la categoría del catálogo puede reclasificar ventas antiguas. Admite filtros y CSV sobre el mismo límite de 500 tickets. | Importes reconciliados en Matris; cambio de categoría histórica y validación de CSV en esta vista pendientes. |
| Ventas por empleado | Atribuye el ticket al usuario que lo registró e incluye tickets sin usuario; solo administradores ven el informe. Permite búsqueda y filtro de fechas, no el filtro desplegable de colaborador. El total resta reembolsos, pero conserva impuesto, por eso Matris muestra $170.37 frente a $157.75 en artículos/categorías (BO-REP-06). | Discrepancia de etiqueta/cálculo confirmada en Matris; definición de “ventas netas” pendiente. |
| Ventas por tipo de pago | Loyverse presenta conteos e importes de pagos/reembolsos por método y total, con filtros de período, horario, tienda y colaborador y exportación; no tiene gráfica, selector de columnas ni paginación. La versión local agrega datos en servidor sin el límite de 500 tickets, separa monedas, incluye navegación de periodo, búsqueda, horario personalizado, filtros, totales por moneda y CSV. El flujo de devolución permite asignar el importe a uno o varios métodos (incluido un método distinto al del cobro) y persiste el desglose validado con el reembolso; el periodo usa la fecha del ticket para pagos y la fecha del evento para reembolsos. Los registros históricos sin asignación explícita conservan la estimación proporcional según los pagos originales. | Pruebas de agregación, pagos divididos, reembolsos parciales y exactos, métodos diferentes, monedas, filtros y conciliación aprobadas en `sales-summary-utils.test.ts`. Suite completa actual: 132 pruebas; `tsc --noEmit` y build correctos. Los datos históricos sin desglose se identifican en la vista como estimados; prueba E2E autenticada pendiente. |
| Recibos | Loyverse muestra eventos de venta y reembolso en una tabla con folio, fecha, tienda, empleado, cliente, tipo e importe; filtra ventas/reembolsos, rango, horario, tienda y colaborador, permite buscar, exportar CSV, paginar y abrir detalle. La API local `/api/reports/receipts` consulta todos los eventos sin límite de 500, aplica filtros con permisos de sucursal, pagina en servidor y ofrece pestañas con conteos, detalle de venta/reembolso y CSV filtrado (máximo 10.000 eventos por exportación). Los reembolsos se listan con fecha, colaborador, líneas y método de devolución; la búsqueda se restringe a las líneas realmente devueltas e incluye variantes/modificadores. Como el esquema no conserva un folio propio para devoluciones, se muestra una referencia `DEV-<id>` además del folio de la venta original. La identidad del empleado solo se expone a administradores. | 4 pruebas verifican separación y detalle de ventas/reembolsos, filtros por evento/tienda/empleado/horario/tipo, búsqueda precisa, privacidad de identidad y paginación. Suite completa actual: 132 pruebas; `tsc --noEmit` y build correctos. Falta prueba E2E autenticada y despliegue. En la captura comparativa, la versión pública mostraba cero datos en ambas vistas; Pandemana filtraba Bodega y Loyverse todas las tiendas, así que no hay conciliación numérica. |
| Ventas por modificador | Loyverse muestra por defecto modificador, cantidad vendida y ventas brutas; un selector permite activar cantidad reembolsada, reembolsos y ventas netas. Tiene filtros de periodo, horario, tienda y colaborador, selector de columnas y exportación; la vista observada no tenía filas ni paginación visible. La implementación local agrega en servidor todas las ventas completas/parciales/reembolsadas, separa monedas y ofrece los filtros, búsqueda, orden, columnas, navegación de periodo, paginación y CSV. Los importes de devolución usan las cantidades reembolsadas de las líneas; sin modificadores reales en el periodo, no hay conciliación numérica. | 2 pruebas cubren importes brutos/netos, reembolsos parciales/totales, selección de sucursal y colaborador, búsqueda y paginación en `sales-summary-utils.test.ts`. Suite actual: 132 pruebas; `tsc --noEmit` y build aprobados. Segundo ciclo visual: la vista pública aún muestra la tabla antigua y solo Bodega; el alcance no coincide con Loyverse. No se encontró una brecha adicional en la fuente local. Despliegue pendiente. |
| Descuentos (informe) | Loyverse muestra nombre, aplicaciones e importe, con filtros de periodo, horario, tienda y colaborador, exportación y paginación. En dos lecturas (8 dic. 2026) conserva el total de 163 / $10,075.00; las cinco filas nombradas suman 39 / $2,896.05, sin poder atribuir el resto. La API local `/api/reports/discounts` agrega en servidor descuentos configurados por nombre, importes de ticket sin nombre y descuentos de línea sin nombre, con moneda, filtros, búsqueda, orden, total, navegación de periodo, paginación y CSV. Incluye el importe original de tickets reembolsados; no prorratea descuentos con reembolsos. La identidad histórica de descuentos manuales/de línea no se conserva y el descuento de ticket sin nombre puede incluir canjes de puntos. | 2 pruebas verifican categorías, filtros, búsqueda, paginación, monedas y tickets reembolsados en `sales-summary-utils.test.ts`. Suite completa: 134 pruebas; `tsc --noEmit` y build aprobados (build conserva la advertencia de chunk >500 kB). Segunda lectura pública: Pandemana sigue en la vista antigua, Bodega solamente y cero tickets. Sin conciliación ni E2E autenticada; desplegar y validar con datos reales queda pendiente. |
| Impuestos (informe) | El endpoint `/api/reports/taxes` agrega por moneda base gravable, ventas no gravables, netas, impuestos y bases históricas sin tasa. Incluye tasa, búsqueda, orden, filtros de fecha/horario/sucursal/colaborador, paginación con entrada directa y CSV. Las ventas nuevas guardan la tasa y base imponible usadas; cambiar Configuración no altera históricos. Excluye tickets totalmente reembolsados; para reembolsos parciales conserva la base, venta neta e impuesto originales sin prorrateo; la captura Loyverse no permitió comprobar esa regla. | 2 pruebas verifican tasas, importes, registros históricos sin tasa, filtros, búsqueda y paginación. Suite: 136 pruebas aprobadas; `tsc --noEmit` y build aprobados. Prueba E2E autenticada, despliegue y conciliación fiscal/reembolsos pendientes. |
| Caja | Loyverse presenta cierres de turno con apertura/cierre, efectivo teórico, efectivo contado y diferencia; el detalle incluye fondo inicial, cobros/reembolsos, movimientos y ventas por método. La captura local pública aún mostraba el resumen genérico de pagos en efectivo, sin cierres ni datos. | Se implementó localmente el informe de turnos, conciliación, detalle y CSV; falta E2E autenticada y despliegue. La captura pública no coincide con el código local actualizado. |

#### Implementación local del informe de Caja

En Loyverse se observó un rango del 9 nov. al 8 dic. de 2026 con todas las tiendas, tabla paginada de cierres (10 filas por página, 4 páginas) y exportación. Un turno cerrado del 2 dic. mostraba $2,540 en cobros de efectivo, $50 en depósitos, $670 en salidas, $1,920 de efectivo esperado, $1,870 contado y un descuadre de -$50; el detalle también presentaba ventas brutas, descuentos, ventas netas y pagos por método. La vista pública local, en cambio, aún mostraba “Pagos en efectivo registrados”, 0 tickets, CSV deshabilitado, rango 8 nov.–7 dic. y solo Bodega; no permite conciliación numérica por el vacío de datos y la diferencia de alcance.

La implementación local añade `/api/reports/cash-drawer` con filtros de fecha de apertura, sucursal, colaborador y búsqueda; paginación en servidor, detalle del turno y exportación CSV hasta 10,000 turnos. El efectivo esperado se calcula como fondo inicial + cobros en efectivo − reembolsos en efectivo + entradas − salidas; el descuadre es el efectivo contado menos el esperado. El detalle presenta pagos, reembolsos y movimientos. Los reembolsos nuevos se asocian al turno activo. Como el modelo histórico no identifica el cajón físico de reembolsos anteriores, los registros sin `shift_id` se atribuyen al turno de la venta original; cuando no existe desglose de método, el reembolso en efectivo se estima proporcionalmente a los pagos originales. El sistema tampoco conserva terminal/POS, por lo que no se muestra esa columna. La identidad del colaborador queda restringida a administradores; sucursales y detalle respetan los permisos de acceso. La suite completa aprobó 138 pruebas, `npx tsc --noEmit` y `npm run build`; el build conserva el aviso de chunk superior a 500 kB. No se modificaron datos reales ni se desplegó la aplicación. E2E autenticada y validación de datos reales quedan pendientes.

#### Segunda revisión comparativa de Caja — 2026-12-08

En una segunda lectura de Loyverse, el rango fue 9 nov.–8 dic. de 2026, todas las tiendas, 10 filas por página y 4 páginas. La tabla separa apertura, cierre, efectivo teórico, efectivo contado y descuadre; turnos sin diferencia muestran “—”. Se observaron, entre otros, el turno del 7 dic. ($970.00 teórico/contado, sin descuadre), el del 2 dic. ($1,920.00/$1,870.00, -$50.00) y el del 29 nov. ($4,974.00/$4,870.00, -$104.00). El detalle del 2 dic. confirmó $2,540.00 en efectivo, $50.00 de depósito, $670.00 de salidas, $2,880.00 de ventas brutas, $40.00 de descuentos y $2,840.00 netas, con efectivo y tarjeta desglosados.

La aplicación pública de Pandemana sigue mostrando el resumen genérico “Pagos en efectivo registrados”, sin filas, con CSV deshabilitado, rango 8 nov.–7 dic. y solo Bodega; esta captura no contiene la interfaz local de turnos recién implementada y no es conciliable con Loyverse. Esta revisión detectó además que pagos repetidos del mismo método dentro de una venta podían subcontarse en el cálculo de efectivo. Se corrigió la agregación y la prueba ahora incluye dos líneas de pago en efectivo para un mismo ticket. La tabla local separa apertura y cierre y representa como “—” los descuadres de cero, en línea con Loyverse. Suite: 138 pruebas aprobadas; `npx tsc --noEmit` y build aprobados (persiste la advertencia del chunk >500 kB). No se desplegó ni se realizaron cambios en datos reales.

#### Implementación local del informe de Impuestos — 2026-12-08

La comparación de Loyverse para el 9 nov.–8 dic. de 2026 mostró $0.00 gravable, sin filas de tasas y $164,528.96 no gravables/netos. Del 1 ene. al 8 dic. mostró $618,489.26 no gravables y siguió sin tasas; se restauraron los últimos 30 días. Pandemana pública aún presentaba el informe genérico antiguo, cero tickets y solo Bodega, por lo que no hay conciliación de datos ni de alcance.

La implementación registra `taxable_amount` y `tax_rate` al crear ventas y agrega un informe dedicado. Los registros antiguos con impuesto, pero sin tasa histórica, se identifican como no clasificados; no se les atribuye la tasa actual. El sistema conserva una sola tasa global y no implementa reglas tributarias múltiples ni jurisdicciones. Los reembolsos parciales mantienen la base, venta neta e impuesto del ticket original, mientras los totalmente reembolsados se excluyen; esto debe compararse con una operación real antes de considerarlo paridad con Loyverse. No se modificó configuración fiscal ni se desplegó la aplicación.

Validación local: `npm test` (136 aprobadas), `npx tsc --noEmit` y `npm run build` aprobados. El build mantiene la advertencia existente de chunk JavaScript superior a 500 kB. Durante la suite se encontró y corrigió un error de parámetros en la consulta del ranking de artículos; no queda ninguna prueba fallida. No se ejecutó una prueba E2E autenticada contra datos de venta.

#### Segundo análisis comparativo de Impuestos — 2026-12-08

Loyverse conserva el rango 9 nov.–8 dic., todas las tiendas y colaboradores, $0.00 gravable, $164,528.96 no gravables/netos, tabla vacía y exportación deshabilitada. Pandemana pública todavía muestra la vista antigua de impuestos registrados, 0 tickets, tabla genérica y CSV deshabilitado; su rango visible es 8 nov.–7 dic. y solo está seleccionada Bodega. Además del desfase del rango, el alcance de sucursales es distinto, así que estas cifras no son conciliables. La pantalla pública sigue conectada únicamente a la API local y no representa el código local actualizado. Sin escrituras ni cambios de filtros realizados durante la revisión.

Conclusión: no aparece una nueva brecha que requiera otro cambio en la fuente; el pendiente de publicación sigue bloqueando la validación del informe dedicado en staging. Después del despliegue, repetir con mismo rango y sucursales y datos disponibles. La comparación de tasas múltiples y reembolsos parciales permanece abierta: Loyverse no presenta filas gravables para contrastar esos casos, mientras el sistema local usa una sola tasa global y conserva los importes originales en devoluciones parciales.

### Artículos

| Vista | Funcionalidad y límites observados | Estado y evidencia |
| --- | --- | --- |
| Lista de artículos | Loyverse muestra nombre, categoría, precio, costo, margen y stock; permite buscar, ordenar, filtrar por tienda/categoría/alerta, paginar y acceder a alta, importación, exportación e impresión de etiquetas. La vista local conserva alta/edición y administración de categorías/modificadores; incorpora filtros de categoría/stock, orden, paginación, CSV, costo/margen, selección de artículos e impresión básica de etiquetas (nombre, SKU y precio). El costo local es el último costo de recepción por sucursal, no un costo fijo del artículo; el margen solo se calcula con monedas coincidentes. Importación de catálogo, selección de varias tiendas y archivo de artículos siguen pendientes. | Segunda revisión y seguimiento: Loyverse mostraba todas las tiendas, 31 páginas de 10 filas, búsqueda, filtros y selección de filas. La captura pública local anterior mostraba 125 artículos de Bodega, sin paginación ni columnas de costo/margen; la fuente local ahora implementa selección masiva filtrada e impresión, sin despliegue. |
| Categorías | Muestra color y conteo de artículos; permite buscar, ordenar por nombre o cantidad y paginar. El gestor permite alta/renombre con color persistente, selección múltiple y retiro/restauración. El retiro se bloquea mientras haya artículos o impresoras de cocina asignadas; la eliminación definitiva conserva sus validaciones de dependencias. | Implementación local añadida con migración compatible de color/estado, endpoints con validación y sincronización Loyverse que reactiva categorías sin sobrescribir el color local. Pendiente compilar, probar y desplegar; no se modificaron datos de producción. |
| Modificadores | Loyverse permite crear un grupo con nombre, opciones con precio, añadir/retirar opciones y configurar disponibilidad global o por tienda. Pandemana ya permitía grupos con límites de selección y asignación a artículos; ahora añade edición, retiro/restauración, edición de opciones y disponibilidad por tienda, conservando los límites existentes. | En la captura local había un grupo activo (“insumo cafe”) con dos opciones (“cafe” y “leche”). Loyverse mostró la pantalla inicial vacía y el formulario de alta; no había grupos existentes para verificar edición o retiro. Implementación local validada por pruebas y build; sin despliegue. |
| Descuentos (configuración) | Permite crear y editar reglas porcentuales o por importe (fijo o ingresado en caja), restringirlas por PIN y asignarlas a todas o a tiendas seleccionadas. La fuente local también permite activar/desactivar reglas y ahora retirar en lote las reglas activas seleccionadas, preservando su historial. | Loyverse mostró 8 reglas y permite retirar varias desde la lista; en Pandemana compartida se mostró 0 de 0, con errores HTTP 401 en recursos de la página, por lo que la lectura en producción no es concluyente. En código local, la gestión existe y el retiro masivo quedó implementado con validación de permiso/tienda; no se guardaron reglas ni se desplegó. |

#### Segunda revisión comparativa de Categorías — 2026-12-08

Loyverse muestra 10 categorías por página con nombre, color y cantidad de artículos; permite seleccionar filas y abrir una categoría para cambiar nombre/color o retirarla. La captura pública local inicial mostraba las 34 categorías sin búsqueda ni paginación, aunque sí presentaba conteos y acceso al administrador para alta, renombre y eliminación.

La vista compartida actual refleja búsqueda por nombre, orden por nombre/cantidad, paginación de 10/25/50 y singular/plural correcto; una búsqueda de “CAFE” devuelve “CAFE CALIENTE”. La implementación amplía el CRUD con colores persistentes y visibles, selección múltiple, retiro y restauración. Se impide retirar categorías con artículos o impresoras de cocina asignadas; la sincronización remota reactiva categorías sin cambiar su color local. Los conteos de Loyverse y Pandemana pueden diferir según los catálogos visibles; no se modificaron categorías ni datos reales.

#### Comparativa de Modificadores — 2026-12-08

En la primera revisión, la lista compartida de Loyverse no mostró grupos configurados; el formulario de alta sí mostró nombre, opciones con sus precios, controles para añadir/retirar opciones y disponibilidad en todas las tiendas o en tiendas concretas. No se guardó ningún grupo ni se alteró configuración remota. La vista local mostraba un grupo activo, “insumo cafe”, con las opciones “cafe” y “leche”; antes de esta implementación, el gestor permitía crear grupos y asignarlos a artículos, pero no editarlos, retirarlos ni limitar su alcance por tienda.

La implementación local añade edición de grupos y precios/opciones, retiro suave y restauración, además de disponibilidad por todas las tiendas o por sucursales elegidas. Se conserva la selección obligatoria y los límites mínimo/máximo que ya tenía Pandemana. Las opciones retiradas y las asignaciones se mantienen para no romper el historial; la disponibilidad por tienda se comprueba tanto al cargar el selector del POS como al validar la venta. No se pudo confirmar en Loyverse el comportamiento de edición de grupos existentes porque la lista observada estaba vacía.

#### Segunda revisión comparativa de Modificadores — 2026-12-08

Se volvió a inspeccionar el flujo de alta de Loyverse sin guardar: el nombre del grupo y el nombre de la opción son obligatorios; el precio inicial aparece en cero; se pueden añadir o retirar opciones; y la disponibilidad global puede desactivarse para marcar tiendas individualmente (en la cuenta visible aparecen Bodega y Panaderia Manà). La lista continuó vacía, por lo que no hay evidencia directa de edición, archivo o restauración de grupos ya creados. Se descartó el formulario al terminar y no se cambió la configuración remota.

La vista compartida de Pandemana cargó el catálogo (125 artículos, 34 categorías y un grupo “insumo cafe”, con “cafe” y “leche”), pero al solicitar la administración se registró un error HTTP 401 y no fue posible validar de extremo a extremo el gestor publicado. En el código local, el formulario sí incluye edición y retiro/restauración de grupos, opciones con ajustes de precio, disponibilidad por sucursal y los límites de selección preexistentes; también conserva asignaciones e historial al retirar. Esto confirma la cobertura funcional de la implementación fuente, pero no demuestra que esa versión esté desplegada ni operativa en el sitio compartido. Pendiente: resolver el 401 de autenticación y repetir la validación visual/API con permisos; no se desplegó ni se escribieron datos reales.

#### Segunda revisión comparativa de Descuentos (configuración) — 2026-12-08

Loyverse muestra 8 reglas en una página, con columnas Nombre, Valor y Acceso restringido, selector de tiendas y casillas de selección. La muestra incluye porcentajes de 10%, 15%, 33%, 20%, 60%, 100% y 50%, y una regla “ESPECIAL” de importe variable con PIN. Al seleccionar una regla aparece la acción “Retirar”; el formulario de edición confirma que dejar vacío el importe permite indicarlo al vender, y muestra PIN y disponibilidad en todas las tiendas. No se guardaron cambios, ni se retiró ninguna regla.

La sección compartida de Pandemana muestra 0 de 0 descuentos configurados; se observaron errores HTTP 401 en recursos de la página, sin evidencia suficiente para atribuirlos específicamente a la consulta de descuentos. La fuente local ya ofrece reglas porcentuales o por importe, importe opcional, PIN, asignación a sucursales y activación/desactivación individual. La brecha funcional reproducible en la comparación de interfaz es el retiro masivo: se agregó selección de reglas activas visibles y retiro por lote como archivado reversible. El endpoint limita el lote a 100 IDs únicos, requiere permiso de gestión y restringe las reglas visibles a la sucursal del usuario no administrador; la interfaz también impide exceder ese máximo. Las reglas e historial no se borran. Validación: 146 pruebas aprobadas, `npx tsc --noEmit` y `npm run build`; persiste el aviso de chunk >500 kB. La interfaz publicada y la aplicación real del descuento requieren validación posterior con acceso funcional. No se desplegó ni se alteraron datos reales.

#### Segunda revisión comparativa de Lista de artículos — 2026-12-08

Loyverse mostraba el catálogo de todas las tiendas, ordenado por nombre, con 31 páginas y 10 filas por página. La tabla incluía costo, margen y stock, y ofrecía filtros de tienda, categoría y alerta de inventario, búsqueda, orden por encabezados, agregar, importar, exportar e imprimir etiquetas. En la captura pública local, Bodega tenía 125 artículos y 34 categorías; la tabla solo ofrecía nombre, SKU, categoría, precio, existencia y edición, sin paginación, filtros dedicados, orden ni exportación.

La vista local ahora incorpora filtros de categoría y existencia (umbral local <15), orden por nombre/categoría/precio/costo/margen/stock, paginación de 10/25/50/100 y CSV de todos los resultados filtrados. La existencia no rastreada aparece como “—”; los artículos con precio variable se identifican y el costo se obtiene de la última recepción conocida de la sucursal activa. El margen se omite si el costo está en una moneda distinta. La sucursal sigue controlada por el selector global y no hay vista multi-tienda, importación de catálogo ni etiquetas impresas; tampoco se añadió archivo de productos, que el sistema local no modela desde esta pantalla. Validación: 139 pruebas aprobadas, `npx tsc --noEmit` y `npm run build`; permanece el aviso de chunk >500 kB. No se modificaron artículos reales ni se desplegó la aplicación.

#### Revisión de seguimiento — 2026-12-08

La vista actual de Loyverse confirma selección de filas, selección de todos los artículos filtrados, filtro por tienda y comandos de importar/exportar/imprimir etiquetas. En la vista pública local, la lista seguía exponiendo solo nombre, SKU, categoría, precio, existencia y edición; estos cambios de fuente aún no están desplegados. Se añadió selección individual y masiva de resultados filtrados, conservando selecciones fuera del filtro activo, limpiando selección al cambiar de sucursal y permitiendo imprimir etiquetas básicas de nombre, SKU y precio mediante el diálogo del navegador. La impresión no genera códigos de barras porque el modelo local no dispone de ese dato. Importación de catálogo y selección multi-tienda siguen pendientes: la vista local solo recibe productos de la sucursal activa. Se añadió una prueba de selección que verifica que seleccionar/deseleccionar el conjunto filtrado preserve elementos seleccionados fuera de ese conjunto. Al revisar los errores de ejecución reportados posteriormente, también se corrigió una referencia temporal a la paginación del catálogo que impedía montar el panel. Validación final: 141 pruebas, `npx tsc --noEmit` y `npm run build`; build conserva el aviso conocido de chunk >500 kB. No se modificaron datos ni se desplegó la aplicación.

### Administración de inventario

| Vista | Funcionalidad y límites observados | Estado y evidencia |
| --- | --- | --- |
| Órdenes de compra | Administra borradores: crear con proveedor, artículos, cantidades, costo esperado, sucursal y referencia; enviar; recibir cantidades pendientes; cancelar. La recepción incrementa existencias, genera movimientos y ahora conserva el proveedor en el recibo. El listado local incluye búsqueda por datos de orden y artículos, filtros por estado/proveedor y paginación de 10 filas. Siguen pendientes fecha esperada, costos adicionales e importación/autorrelleno. | Filtros y búsqueda cubiertos por prueba unitaria; recepción real y UI publicada pendientes. |
| Órdenes de transferencia | Permite crear borrador entre sucursales; el origen puede despachar, el destino recibir lo pendiente y el borrador puede cancelarse. El despacho/recepción afectan inventario de ambas sucursales; los controles se limitan a la sucursal correspondiente. | Una orden existente fue leída; no se ejecutaron despacho, recepción ni cancelación. |
| Ajustes de stock | Muestra movimientos de tipo ajuste y existencia actual. Administradores pueden registrar una variación entera con motivo o una entrada manual; el servidor debe validar el saldo y registrar el movimiento. No se cambió stock durante la revisión. | Vista leída; escritura, saldo límite, permisos negativos e historial correlacionado pendientes. |
| Recuentos de inventario | Permite iniciar una fotografía de existencias por sucursal, capturar conteos enteros no negativos, guardar y finalizar; finalizar ajusta existencias y registra historial/diferencias. No hay control visible para cancelar un recuento abierto. Por su efecto persistente requiere prueba aislada. | Vista leída sin escritura; flujo completo y manejo de recuento abandonado pendientes. |
| Producciones | La vista informa que no hay recetas ni órdenes de producción en el modelo local; no consume componentes ni registra producción terminada. | No implementado (BO-GAP-01). |
| Proveedores | Lista datos de contacto y estado; administradores pueden crear, editar y archivar. El archivo conserva relación histórica; la integridad con órdenes debe validarse antes de archivar proveedores referenciados. | Lectura de Matris; CRUD y errores de integridad pendientes. |
| Historial de inventario | Lista movimientos por artículo, tipo, motivo, usuario, cantidad y fecha; ofrece búsqueda y muestra entradas recibidas con proveedor/referencia/costo. La recepción desde compra ahora escribe el proveedor asociado (BO-INV-01); las recepciones anteriores no se modificaron. | 50 movimientos y entradas leídos en Matris; no se recibió mercancía para verificar el arreglo en flujo real. |
| Valoración de inventario | Multiplica existencias actuales por precio de venta del artículo y permite filtrar el catálogo; no usa costo de adquisición ni representa valoración contable. | Estimación leída; la limitación se comunica en pantalla. Costeo contable no implementado en esta vista. |

#### Segunda revisión comparativa de Órdenes de compra — 2026-12-08

Loyverse muestra filtros por estado, proveedor y tienda, búsqueda, paginación de 10 filas y nueve páginas en la lista revisada. Las columnas incluyen número, fecha, proveedor, tienda, estado, progreso recibido, fecha esperada y total. La orden abierta PO1092 está pendiente para COSTCO/Bodega, con 0 de 37,600 recibidos y total de $2,112.00; el detalle muestra líneas con cantidad, costo, notas y acciones de enviar/editar/recibir. El formulario nuevo incluye fecha de orden y fecha esperada, proveedor, destino, notas, búsqueda de artículos con stock y entrantes, importación/autorrelleno y costos adicionales. Solo se inspeccionaron pantallas; no se envió, editó ni recibió ninguna orden.

La fuente de Pandemana permite crear y gestionar borradores, enviar, recibir parcialmente o cancelar; la orden queda asociada a la sucursal activa. El formulario local registra proveedor, referencia, notas, artículos, cantidad y costo unitario estimado. Tras esta revisión, el listado local permite buscar datos de orden y artículos, filtrar por estado y proveedor, y paginar en grupos de 10. El selector global de sucursal restringe los datos recibidos por el servidor, por lo que la lista no agrega un filtro de tienda independiente. Siguen pendientes la fecha esperada, los costos adicionales y las funciones de importación/autorrelleno; los costos adicionales requieren definir su asignación a líneas y el impacto sobre el costo de inventario antes de implementarse. La vista pública compartida mostró cero órdenes y errores HTTP 401 de recursos; por ello no se pudo validar el gestor publicado. En el código se corrigió el hallazgo BO-INV-01: las futuras recepciones vinculadas a una orden ahora copian el proveedor a `inventory_receipts.supplier`. No se rellenaron registros históricos ni se hizo una recepción de prueba para evitar escribir existencias reales. Pendiente validar en un entorno de prueba la recepción y el proveedor en el historial.

### Empleados

| Vista | Funcionalidad y límites observados | Estado y evidencia |
| --- | --- | --- |
| Lista de empleados | Administradores ven nombre, usuario, rol, sucursales asignadas y estado; pueden crear/editar, activar o desactivar. Los cambios de rol/estado/asignaciones afectan sesiones y acceso; deben probarse con cuentas de prueba. | 3 empleados activos leídos en Matris; ninguna cuenta modificada. |
| Derechos de acceso | Reutiliza el listado de empleados y presenta roles (administrador, gerente, cajero) y sucursales asignadas. No es un editor de permisos granulares; el alcance real depende de los controles del servidor. | Lectura de roles en Matris; autorización positiva/negativa por endpoint pendiente. |
| Tarjetas de asistencia | Permite al usuario registrar entrada/salida y consultar marcajes; el administrador ve registros de la sucursal y otros roles solo los propios. Filtra por fecha/búsqueda y presenta hasta 500 entradas. La escritura genera registros persistentes. | Sin marcajes en Matris; no se hicieron escrituras para no alterar asistencia. |
| Total de horas trabajadas | Suma minutos de los marcajes cargados por empleado y aplica filtros de fecha/búsqueda; una entrada abierta se calcula hasta la última actualización. El informe está limitado al conjunto de hasta 500 registros y no reemplaza una nómina. | Sin datos en Matris; cálculo con entradas cerradas/abiertas pendiente. |

### Clientes

| Vista | Funcionalidad y límites observados | Estado y evidencia |
| --- | --- | --- |
| Base de clientes | Busca por nombre/correo/teléfono, muestra puntos y permite crear/editar clientes; administradores pueden archivar. No presenta historial de compras en esta vista y los puntos no se editaron manualmente. | 2 clientes y 120 puntos leídos en Matris; no se modificaron clientes. |

### Integraciones

| Vista | Funcionalidad y límites observados | Estado y evidencia |
| --- | --- | --- |
| Apps | Pantalla informativa; no conecta, autentica ni sincroniza aplicaciones externas. | No implementado (BO-GAP-02). |
| Fichas de acceso | Pantalla informativa; no genera, consulta ni revoca credenciales/tokens externos. | No implementado (BO-GAP-02). |

### Configuración

| Vista | Funcionalidad y límites observados | Estado y evidencia |
| --- | --- | --- |
| Funciones | Muestra disponibilidad local de POS, inventario/compras, lealtad, respaldos e impresión móvil. No habilita/deshabilita funciones ni administra licencias. | Informativa; no es gestión de funciones (BO-INFO-01). |
| Facturación y suscripciones | Informa que el sistema local no administra planes ni cargos externos; no hay proveedor ni transacciones de suscripción. | No implementado (BO-GAP-03). |
| Métodos de pago | Administradores pueden activar/desactivar Efectivo, Tarjeta y Otro; se exige mantener al menos uno activo. La configuración aplica a nuevas ventas en el sistema local, no configura terminales/cuentas y no reescribe pagos históricos. | 3 métodos activos leídos en Matris; no se cambió la configuración global. |
| Lealtad | Muestra estado, regla de acumulación y equivalencia de canje; administradores abren la configuración existente para modificarla. Afecta ventas futuras; faltan pruebas de acumulación, canje, redondeo y saldo/historial del cliente. | Lealtad activa leída en Matris; reglas no modificadas ni probadas transaccionalmente. |
| Impuestos | Administradores pueden guardar una tasa global de 0–50%; el servidor la aplica a ventas nuevas de todas las sucursales. También muestra impuestos históricos; cambiar la tasa no recalcula tickets antiguos. | Tasa de 8% e históricos leídos; no se modificó configuración. |
| Recibo | Usa una plantilla local fija; no permite configurar encabezado, pie o formato. La operación de impresión de recibos es externa a esta vista y no se probó aquí. | No implementado como configuración (BO-GAP-04). |
| Tickets abiertos | Informa que el sistema no persiste ni reabre pedidos en curso entre ventas. | No implementado (BO-GAP-05). |
| Impresoras de cocina | Informa que no hay destinos ni enrutamiento de cocina configurables. No debe confundirse con la impresión móvil/RawBT de recibos. | No implementado (BO-GAP-06). |
| Tipo de pedido | El modelo de venta local no almacena tipo de servicio/pedido ni ofrece controles para configurarlo. | No implementado (BO-GAP-07). |
| Tiendas | Administradores pueden crear, editar y archivar sucursales; la lista muestra nombre, domicilio e identificador. Archivar afecta disponibilidad y debe contrastarse con usuarios, órdenes y registros asociados. La selección predeterminada de Matris es una regla de sesión, no un control de esta vista. | Sucursales leídas; no se hicieron cambios de configuración. |
| Dispositivos TPV | Informa que no existe un registro de dispositivos vinculados. La instalación de impresión local no equivale a administrar dispositivos TPV. | No implementado (BO-GAP-08). |

### Ayuda

| Vista | Funcionalidad y límites observados | Estado y evidencia |
| --- | --- | --- |
| Centro de asistencia | Pantalla local; no inicia un caso, envía una consulta ni abre un proveedor de soporte. | No implementado (BO-GAP-09). |
| Comunidad | Abre en otra pestaña solo si `VITE_COMMUNITY_URL` contiene una URL HTTPS válida; en la sesión revisada no había destino configurado. No se envían datos locales al enlace. | Bloqueado para probar destino real; sin URL aprobada configurada. |
| Chat en vivo | Pantalla local; no conecta con un servicio ni inicia sesión de chat. | No implementado (BO-GAP-09). |

### Resultado del análisis por vista

- **43/43** vistas tienen análisis de objetivo, capacidades visibles y principales límites.
- **43/43** se abrieron en ambas sucursales durante las pruebas; esta cobertura es de navegación/renderizado, no de aceptación funcional.
- Se verificaron lecturas y conciliaciones en Matris; se ejecutó el CRUD acotado de una categoría temporal y la creación/lectura/cancelación de una orden sin recepción.
- Ninguna sección completa queda aprobada de extremo a extremo. Las escrituras con riesgo sobre stock, usuarios, asistencia o configuración global siguen pendientes de entorno/datos controlados.
- Las brechas no implementadas se mantienen separadas de funciones disponibles que todavía requieren prueba, y los defectos ya identificados conservan sus IDs para seguimiento.

## Método de ejecución

1. **Preparación segura**
   - Usar una copia de la base de datos o entorno de pruebas; no alterar datos reales del Back Office.
   - Registrar versión/commit, navegador/dispositivo, URL, configuración relevante y fecha.
   - Confirmar sucursales activas, usuarios de prueba por rol, moneda, zona horaria y servicios externos disponibles.
   - Preparar datos fuente controlados para los informes y datos de prueba para las operaciones del Back Office; anotar cómo retirarlos sin tocar información real.
2. **Mapeo**
   - Para cada módulo, identificar vista, componentes, funciones de frontend, endpoints, validaciones, tablas afectadas y permisos.
   - Escribir el flujo nominal y sus reglas de negocio antes de probarlo.
   - Distinguir funcionalidad local, dependencia externa, capacidad informativa y capacidad aún no implementada.
3. **Prueba por capacidad**
   - Ejecutar camino exitoso, validaciones, estados vacíos, cancelación, permisos por rol, persistencia, límites y recuperación ante error.
   - Para acciones del Back Office que afecten datos financieros o existencias, comparar estado anterior/posterior y reconciliar registros fuente, sin ampliar la etapa a probar el POS.
   - Comprobar que los filtros no cambian datos y que los cambios de configuración no alteran registros históricos.
4. **Regresión de relaciones**
   - Revisar consistencia entre vistas del Back Office que comparten entidades: catálogo ↔ inventario ↔ compras/traspasos; empleados ↔ permisos/asistencia; clientes ↔ lealtad; configuración ↔ informes.
   - Revisar que los informes reflejen correctamente sus registros fuente, así como el aislamiento entre sucursales, usuarios y monedas.
5. **Registro**
   - Guardar pasos reproducibles, resultado esperado/observado, evidencia sin secretos ni datos personales, severidad y estado.
   - No arreglar defectos durante el levantamiento inicial; primero registrar y priorizar para evitar ocultar el estado base.
6. **Cierre de etapa**
   - Emitir matriz de cobertura, lista de fallos/bloqueos, dependencias externas y módulos no implementados.
   - Acordar prioridad y alcance de correcciones antes de pasar a la etapa de implementación.

## Prioridad de defectos

| Prioridad | Criterio |
| --- | --- |
| P0 - Crítica | Riesgo de pérdida/exposición de datos del Back Office, acceso no autorizado o corrupción generalizada de registros financieros/inventario administrados por él. |
| P1 - Alta | Flujo principal del Back Office bloqueado o importes/stock/permisos incorrectos con impacto operativo significativo. |
| P2 - Media | Función secundaria defectuosa, filtros/reportes incorrectos o errores con alternativa de trabajo limitada. |
| P3 - Baja | Inconsistencia visual, texto o facilidad de uso sin impacto material en la operación. |

## Ficha para cada caso

Copiar este bloque por cada capacidad que se ejecute:

```text
ID:
Módulo / vista:
Objetivo del negocio:
Rol:
Sucursal / moneda / zona horaria:
Precondiciones y datos de prueba:
Pasos reproducibles:
Resultado esperado:
Resultado observado:
Estado: Pendiente | Aprobado | Fallido | Bloqueado | No implementado | No aplica
Prioridad (si falla):
Evidencia / referencia:
Dependencia externa o bloqueo:
Impacto en datos relacionados:
```

## Riesgos y precauciones

- Nunca incluir contraseñas, PIN, tokens, cookies, datos bancarios o datos personales reales en evidencias.
- No restaurar respaldos ni probar borrados sobre la base activa.
- No realizar operaciones de venta o cobro como parte de esta verificación; si se necesitan registros fuente, usar datos preparados o fixtures controlados.
- Un dispositivo o servicio no disponible se marca **Bloqueado**, con instrucciones para repetir; no se considera aprobado por inspección de código.

## Herramientas y validación automatizada existente

El proyecto dispone de los comandos siguientes, que complementan pero no sustituyen la prueba funcional del Back Office:

```powershell
npm test
npx tsc --noEmit
npm run build
```

El script `npm test` actualmente ejecuta pruebas unitarias seleccionadas; revisar su lista antes de concluir cobertura. Ejecutar validaciones en una rama/copia de trabajo adecuada y registrar resultados con fecha. Las pruebas sobre hardware, integraciones y operación de usuario deben documentarse aparte.

## Entregables de la verificación

1. Matriz con las 43 vistas del Back Office, capacidades y estado.
2. Casos reproducibles aprobados/fallidos/bloqueados.
3. Defectos priorizados con evidencia y alcance de datos afectados.
4. Lista explícita de capacidades no implementadas, simuladas, informativas o sujetas a SaaS/dispositivo.
5. Recomendación de orden de implementación basada en impacto, seguridad y dependencias.

La etapa de verificación del Back Office termina cuando cada vista del inventario tiene estado y evidencia o una razón concreta para estar bloqueada/no aplicar. Solo entonces comienza la corrección funcional priorizada del Back Office. No se incluyen conclusiones sobre el funcionamiento de los demás módulos del POS.
