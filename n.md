# Informe de brechas funcionales del sistema Loyverse POS

## Continuación — checkout avanzado

### Implementado

- Pagos divididos persistentes entre efectivo, tarjeta y otro método.
- Validación de que la suma de pagos coincida con el total.
- Cambio y efectivo recibido persistidos por cada pago en efectivo.
- Descuentos por línea y descuento global en una sola venta.
- Tasa de impuestos configurable por checkout dentro del rango permitido.
- Líneas de venta con descuento histórico y snapshot financiero.
- Respuestas de venta e idempotencia incluyen los pagos realizados.
- Resumen de caja usa pagos de efectivo registrados por venta dividida.
- Prueba automática de conciliación de pagos divididos.

### Verificación

- Prueba HTTP: descuento por línea `0.25`, descuento global `0.10`, impuesto `8%`, pagos efectivo `1.50` y tarjeta `1.63`, total `3.13`.
- Respuesta confirmó cambio efectivo `0.50`, línea con descuento y ambos pagos.
- Los registros temporales de venta, turno e inventario fueron retirados.

## Continuación — modificadores persistentes

### Implementado

- Grupos de modificadores persistentes con nombre, obligatoriedad y límites mínimo/máximo.
- Opciones persistentes con ajuste de precio positivo o negativo.
- Asociación de grupos a uno o varios productos.
- Selector del TPV que exige las selecciones requeridas y respeta límites por grupo.
- Snapshot de modificadores en cada línea de venta, con nombre y ajuste histórico.
- Cálculo del precio unitario desde el producto y los ajustes seleccionados.
- Idempotencia e inventario siguen procesándose dentro de la transacción de venta.
- API para listar, crear, asignar y desasignar modificadores.
- Exportación JSON de ventas incluye los modificadores asociados a cada línea.

### Verificación

- `npm run build`: compila correctamente.
- `npx tsc --noEmit`: pasa sin errores.
- Prueba HTTP: creación y asignación de “Prueba tamaño”, venta con opción “Grande” y comprobación de `subtotal`, `unitPrice` y snapshot `modifiers`.
- La venta temporal aplicó correctamente el ajuste de `+1.25` y quedó registrada en la línea.
- Los grupos, asociaciones, ventas temporales, movimientos y turnos utilizados en la prueba fueron retirados.

## Continuación — variantes persistentes

### Implementado

- Variantes persistentes por producto con nombre, SKU, ajuste de precio y stock propio.
- API administrativa para crear, editar y archivar variantes.
- Gestión de variantes desde la interfaz de artículos.
- Selector de variante en el TPV, con bloque de variantes sin existencias.
- Variante incluida en el precio unitario y nombre mostrado en el carrito.
- Snapshot histórico de variante en cada línea de venta y exportación JSON.
- Descuento de existencias y reposición de reembolsos sobre el stock de la variante.
- Idempotencia e inventario conservados dentro de la transacción de venta.

## Continuación — abastecimiento y transferencias

### Implementado

- Entidades persistentes para proveedores, órdenes de compra, líneas de compra, transferencias y líneas de transferencia.
- CRUD básico y archivado de proveedores desde la API y desde la interfaz.
- Órdenes de compra con estados borrador, enviada, recibida parcialmente, recibida y cancelada.
- Recepción parcial o total de una orden: valida cantidades pendientes, actualiza existencias, crea movimientos y auditoría dentro de una transacción.
- Transferencias entre tiendas con estados borrador, despachada, recibida parcialmente, recibida y cancelada.
- Despacho que valida stock disponible y reduce existencias; recepción que aumenta existencias solo por cantidades realmente recibidas.
- Nueva navegación **Purchasing** con proveedores, órdenes de compra y transferencias.
- Formularios para crear proveedores, borradores de compra y borradores de transferencia.
- Acciones de enviar, recibir y cancelar directamente desde la interfaz, según estado y permisos.
- Escritura atómica de compras y transferencias con reversión ante errores.

### Verificación de esta entrega

- `npm run build`: compila correctamente.
- `npx tsc --noEmit`: pasa sin errores.
- Prueba HTTP completa:
  - alta de proveedor temporal;
  - creación y envío de orden de compra;
  - recepción parcial/total de inventario;
  - creación, despacho y recepción de transferencia;
  - limpieza posterior de los registros temporales.
- El estado final de la prueba fue `received` tanto para la orden de compra como para la transferencia.
- Los registros temporales de proveedor, órdenes, movimientos y auditoría utilizados en la prueba fueron retirados.

### Pendiente inmediato

- Aislar existencias por tienda en lugar de mantener stock global y reflejar origen/destino físicamente.
- Implementar proveedores vinculados a compras y costo histórico por recepción.
- Añadir variantes, modificadores y opciones persistentes a catálogo y venta.
- Completar pagos divididos, descuentos por línea y impuestos configurables.
- Incorporar pruebas automatizadas de integración/API para compras y transferencias.

## Actualización de implementación

La Fase 1 continúa sobre SQLite. La migración a PostgreSQL sigue pendiente porque este entorno no tiene `DATABASE_URL`/`POS_DATABASE_URL` configurada ni un servidor/cliente PostgreSQL disponible; no se cambia el motor de persistencia sin una instancia destino y un procedimiento de migración que preserve los datos existentes.

### Completado en esta iteración

- Recepción de inventario por producto con cantidad, costo unitario opcional, proveedor y referencia; incrementa existencias, genera movimiento y auditoría dentro de una transacción.
- Registro histórico de recepciones visible desde Artículos e Inventario.
- Turno con apertura, efectivo esperado, entradas/salidas de caja y conciliación contra el conteo final; cada venta queda vinculada al turno abierto y no se permite cobrar sin turno.
- Reembolsos parciales por línea/cantidad, con validación de cantidades acumuladas, prorrateo de descuento/impuesto y reposición de existencias dentro de transacción.
- Estado de recibo parcial o totalmente reembolsado; el resumen y el reporte diario descuentan devoluciones.
- CRUD de categorías para administradores desde la interfaz: listar, crear, renombrar y eliminar categorías sin productos asociados.
- CRUD básico de empleados: creación, edición de identidad/rol, cambio opcional de contraseña y activación/desactivación.
- Validación de entradas, auditoría y protección contra desactivar o degradar al último administrador activo.

### Próxima prioridad inmediata

1. Preparar migraciones versionadas y migración controlada SQLite→PostgreSQL después de aprovisionar/configurar PostgreSQL y respaldar `server/pos.sqlite`.
2. Añadir proveedores, órdenes de compra y transferencias entre tiendas; la recepción actual es directa por producto, no una orden de compra completa.
3. Implementar variantes y modificadores persistentes y conectarlos a los artículos y líneas de venta.
4. Completar checkout con pagos divididos, descuentos/promociones e impuestos configurables.
5. Continuar con CRM/fidelización, reportes avanzados, pagos reales, hardware, canales móviles y sincronización offline.
6. Convertir las pruebas manuales de API en pruebas automatizadas de integración y agregar pruebas E2E.

### Verificación de esta iteración

- `npm test`: pasan 4 pruebas unitarias, incluyendo cálculo de reembolsos parciales y redondeo final.
- `npx tsc --noEmit`: pasa sin errores.
- `npm run build`: pasa.
- Prueba de integración en una base SQLite temporal: recepción de inventario, entradas/salidas de caja, venta, reembolso parcial y final, reposición de existencias y cierre con diferencia cero.
- Prueba autenticada de categorías: alta, renombrado, duplicados case-insensitive y eliminación; se eliminó el dato temporal.
- Comprobación visual: gestión de categorías y empleados disponible para administrador.
- La prueba integrada usa una base temporal aislada; no alteró las ventas ni existencias de la base principal.

Centro de Control IA debe estar disponible en `127.0.0.1:9500`. Si no está instalado o no tiene integraciones registradas, la interfaz muestra explícitamente que el servicio está fuera de línea o sin fuentes disponibles.

### Asistente de IA contextual

La navegación incluye una sección dedicada para verificar la conexión con Centro de Control IA, registrar automáticamente desde el frontend la integración de reportes del POS (solo administrador), elegir operaciones como fuentes (hasta 10), completar parámetros y consultar al modelo configurado. El registro es idempotente y no reemplaza configuraciones existentes diferentes. La respuesta muestra el modelo y las fuentes citadas. Los secretos permanecen del lado de Express y `POS_AI_READ_TOKEN` debe estar definido también en el proceso central.

## Actualización de exportación e integración con IA

Se implementó una capa global de reportes y exportación siguiendo la guía de integración de punto de venta.

### Reportes JSON

- Generación protegida de ventas diarias.
- Contrato JSON con `schema_version`.
- Fecha, tienda, moneda, periodo y marca de generación.
- Totales, descuentos, devoluciones, impuestos y métodos de pago.
- Snapshots locales con escritura temporal y reemplazo atómico.
- Ruta configurable mediante `POS_REPORTS_ROOT`.
- Fallback local en `server/reports` cuando no se configura SMB.

### Endpoints GET para Centro de Control IA

- Ventas diarias.
- Cierres de caja.
- Estado de inventario.
- Estado operativo.
- Autenticación Bearer mediante `POS_AI_READ_TOKEN`.
- Respuestas limitadas a 128 KiB.
- Validación estricta de fecha y tienda.
- Sin rutas libres ni parámetros arbitrarios de archivo.

### Exportaciones CSV

- Ventas.
- Productos.
- Clientes.
- Movimientos de inventario.
- Empleados.
- Tiendas.
- Auditoría.
- Encabezado y nombre de archivo generados por el backend.
- Los archivos se generan desde registros oficiales del POS.

### Exportaciones JSON

- Ventas.
- Productos.
- Objetos versionados con fecha de generación.
- Descarga directa desde la interfaz.

### Controles en Vue

- Botón global de exportación CSV.
- Exportación CSV y JSON desde informes.
- Generación de snapshot diario con fecha y tienda.
- Navegación a los módulos funcionales existentes.

### Variables de entorno

```text
CENTRAL_AI_URL=http://127.0.0.1:9500
POS_REPORTS_ROOT=\\FS01\Operaciones\POS\reportes
POS_AI_READ_TOKEN=<secreto_aleatorio>
```

El secreto no debe declararse en Vue ni en variables `VITE_*`.

## 1. Alcance

Este informe compara la aplicación construida en este repositorio con el alcance funcional del ecosistema Loyverse. Se revisaron las secciones públicas principales: POS, Back Office, inventario, empleados, tiendas múltiples, pagos, fidelización, dashboard, displays, marketplace y aplicaciones móviles.

La implementación actual constituye un prototipo funcional de ventas. No representa todavía una réplica completa de Loyverse ni debe considerarse lista para producción: faltan compras e inventario multi-tienda, checkout avanzado, fidelización, pagos/hardware reales, sincronización, controles de seguridad adicionales y pruebas automatizadas amplias.

## 2. Estado actual

### Implementado (base actual)

- POS con catálogo, búsqueda, carrito, total, métodos de pago simples e historial.
- Persistencia relacional SQLite con WAL; ventas, recepción de inventario y reembolsos se procesan con transacciones.
- Inicio de sesión, sesiones con cookie HttpOnly, roles base y auditoría.
- Productos y categorías con gestión administrativa; empleados con CRUD básico.
- Ajuste manual y recepción de inventario; movimientos de stock.
- Turnos por usuario con efectivo inicial, ventas enlazadas al turno, movimientos de efectivo y conciliación.
- Reembolsos parciales por línea y cantidad.
- Clientes, tiendas, informes y exportaciones en nivel básico.
- Integración segura con Centro de Control IA y diseño responsive.

### Estado estimado original

Las siguientes cifras corresponden a la evaluación inicial y no se han recalculado después de las iteraciones recientes.

| Área | Madurez aproximada inicial |
|---|---:|
| Punto de venta básico | 35 % |
| Productos y categorías | 25 % |
| Inventario | 15 % |
| Ventas e historial | 30 % |
| Clientes y CRM | 10 % |
| Programas de fidelización | 5 % |
| Empleados y turnos | 5 % |
| Tiendas múltiples | 5 % |
| Informes y analítica | 5 % |
| Pagos e integración hardware | 10 % |
| Back Office y configuración | 10 % |
| Seguridad y administración | 5 % |
| Sincronización y operaciones offline | 0 % |

Estimación global inicial de un MVP comercial: aproximadamente 15-20 % (estimación histórica, pendiente de recalcular).

## 3. Reevaluación actual de brechas por módulo

Estados: **Parcial** = hay una base funcional, pero faltan capacidades del sistema original; **Pendiente** = no hay implementación funcional en la aplicación.

### 3.1 POS — Parcial

Ya hay catálogo, búsqueda, carrito, impuestos/descuento fijos, cobro con Cash/Card/Other, historial, turnos y reembolsos parciales. Queda:

- Pagos divididos y persistencia de efectivo recibido/cambio en el backend.
- Descuentos por línea, reglas porcentuales/fijas, promociones y autorizaciones.
- Impuestos configurables por producto/tienda, propinas y redondeo.
- Suspender, recuperar, anular y editar ventas según permisos.
- Escaneo de códigos, accesos rápidos y venta por peso/unidad.
- Recibos imprimibles, reimpresión, cotizaciones y envío digital.
- Mesas, comandas, estado de preparación y flujo de cocina.
- Modo offline con cola de ventas y sincronización/resolución de conflictos.

### 3.2 Productos y catálogo — Parcial

Hay alta/baja básica de productos y CRUD de categorías; el endpoint de edición de producto no tiene una pantalla completa de edición. Queda:

- Variantes, modificadores y productos compuestos.
- SKU/código de barras, imágenes, costo, margen y precios por tienda/grupo.
- Jerarquía de categorías e impuestos asociados.
- Importación, exportación y edición masiva de artículos.
- Unidades de medida, recetas, ingredientes y fabricación.
- Disponibilidad de artículos por punto de venta.

### 3.3 Inventario y compras — Parcial

Hay stock básico por producto, ajustes, recepción directa con costo opcional, historial y movimientos asociados a ventas/devoluciones. Queda:

- Proveedores como entidades y órdenes de compra/pedidos.
- Recepción parcial vinculada a órdenes y actualización de costos/valuación.
- Conteos físicos, mermas y políticas de inventario negativo.
- Transferencias entre tiendas y existencias por tienda/ubicación.
- Lotes, caducidad, números de serie, reservas y productos compuestos.
- Alertas configurables, costeo promedio/FEFO y previsión de demanda.

### 3.4 Clientes y CRM — Parcial

Hay listado/selección de clientes y API básica; la acción “Create customer” del frontend todavía no crea el registro. Queda:

- CRUD completo desde la interfaz, validación de duplicados e importación masiva.
- Dirección, datos fiscales, etiquetas, preferencias e historial de compra consultable.
- Segmentación, crédito/saldo, consentimiento y gestión de privacidad.
- Campañas de cumpleaños y comunicación consentida por correo/SMS.

### 3.5 Fidelización — Pendiente

El campo de puntos existente no constituye un programa de lealtad. Queda implementar reglas de acumulación/canje, movimientos auditables, vencimientos, recompensas/niveles, identificación del cliente y sincronización/importación de saldos.

### 3.6 Empleados — Parcial

Hay alta, edición básica, roles generales y activación/desactivación. Queda:

- Permisos granulares por acción/tienda, PIN y asignación a ubicaciones.
- Entrada/salida, horarios, horas trabajadas y reportes/comisiones.
- Protección contra intentos fallidos, recuperación de credenciales y administración/revocación de sesiones.

### 3.7 Tiendas múltiples — Parcial

Hay listado de tiendas y endpoint básico de alta; el inventario y muchas operaciones siguen usando la tienda predeterminada. Queda:

- Gestión completa de tiendas desde la UI (editar/desactivar/configuración).
- Separación de inventario, catálogo, precios, impuestos, usuarios y permisos por tienda.
- Transferencias, consolidación/comparación de ventas y reportes multi-tienda.
- Sincronización entre sedes y resolución de conflictos.

### 3.8 Informes y analítica — Parcial

Hay resumen básico y snapshot diario con exportación CSV/JSON y reportes para IA. Queda:

- Filtros y análisis por hora, categoría, empleado, tienda, método y periodo comparativo.
- Margen/beneficio basado en costos, anulaciones, inventario valorizado y retención de clientes.
- Exportaciones PDF/Excel de reportes nativos, programación y dashboard móvil.
- Validación de métricas contra ventas, pagos y devoluciones en escenarios reales.

### 3.9 Pagos — Pendiente

Cash/Card/Other son métodos registrados, no integración de procesamiento. Queda proveedor/terminal, cobro y reembolso real, conciliación, autorizaciones, idempotencia, manejo de fallos, configuración por país y cumplimiento PCI/tokenización aplicable.

### 3.10 Hardware — Pendiente

No hay conectores funcionales para impresoras ESC/POS/etiquetas, cajón, lectores, display de cliente ni pantalla de cocina. Faltan diagnóstico, plantillas, reconexión y colas locales.

### 3.11 Integraciones — Parcial

La conexión a Centro de Control IA y las exportaciones actuales sí funcionan. Quedan marketplace, API pública versionada, OAuth/gestión de claves, webhooks firmados y conectores contables, e-commerce, marketing y delivery.

### 3.12 Aplicaciones y canales — Pendiente

Faltan KDS/display dedicados, POS móvil/PWA, dashboard móvil, pedidos de mesa/mostrador, QR y sincronización offline.

### 3.13 Seguridad y plataforma — Parcial

Hay SQLite con WAL, claves de contraseña derivadas, cookies HttpOnly, control de roles básico, auditoría y atomicidad transaccional para ventas/recepción/devolución. Esto no equivale a idempotencia de solicitudes. Queda:

- PostgreSQL desplegado y migraciones versionadas/recuperables.
- Persistir y revocar sesiones de forma fiable entre reinicios/instancias.
- Permisos granulares, MFA, limitación de intentos y rate limiting.
- Revisar protección CSRF, CORS y cookies seguras para despliegue HTTPS.
- Backups/restauración probados, logs estructurados, monitorización y recuperación ante desastres.
- Pruebas automatizadas de API, permisos, concurrencia, migraciones y E2E.

## 4. Problemas técnicos actuales

1. La base actual es SQLite local; aún no hay despliegue PostgreSQL ni migraciones versionadas.
2. Existencias y ventas todavía usan una tienda predeterminada; no existe inventario aislado por tienda.
3. Las sesiones autenticadas se mantienen en memoria del proceso, por lo que un reinicio invalida las sesiones activas.
4. La validación de entradas existe en los flujos principales, pero falta un esquema central y cobertura completa de endpoints.
5. Las transacciones cubren ventas, recepciones y reembolsos; faltan pruebas automatizadas de concurrencia y recuperación para todos los flujos.
6. La suite contiene pruebas unitarias focalizadas y validación manual aislada; faltan integración automatizada y E2E.
7. El modo offline y la sincronización entre terminales todavía no existen.
8. No hay suspensión/recuperación de ventas, reimpresión ni envío digital de recibos.
9. Los datos de clientes y catálogo siguen siendo básicos; faltan CRM, variantes, modificadores, importación masiva y precios por tienda.
10. Los reportes son básicos; faltan análisis avanzados por periodo, margen, clientes, empleados y tiendas.
11. Las vistas se concentran en una aplicación Vue sin enrutamiento modular por dominio.
12. No existe facturación fiscal configurada por jurisdicción.
13. No hay integración real con procesadores de pago, terminales ni hardware.
14. Faltan rate limiting, MFA, recuperación segura de cuenta, controles CSRF revisados y despliegue HTTPS/monitorizado.

## 5. Arquitectura objetivo

### Frontend

- Vue 3 y TypeScript.
- Vue Router.
- Pinia.
- Componentes por dominio.
- Composables.
- Validación de formularios.
- Manejo global de errores.
- Cache y estado offline.
- PWA.
- Pruebas unitarias y E2E.

### Backend

- Express o NestJS.
- PostgreSQL.
- Prisma o ORM equivalente.
- Migraciones.
- Redis para colas y caché.
- Jobs para sincronización e informes.
- WebSockets para dispositivos y tiendas.
- S3 o almacenamiento compatible para archivos.
- Cola de trabajos para impresión e integraciones.

### Seguridad

- JWT corto y refresh tokens.
- RBAC.
- Auditoría.
- MFA.
- Política de contraseñas.
- Separación por tenants y tiendas.
- Logs sin datos sensibles.
- Encriptación de secretos.
- Tests de permisos.

## 6. Hoja de ruta revisada

### Prioridad 0: infraestructura y confiabilidad

1. Provisionar PostgreSQL y definir una migración versionada desde SQLite; validar respaldo, conversión y restauración antes del cambio.
2. Formalizar el aislamiento por tienda y quitar valores de tienda predeterminada codificados en ventas/inventario.
3. Automatizar pruebas de API para permisos, inventario, turnos, ventas y devoluciones; sumar E2E de caja y checkout.
4. Persistir sesiones, añadir rate limiting y fortalecer recuperación de cuentas, CSRF, cookies y despliegue HTTPS.

### Prioridad 1: completar operación comercial

1. Proveedores, órdenes de compra, recepción vinculada y transferencias multi-tienda.
2. Variantes, modificadores, SKU/barcode, costos, unidades y disponibilidad por tienda.
3. Pagos divididos, efectivo recibido, descuentos/promociones e impuestos configurables.
4. Ventas suspendidas/recuperables y recibos reimprimibles.
5. CRUD real de clientes en la UI, historial CRM y programa de puntos completo.
6. Administración de tiendas, empleados por ubicación y permisos granulares.

### Prioridad 2: informes y crecimiento

1. Informes filtrables y conciliables de ventas, devoluciones, empleados, clientes, stock y tiendas.
2. Exportaciones nativas PDF/Excel, informes programados y dashboard móvil.
3. API pública versionada, OAuth, webhooks y conectores contables/comerciales.

### Prioridad 3: canales y operación profesional

1. Integración con procesador/terminal de pago, idempotencia de cobros y conciliación.
2. Impresión, cajón, escáner, display de cliente y KDS.
3. PWA/POS móvil, modo offline, colas y sincronización multi-dispositivo.
4. Backups/restauración probados, monitorización, alta disponibilidad y cumplimiento por jurisdicción.

## 7. Criterios de finalización al 100 %

No debe considerarse una implementación completa únicamente por tener pantallas similares. Se requiere que cada dominio cumpla:

- Persistencia transaccional real.
- API documentada y validada.
- Permisos y roles.
- Auditoría.
- Recuperación ante fallos.
- Pruebas unitarias, integración y E2E.
- Sincronización multi-dispositivo.
- Operación offline controlada.
- Compatibilidad móvil.
- Procesamiento de pagos seguro.
- Hardware compatible.
- Informes verificables.
- Exportación e importación.
- Seguridad y privacidad.
- Despliegue repetible.

## 8. Conclusión

La aplicación tiene una base funcional en ventas, SQLite, autenticación/RBAC básicos, turnos, inventario directo, reembolsos parciales, reportes sencillos y conexión con Centro de Control IA. No equivale aún al POS/Back Office original: faltan compras, variantes, checkout avanzado, fidelización, operaciones multi-tienda reales, pagos/hardware, canales offline y controles de producción.

El principal bloqueo para una arquitectura compartida es provisionar PostgreSQL y diseñar el aislamiento por tienda. La siguiente entrega funcional, independiente de ese bloqueo, puede avanzar con órdenes de compra/transferencias y variantes/modificadores, acompañadas de pruebas automatizadas.
