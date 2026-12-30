# Análisis del estado actual — SaaS POS + Back Office

**Fecha de corte:** 25 de diciembre de 2026  
**Propósito:** determinar qué está implementado, qué está incompleto y qué bloquea una salida SaaS segura a producción en enero de 2027.  
**Alcance:** revisión del código, documentación y pruebas disponibles en el repositorio. No es una auditoría externa ni una validación de la instancia productiva.

## Conclusión ejecutiva

El repositorio ya contiene una capa SaaS sustancial: cuentas, membresías, sucursales por cuenta, catálogo de planes, suscripciones, consola superadministradora y varios controles de aislamiento por organización. La compilación de TypeScript y las pruebas actuales pasan.

**No se debe declarar listo para producción comercial.** En esta actualización se cerraron controles importantes de código: el webhook conserva el cuerpo raw y valida firmas; se aplica el acceso por suscripción y entitlements; hay límites para sucursales, usuarios y sesiones; se integró una pantalla de activación; y se reforzaron los scripts de respaldo/restauración. Aun así, siguen sin demostrarse el aislamiento HTTP completo, el pago real en Stripe ni la migración/restauración de la base persistente.

La valoración es: **controles SaaS de aplicación reforzados y pruebas locales aprobadas; lanzamiento productivo aún bloqueado por validaciones de staging, persistencia y operación.**

## Matriz de estado

| Área | Estado observado | Evaluación |
|---|---|---|
| POS y Back Office | Funciones existentes descritas en el README. El plan de lanzamiento reporta seis meses de uso en una panadería. | Base operativa prometedora; la duración y resultados del piloto son información comunicada, no verificada en esta revisión. |
| Cuentas y membresías | Esquemas para cuentas, usuarios y sucursales; carga de membresías y acceso a sucursales según rol. | Implementado parcialmente. La creación de cuenta se apoya en usuarios ya existentes o en la consola superadmin; no se encontró una ruta de alta pública de usuario/empresa. |
| Datos multiempresa | `account_id`, `tenantDataScope`, filtros por sucursal y migraciones de unicidad para varias tablas. Se han añadido controles a rutas con IDs. | Implementación amplia en código, pero falta demostrarla extremo a extremo con pruebas HTTP negativas y con datos persistentes migrados. |
| Unicidad por organización | Migraciones para categorías, descuentos, grupos de modificadores, proveedores, SKU, códigos de cliente, métodos de pago y sucursales. | Implementado en código. Resultado real en la base activa desconocido; debe respaldarse y comprobarse antes/después de arrancar la versión que ejecuta la migración. |
| Planes y derechos | Se inicializan planes Starter, Professional, Business y Enterprise; el middleware protege rutas operativas y comprueba entitlements. | Aplicados en el servidor; se requiere probar cada ruta/módulo con planes reales y revisar que los entitlements comerciales correspondan a lo vendido. |
| Suscripciones | Estados, periodos, pruebas de 14 días, Checkout y procesamiento de eventos de Stripe. | El webhook raw valida firma, serializa el procesamiento y deduplica eventos; Checkout mantiene suscripción incompleta hasta recibir un evento de Stripe con estado. Pruebas con firmas locales pasan; falta prueba end-to-end con Stripe de staging. |
| Activación y límites | Pantalla de activación para cuentas sin acceso, flujo de prueba/Checkout para administrador, límite de terminales, sucursales y usuarios. | Implementados. El límite de terminales se aproxima con sesiones vigentes; confirmar si esa definición coincide con la unidad comercial contratada. |
| Consola superadministradora | UI y rutas para cuentas, planes, suscripciones, métricas, suspensión y reactivación. | CRUD de cuentas/planes/suscripciones y lecturas principales verificados por HTTP en base temporal; falta prueba funcional en staging con una sesión real de superadmin. |
| Administración de organización | CRUD de empleados y sucursales, ajustes por cuenta y validaciones de sucursal. | Parcial. La gestión de roles de acceso personalizados usa rutas restringidas por `requireAdmin`, que excluye a usuarios SaaS; no equivale todavía a roles administrables por cada organización. |
| Persistencia productiva | `server/index.ts` crea una conexión SQLite a `server/pos.sqlite`; el modo producción exige configuración explícita para permitir SQLite. | Decisión de persistencia y recuperación pendiente de confirmar. Los scripts de PostgreSQL por sí solos no cambian el backend del servidor. |
| Backups y recuperación | El respaldo SQLite usa la API de backup en línea y valida integridad. La restauración es dry-run por defecto; aplicar requiere confirmación, servidor detenido y crea un respaldo de reversión. | El dry-run se probó con una base temporal. No se accedió a `server\pos.sqlite` ni se aplicó una restauración sobre datos persistentes. |
| Pruebas | 216 pruebas pasan; `npx tsc --noEmit` pasa. `npm run build` termina correctamente. | Incluye pruebas HTTP locales de CRUD superadmin, firmas válidas/inválidas, duplicados, ciclo de eventos Stripe, prueba única e inicialización de esquemas previos. Aún no cubre auditoría HTTP completa de aislamiento multiempresa ni servicios externos reales. |
| Despliegue y operación | PM2 y preflight de despliegue apuntan a `posdinamic.ssaxxon.com:4081`; el script comprueba configuración, prueba, backup, dry-run, reinicio y health check. Los Prices recurrentes de planes con importe fijo se crean en Stripe al primer Checkout y se reutilizan por lookup key. | No ejecutado contra el VPS. DNS/Nginx/TLS, secretos Live, Price personalizado de Enterprise, alertas, capacidad y restauración persistente aún requieren validación. |
| Comercial, legal y fiscal | El plan enumera precios, onboarding, términos, privacidad, CFDI y soporte como tareas. | Pendiente de confirmación fuera del código. No anunciar capacidades fiscales o compromisos no probados. |

## Hallazgos que requieren prioridad

### P0 — Bloqueantes antes de cobrar o anunciar suscripciones activas

1. **Probar aislamiento por organización mediante API.** Crear dos empresas en una base de pruebas; intentar GET, PUT, DELETE y asociaciones con IDs ajenos en catálogo, clientes, proveedores, impuestos, descuentos, empleados, recetas, compras, sucursales, pagos y reportes. Confirmar rechazo sin filtraciones indirectas de nombres, conteos o relaciones.
2. **Ensayar migración y recuperación en staging.** Respaldar la base con el servicio detenido; probar migraciones desde una copia temporal; validar `foreign_key_check`, índices y datos; ensayar una restauración completa y registrar evidencia. La base persistente no se inspeccionó ni modificó en esta tarea.
3. **Acordar la persistencia de producción.** El servidor aún instancia SQLite directamente y exige `POS_ALLOW_SQLITE_PRODUCTION=true` en modo producción. Mantener SQLite solo después de demostrar backup/restauración y aceptar sus límites; o implementar y validar realmente PostgreSQL en la aplicación. Los scripts actuales de PostgreSQL no cambian el backend del servidor.
4. **Prueba integral con Stripe de staging.** Verificar creación/reutilización de Prices al primer Checkout, HTTPS de `FRONTEND_URL`, firma de webhook, flujo de Checkout, periodo, reintentos, cancelación, renovación y estados de pago fallido con credenciales de prueba del entorno de staging. No se inspeccionaron valores de `.env`.
5. **Completar la auditoría multiempresa.** Los controles HTTP negativos sobre IDs ajenos siguen siendo requisito antes de comercializar, aunque haya filtros por organización y pruebas unitarias de membresía.

### P1 — Cierre antes de ampliar ventas

- Definir onboarding: actualmente la consola superadmin asigna cuentas a usuarios existentes; no se encontró un flujo público completo de registro de usuario y empresa.
- Habilitar o retirar explícitamente del alcance comercial la administración de roles personalizados por organización. La ruta global de roles requiere `requireAdmin`, que no admite usuarios con `tenantAccountId`.
- Revisar métricas comerciales: el cálculo de MRR incluye suscripciones `trialing`; distinguir pruebas gratuitas de ingresos recurrentes pagados antes de usarlo para decisiones o reportes comerciales.
- Verificar variables necesarias de Stripe en el entorno de staging/producción (`STRIPE_SECRET_KEY`, precio mensual por plan, secreto de webhook y `FRONTEND_URL`). No se inspeccionaron valores de `.env`.
- Ensayar respaldos y restauración completa, documentar RPO/RTO, monitoreo, alertas y responsable de incidentes.
- Confirmar dominio, TLS, política de privacidad, contrato, política de cancelación, soporte y tratamiento de CFDI con responsables correspondientes.
- Resolver la advertencia del bundle frontend de producción: el chunk JavaScript principal es de aproximadamente 955 kB minificado (Vite advierte sobre chunks mayores a 500 kB). No impide compilar, pero conviene medir el impacto en dispositivos objetivo.

## Validación efectuada para este análisis

- `npx tsc --noEmit`: correcto.
- `npm test`: 216 pruebas aprobadas, 0 fallidas.
- `npm run build`: correcto; Vite reporta advertencia por tamaño del chunk principal.
- `npx tsx --test server/saas-subscriptions.test.ts`: 10 pruebas aprobadas, incluidas solicitudes HTTP locales de CRUD superadmin, webhook y prueba SaaS.
- Ensayo de `db:restore:sqlite` en modo dry-run con una base SQLite temporal: validación aprobada, `restore_applied: false`.
- `git diff --check`: correcto.
- El árbol de trabajo contiene cambios modificados y archivos nuevos sin commit. Antes de desplegar se requiere revisar, integrar y etiquetar exactamente el conjunto que se validará.
- En la preparación de despliegue se comprobó solo la presencia de nombres de variables de `.env`, sin mostrar, copiar ni modificar sus valores; no se inspeccionó `server\pos.sqlite`, no se aplicaron migraciones productivas y no se ejecutó el modo `--apply` de restauración.

## Secuencia de salida recomendada

1. Ejecutar pruebas HTTP de aislamiento con dos organizaciones en una base de pruebas.
2. Probar Checkout y los ciclos de vida del webhook contra Stripe en staging con secretos de prueba y dominio HTTPS.
3. Ensayar migración/restauración usando copias temporales y resolver la persistencia productiva.
4. Ejecutar UAT con dos organizaciones aisladas y documentar resultados.
5. Completar onboarding, soporte, políticas comerciales y fiscalidad.
6. Sincronizar un commit limpio en `main`, completar en el VPS `.env` con claves Stripe Live y el Price ID de Enterprise, y ejecutar `scripts\deploy-vps.ps1`. El VPS conserva su `.env` y `server\pos.sqlite`; no sincronizar la base local encima.
7. Desplegar por cohorte pequeña con monitoreo, responsable de guardia y procedimiento de reversión.
8. Ampliar ventas únicamente después de cerrar los bloqueantes P0.

## Fuentes revisadas

- [Plan de lanzamiento a producción](./plan_lanzamiento_produccion_saas_pos_backoffice_enero_2027.md)
- [Análisis del modelo de negocio](./analisis_modelo_negocio_saas_pos_backoffice.md)
- [Servidor y rutas POS/Back Office](./server/index.ts)
- [Esquema, suscripciones y webhook SaaS](./server/saas-subscriptions.ts)
- [Pruebas SaaS](./server/saas-subscriptions.test.ts)
- [Preflight y despliegue VPS](./scripts/deploy-vps.ps1)
- [README y notas de despliegue](./README.md)
