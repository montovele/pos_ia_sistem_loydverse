# Backend del panel de administración WordPress

## Objetivo

Exponer al frontend la visibilidad del apartado «Administración WordPress» y los indicadores operativos disponibles para la tienda de la cuenta. El apartado solo se muestra cuando la cuenta tiene una suscripción `active` o `trialing` vigente con el entitlement `wordpress_management`.

La administración WordPress es independiente de la suscripción de sincronización de productos. El entitlement `ct` u otros entitlements no habilitan este panel.

## Fuente de autorización

- Catálogo: `saas_plans`.
- Permiso del plan: `saas_plan_entitlements.feature_key = 'wordpress_management'`.
- Contratación vigente: `saas_subscriptions`, proyectada por el servicio SaaS.
- Acceso del usuario: cuenta derivada de `req.session.user.id` y, cuando aplique, del `proveedor_id` de la sesión a través de `saas_account_users` y `saas_account_providers`.
- Estado operativo y datos existentes de la web: `saas_account_website_status`, hosting y configuración de acceso WordPress.

El navegador no envía `account_id`, `plan_id`, fechas de vigencia ni permisos para decidir la visibilidad. El backend comprueba el estado y vencimiento de la suscripción y el entitlement efectivo; no basta con que el catálogo del plan esté activo.

## Endpoint para sidebar y dashboard

`GET /suscripciones/account/wordpress-management/dashboard`

Requiere sesión autenticada. Resuelve la cuenta desde el usuario autenticado. Responde `200` con `{ "data": ... }` si la cuenta no tiene el plan, no hay cuenta SaaS o la suscripción está vencida/cancelada. En esos casos, `sidebar.visible` y `enabled` son `false`, y `dashboard` es `null`. Esto permite que el frontend oculte el apartado sin inferir reglas de negocio.

### Panel habilitado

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
      "contracted_plans": [
        {
          "id": "wordpress-management-premium",
          "name": "Administración WordPress Premium",
          "status": "active",
          "current_period_end": "2026-11-24T00:00:00.000Z",
          "cancel_at_period_end": false,
          "features": ["wordpress_management"]
        }
      ],
      "current_period_end": "2026-11-24T00:00:00.000Z",
      "is_expired": false
    },
    "dashboard": {
      "site": {
        "status": "maintenance",
        "site_url": "https://tienda.example.com",
        "message": "Actualización programada",
        "last_updated_at": "2026-10-24T18:00:00.000Z"
      },
      "metrics": {
        "site_status": "maintenance",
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

Las métricas corresponden a metadatos y estado registrados por el equipo. Actualmente no representan mediciones automáticas de uptime, velocidad, visitas, ventas, errores en vivo ni vulnerabilidades; estos datos requieren una integración de monitoreo separada.

### Apartado oculto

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

`unavailable_reason` puede ser:

- `wordpress_management_subscription_required`: falta el entitlement vigente o la suscripción está inactiva/vencida.
- `saas_account_not_found`: no hay una cuenta SaaS asociada al usuario de la sesión.

Ante errores de sesión se conserva el `401` estándar. Los errores operativos pasan al middleware de errores de Express; el backend no entrega un dashboard con forma de éxito si no puede resolver el acceso.

## Regla de visibilidad y expiración

La sección se habilita únicamente si se cumplen todas estas condiciones:

1. Existe una cuenta SaaS accesible desde la sesión.
2. El estado de la suscripción es `active` o `trialing`.
3. Existe `current_period_end` y el periodo no ha vencido.
4. El entitlement efectivo `wordpress_management` está habilitado.

Si falta `current_period_end`, el backend deniega el panel porque no puede confirmar que la membresía mensual esté vigente. La expiración se vuelve a calcular en cada petición, incluso cuando la proyección de suscripción se obtiene de Redis. El endpoint responde `Cache-Control: private, no-store`.

El frontend debe usar `data.sidebar.visible` para renderizar la sección. Debe volver a consultar el endpoint al iniciar sesión y actualizar el estado después del checkout, refresh de suscripción o renovación. La respuesta cambia a `visible: false` al vencer el periodo, aunque el estado externo tarde en actualizarse, porque el backend evalúa `current_period_end`.

El backend es la autoridad; ocultar el enlace en el cliente no reemplaza la autorización de las rutas protegidas con `requireEntitlement('wordpress_management')`. Los endpoints de cuenta para consultar estado del sitio y revelar credenciales WordPress requieren cuenta resuelta desde sesión, entitlement de administración y fecha de fin futura. Sus respuestas son `no-store`; el endpoint de credenciales nunca debe almacenar respuestas en caché. Las rutas administrativas SaaS mantienen su autorización de administrador.

## Fuera de alcance

- Este endpoint no crea ni modifica suscripciones ni entitlements.
- No revela contraseñas ni credenciales WordPress. Solo informa si existe acceso configurado.
- No realiza pruebas activas contra el sitio o el hosting.
- No procesa métricas de tráfico, ventas o rendimiento.
- No modifica la sección administrativa de estado del sitio ni los flujos de sincronización de productos.
