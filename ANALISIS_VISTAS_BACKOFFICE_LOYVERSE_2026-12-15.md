# Análisis de vistas del Back Office y estructura de implementación

**Fecha de revisión:** 15 de diciembre de 2026  
**Alcance:** análisis funcional de las vistas principales del Back Office de Loyverse y correspondencia con el Back Office local de Lloydverse.  
**Método:** navegación de solo lectura por la sesión autenticada. Se inspeccionaron las pantallas de lista y algunos formularios representativos; no se guardaron cambios ni se crearon registros. Los datos personales, comerciales, de pago y los nombres de credenciales de la cuenta observada se omiten.

> Este documento propone una implementación funcional y visual original basada en patrones comunes de administración. No propone copiar de forma pixel-perfect la interfaz, textos, iconografía ni recursos de Loyverse.

## 1. Resumen ejecutivo

Se revisaron las ocho áreas principales de navegación: **Informes, Artículos, Administración de inventario, Empleados, Clientes, Integraciones, Configuración y Ayuda**. El recorrido cubrió 43 vistas principales: 10 informes, 4 vistas de artículos, 8 de inventario, 4 de empleados, 1 de clientes, 2 de integraciones, 11 de configuración y 3 destinos de ayuda.

La interfaz observada comparte una estructura de navegación lateral, vistas de datos orientadas a tablas, filtros por tienda y acciones de exportación. Los formularios de alta/edición se abren como vistas propias o paneles, con controles de cancelar/guardar. Los filtros y datos disponibles varían por módulo. Hay estados vacíos, pero en algunas páginas de la sesión la tabla o el contenido no apareció; esos estados se identifican como observaciones, no como prueba de que la cuenta carezca de datos.

El proyecto local ya dispone de una extensa estructura equivalente: el catálogo de páginas está en [backoffice-catalog.ts](./src/backoffice-catalog.ts), la navegación y delegación de acciones en [BackOfficeView.vue](./src/components/BackOfficeView.vue), y las vistas y formularios principales en [BackOfficeDataPanel.vue](./src/components/BackOfficeDataPanel.vue). La brecha más visible no es la falta de toda la navegación, sino la diferencia de alcance entre cada vista y el sistema local: algunas páginas ya tienen flujos locales, mientras que Apps, Fichas de acceso, Centro de asistencia y Chat en vivo son marcadores informativos; la facturación local tampoco representa suscripciones reales.

## 2. Mapa funcional observado

### 2.1 Informes — 10 vistas

Los informes repiten filtros de período/fecha y hora, tienda y empleado cuando corresponden. Las tablas suelen admitir exportación; determinadas vistas añaden selección de columnas, paginación, gráficos o acceso a detalles.

| Vista | Contenido y controles observados |
|---|---|
| **Resumen de ventas** | Tarjetas de ventas brutas, reembolsos, descuentos, ventas netas, beneficio bruto; comparación de período, selectores de gráfica y tabla diaria con coste, margen e impuestos. Exportación, columnas y paginación. |
| **Ventas por artículo** | Panel de cinco artículos principales, gráfica configurable y agrupación; tabla por artículo/categoría con cantidad, venta neta, coste y beneficio. Exportación, columnas y paginación. |
| **Ventas por categoría** | Tabla de categorías con cantidades, venta neta, coste y beneficio; filtros, exportación y paginación. |
| **Ventas por empleado** | Tabla por empleado con ventas brutas, devoluciones, descuentos, netas, recibos, promedio, propinas y altas de clientes; filtros y exportación. |
| **Ventas por tipo de pago** | Cantidades e importes de pagos y reembolsos por método, más total neto; filtros y exportación. |
| **Recibos** | Selector de ventas/todos/reembolsos, filtros, búsqueda y exportación. Las filas abren el detalle de venta o devolución; incluye paginación. |
| **Ventas por modificador** | Tabla de modificador y cantidades/ventas asociadas; la consulta observada mostró estado vacío. |
| **Descuentos** | Nombre, usos y valor descontado; filtros, exportación y paginación. |
| **Impuestos** | Tarjetas de bases imponibles/no imponibles y neto, más tabla por nombre/tasa/base; la consulta observada mostró tabla vacía. |
| **Caja** | Filtros de fecha y tienda, exportación y filas que abren sesiones/cajones con horarios y conciliación de efectivo esperado/real/diferencia. Paginación. |

### 2.2 Artículos — 4 vistas

| Vista | Contenido y controles observados |
|---|---|
| **Lista de artículos** | Agregar, importar, exportar e imprimir etiquetas; filtros por tienda/categoría/alerta de stock, búsqueda y selección de filas. Columnas de artículo, categoría, precio/coste/margen y existencias; paginación. |
| **Categorías** | Lista seleccionable con nombre y cantidad de artículos. Alta con nombre obligatorio y selección de color. El formulario se inspeccionó y canceló. |
| **Modificadores** | Estado introductorio/vacío y acción para agregar un modificador. |
| **Descuentos** | Filtro de tienda, acción de alta y lista seleccionable con nombre, valor y restricciones de uso. |

### 2.3 Administración de inventario — 8 vistas

| Vista | Contenido y controles observados |
|---|---|
| **Órdenes de compra** | Filtros por estado, proveedor y tienda; búsqueda; tabla de folio, fecha, proveedor, tienda, estado, recepción, ETA y total. |
| **Transferencias** | Filtros de estado, origen y destino, búsqueda y filas que abren el detalle de envío/recepción, fecha, tiendas, estado y cantidad. |
| **Ajustes de stock** | Filtros por motivo y tienda, búsqueda por ajuste/nota, filas de detalle y paginación. |
| **Recuentos de inventario** | Filtros por estado/tienda, búsqueda, fechas de creación y finalización, estado/notas; acciones para iniciar y abrir un recuento. |
| **Producciones** | Filtros por tipo/tienda, búsqueda y menú para crear producción o desmontaje. Tabla por operación, fecha, tienda, tipo y cantidad. El detalle muestra cabecera y líneas de artículos con coste/cantidad. |
| **Proveedores** | Búsqueda, agregar y seleccionar filas; tabla de nombre y datos de contacto. |
| **Historial de inventario** | Filtros de fecha, tienda, empleado y motivo; búsqueda por artículo/SKU/código, exportación y tabla de movimiento con existencias resultantes. |
| **Valoración de inventario** | Fecha, tienda y categoría; tarjetas de valor de inventario/venta, beneficio y margen; tabla de stock, coste, valor y beneficio por artículo. |

### 2.4 Empleados — 4 vistas

| Vista | Contenido y controles observados |
|---|---|
| **Lista de empleados** | Filtro de tienda, búsqueda, alta y selección; tabla/lista con nombre, correo, teléfono y rol. |
| **Derechos de acceso** | Alta de rol y tabla de rol, alcance de acceso y cantidad de empleados. Incluye roles integrados y personalizados. |
| **Tarjetas de asistencia** | Filtros de fecha, tienda y empleado; acción de alta y estado vacío cuando no hay registros en el rango. |
| **Total de horas trabajadas** | Filtros de fecha, tienda y empleado; exportación y tabla agrupada por empleado/tienda/horas. La consulta observada no tenía filas. |

### 2.5 Clientes — 1 vista

La base de clientes presenta acciones **Agregar cliente** e **Importar clientes**, además de enlace de ayuda. En la instantánea inspeccionada no se mostró tabla, filtros ni resultados; por tanto, se debe implementar y validar explícitamente el estado cargando, el estado vacío y la lista con datos.

El formulario de alta contiene nombre, correo, teléfono, dirección, ciudad, estado, código postal, país, código de cliente y nota limitada a 255 caracteres. El flujo de importación ofrece plantilla descargable, carga por archivo/arrastrar y soltar, y acción de subida deshabilitada hasta elegir un archivo. Ambos flujos se cerraron sin guardar ni subir datos.

### 2.6 Integraciones — 2 vistas

| Vista | Contenido y controles observados |
|---|---|
| **Apps** | Enlace al marketplace y tabla de aplicación autorizada/fecha de conexión. La fila abre un detalle con permisos OAuth concedidos; el menú de acciones ofrece desconexión. No se desconectó ninguna integración. |
| **Fichas de acceso** | Acción de alta y lista con nombre y fecha de vencimiento, con selección por fila. El formulario de creación solicita nombre, permite activar/desactivar caducidad y seleccionar fecha. Se canceló sin crear una ficha. |

En las credenciales se debe mostrar sólo la información de gestión necesaria. El análisis no incluye nombres, valores, identificadores ni fechas de credenciales observadas.

### 2.7 Configuración — 11 vistas

| Vista | Contenido y controles observados |
|---|---|
| **Funciones** | Interruptores para cierres de caja por turnos, reloj, tickets abiertos, impresoras de cocina, pantalla de clientes, tipos de pedido, avisos de stock bajo/negativo y códigos de barras con peso. Cada opción incluye descripción y ayuda. Guardar/cancelar. |
| **Facturación y suscripciones** | Tarjetas por servicio/plan con unidades, tarifa y próxima facturación; cambiar/cancelar suscripción; método y datos de facturación; historial de facturas descargables. Los valores particulares de la cuenta se excluyen. |
| **Métodos de pago** | Filtro de tienda, alta y lista seleccionable. Los métodos integrados pueden estar bloqueados para selección; las filas permiten entrar a edición con tipo, nombre, tiendas y acciones de retirar/guardar/cancelar. |
| **Lealtad** | Un campo porcentual para puntos ganados y descripción de cómo se calcula; guardar/cancelar. |
| **Impuestos** | La pantalla inicial presenta explicación y alta. El formulario solicita nombre, tasa porcentual y tipo (incluido o agregado al precio), selección de artículos y tiendas y opción de condicionar por tipo de pedido. |
| **Recibo** | Configuración por tienda: logotipo para recibo por correo/impreso, cabecera y pie (máx. 500 caracteres), opciones de información del cliente, comentarios y código QR, e idioma. Guardar/cancelar. |
| **Tickets abiertos** | Configuración por tienda de tickets predefinidos, con explicación y enlace de ayuda; guardar/cancelar. |
| **Impresoras de cocina** | Estado inicial con acción para agregar grupo. El formulario observado solicita nombre y selección de categorías que debe imprimir; no mostró asignación física de dispositivo en ese flujo. |
| **Tipo de pedido** | Filtro de tienda y alta; tabla por tienda con nombre, disponibilidad y tipo predeterminado. Las filas tienen controles de edición/configuración. |
| **Tiendas** | Alta y tabla de tienda, dirección y cantidad de TPV. El formulario de detalle incluye nombre, domicilio, ciudad, estado, código postal, país, teléfono y descripción. Se canceló y descartó el formulario sin editar. |
| **Dispositivos TPV** | Alta, filtro de tienda, selección múltiple y lista con nombre, tienda y estado. No se inspeccionó el formulario de alta. |

### 2.8 Ayuda — 3 destinos

- **Centro de asistencia:** enlace al sitio de ayuda.
- **Comunidad:** enlace a la comunidad.
- **Chat en vivo:** acción de abrir chat. No se inició una conversación.

## 3. Patrones de interacción y estados transversales

1. **Navegación por áreas y subpáginas:** el menú lateral abre una lista de vistas de cada área; al elegir una subpágina, el menú puede contraerse.
2. **Filtros contextuales:** tienda aparece en datos de inventario y configuración; fechas, empleado y tienda predominan en informes y asistencia. No se debe imponer el mismo filtro a todas las vistas.
3. **Tablas y selección:** tablas con encabezado ordenable/seleccionable según módulo, acciones por fila y, en algunas vistas, paginación y exportación.
4. **Formularios seguros:** la mayoría separa cancelar/guardar y valida campos requeridos. Antes de abandonar un formulario con cambios, se presenta confirmación de descarte.
5. **Detalles desde filas:** recibos, caja, producciones, transferencias y recuentos ofrecen navegación a una vista de detalle contextual.
6. **Estados de consulta:** conservar estados de carga, error y vacío separados; una tabla vacía no debe confundirse con fallo de carga.
7. **Alcance por tienda/rol:** la configuración puede ser global o específica de tienda. Los permisos deben validarse también en API, no sólo ocultando controles.

## 4. Correspondencia con el Back Office local

El catálogo local ya declara páginas para informes, artículos, inventario, empleados, clientes, integraciones, configuración y ayuda. El shell actual usa selección interna de página y renderiza los paneles en un único componente grande.

| Área/página local | Estado observado en el código | Diferencia/recomendación funcional |
|---|---|---|
| **Informes** (`sales-summary`, `sales-by-item`, `sales-by-category`, `sales-by-employee`, `sales-by-payment-type`, `receipts`, `sales-by-modifier`, `discounts`, `taxes`, `cash`) | Existen como páginas del catálogo y vistas locales. | Mantener filtros, agregación, exportación y detalle con conjuntos de datos locales; validar equivalencia de columnas y estados por informe, no usar cifras de la cuenta externa. |
| **Artículos** (`item-list`, `categories`, `modifiers`, `item-discounts`) | Páginas declaradas y cubiertas por el panel local/acciones existentes. | Confirmar paridad de columnas, búsqueda y filtros de stock; la prioridad visual es una tabla coherente y flujos de alta/edición accesibles. |
| **Inventario** (`purchase-orders`, `transfer-orders`, `stock-adjustments`, `inventory-counts`, `productions`, `suppliers`, `inventory-history`, `inventory-valuation`) | Páginas y acciones locales implementadas; producción tiene detalle e historial propios. | Preservar reglas locales y transacciones. No equiparar de manera implícita datos importados con movimientos locales ni afirmar que la operación local sincroniza al sistema externo. |
| **Empleados** (`employee-list`, `access-rights`, `time-cards`, `hours-worked`) | Páginas/acciones existentes. | Revisar alcance por tienda, permisos por rol y que el total de horas incluya el filtro completo, no sólo filas visibles. |
| **Clientes** (`customer-database`) | Ya hay lista local con paginación, CRUD, permisos e importación/exportación CSV. | Incorporar una tabla y filtros equivalentes a una base operativa; sostener los campos de perfil y el manejo explícito de CSV. |
| **Apps / Fichas de acceso** (`apps`, `access-keys`) | Actualmente son páginas informativas, no una consola real de aplicaciones/credenciales. | Decidir el producto local: mantenerlas como informativas o implementar conexiones OAuth/tokens reales con consentimiento de scopes, caducidad, revocación y auditoría. Nunca exponer secretos existentes en la lista. |
| **Loyverse / MCP** (`loyverse-sync`, `mcp-approvals`, `mcp-metrics`) | Hay panel OAuth de lectura de Loyverse y módulos MCP separados. | No mezclar aplicaciones externas, OAuth de Loyverse, MCP y fichas de API en una sola fuente de credenciales. Mantener el aislamiento y las autorizaciones específicas. |
| **Facturación** (`billing-subscriptions`) | Se informa que el sistema local no administra planes, suscripciones ni cargos. | Mantener esta limitación explícita. No mostrar precios, facturas o próximos cargos inventados ni simular una capacidad de facturación real. |
| **Funciones** (`features`) | Es un resumen de capacidades locales, no un panel remoto con interruptores por función. | Si se requieren interruptores, definir para cada función su alcance (global/tienda), efecto en el TPV, autorización y auditoría antes de exponerlos. |
| **Métodos de pago / Impuestos** | Ya hay configuración local, incluyendo métodos personalizados y tasas con alcance por tienda/tipo de pedido. | Mantener la semántica local, validaciones y registros históricos. El formulario de impuesto externo selecciona artículos; esa relación sólo debe añadirse localmente si se define y prueba cómo afecta a nuevas ventas. |
| **Recibo / impresoras / cocina** | Recibos por tienda y destinos de cocina por categoría ya existen; hay ayuda para impresión local y prueba. | Distinguir plantilla de recibo, destinos de comanda y selección física/servicio Android. El navegador no equivale a una cola ESC/POS ni a una conexión de hardware. |
| **Tickets abiertos / tipo de pedido** | Hay páginas locales y acciones de configuración. | Hacer visible el alcance por tienda y proteger con permisos; no permitir cambios silenciosos de tickets históricos. |
| **Tiendas** (`stores`) | CRUD local de sucursales disponible. | Conservar dirección/ubicación y alcance de inventario/permisos; confirmar antes de archivar una tienda utilizada por registros existentes. |
| **Dispositivos TPV** (`pos-devices`) | La página local gestiona sesiones web de dispositivos y revocación, no un inventario de hardware físico. | Etiquetar claramente “sesiones activas”. Para administrar dispositivos físicos, modelar una entidad distinta y no reutilizar sesiones como dispositivos/impresoras. |
| **Centro de asistencia / Chat en vivo** | La página local informa que no inicia servicios externos; la comunidad usa URL configurable. | Mantener un estado honesto. Añadir enlaces o chat sólo con URL/integración autorizada y controles de apertura externa. |

### Observación de arquitectura local

- [BackOfficeView.vue](./src/components/BackOfficeView.vue) gestiona navegación, encabezado, permisos visibles y delega eventos.
- [backoffice-catalog.ts](./src/backoffice-catalog.ts) centraliza secciones e identificadores de página.
- [BackOfficeDataPanel.vue](./src/components/BackOfficeDataPanel.vue) contiene una gran cantidad de vistas, formularios y estados. Para cambios futuros, agregar funcionalidades de forma incremental y extraer paneles por dominio cuando el cambio los toque; no es necesario reescribir todo el componente para cerrar brechas puntuales.
- [App.vue](./src/App.vue) concentra estado y manejo de eventos de la aplicación. Mantener las acciones de escritura conectadas a servicios/API existentes y mostrar sus errores en la vista correspondiente.

## 5. Estructura propuesta lista para implementación

La estructura siguiente es un mapa de responsabilidades para completar o refinar el producto local. No exige introducir un router o dependencias nuevas: se puede conservar el catálogo actual y migrar página por página.

```text
BackOfficeView (shell, navegación, contexto tienda/usuario)
├── ReportsPanel
│   ├── SalesSummaryView
│   ├── SalesByItemView / SalesByCategoryView
│   ├── SalesByEmployeeView / SalesByPaymentTypeView
│   ├── ReceiptsView + ReceiptDetail
│   ├── DiscountsView / TaxesView / CashView
│   └── ReportFilters + ExportAction + PaginatedTable
├── CatalogPanel
│   ├── ItemsView + ItemForm
│   ├── CategoriesView + CategoryForm
│   ├── ModifiersView + ModifierForm
│   └── DiscountsView + DiscountForm
├── InventoryPanel
│   ├── PurchaseOrdersView + PurchaseOrderDetail
│   ├── TransfersView + TransferDetail
│   ├── StockAdjustmentsView / InventoryCountsView
│   ├── ProductionsView + ProductionDetail
│   ├── SuppliersView + SupplierForm
│   └── InventoryHistoryView / InventoryValuationView
├── EmployeesPanel
│   ├── EmployeesView + EmployeeForm
│   ├── AccessRightsView + RoleForm
│   └── TimeCardsView / HoursWorkedView
├── CustomersPanel
│   ├── CustomerTable + CustomerForm
│   └── CustomerImport (plantilla, validación, vista previa, errores por fila)
├── IntegrationsPanel
│   ├── LoyverseConnection (OAuth, sólo lectura según configuración actual)
│   ├── ConnectedApps + GrantedScopes
│   ├── AccessCredentials (metadatos, expiración, revocación)
│   └── McpApprovals / McpMetrics (módulos separados)
├── SettingsPanel
│   ├── FeatureFlags / SubscriptionStatus
│   ├── PaymentMethods / Taxes / Loyalty
│   ├── ReceiptSettings / KitchenPrinterGroups
│   ├── OpenTickets / OrderTypes
│   └── Stores / PosSessions (hardware separado si se implementa)
└── HelpPanel (links externos autorizados y estado explícito de soporte)
```

### Componentes compartidos recomendados

1. **`PageHeader`**: título, descripción breve, acciones principales y contexto de tienda.
2. **`FilterBar`**: filtros tipados por vista; botón de limpiar y representación del alcance actual.
3. **`DataTable`**: estados de carga/error/vacío, selección, columnas responsivas, paginación y acciones por fila.
4. **`MetricCards` / `ReportChart`**: tarjetas de resumen y gráficos que consumen el mismo filtro que la tabla.
5. **`FormDialog` o `DetailPage`**: elegir uno según la complejidad; cancelar/guardar consistente y confirmación de descarte.
6. **`ImportWizard`**: descarga de plantilla, validación de archivo, previsualización, errores por fila y confirmación explícita.
7. **`PermissionGate`**: visibilidad en UI como ayuda, respaldada siempre por autorización del servidor.
8. **`StoreScope`**: selección global o por sucursal, usada de forma explícita en configuración y consultas.
9. **`ExportAction`**: exportación del conjunto filtrado, con límites y formato comunicados.

### Contratos funcionales a conservar o definir

| Dominio | Lecturas necesarias | Escrituras/controles |
|---|---|---|
| Informes | Totales y filas derivados del mismo filtro; zona horaria y moneda claras. | Exportar el mismo conjunto filtrado; no alterar registros fuente. |
| Catálogo/clientes | Búsqueda, paginación y detalle consistentes. | Validación de campos, permisos, importación idempotente o errores fila por fila. |
| Inventario | Existencias por tienda, historial y estado del documento. | Operaciones críticas atómicas; validación del stock en servidor; auditoría. |
| Configuración | Valor vigente y alcance (global/tienda). | Validación, confirmación y auditoría; preservación de documentos históricos. |
| Apps/credenciales | Nombre, scopes concedidos, estado y expiración. | OAuth/revocación auditados; secreto aleatorio, cifrado en reposo y exposición única al crear. |
| Ayuda | Estado de enlace/servicio disponible. | No simular chat ni soporte si la integración externa no está configurada. |

Los nombres anteriores son responsabilidades de UI y no afirman que exista una API específica con esas rutas. Antes de implementarlas, reutilizar los endpoints y tipos locales ya disponibles y documentar cualquier contrato nuevo junto con sus permisos y pruebas.

## 6. Plan sugerido por etapas

1. **Inventario de brechas:** verificar cada `pageId` local contra el catálogo anterior; etiquetar como operativo, parcial, sólo informativo o no soportado. Confirmar con datos de prueba locales que cada vista muestra los cuatro estados: carga, datos, vacío y error.
2. **Paridad funcional segura:** completar primero tablas, filtros, paginación y detalle de Clientes, Apps/Fichas de acceso y Ayuda, preservando la distinción entre sesión de TPV, dispositivo físico y credencial.
3. **Refinar configuración:** asegurar alcance global/tienda, permisos y auditoría de funciones, pagos, impuestos, recibos, impresoras de cocina, tickets y tipos de pedido. No simular facturación.
4. **Refinar informes:** comprobar que filtros de gráfica, KPIs, tabla y exportación sean idénticos; validar monedas, zonas horarias, reembolsos y paginación.
5. **Presentación y accesibilidad:** navegación por teclado, etiquetas accesibles, foco en formularios/errores, diseño adaptable, respeto a `prefers-reduced-motion` y mensajes claros de éxito/error.
6. **Pruebas focalizadas:** pruebas de componentes para filtros/estados, pruebas API de alcance y permisos, importaciones inválidas, acciones de cancelar/confirmar y exportaciones filtradas. Las escrituras de inventario y configuración requieren pruebas de integridad y auditoría.

## 7. Límites y decisiones pendientes

- La inspección de la sesión autenticada describe una instantánea del producto externo; filtros, permisos, suscripciones y datos pueden cambiar por cuenta o fecha.
- Se inspeccionaron todas las vistas principales y formularios representativos, no cada diálogo de edición o menú secundario de todos los registros.
- Algunas vistas externas mostraron listas/tablas vacías o no renderizadas; se documentó exactamente lo visible y no se asumió que la causa fuese ausencia de datos.
- El nombre **Dispositivos TPV** no debe usarse para sesiones web locales como si fueran hardware registrado.
- Apps conectadas, fichas de acceso, suscripciones y facturas son dominios sensibles. Implementarlos requiere decisión de producto, almacenamiento seguro, autorización y pruebas; no es un cambio exclusivamente visual.
- El análisis no modifica registros ni valida si los datos externos son correctos desde el punto de vista fiscal o contable.

## 8. Conclusión

El Back Office observado organiza las tareas en módulos con filtros, tablas, formularios, detalles y exportaciones. Lloydverse ya tiene páginas locales para la mayoría de las áreas, pero algunas son deliberadamente informativas o no equivalen a la función externa. La implementación debería partir del catálogo local existente, completar brechas funcionales con estados y permisos correctos, y mantener separados los dominios locales de OAuth, MCP, impresión y facturación.

### Estado de implementación visual

Se aplicó una capa visual común a las vistas locales del Back Office: navegación, encabezados, filtros, tablas, tarjetas de métricas, formularios, acciones, estados vacíos/errores y ajustes responsivos. También se aclaró el estado no conectado de facturación, aplicaciones, fichas de acceso y ayuda; no se inventaron credenciales, suscripciones ni conexiones. Los flujos de datos y permisos existentes se conservaron. La compilación de producción y la comprobación de TypeScript finalizaron correctamente; la compilación mantiene su advertencia previa de tamaño de bundle.
