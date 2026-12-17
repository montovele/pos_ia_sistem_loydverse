# Actualizar un sistema para conectarlo con Centro de Control IA

Guía de implementación para adaptar un sistema existente —POS, ERP, finanzas, inventario, recursos humanos u operaciones— y conectarlo de forma compatible con Centro de Control IA. Está dirigida al equipo que mantiene el sistema de origen y su API Express.

## Resultado esperado

El sistema de origen expone reportes JSON mediante endpoints `GET` autenticados y de solo lectura. Centro de Control IA se conecta al API, consulta las operaciones registradas, analiza las respuestas con Ollama local y archiva el análisis en su propio registro de reportes.

```text
Vue 3 ──sesión normal──> Express del sistema ──datos del dominio──> reportes JSON
                                  ↑                                      │
                                  └── GET + Bearer ── Centro de Control IA
                                                           └── Ollama local
```

- Vue 3 sigue comunicándose únicamente con el Express de su aplicación; no recibe secretos ni llama directamente al puerto `9500`.
- Express calcula los datos con los servicios y reglas oficiales del sistema. La IA no reemplaza los cálculos del sistema fuente.
- El conector consulta exclusivamente operaciones `GET` registradas. No modifica datos, genera reportes mediante `POST`, lee carpetas arbitrarias ni ejecuta consultas SQL.
- Los informes generados por la IA se archivan en Centro de Control IA; no se escriben automáticamente en el sistema de origen ni en una carpeta compartida.

## 1. Requisitos de compatibilidad

Implementa o adapta endpoints que cumplan lo siguiente:

| Requisito | Contrato |
|---|---|
| Método | `GET` solamente; la lectura no debe producir cambios ni efectos secundarios. |
| Ruta | Estática y relativa a una URL base. No usar parámetros de ruta como `/reports/{id}`. |
| Filtros | Parámetros de consulta explícitos, por ejemplo `date`, `period`, `area` o `store_id`. |
| Respuesta | Un objeto o una lista JSON; máximo 128 KiB por respuesta. |
| Autenticación | Bearer de solo lectura, configurado en los procesos servidor; no depender de cookies de navegador. |
| Estados HTTP | Usar errores explícitos para falta de autenticación, filtros inválidos, reporte inexistente, exceso de tamaño y fallos internos. |
| Red | HTTPS con certificado confiable. HTTP se reserva para loopback o una red privada interna aprobada. |
| Datos | Incluir versión del esquema, periodo, zona horaria, moneda/unidades, hora de generación y estados identificables. No omitir silenciosamente datos faltantes. |

Centro de Control IA permite hasta 50 operaciones por integración, hasta 30 parámetros de consulta por operación, 10 fuentes por análisis y 128 KiB por respuesta. Las llamadas a cada sistema expiran después de 15 segundos. El OpenAPI que se pega en el asistente puede tener hasta 256 KiB.

## 2. Implementar los reportes en Express

Antes de crear nuevas consultas, localiza los servicios del dominio que ya calcula el sistema. El endpoint de IA debe reutilizar esas reglas y exponer solo los campos necesarios; no debe confiar en totales enviados por Vue.

### Protección Bearer

Configura un secreto aleatorio como variable del proceso Express, por ejemplo `OFFICE_AI_READ_TOKEN`. Configura el mismo valor en el entorno del proceso Windows que ejecuta Centro de Control IA, usando allí el nombre de variable `OFFICE_AI_READ_TOKEN`. Nunca incluyas el valor en Vue, en OpenAPI, en el repositorio ni en logs.

```js
import { timingSafeEqual } from 'node:crypto';

function requireAiReadToken(req, res, next) {
  const expected = process.env.OFFICE_AI_READ_TOKEN;
  if (!expected) {
    return res.status(503).json({ error: 'Acceso de lectura IA no configurado' });
  }

  const authorization = req.get('authorization') || '';
  const supplied = Buffer.from(
    authorization.startsWith('Bearer ') ? authorization.slice(7) : '',
  );
  const expectedBytes = Buffer.from(expected);
  if (
    supplied.length !== expectedBytes.length ||
    !timingSafeEqual(supplied, expectedBytes)
  ) {
    return res.status(401).json({ error: 'No autorizado' });
  }
  return next();
}
```

El token debe tener privilegio mínimo y permitir solo las operaciones de reporte necesarias. Si la aplicación sirve varias organizaciones, no confíes en un `organization_id` enviado por la IA: aplica la autorización en Express o asigna credenciales/integraciones separadas según la política de la organización.

### Ejemplo de endpoint financiero agregado

El siguiente ejemplo muestra la forma del endpoint; sustituye `expenseReports.summary()` y la validación por los servicios y reglas reales del sistema:

```js
router.get('/expenses/summary', requireAiReadToken, async (req, res, next) => {
  try {
    const { period, area } = req.query;
    if (
      typeof period !== 'string' ||
      !/^\d{4}-\d{2}$/.test(period) ||
      (area !== undefined &&
        (typeof area !== 'string' || !/^[\p{L}\p{N} _.-]{1,60}$/u.test(area)))
    ) {
      return res.status(400).json({ error: 'Periodo o área no válidos' });
    }

    const report = await expenseReports.summary({ period, area });
    if (!report) {
      return res.status(404).json({ error: 'Reporte no encontrado' });
    }

    const body = JSON.stringify(report);
    if (Buffer.byteLength(body, 'utf8') > 128 * 1024) {
      return res.status(413).json({ error: 'Reporte demasiado grande; usa un resumen agregado' });
    }
    return res.type('application/json').send(body);
  } catch (error) {
    return next(error);
  }
});
```

Usa filtros acotados y valida fechas reales, no solo su formato. No recibas ni aceptes rutas de archivo, nombres de tablas, consultas SQL, URLs, métodos HTTP o segmentos de ruta suministrados por el usuario o por la IA. Los mensajes de error y logs no deben contener tokens ni información personal innecesaria.

### Contrato sugerido para finanzas

Define campos estables que permitan revisar los importes y detectar faltantes. Los nombres se pueden adaptar a la aplicación, pero su significado debe quedar documentado. Por ejemplo:

```json
{
  "schema_version": 1,
  "report_type": "expense_summary",
  "generated_at": "2026-11-24T13:00:00-08:00",
  "period": {
    "from": "2026-11-01",
    "to": "2026-11-30",
    "timezone": "America/Tijuana"
  },
  "currency": "MXN",
  "totals": {
    "recorded_amount": 0,
    "receipt_amount": 0,
    "no_receipt_amount": 0,
    "approved_amount": 0,
    "paid_amount": 0,
    "status_unreported_amount": 0,
    "record_count": 0
  },
  "by_area": [
    {
      "area": "Operaciones",
      "recorded_amount": 0,
      "budget_amount": 0,
      "variance_amount": 0,
      "receipt_amount": 0,
      "no_receipt_amount": 0,
      "approved_amount": 0,
      "paid_amount": 0,
      "status_unreported_amount": 0,
      "record_count": 0
    }
  ],
  "formulas": {
    "recorded_amount": "sum(expenses.amount)",
    "variance_amount": "recorded_amount - budget_amount"
  },
  "data_gaps": []
}
```

Los ceros del ejemplo son marcadores, no datos reales. En producción:

- Devuelve los importes calculados por el sistema fuente y define con Finanzas las reglas de impuestos, cancelaciones, devoluciones, redondeo y corte del periodo.
- `receipt_amount` y `no_receipt_amount` deben derivarse de comprobantes identificados según la política del negocio.
- `approved_amount` y `paid_amount` son conceptos distintos. `status_unreported_amount` debe incluir solo importes cuyo estado no está informado, no estados pendientes conocidos.
- Compara contra presupuesto solo si existe presupuesto para la misma área, periodo y moneda. Si falta, devuelve `null` para el presupuesto y añade el motivo a `data_gaps`; no lo conviertas en cero.
- Incluye fórmulas y base de comparación para que Finanzas pueda verificar los cálculos. No combines monedas.
- Prefiere datos agregados; excluye nombres, datos bancarios, tarjetas y detalles de clientes cuando no sean necesarios.

## 3. Preparar el contrato OpenAPI para el asistente

En **Integraciones → Preparar y registrar con IA en un clic**, el asistente recibe un documento OpenAPI 3.x en JSON y un objetivo. Ollama local selecciona operaciones GET compatibles del catálogo y el panel las registra. No obtiene el documento desde una URL: el responsable debe copiar/pegar el JSON o el contenido de un archivo controlado.

Ejemplo mínimo para el endpoint anterior:

```json
{
  "openapi": "3.0.3",
  "info": {
    "title": "API de reportes administrativos",
    "version": "1.0.0"
  },
  "servers": [
    {
      "url": "https://sistema.interno.example/api/ai/reports"
    }
  ],
  "security": [
    {
      "OfficeAiReadBearer": []
    }
  ],
  "paths": {
    "/expenses/summary": {
      "get": {
        "operationId": "expensesSummary",
        "summary": "Resumen de gastos por periodo",
        "description": "Importes agregados por área, comparación con presupuesto, comprobantes y estados.",
        "parameters": [
          {
            "name": "period",
            "in": "query",
            "required": true,
            "description": "Periodo solicitado en formato YYYY-MM.",
            "schema": {
              "type": "string",
              "pattern": "^\\d{4}-\\d{2}$"
            }
          },
          {
            "name": "area",
            "in": "query",
            "required": false,
            "description": "Área que se desea filtrar.",
            "schema": {
              "type": "string"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "Resumen agregado de gastos",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object"
                }
              }
            }
          },
          "400": { "description": "Parámetros no válidos" },
          "401": { "description": "Token ausente o inválido" },
          "404": { "description": "Reporte no encontrado" },
          "413": { "description": "Respuesta superior al límite permitido" },
          "503": { "description": "Reporte no disponible" }
        }
      }
    }
  },
  "components": {
    "securitySchemes": {
      "OfficeAiReadBearer": {
        "type": "http",
        "scheme": "bearer"
      }
    }
  }
}
```

El asistente de Integraciones reconoce rutas GET estáticas, `operationId`, `summary`, `description` y parámetros de consulta. Para que el catálogo sea compatible:

- Define paths estáticos, como `/expenses/summary`; no uses `/expenses/{id}`.
- Documenta autenticación como `security`/`securitySchemes`, no como un parámetro de header `Authorization`. El tipo de autenticación Bearer también se selecciona en el panel.
- Declara los filtros en `parameters` con `in: "query"` y nombres simples, por ejemplo `date`, `period`, `area` o `store_id`.
- Mantén cada operación dentro del límite de 30 parámetros de consulta.
- Para máxima compatibilidad, incluye los parámetros directamente. Solo se resuelven referencias locales OpenAPI de parámetros en `#/components/parameters/...`; las referencias remotas y los esquemas JSON complejos no amplían las capacidades del conector.
- Incluye en el documento solo las operaciones que se pretenden registrar y manténlo por debajo de 256 KiB.

La URL base se captura por separado en el formulario de Integraciones. Debe ser el prefijo del servidor, por ejemplo `https://sistema.interno.example/api/ai/reports`; el `path` OpenAPI `/expenses/summary` se registra como ruta relativa `expenses/summary`.

## 4. Registrar y probar la conexión

Una vez que Express publica los endpoints:

1. Verifica desde el equipo de Centro de Control IA que la API es alcanzable, que HTTPS tiene un certificado confiable y que las respuestas son JSON menores de 128 KiB.
2. Configura el mismo valor secreto en `OFFICE_AI_READ_TOKEN` en Express y en el proceso Windows que inicia `server.py`. Reinicia ambos procesos después de cambiar variables.
3. En **Integraciones**, indica nombre, URL base y autenticación **Bearer desde variable de entorno**. Escribe solo `OFFICE_AI_READ_TOKEN`, nunca su valor.
4. Pega el OpenAPI JSON, describe el objetivo y elige un modelo local. Pulsa **Generar y registrar con IA**.
5. Revisa las operaciones propuestas y confirma que sus rutas y filtros corresponden al sistema de origen.
6. Ejecuta una consulta de prueba para un periodo/área autorizados. Compara los totales y fórmulas con el reporte oficial del sistema fuente.
7. Revisa el análisis archivado en **Reportes** y exporta el resultado si se requiere un documento de oficina.

La acción de un clic crea la definición local de la integración; no cambia el código del sistema externo, no genera endpoints, no crea variables de entorno ni permisos, no prueba automáticamente el API y no autoriza acciones financieras. La implementación y aprobación del sistema de origen siguen siendo responsabilidad de su equipo.

## 5. Red y uso desde Vue 3

- Centro de Control IA inicia en `http://127.0.0.1:9500` y escucha solo en loopback. Mantén Express y el panel en el equipo previsto; no publiques el puerto IA en Internet ni habilites CORS para que Vue se conecte a él.
- La máquina de Centro de Control IA debe poder conectarse a la URL base del API de origen. Para una red privada, habilita **Permitir HTTP o redes privadas** solo después de autorizar ese destino interno.
- La llamada de consulta desde el panel va del motor IA al API Express del sistema. `CENTRAL_AI_URL` no es necesario para ese flujo; úsalo solamente si el propio backend Express ofrece una función adicional que se comunica con la API local de Centro de Control IA.
- Si la interfaz Vue necesita mostrar datos o iniciar una operación propia del sistema, hazlo mediante las rutas Express normales con sesión y autorización. No reutilices el token Bearer de la IA en el navegador.
- Si se requiere depositar el informe final de IA en el sistema fuente, debe diseñarse como una función de escritura separada, con permisos, confirmación y auditoría; no forma parte de este conector GET.

## 6. Criterios de aceptación antes de producción

- [ ] Cada operación publicada es GET de solo lectura, sin cambios laterales.
- [ ] La URL base y las rutas OpenAPI forman las URLs esperadas, sin rutas dinámicas.
- [ ] Los parámetros, periodos, áreas y organizaciones se validan en Express.
- [ ] El token no está en Vue, el OpenAPI, el repositorio, la base de datos ni los logs.
- [ ] El usuario de servicio solo puede leer los datos necesarios; los reportes minimizan datos personales.
- [ ] Las respuestas distinguen cero, desconocido y dato no disponible; no presentan ausencias como valores confirmados.
- [ ] Errores `401`, `403`, `404`, `413` y fallos del servicio se informan explícitamente.
- [ ] Reportes financieros coinciden con registros y reglas del sistema fuente para fechas de prueba.
- [ ] Se comprueban periodos límite, área desconocida, presupuesto ausente, credencial inválida, respuesta grande y API desconectada.
- [ ] El responsable funcional aprueba el contrato, las fórmulas, los permisos y la política de retención antes del uso oficial.

Las recomendaciones de la IA son análisis, no autorizaciones ni confirmación de acciones realizadas.

## Referencias

- [Guía general de conexión Vue 3 + Express](./conectar_sistemas_vue3_express.md)
- [Procedimiento estándar de Integraciones con IA en un clic](./replicar_integracion_pos_ia_con_un_clic.md)
- [Guía específica para POS y reportes administrativos](./integracion_punto_venta_vue3_express_reportes.md)
