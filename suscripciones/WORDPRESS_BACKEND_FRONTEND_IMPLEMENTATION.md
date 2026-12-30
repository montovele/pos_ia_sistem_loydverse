# Implementación backend y conexión con el frontend: Administración WordPress

Esta guía convierte el contrato de [WORDPRESS_MANAGEMENT_BACKEND.md](./WORDPRESS_MANAGEMENT_BACKEND.md) en una lista de implementación y diagnóstico para habilitar el enlace **Administración WordPress** después de contratar un plan.

> Este repositorio contiene el backend y el contrato de integración. Los archivos de frontend enumerados más adelante pertenecen al cliente y deben verificarse/actualizarse en el repositorio frontend correspondiente. No se debe habilitar el enlace por una bandera local ni confiar en el nombre del plan enviado por el navegador.

## Estado de implementación backend

Implementado en el backend:

- `GET /suscripciones/account/wordpress-management/dashboard`, autenticado y con respuesta `Cache-Control: private, no-store`.
- La cuenta se resuelve desde el usuario de sesión. La sección requiere suscripción `active` o `trialing`, entitlement efectivo `wordpress_management` y una fecha `current_period_end` presente y futura. La fecha se evalúa de nuevo en cada solicitud, aunque la proyección de suscripción venga de Redis.
- Una cuenta puede tener varios productos activos; la proyección SaaS agrega sus entitlements y expone los contratos vigentes por separado en `subscription.contracted_plans`. El plan dentro de la respuesta WordPress corresponde al contrato que habilita `wordpress_management`, no necesariamente al producto más reciente de la cuenta.
- La ausencia de cuenta se responde con `200` de negocio y `unavailable_reason: "saas_account_not_found"`. Sin entitlement, suscripción no vigente o fecha final ausente se devuelve la sección oculta.
- Las rutas de cuenta para consultar estado del sitio y revelar credenciales WordPress exigen cuenta resuelta desde sesión, entitlement `wordpress_management` y fecha de fin futura; sus respuestas mantienen `no-store`. Las credenciales no se incluyen en el dashboard ni en el estado del sitio.
- Hay pruebas para suscripción activa, prueba vigente, expiración, fecha ausente, entitlement no relacionado y cuenta no asociada.

La vista del sidebar, el checkout y la navegación son responsabilidades del cliente frontend; este repositorio backend no los implementa. El endpoint informa si se debe mostrar la sección; no es un reemplazo para las guardas del router frontend.

## Resultado esperado

Al iniciar sesión con una cuenta que contrató un plan vigente que incluye el entitlement `wordpress_management`:

1. El backend resuelve la cuenta usando la sesión autenticada.
2. El backend confirma la suscripción vigente y su entitlement efectivo.
3. `GET /suscripciones/account/wordpress-management/dashboard` devuelve `enabled: true` y `sidebar.visible: true`.
4. El frontend muestra el enlace y abre `/administracion-wordpress`.
5. Si el acceso no existe, venció o fue cancelado, el endpoint devuelve `enabled: false`, `sidebar.visible: false` y `dashboard: null`.

## Contrato que debe conservarse

### Ruta

```http
GET /suscripciones/account/wordpress-management/dashboard
Accept: application/json
Cookie: <sesión autenticada>
```

El navegador no envía `account_id`, `plan_id`, fechas, estado de pago ni entitlements. La cuenta debe derivarse de la sesión y de las relaciones de cuenta ya existentes en el backend.

### Respuesta con acceso

```json
{
  "data": {
    "enabled": true,
    "sidebar": {
      "section_key": "wordpress-management",
      "label": "Administración WordPress",
      "visible": true
    },
    "managed": true,
    "managed_by": "administration",
    "management_label": "Este sitio está siendo administrado por el equipo de administración.",
    "subscription": {
      "status": "active",
      "plan": {
        "id": "wordpress-management-premium",
        "name": "Administración WordPress Premium"
      },
      "current_period_end": "2026-11-24T00:00:00.000Z",
      "is_expired": false
    },
    "dashboard": {
      "site": {
        "status": "active",
        "site_url": "https://tienda.example.com",
        "message": null,
        "last_updated_at": "2026-10-24T18:00:00.000Z"
      },
      "metrics": {
        "site_status": "active",
        "site_url_configured": true,
        "hosting_provider": "Proveedor de hosting",
        "hosting_expires_at": "2027-10-22",
        "wordpress_admin_access_configured": true,
        "last_updated_at": "2026-10-24T18:00:00.000Z"
      }
    }
  }
}
```

Los nombres del payload son `snake_case`, incluidos `sidebar.visible`, `current_period_end`, `site_url` y `hosting_provider`. El cliente frontend los normaliza a `camelCase`.

### Respuesta sin acceso

La ausencia de suscripción vigente, cuenta SaaS o entitlement es un resultado de negocio, no un error HTTP:

```json
{
  "data": {
    "enabled": false,
    "sidebar": {
      "section_key": "wordpress-management",
      "label": "Administración WordPress",
      "visible": false
    },
    "managed": false,
    "unavailable_reason": "wordpress_management_subscription_required",
    "subscription": {
      "status": "expired",
      "current_period_end": "2026-10-23T00:00:00.000Z",
      "is_expired": true
    },
    "dashboard": null
  }
}
```

Usar `unavailable_reason: "saas_account_not_found"` si la sesión es válida pero no se puede resolver una cuenta. Para una sesión inválida o vencida, conservar el `401` estándar. Los errores internos deben llegar al middleware de errores, no convertirse en `200` con un dashboard inventado.

## Trabajo requerido en el backend

### 1. Comprobar el almacenamiento de la suscripción comprada

Después del checkout o webhook de pago, verificar que la suscripción de la cuenta quede asociada al plan comprado y que su estado, periodo y entitlement efectivo se actualicen en las fuentes usadas por el servicio SaaS:

- La cuenta tiene relación válida con el usuario autenticado (`saas_account_users` o `saas_account_providers`, según corresponda).
- La suscripción de la cuenta se registra/proyecta como `active` o `trialing` sólo cuando corresponda.
- El plan tiene la fila de entitlement `wordpress_management` habilitada en `saas_plan_entitlements`.
- El entitlement se calcula desde la suscripción vigente; no basta con que el plan aparezca activo en el catálogo.
- El identificador de la cuenta asociado al pago coincide con la cuenta que el backend deriva desde la sesión.

No crear una suscripción, entitlement o asociación automáticamente desde el endpoint GET. Confirmar las columnas y reglas reales en las migraciones y servicios del backend; este frontend no define el esquema de la base de datos.

### 2. Implementar el servicio de autorización

Centralizar el cálculo para que el sidebar y cualquier ruta API protegida usen la misma regla. Pseudocódigo:

```js
async function getWordPressManagementDashboardForSession(sessionUser) {
  const account = await resolveSaasAccountFromSession(sessionUser)
  if (!account) return unavailable('saas_account_not_found')

  const subscription = await getEffectiveSubscription(account.id)
  const allowedStatuses = new Set(['active', 'trialing'])
  const periodEnd = subscription?.currentPeriodEnd
  const periodEndTimestamp = periodEnd ? new Date(periodEnd).getTime() : NaN
  const hasCurrentPeriod = Number.isFinite(periodEndTimestamp) &&
    periodEndTimestamp > Date.now()

  const hasWordPressEntitlement = await subscriptionHasEntitlement(
    account.id,
    'wordpress_management'
  )
  const enabled = Boolean(
    subscription &&
    allowedStatuses.has(subscription.status) &&
    hasCurrentPeriod &&
    !subscription.isExpired &&
    hasWordPressEntitlement
  )

  if (!enabled) return unavailableForSubscription(subscription)

  return buildAuthorizedDashboard(account, subscription)
}
```

Adaptar nombres y funciones al backend real. En particular:

- `resolveSaasAccountFromSession` debe usar la identidad de sesión, no parámetros del request.
- `subscriptionHasEntitlement` debe comprobar el entitlement efectivo de la suscripción/plan vigente.
- Si la fecha no existe, aplicar la política de suscripciones ya establecida por el backend; no asumir vigencia en esta ruta si el servicio SaaS requiere una fecha.
- Comparar timestamps en UTC y evaluar expiración en el momento de cada petición.
- No aceptar el entitlement `ct` u otro módulo como sustituto de `wordpress_management`.

### 3. Registrar la ruta en el router existente

Montar la ruta exactamente una vez, bajo el prefijo `/suscripciones`, sin duplicar el prefijo por router y aplicación. Usar el middleware normal de autenticación y los helpers de respuesta/errores del proyecto.

Pseudocódigo:

```js
router.get(
  '/account/wordpress-management/dashboard',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = await wordpressManagementService
      .getDashboardForSession(req.session.user)

    res
      .set('Cache-Control', 'private, no-store')
      .status(200)
      .json({ data })
  })
)
```

La ruta está implementada en `suscripciones/subscription.routes.js` y delega la regla al servicio `getWordPressManagementDashboardForUser` en `suscripciones/subscription.service.js`. La firma exacta de `requireAuth` y `asyncHandler` depende del servidor. Evitar duplicar reglas de autorización en el controlador. La respuesta autenticada debe ser `private, no-store`.

### 4. Proteger también las operaciones backend

Ocultar el enlace en el frontend es sólo una decisión de presentación. En cada endpoint que entregue datos protegidos o realice acciones de administración, exigir sesión y autorización backend con el entitlement `wordpress_management` cuando aplique. Resolver la cuenta del mismo modo que para el dashboard. Las rutas de estado del sitio y revelado de credenciales exigen `requireAuth -> resolveAccount -> requireEntitlement('wordpress_management')` y una fecha de fin futura (`requireCurrentPeriod: true`). Las rutas de administración SaaS conservan su autorización administrativa. Antes de añadir nuevas rutas WordPress, decidir explícitamente si requieren este entitlement y no confiar únicamente en el sidebar.

No devolver contraseñas, tokens, cookies ni credenciales WordPress. El indicador `wordpress_admin_access_configured` debe ser sólo booleano.

## Conexión con este frontend

El cliente actual vive en:

- `src/services/wordpressManagement.service.js`
- `src/stores/useWordPressManagementStore.js`
- `src/components/Nav.vue`
- `src/views/account/WordPressManagementView.vue`

El enlace del sidebar sólo se renderiza si las dos condiciones del endpoint son verdaderas:

```js
dashboard.enabled === true &&
dashboard.sidebar.visible === true
```

El frontend vuelve a consultar el estado al cambiar la identidad de sesión y al cargar/refrescar la suscripción. No se debe cambiar la condición para mostrar el enlace basándose sólo en `subscription.entitlements`, el nombre del plan o una variable local.

## Actualización para frontend: contratos múltiples y upgrades

El modelo de cuenta ya no debe tratar la suscripción como un único plan reemplazable. La cuenta puede contratar varios productos no relacionados, y esos contratos se mantienen separados. El frontend debe mostrar lo contratado usando la respuesta de la suscripción, no reconstruir la lista a partir del catálogo ni de una bandera local.

### Proyección de cuenta

`GET /suscripciones/account/subscription` devuelve la proyección de permisos vigentes. `contracted_plans` contiene cada contrato activo o en prueba con su propio estado, vencimiento e identificadores de features habilitadas. Los entitlements y límites superiores de la proyección agregan los de todos los contratos vigentes.

```json
{
  "data": {
    "status": "active",
    "access_allowed": true,
    "plan": {
      "id": "wordpress-management-premium",
      "name": "Administración WordPress Premium"
    },
    "contracted_plans": [
      {
        "id": "wordpress-management-premium",
        "name": "Administración WordPress Premium",
        "status": "active",
        "current_period_end": "2026-11-24T00:00:00.000Z",
        "cancel_at_period_end": false,
        "features": ["wordpress_management"]
      },
      {
        "id": "catalog-sync",
        "name": "Sincronización de productos",
        "status": "trialing",
        "current_period_end": "2026-11-30T00:00:00.000Z",
        "cancel_at_period_end": false,
        "features": ["ct"]
      }
    ],
    "entitlements": {
      "wordpress_management": true,
      "ct": true
    },
    "limits": {
      "support_hours": 3,
      "max_products": 5000
    }
  }
}
```

El campo `plan` se conserva por compatibilidad y representa el contrato vigente más reciente de la cuenta; para mostrar todos los productos, usar `contracted_plans`. El dashboard WordPress selecciona el contrato que incluye `wordpress_management`, que puede no ser el elemento indicado en el campo general `plan`.

Si se muestra el detalle individual de suscripciones de un proveedor, se puede consultar `GET /suscripciones/account/providers/:proveedorId/subscriptions`. El backend valida que ese proveedor esté relacionado con la cuenta del usuario autenticado.

### Comportamiento del checkout

El frontend sigue iniciando una compra con `POST /suscripciones/account/checkout`, enviando el código de catálogo en `plan_id` y un `Idempotency-Key` estable para cada intento lógico. La decisión de añadir o actualizar pertenece al backend:

| Contratación elegida | Comportamiento backend | Qué debe hacer el frontend |
| --- | --- | --- |
| Plan sin relación con los contratos vigentes | Crea una suscripción Stripe separada; no cancela ni reemplaza las otras. | Presentarla como un producto adicional. Al confirmarse el pago, refrescar las suscripciones y el dashboard. |
| Plan que comparte un entitlement habilitado con un contrato vigente y cuesta más por mes equivalente | Actualiza el Price de la suscripción Stripe relacionada, con prorrateo; no crea una segunda suscripción de esa línea. | Presentarlo como upgrade del producto correspondiente. No simular el nuevo plan como vigente antes de confirmar el pago. |
| Mismo plan ya contratado | Rechaza el checkout con `409 PLAN_ALREADY_CONTRACTED`. | Informar que el producto ya está contratado y actualizar la vista de contratos. |
| Plan relacionado que cuesta igual o menos | Rechaza con `409 PLAN_UPGRADE_REQUIRED`; no se interpreta como plan adicional. | Mostrar el rechazo y mantener el contrato actual. No reintentar con otra clave para eludir la regla. |
| No se puede comparar el precio del mismo grupo | Rechaza con `409 PLAN_PRICE_COMPARISON_UNAVAILABLE`. | Informar que requiere asistencia; no crear un contrato paralelo. |

La relación se determina por un entitlement habilitado compartido. La comparación usa importe equivalente mensual, misma moneda y el intervalo configurado (por ejemplo, el precio anual se divide entre 12). Si existen varias suscripciones relacionadas, el backend compara con la de mayor precio mensual equivalente.

La respuesta exitosa del checkout es `201` y contiene un `payment.client_secret`; no significa por sí sola que el upgrade ya se haya aplicado. Stripe puede dejar una actualización como pendiente de pago. El frontend debe conservar el producto actual hasta que el pago se confirme y luego volver a consultar:

1. `GET /suscripciones/account/subscription/refresh` para invalidar y reconstruir la proyección SaaS.
2. `GET /suscripciones/account/subscription` para actualizar la lista `contracted_plans` y los entitlements agregados.
3. `GET /suscripciones/account/wordpress-management/dashboard` para determinar nuevamente la visibilidad y contenido del panel WordPress.

No quitar manualmente la contratación anterior del store al iniciar checkout. Al confirmar un upgrade, la misma línea se refleja con el plan nuevo; los productos no relacionados deben seguir en `contracted_plans`. Las filas canceladas/vencidas no se eliminan de la base de datos, pero no forman parte de `contracted_plans` ni conceden acceso.

### Refrescos y estado de usuario

- Al cargar la sesión, tomar la respuesta actual del backend como fuente de `contracted_plans`.
- Después de una confirmación de pago, volver a consultar backend; el webhook actualiza el contrato y sus entitlements.
- En un fallo o pago pendiente, conservar la proyección vigente y mostrar el estado del pago devuelto por Stripe; no habilitar features basándose en el plan solicitado.
- Al cerrar sesión o cambiar de cuenta, limpiar `contracted_plans`, entitlements y dashboard WordPress anteriores para evitar mostrar datos de otra identidad.
- La sección WordPress se decide con `dashboard.enabled === true && dashboard.sidebar.visible === true`, no por la presencia de un producto en `contracted_plans` sin consultar el endpoint del dashboard.

El backend no implementa una pantalla de comparación ni decide el texto promocional del checkout. El frontend puede indicar que un plan no relacionado se agrega como producto y que un plan relacionado de mayor precio actualiza el contrato existente, pero la respuesta del servidor y el estado confirmado de Stripe son autoritativos.

### URL del backend

El servicio construye la URL como:

```js
`${import.meta.env.VITE_API_URL || ''}/suscripciones/account/wordpress-management/dashboard`
```

En desarrollo y producción, comprobar que `VITE_API_URL` apunta a la API que realmente monta el router de suscripciones. Si se deja vacío, la petición va al mismo origen del frontend. La configuración actual de Vite no declara un proxy de API.

Requisitos de sesión entre orígenes:

- La petición ya envía `credentials: 'include'`.
- El backend debe permitir el origen exacto del frontend con `Access-Control-Allow-Credentials: true`; no usar `*` junto con credenciales.
- La cookie debe tener configuración compatible con los dominios, HTTPS y políticas `SameSite` usados por los entornos.
- La ruta no debe responder HTML de una página de login ni una redirección que termine como `200`; devolver `401` JSON cuando no exista sesión.
- Responder JSON con `Content-Type: application/json` y evitar caché de respuestas autenticadas.

No copiar secretos de `.env` a este documento ni al navegador. `VITE_*` se publica en el bundle y sólo debe contener valores que sea seguro exponer, como una URL pública de API.

## Diagnóstico cuando se contrató el plan, pero falta el enlace

En DevTools → **Network**, con la cuenta afectada:

1. Recargar la aplicación y localizar `wordpress-management/dashboard`.
2. Verificar que la petición devuelve `200`, no un `404`, `401`, `5xx` o una redirección.
3. Verificar que la respuesta tiene el envoltorio `{ "data": ... }`.
4. Comprobar `data.enabled` y `data.sidebar.visible`.
5. Si cualquiera es `false`, revisar en backend: usuario → cuenta SaaS → suscripción efectiva → vigencia → entitlement `wordpress_management`.
6. Si la respuesta tiene ambas banderas en `true` pero no aparece el enlace, inspeccionar errores de consola, confirmar que se está ejecutando el build actualizado y comprobar el store `wordpressManagement`.
7. Si no hay petición, revisar que `authStore.user` se haya cargado y que la vista/sidebar esté usando el mismo Pinia.

Con `curl`, usar una cookie de sesión de prueba autorizada y no pegarla en tickets, logs públicos ni este documento:

```powershell
curl.exe -i `
  -H "Accept: application/json" `
  -H "Cookie: <cookie-de-sesion-de-prueba>" `
  "<API_BASE>/suscripciones/account/wordpress-management/dashboard"
```

Interpretación rápida:

| Resultado | Qué revisar |
| --- | --- |
| `200`, ambas banderas `true` | El backend habilitó el acceso; revisar cliente, consola y estado del store. |
| `200`, ambas banderas `false` | Asociación usuario/cuenta, suscripción, fechas o entitlement efectivo. |
| `401` | Cookie/sesión, dominio, `SameSite`, HTTPS y configuración CORS con credenciales. |
| `404` | Registro/montaje del router y prefijo `/suscripciones`; confirmar que no esté duplicado. |
| `5xx` | Logs backend y resolución de relaciones/consulta del servicio; no ocultar como acceso denegado. |
| HTML o redirección | URL base equivocada, proxy/deployment o middleware de sesión que redirige en vez de devolver JSON. |

## Pruebas de aceptación

### Backend

- Usuario autenticado con una cuenta y suscripción `active` vigente que contiene `wordpress_management`: `200`, `enabled: true`, `sidebar.visible: true` y dashboard.
- Mismo caso con estado `trialing` vigente: acceso habilitado.
- Plan activo en catálogo, pero sin una suscripción efectiva para la cuenta: acceso deshabilitado.
- Suscripción vencida por fecha aunque el proveedor de pagos aún la reporte `active`: acceso deshabilitado.
- Suscripción cancelada/inactiva, entitlement ausente o sólo entitlement `ct`: acceso deshabilitado.
- Usuario autenticado sin cuenta SaaS asociada: `200` con `saas_account_not_found`.
- Sin sesión: `401`.
- Error de base de datos/servicio: error estándar del servidor, nunca dashboard exitoso ni permiso concedido.
- Pruebas de aislamiento: el usuario no puede consultar datos de otra cuenta alterando query, body o headers.

### Frontend

- Con payload autorizado, aparece **Administración WordPress** en el sidebar y el enlace navega a `/administracion-wordpress`.
- Al recibir `enabled: false` o `sidebar.visible: false`, el enlace no aparece.
- Al fallar la consulta, el frontend muestra/trata el error sin convertirlo en acceso válido.
- Tras checkout/refresh, una nueva respuesta autorizada actualiza el sidebar sin cerrar sesión.
- Al cambiar o cerrar sesión, se limpia el dashboard anterior para no mostrar datos de otra cuenta.
- Nunca se muestran credenciales o secretos desde el dashboard.

## Orden recomendado de implementación y despliegue

1. Confirmar los registros de entitlement y suscripción de la cuenta que hizo la compra.
2. Backend: servicio, endpoint, autorización de revelado de credenciales y pruebas implementados en este repositorio.
3. Configurar origen API, cookies y CORS para cada ambiente.
4. Probar la respuesta autenticada directamente antes de probar el sidebar.
5. En el repositorio frontend, conectar la consulta autenticada al store, renderizar el enlace sólo cuando ambas banderas sean `true`, proteger la vista y limpiar el estado al cerrar/cambiar sesión.
6. Verificar que checkout/refresh del cliente fuerce una nueva consulta del dashboard.
7. Desplegar ambos proyectos e iniciar sesión nuevamente para confirmar el flujo completo.

No se debe marcar la integración completa como funcional sólo porque el frontend compile o porque exista una suscripción en el catálogo. La prueba decisiva del backend es que el endpoint autenticado resuelva la cuenta compradora y devuelva `enabled: true` y `sidebar.visible: true` para esa sesión; la prueba integral incluye además el sidebar y la ruta frontend.
