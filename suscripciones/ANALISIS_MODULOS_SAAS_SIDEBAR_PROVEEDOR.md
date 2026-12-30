# Análisis: módulos SaaS no visibles para usuarios proveedor

## Alcance

Se revisó el flujo de autorización y presentación de módulos contratados:

```text
sesión del usuario
  -> GET /suscripciones/account/subscription
  -> resolución de cuenta SaaS
  -> suscripción y entitlements efectivos
  -> Pinia useSubscriptionStore
  -> reglas de visibilidad del sidebar
```

El objetivo de este análisis es explicar por qué un usuario general con rol
`proveedor` y `proveedor_id` puede seguir viendo el sidebar sin los módulos
incluidos en su plan. No se modificó el código ni la configuración de los
planes en este análisis.

## Hallazgo principal

La búsqueda de la cuenta en
[`suscripciones/repository/subscription.repository.js`](./repository/subscription.repository.js),
función `findAccountForUser`, aplica actualmente esta condición:

```sql
AND (
  (? IS NULL AND au.user_id = ?)
  OR (? IS NOT NULL AND ap.proveedor_id = ?)
)
```

Cuando la sesión tiene un `proveedor_id` —lo normal para un usuario con rol
`proveedor`— la condición solo acepta una cuenta encontrada en
`saas_account_providers`. En ese caso no se considera
`saas_account_users.user_id`, aunque el usuario sí pertenezca a la cuenta SaaS.

Por lo tanto, si falta la fila de asociación del proveedor, el servicio
`getForUser` no encuentra una cuenta y devuelve la proyección vacía:

```json
{
  "status": "expired",
  "plan": null,
  "access_allowed": false,
  "entitlements": {}
}
```

El frontend interpreta esa respuesta correctamente como ausencia de acceso y
oculta los módulos. Esto explica por qué un cambio solamente en la carga del
sidebar no resolvió el problema.

La sesión sí contiene `proveedor_id`: el login y `/auth/status` lo incluyen en
`req.session.user`, según [`routes/loginRoutes.js`](../routes/loginRoutes.js).
El endpoint
[`GET /suscripciones/account/subscription`](./subscription.routes.js) ya pasa
ese valor a `service.getForUser`. El punto que puede fallar es la resolución
de la cuenta y sus asociaciones.

## Flujo frontend revisado

En [`frontend_ssaxxon/src/components/Nav.vue`](../../frontend_ssaxxon/src/components/Nav.vue),
la carga de la suscripción espera que la sesión esté validada. Para el usuario
autenticado llama `subscription.load({ force: true })`.

En [`frontend_ssaxxon/src/stores/useSubscriptionStore.js`](../../frontend_ssaxxon/src/stores/useSubscriptionStore.js),
`canUseModule(feature)` solo permite mostrar el módulo cuando se cumplen todas
estas condiciones:

1. La consulta terminó (`loaded`).
2. La fuente es el backend.
3. `accessAllowed` es verdadero y la suscripción no venció.
4. `entitlements[feature]` está habilitado.

La función `puedeVerModulo` del sidebar mantiene esas reglas. No debe
concederse acceso solo por el rol `proveedor`; el rol identifica al usuario,
pero los módulos se determinan por los entitlements efectivos de su cuenta.

La UI puede ocultar un módulo cuando el backend responde vacío o sin
entitlements. El problema no parece ser que el sidebar no interprete un
entitlement válido: la respuesta de suscripción debe inspeccionarse primero.

## Causas adicionales que deben distinguirse

Una vez resuelta la cuenta, todavía hay que confirmar:

- Que exista una suscripción de esa cuenta en estado `active` o `trialing`.
- Que el plan esté activo.
- Que `saas_plan_entitlements` tenga filas habilitadas para los módulos que se
  esperan.
- Que no exista un override de cuenta que deshabilite el módulo.
- Que la respuesta de `/suscripciones/account/subscription` tenga
  `access_allowed: true` y entitlements con el nombre exacto que utiliza el
  frontend. Entre las claves usadas por la navegación están `local_service`,
  `connections`, `products`, `imports`, `shipping`, `ecommerce`, `ct`,
  `syscom` y `billing`.

El servicio también conserva temporalmente la proyección en Redis por cuenta.
La caché puede retrasar un cambio de asociación o configuración hasta su
invalidación o vencimiento; su duración configurada es de 120 segundos. No
explica por sí sola una ausencia persistente si la relación y los entitlements
son correctos.

## Consultas de diagnóstico

Ejecutar en la base usada por el módulo SaaS (`ssaxxon_ct_db`, por medio de
`ct/config/db_ct.js`). Sustituir `:USER_ID` y `:PROVIDER_ID` por los valores
correspondientes. Estas consultas son de solo lectura.

### 1. Comprobar asociaciones de usuario y proveedor

```sql
SELECT
  a.id AS account_id,
  a.nombre AS account_name,
  a.estado AS account_status,
  au.user_id,
  au.rol AS account_user_role,
  ap.proveedor_id
FROM saas_accounts a
LEFT JOIN saas_account_users au ON au.account_id = a.id
LEFT JOIN saas_account_providers ap ON ap.account_id = a.id
WHERE au.user_id = :USER_ID
   OR ap.proveedor_id = :PROVIDER_ID
ORDER BY a.id;
```

Resultado esperado: el usuario y el proveedor deben conducir a la cuenta que
posee el plan contratado. Si aparece una cuenta por `user_id` y no aparece una
fila para `proveedor_id`, la resolución actual puede no encontrarla.

### 2. Comprobar plan, estado y módulos configurados

```sql
SELECT
  a.id AS account_id,
  s.id AS subscription_id,
  s.status AS subscription_status,
  s.current_period_end,
  p.id AS plan_database_id,
  p.codigo AS plan_code,
  p.estado AS plan_status,
  pe.feature_key,
  pe.enabled,
  pe.limits_json,
  o.enabled AS account_override,
  o.expires_at AS override_expires_at
FROM saas_accounts a
LEFT JOIN saas_subscriptions s ON s.account_id = a.id
LEFT JOIN saas_plans p ON p.id = s.plan_id
LEFT JOIN saas_plan_entitlements pe ON pe.plan_id = p.id
LEFT JOIN saas_account_entitlement_overrides o
  ON o.account_id = a.id
 AND o.feature_key = pe.feature_key
 AND (o.expires_at IS NULL OR o.expires_at > CURRENT_TIMESTAMP)
WHERE a.id = :ACCOUNT_ID
ORDER BY s.created_at DESC, pe.feature_key;
```

Resultado esperado: suscripción `active` o `trialing`, plan `active`, y una fila
habilitada por cada módulo contratado.

### 3. Comprobar lo que recibe el frontend

Con el usuario autenticado, revisar en las herramientas de red del navegador
la respuesta de:

```text
GET /suscripciones/account/subscription
```

No compartir la cookie de sesión ni datos personales de la respuesta.

Interpretación:

| Respuesta | Punto a revisar |
|---|---|
| `account_id: null`, `plan: null`, `entitlements: {}` | Resolución de cuenta y asociaciones `saas_account_users` / `saas_account_providers`. |
| `account_id` válido, `access_allowed: false` | Estado de suscripción, vigencia y estado del plan. |
| `access_allowed: true`, `entitlements: {}` | Entitlements del plan o de la suscripción. |
| Entitlement esperado en `true`, pero módulo oculto | Clave exacta, estado de carga de Pinia y plantilla/condición específica del menú. |

El backend registra `subscription_state_returned` con `subscription_status`,
`access_allowed` y `current_period_end`; se recomienda correlacionar ese evento
con la petición del usuario.

## Corrección recomendada

La resolución debe preservar los dos vínculos existentes:

1. Priorizar una cuenta que corresponda exactamente al `proveedor_id` cuando
   existe esa asociación.
2. Mantener el acceso a la cuenta asociada directamente al usuario por
   `saas_account_users` cuando el modelo de la cuenta así lo permita y no haya
   una asociación de proveedor que identifique otra cuenta.
3. No permitir que un `proveedor_id` enviado por el cliente amplíe el acceso;
   se debe usar el valor de la sesión y respetar las validaciones de alcance
   del backend.

También se debe revisar que todos los flujos que crean o migran cuentas
mantengan de forma consistente ambas relaciones cuando correspondan. El seed
[`setup/seed-saas-user-provider.js`](../setup/seed-saas-user-provider.js)
crea tanto `saas_account_users` como `saas_account_providers`, pero eso no
demuestra que los registros reales del proveedor afectado tengan ambas filas.

No se recomienda habilitar módulos automáticamente para todo usuario de rol
`proveedor`: eso evitaría el filtro SaaS y podría conceder acceso fuera de la
cuenta contratante.

## Verificación posterior recomendada

Después de corregir las asociaciones o el criterio de resolución:

1. Confirmar que el `account_id` devuelto corresponde al proveedor autenticado.
2. Confirmar `access_allowed: true` y que `entitlements` contiene los módulos
   esperados.
3. Invalidar la caché `saas:entitlements:account:{accountId}:v1` o esperar su
   expiración.
4. Recargar la aplicación y comprobar que el sidebar muestra exactamente esos
   módulos.
5. Probar también un usuario de otro proveedor para asegurar que no recibe los
   entitlements de una cuenta ajena.

## Conclusión

El sidebar está subordinado a los entitlements entregados por backend. La
causa principal probable y directamente verificable es que la resolución
actual, al recibir `proveedor_id`, requiere la relación en
`saas_account_providers` y deja de considerar el vínculo de usuario en
`saas_account_users`. La consulta de red y las consultas SQL anteriores
permiten confirmar si esa ausencia explica el caso concreto o si, una vez
resuelta la cuenta, también faltan la suscripción activa o los entitlements
del plan.
