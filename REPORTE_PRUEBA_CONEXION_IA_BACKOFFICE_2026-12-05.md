# Reporte de prueba: conexión IA → Lloydverse Back Office

**Fecha de revisión:** 5 de diciembre de 2026  
**Hora de comprobación pública:** 16:02 hora local (17:02 UTC aprox.)  
**Resultado general:** No aprobada; falta configurar credenciales de lectura en el servidor POS.

**Revalidación de la incidencia:** `/api/health` público responde `200`, pero
`/api/ai/reports/backoffice-summary` sin credenciales responde `503` con
`No hay credenciales de lectura para IA con alcance configurado.` Esto confirma
que el POS está accesible, pero Express no tiene `POS_AI_READ_CREDENTIALS`
cargadas. Centro de Control IA traducía ese `503` a `502`; el cambio local
conserva el estado HTTP externo, y se verá tras reiniciar/desplegar Centro de
Control IA. Este cambio no instala credenciales en el servidor POS.

## Resumen ejecutivo

Se verificaron los servicios locales y públicos, el rechazo seguro de solicitudes sin autenticación, las pruebas automatizadas relevantes y el build de Lloydverse POS. La disponibilidad básica está confirmada, pero todavía no se puede validar una consulta autenticada a `backoffice-summary`: el endpoint público devuelve `503` porque Express no tiene credenciales de lectura para IA configuradas.

No se modificaron datos de negocio ni se intentó configurar o divulgar credenciales. La consulta probada fue anónima y de solo lectura.

## Resultados

| Comprobación | Resultado | Observaciones |
|---|---|---|
| POS local `http://127.0.0.1:4174/api/health` | **HTTP 200** | Servicio informado: `lloydverse-pos-api`. |
| Centro IA local `http://127.0.0.1:9500/` | **HTTP 401** | Esperado sin sesión autenticada. |
| Administración local `http://127.0.0.1:9501/` | **HTTP 200** | Página disponible. |
| Panel público local `http://127.0.0.1:9502/` | **HTTP 200** | Página disponible. |
| POS público `https://pandemana.ssaxxon.com/api/health` | **HTTP 200** | Servicio informado: `lloydverse-pos-api`. |
| Puertos locales `4174`, `9500`, `9501`, `9502` | **En escucha** | Vinculados a `127.0.0.1`, no a todas las interfaces. |
| Reporte público sin credenciales | **HTTP 503** | El servidor indica que no hay credenciales de lectura para IA con alcance configurado. |
| Pruebas automatizadas POS | **54/54 pasaron** | Incluyen autorización, agregación y protección de datos personales. |
| Build de Lloydverse POS | **Correcto** | Vite completó la compilación de producción. |
| Pruebas específicas de autenticación y reporte IA | **4/4 pasaron** | Tres pruebas de credenciales/sucursal y una prueba de agregación sin PII ni escrituras. |
| Prueba autenticada desde Centro de Control IA | **No ejecutada** | Requiere el Bearer organizado y su configuración en SaaS. |

## Interpretación del bloqueo

La respuesta `503` del reporte coincide con la condición del servidor POS cuando `POS_AI_READ_CREDENTIALS` no contiene credenciales. Por ello, aún no se han podido confirmar:

- que un token Bearer válido sea aceptado;
- que el token tenga acceso a la sucursal elegida;
- que la sucursal esté activa y dentro de `store_ids`;
- la respuesta real del reporte, su periodo y sus módulos;
- la aparición de la operación en la organización SaaS y en **IA Back Office**.

La variable `POS_AI_READ_CREDENTIALS` no estaba presente en el entorno de la sesión de comprobación. El `503` público confirma que el servicio consultado tampoco tiene credenciales de lectura cargadas para este endpoint.

## Pruebas automatizadas

Las pruebas POS verificaron que el resumen se limita a la sucursal autorizada, agrega indicadores, omite datos personales y no escribe en las tablas de negocio. Las pruebas de integración IA verificaron los tokens únicos por organización, los alcances de sucursal, el formato de `SUC` y el contenido agregado de `backoffice-summary`.

También se ejecutó una suite adicional de planificación IA: una prueba existente del endpoint de estado de video esperaba una respuesta sin sesión y recibió `401`. Este resultado no corresponde a la ruta Back Office; la prueba específica de `backoffice-summary` pasó.

## Acciones pendientes

1. Configurar `POS_AI_READ_CREDENTIALS` en el entorno privado de Express con el identificador de organización, el token único y los IDs numéricos de las sucursales autorizadas. En Windows, el supervisor carga este valor desde el ámbito de usuario; alternativamente, definirlo en el `.env` privado.
2. No incluir el token en el frontend, archivos versionados, tickets, capturas ni logs.
3. Reiniciar Express para que cargue la configuración.
4. Repetir la solicitud sin Bearer: con credenciales ya cargadas debería responder `401`, no `503`.
5. Ejecutar una consulta autenticada desde el entorno privado del servidor con una fecha real y un `store_id` autorizado; confirmar el formato esperado del reporte.
6. Probar la conexión en la organización SaaS correspondiente y confirmar que Lloydverse muestra `backoffice-summary` en **IA Back Office**.
7. Registrar el resultado sin copiar el token ni datos que identifiquen personas.

Para el procedimiento detallado, consultar [TEST_CONEXION_IA_BACKOFFICE.md](./TEST_CONEXION_IA_BACKOFFICE.md). Para el esquema y reglas del reporte, consultar [CONTRATO_TECNICO_IA_BACKOFFICE.md](./CONTRATO_TECNICO_IA_BACKOFFICE.md).
