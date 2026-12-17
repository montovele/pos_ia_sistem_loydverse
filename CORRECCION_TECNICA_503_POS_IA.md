# Corrección técnica del HTTP 503 en consultas IA del POS

**Fecha:** 6 de diciembre de 2026  
**Sistema:** Lloydverse POS (`pandemana.ssaxxon.com`) y Centro de Control IA  
**Estado:** corregido y verificado el 6 de diciembre de 2026. El POS autentica contra Centro IA local, la credencial de reportes está cargada y el conector tiene las cinco operaciones documentadas.

## 1. Resumen ejecutivo

Al consultar IA desde el POS, el navegador muestra:

```text
POST /api/office-systems/query → HTTP 503
```

La API de salud pública del POS respondió HTTP `200`, pero una solicitud sin autenticación al endpoint de reportes `backoffice-summary` respondió HTTP `503`. En el middleware de reportes de Lloydverse, el código devuelve `503` cuando no hay credenciales válidas cargadas desde `POS_AI_READ_CREDENTIALS`. El servicio de salud por sí solo no confirma que la autorización de reportes esté configurada.

La ruta del POS `/api/office-systems/query` reenvía la consulta al Centro de Control IA, y este consulta la operación GET del POS. Por eso el 503 puede propagarse desde el endpoint de reportes. La prueba pública sin autenticación no accedió a datos comerciales.

## 2. Evidencia y causa

Comprobaciones realizadas sin enviar credenciales:

| Comprobación | Resultado | Interpretación |
|---|---:|---|
| `GET https://pandemana.ssaxxon.com/api/health` | `200` | Express está disponible. No valida las credenciales de reportes. |
| `GET https://pandemana.ssaxxon.com/api/ai/reports/backoffice-summary?date=2026-12-05&store_id=SUC001` sin Bearer | `503` | Compatible con la lista de credenciales de lectura ausente o vacía en el proceso Express que atendió la solicitud. |

El middleware `requireAiReadToken` comprueba primero `aiReadCredentials`. Si la lista está vacía, devuelve `503`; con una lista cargada pero sin Bearer válido, devuelve `401`. La variable `POS_AI_READ_TOKEN` por sí sola no configura la lista ni autoriza consultas.

La conexión **POS Operaciones** se muestra registrada con cinco operaciones. El documento [OPERACIONES_IA_EXISTENTES.md](./OPERACIONES_IA_EXISTENTES.md) confirma que `sales-by-area` no está implementada y no debe registrarse.

## 2.1 Diagnóstico actualizado — 6 de diciembre de 2026

La comprobación inicial detectó estos bloqueos:

| Comprobación | Resultado | Conclusión |
|---|---:|---|
| Token del `.env` anterior contra `GET http://127.0.0.1:9500/api/status` | `401` | El `.env` tenía un token de servicio distinto al configurado en Windows. |
| Catálogo de `127.0.0.1:9500` | `POS Operaciones` tenía 4 operaciones | Faltaba `backoffice-summary`; el código actual espera las 5 operaciones documentadas. |
| Reporte local con Bearer y fecha deliberadamente inválida | `503` | `POS_AI_READ_CREDENTIALS` no estaba cargada en Express. |

Se aplicaron estas correcciones:

- Se alineó el valor privado de `POS_CENTRAL_SERVICE_TOKEN` en `.env` con el entorno de usuario de Windows, que es el valor aceptado por el Centro IA local.
- Con autorización del usuario, se configuró `POS_AI_READ_CREDENTIALS` en el entorno de usuario y en `.env` con el alias local `pandemana-local` y las sucursales autorizadas `[1,4]`. No se reutiliza este alias para el SaaS multiempresa.
- Con autorización del usuario, se reemplazó el conector local antiguo por la configuración actual de cinco operaciones. No se modificaron reportes ni datos del POS.
- Se reinició Express mediante su supervisor habitual para cargar la credencial.

Verificación posterior, sin consultar ni mostrar datos comerciales:

| Comprobación | Resultado | Interpretación |
|---|---:|---|
| `GET http://127.0.0.1:9500/api/status` con la credencial de usuario | `200` | Centro IA local disponible y autenticación POS → Centro correcta. |
| Catálogo local `POS Operaciones` | 5 operaciones | Incluye `backoffice-summary` y las cuatro operaciones anteriores. |
| `GET /api/health` después del reinicio | `200` | Express recuperó correctamente bajo el supervisor. |
| Reporte local sin Bearer, fecha inválida | `401` | La ruta está protegida y ya carga credenciales. |
| Reporte local con Bearer autorizado, fecha inválida | `400` | Token reconocido; el middleware pasó a validar los parámetros. |

No se ejecutó una consulta real al modelo ni se guardó un reporte de prueba, para evitar leer o persistir información comercial sin necesidad. La conexión y la autorización quedaron verificadas; el siguiente paso es que un usuario autorizado pruebe una consulta desde el POS.

## 3. Flujo que debe funcionar

```text
Navegador del POS, con sesión de usuario
  → POST /api/office-systems/query
  → Express valida usuario y sucursales permitidas
  → Express reenvía la consulta al Centro de Control IA configurado
  → Centro de Control IA ejecuta únicamente operaciones GET registradas
  → POS valida el Bearer, la organización y el alcance de sucursal
  → Express devuelve un reporte JSON agregado
  → modelo local analiza ese reporte
```

En Lloydverse, `CENTRAL_AI_URL` tiene por defecto `http://127.0.0.1:9500`. La documentación de publicación sitúa `centrodecontrol.ssaxxon.com` en el puerto local `9502`. Se debe confirmar que **POS Operaciones está registrado en la misma instancia de Centro IA a la que Lloydverse reenvía las consultas**; registrar una conexión en el panel público no demuestra que exista en el catálogo local del puerto `9500`.

## 4. Variables y credenciales: no confundir sus propósitos

### 4.1 `POS_AI_READ_CREDENTIALS` — autorización de reportes en Express POS

Debe existir en el entorno que realmente inicia Express en Pandemana. Contiene una lista JSON; cada entrada vincula una organización con un token único y sus IDs numéricos de sucursales autorizadas.

Formato ilustrativo, con marcadores que deben reemplazarse fuera de este documento:

```dotenv
POS_AI_READ_CREDENTIALS=[{"organization_id":"<ID_ORGANIZACION>","token":"<TOKEN_BEARER_UNICO>","store_ids":[1,2]}]
```

Validaciones aplicadas por Lloydverse:

- `organization_id`: de 1 a 120 caracteres; solo letras, números, punto, guion, guion bajo o dos puntos.
- `token`: entre 32 y 512 caracteres.
- `store_ids`: entre 1 y 100 IDs enteros positivos, únicos y dentro del alcance autorizado.
- No reutilizar un mismo token entre organizaciones.
- Los IDs de `store_ids` son numéricos (`[1,2]`); el filtro de la API usa códigos como `SUC001`, que se traducen al ID numérico correspondiente.

No usar una lista vacía, JSON inválido, IDs de sucursal inventados ni un token compartido entre organizaciones.

### 4.2 `POS_AI_READ_TOKEN` — token seleccionado para el conector

El valor usado como Bearer por la integración debe coincidir exactamente con el `token` de una entrada autorizada en `POS_AI_READ_CREDENTIALS`. Si se usa el registro automático del POS, `POS_AI_READ_TOKEN` también debe apuntar a esa entrada.

En una integración `bearer_env`, el nombre guardado en `token_env` debe existir en el entorno del **proceso servidor de Centro IA** y contener ese mismo token. El nombre de variable no es el secreto; nunca escribir el valor en el formulario de nombre de variable.

### 4.3 `POS_CENTRAL_SERVICE_TOKEN` — autenticación POS → Centro IA

Es un secreto distinto, usado por Express para autenticarse ante el Centro de Control IA local. No sustituye a `POS_AI_READ_CREDENTIALS` ni al Bearer que el Centro IA envía al POS.

No imprimir, registrar ni compartir el valor de ninguna de estas variables. No guardarlas en Vue, en este documento, en Git, capturas ni tickets.

## 5. Procedimiento de corrección

1. **Confirmar la organización y el alcance.** Obtener el ID real de organización y los IDs numéricos de las sucursales que esa organización puede consultar. No asumirlos a partir del nombre visible `pandemana`.
2. **Emitir una credencial de solo lectura por organización.** Entregarla mediante el canal seguro aprobado; incluirla en `POS_AI_READ_CREDENTIALS` con sus `store_ids` autorizados.
3. **Alinear el Bearer del conector.** Comprobar en el servidor Centro IA que la variable indicada por `token_env` tiene el mismo token de esa entrada. No basta con que el campo del conector muestre “Bearer · entorno”.
4. **Revisar el destino de Centro IA.** Confirmar `CENTRAL_AI_URL` del proceso Express y consultar su catálogo de integraciones. Lloydverse usa `127.0.0.1:9500` por defecto; verificar que la integración exista en esa misma instancia, no solo en el panel público.
5. **Reiniciar los servicios afectados mediante su supervisor habitual.** Express debe cargar `POS_AI_READ_CREDENTIALS`; Centro IA debe cargar el Bearer del conector y `POS_CENTRAL_SERVICE_TOKEN`. No iniciar una segunda instancia ni publicar puertos locales en Internet.
6. **Validar sin credenciales primero.** Repetir el GET de reporte sin `Authorization`, usando una fecha real y el código de una sucursal de prueba autorizada:
   - esperado: `401` si la lista de credenciales ya está cargada;
   - si sigue devolviendo `503`, detener las consultas y revisar el entorno efectivo del proceso Express, su JSON y el reinicio.
7. **Validar con sesión y alcance autorizados.** Desde Lloydverse, probar primero `backoffice-summary` con `date` real y un `store_id` al que la cuenta iniciada tenga acceso. Comparar los campos agregados con el POS. No habilitar datos reales a más operaciones hasta aprobar esta prueba.

La solicitud sin Bearer del paso 6 debe rechazar el acceso y no devolver datos. La consulta autenticada sí puede contener información comercial y solo debe realizarla una persona con autorización para esa organización y sucursal.

## 6. Operaciones y límites

Usar solo las operaciones documentadas como implementadas y con método `GET`:

| ID | Ruta relativa | Parámetros | Nota |
|---|---|---|---|
| `backoffice-summary` | `backoffice-summary` | `date`, `store_id` | Recomendado como primera validación; devuelve datos agregados y omite datos personales. |
| `sales-daily` | `sales-daily` | `date`, `store_id` | Requiere un snapshot diario existente; revisar sus limitaciones antes de uso financiero. |
| `cash-closures` | `cash-closures` | `date`, `store_id` | Revisar totales, diferencias, estados y fechas. |
| `inventory-status` | `inventory-status` | `date`, `store_id` | Revisar alcance por sucursal y limitaciones del inventario. |
| `operations-status` | `operations-status` | `date`, `store_id` | Revisar los conteos devueltos para la sucursal. |

`date` debe ser una fecha real en formato `YYYY-MM-DD`. `store_id` debe representar una sucursal activa y autorizada. No registrar `sales-by-area` hasta que exista una implementación y pruebas.

## 7. Interpretación de errores

| HTTP | Interpretación probable | Acción |
|---:|---|---|
| `200` en `/api/health` | API viva únicamente. | Continuar con la prueba de autenticación; no asumir que reportes están configurados. |
| `503` antes de validar el Bearer | `POS_AI_READ_CREDENTIALS` ausente/vacía en el proceso que atiende la solicitud, o servicio upstream no disponible. | Comprobar el entorno efectivo y revisar el cuerpo JSON del error sin compartir secretos. |
| `401` en el endpoint de reportes | Lista cargada, pero token ausente o no coincide con ninguna entrada. | Alinear el Bearer del conector con el token de la organización. |
| `403` | Sucursal fuera del alcance, credencial de otra organización o usuario sin acceso. | Corregir permisos; no probar otras sucursales al azar. |
| `400` | Formato de fecha, sucursal o parámetros inválidos. | Corregir solo los filtros documentados. |
| `404` en `sales-daily` | No existe snapshot para esa fecha/sucursal. | Generar el reporte por el flujo operativo autorizado; no cambiar el GET para escribir. |
| `502` o `504` | Error de conexión, respuesta externa inválida o timeout. | Revisar la respuesta sanitizada y el servicio upstream. |

La ruta `POST /api/office-systems/query` puede reenviar el estado HTTP del Centro IA. Revisar el mensaje JSON de respuesta y la configuración del POS y Centro IA para distinguir un 503 del endpoint de reportes de un 503 del servicio central.

## 8. Criterios de cierre

- [ ] `POS_AI_READ_CREDENTIALS` está cargada y validada en el proceso Express de Pandemana.
- [ ] El token del conector coincide con una sola credencial de la organización.
- [ ] `store_ids` contiene solo sucursales autorizadas y activas.
- [ ] El POS reenvía la consulta al Centro IA esperado y esa instancia contiene `POS Operaciones`.
- [ ] Sin Bearer, el endpoint devuelve `401` y no datos.
- [ ] Con usuario, token y sucursal autorizados, `backoffice-summary` devuelve `200`.
- [ ] Se comprobaron agregación, sucursal, fecha, moneda y ausencia de datos personales.
- [ ] No se compartieron secretos ni se habilitaron métodos de escritura.

**Estado actual:** salud POS `200`, estado de Centro IA `200`, autorización del reporte verificada y catálogo local completo. No se modificaron datos comerciales.

## Referencias técnicas

- [Operaciones IA existentes](./OPERACIONES_IA_EXISTENTES.md)
- [Guía de conexión IA Back Office](./GUIA_CONEXION_IA_BACKOFFICE.md)
- [Publicación del POS y Centro de Control](./actualizacion_pos_centro_control_publico.md)
- [Lloydverse: servidor Express](../../lloydverse/server/index.ts)
- [Lloydverse: validación de credenciales](../../lloydverse/server/ai-report-auth.ts)
- [Lloydverse: pruebas de credenciales](../../lloydverse/server/ai-report-auth.test.ts)
