# Conectar la IA existente con Back Office

Fecha: 5 de diciembre de 2026  
Audiencia: administradores del POS y de la organización en Centro de Control IA

## Objetivo

Conectar la sección **IA Back Office** de Lloydverse POS con la conexión SaaS de IA que ya usa la organización. No crea otro asistente, usuario ni sesión: agrega una operación de lectura a la conexión POS existente y la muestra en el nuevo apartado del sidebar.

La sección consume únicamente `backoffice-summary`, un resumen diario agregado por sucursal. No realiza escrituras ni sustituye las vistas operativas del Back Office.

## Antes de configurar

1. Confirma que el POS responde en `https://pandemana.ssaxxon.com/api/health` y que Centro de Control IA puede llegar a ese host por HTTPS.
2. Ten a mano el identificador de la organización y los IDs numéricos de sus sucursales en la tabla `stores` del POS. `store_ids` usa números como `[1,2]`, no códigos como `SUC001`.
3. Comprueba en la organización SaaS que la conexión POS existente está asociada a la organización correcta y que solo sus miembros autorizados pueden usarla.
4. Genera un token Bearer único para la organización. No copies el mismo token a otra organización.

## Configurar el alcance en el servidor POS

En el entorno privado de Express, configura `POS_AI_READ_CREDENTIALS` con una entrada por token:

```dotenv
POS_AI_READ_CREDENTIALS=[{"organization_id":"id-de-organizacion","token":"TOKEN_SECRETO_UNICO_DE_AL_MENOS_32_CARACTERES","store_ids":[1,2]}]
```

- `organization_id`: identificador opaco; admite letras, números, punto, guion, guion bajo y dos puntos.
- `token`: secreto Bearer de al menos 32 caracteres. Debe ser único entre organizaciones y coincidir con el token guardado en la conexión SaaS.
- `store_ids`: lista no vacía de IDs numéricos positivos de las sucursales autorizadas.
- Se permiten hasta 100 credenciales, con hasta 100 sucursales por credencial.

Agrega una entrada adicional para cada organización. No reutilices tokens. El POS valida el token, la sucursal solicitada y que esta siga activa en cada llamada. Si configuras `POS_AI_READ_TOKEN` para el registro automático heredado `configure-pos`, su valor también debe aparecer en una credencial; para la conexión pública SaaS directa, basta con que el Bearer usado exista en `POS_AI_READ_CREDENTIALS`.

Guarda los secretos fuera del código, del cliente Vue, de capturas y de registros. En Windows, `start_pos_server.ps1` carga `POS_AI_READ_CREDENTIALS` del ámbito de usuario antes de iniciar Express; también se puede definir en el `.env` privado del servidor. Reinicia Express después de cambiar el entorno. Que `/api/health` responda `200` no confirma que las credenciales de IA estén cargadas.

## Agregar la operación a la conexión SaaS existente

En `https://ia.ssaxxon.com/workspace`:

1. Inicia sesión y selecciona la organización que corresponde al token configurado.
2. Abre **Conexiones** y edita la conexión POS ya existente. Si no existe, crea una conexión HTTPS para el POS; no registres una conexión global compartida entre organizaciones.
3. Configura como URL base:

   ```text
   https://pandemana.ssaxxon.com/api/ai/reports
   ```

4. Configura autenticación **Bearer** con el token de esa organización, guardado en el almacén seguro de la conexión. No lo incluyas en la URL ni en parámetros.
5. Agrega esta operación:

   ```json
   {
     "id": "backoffice-summary",
     "name": "Resumen agregado de Back Office",
     "description": "Indicadores diarios agregados y sin datos personales por sucursal",
     "path": "backoffice-summary",
     "query_params": ["date", "store_id"]
   }
   ```

6. Guarda los cambios y prueba con una fecha real y una sucursal autorizada, por ejemplo `date=2026-12-05` y `store_id=SUC001`. Usa un código de sucursal correspondiente a uno de los IDs configurados.
7. Abre Lloydverse POS, inicia sesión y selecciona **IA Back Office** en el sidebar. La vista detecta la operación por su ID exacto `backoffice-summary`; si no aparece, revisa la conexión SaaS, la operación y la membresía de la organización.

No elimines las operaciones existentes (`sales-daily`, `cash-closures`, `inventory-status` y `operations-status`) al agregar esta. Las rutas relativas están bajo la URL base indicada.

## Comprobaciones y errores

| Resultado | Significado |
|---|---|
| `200` | El reporte agregado se calculó para esa fecha y sucursal. |
| `400` | Fecha inválida o `store_id` no tiene formato `SUC` seguido de un ID numérico. |
| `401` | Falta el token o no coincide con una credencial configurada. |
| `403` | La credencial no incluye esa sucursal o la sucursal está inactiva. |
| `503` | Express no tiene credenciales de lectura con alcance configurado. |
| `413` | La respuesta supera el límite de tamaño del reporte. |

Si la conexión responde `401` o `403`, no cambies el ID de sucursal para probar otros datos: corrige la credencial o su lista `store_ids`. Para `sales-daily`, un `404` significa que no existe el snapshot de ventas de esa fecha; `backoffice-summary` no requiere snapshots.

Para ejecutar una prueba completa de extremo a extremo desde POS público, SaaS y el servicio IA, consulta [TEST_CONEXION_IA_BACKOFFICE.md](./TEST_CONEXION_IA_BACKOFFICE.md).

## Seguridad operativa

- Centro de Control IA debe conservar tokens por organización y no compartir el mismo Bearer entre tenants.
- Usa conexión privada mientras no se haya verificado el aislamiento de conexiones compartidas en SaaS.
- No habilites acceso de Internet a los puertos locales `4174`, `9500`, `9501` o `9502`; el host público debe llegar al POS mediante el túnel HTTPS configurado.
- La IA no recibe credenciales POS ni puede enviar SQL, rutas de archivo, URL arbitrarias o métodos de escritura.
- La guía de servicios, túnel y operaciones restantes está en [actualizacion_pos_centro_control_publico.md](./actualizacion_pos_centro_control_publico.md). El contrato y las instrucciones para el modelo están en [CONTRATO_TECNICO_IA_BACKOFFICE.md](./CONTRATO_TECNICO_IA_BACKOFFICE.md).
