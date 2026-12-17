# Integración de punto de venta con Centro de Control IA

Guía de implementación para un punto de venta (POS) basado en Vue 3 y Express. El POS genera informes administrativos en una carpeta compartida; Express ofrece endpoints JSON de solo lectura y Centro de Control IA consulta esos endpoints, analiza los datos con Ollama local y archiva sus respuestas.

## 1. Arquitectura y límites

```text
POS Vue 3 ──sesión del usuario──> POS Express
                                      ├── genera informes con los servicios/datos del POS
                                      ├── escribe snapshots JSON en carpeta SMB compartida
                                      └── GET autenticado de informes ──> Centro de Control IA
                                                                           ├── Ollama local analiza
                                                                           └── SQLite local archiva el análisis
```

- Vue no lee SMB ni contiene secretos. La cuenta de servicio del backend Express es quien accede a la carpeta.
- El POS calcula los totales con sus reglas contables y transaccionales existentes. La IA resume y analiza esos resultados; no sustituye al motor de ventas ni debe inventar valores ausentes.
- El conector actual de Centro de Control IA solo ejecuta GET a rutas y parámetros estáticos registrados. No puede leer directamente una carpeta UNC, crear archivos en el POS ni enviarle informes.
- La carpeta compartida contiene los snapshots que genera el POS. Las respuestas de IA quedan en el archivo local de Centro de Control IA, `C:\AI\projects\central_tasks.sqlite3`; no se escriben automáticamente en SMB.
- El análisis se ejecuta en Ollama local. Los datos se consultan desde un POS remoto, pero no se envían a un servicio remoto de IA.
- El servidor de Centro de Control IA escucha solo en `127.0.0.1:9500`. No publiques ese puerto ni habilites CORS para hacerlo accesible desde el POS.

Si también se requiere guardar informes creados por la IA dentro de SMB, se necesita una función separada de escritura autenticada en Express y una acción explícita de usuario. No habilites escrituras arbitrarias en el conector de solo lectura.

## 2. Requisitos

- POS con Vue 3 y Express ejecutándose en Node.js 18 o posterior.
- Centro de Control IA actualizado y ejecutándose en el equipo que hará las consultas.
- HTTPS desde el equipo de IA hasta Express del POS. Para servicios internos, la resolución DNS debe apuntar a una dirección permitida y la política de red privada de la integración debe autorizarla.
- Carpeta SMB/UNC creada por TI, por ejemplo:

```text
\\FS01\Operaciones\POS\reportes
```

- Permisos NTFS/SMB para una cuenta dedicada del servicio Express:
  - **Escritura** únicamente en la carpeta de reportes del POS.
  - **Lectura** para servir los snapshots a la IA.
  - Sin permisos para modificar bases de datos del POS ni otros directorios.
- Permiso de red desde la máquina de Centro de Control IA hacia el host HTTPS de Express.

Usa una ruta UNC, no una unidad mapeada como `Z:`: los servicios de Windows normalmente no heredan las unidades mapeadas de la sesión interactiva. Si POS y Centro de Control IA se ejecutan en equipos distintos, el proceso Express del POS debe poder leer SMB y el servidor de IA debe poder llegar al endpoint HTTPS de POS; el servidor de IA no necesita montar el recurso compartido.

## 3. Estructura de la carpeta compartida

Configura la ruta en el entorno del proceso Express, nunca en Vue:

```text
POS_REPORTS_ROOT=\\FS01\Operaciones\POS\reportes
```

Estructura sugerida:

```text
reportes\
  ventas\
    diario\2026-11-24\SUC001.json
    por-area\2026-11-24\SUC001.json
  caja\
    cierres\2026-11-24\SUC001.json
  inventario\
    estado\2026-11-24\SUC001.json
  operaciones\
    estado\2026-11-24\SUC001.json
```

Un archivo representa el último snapshot consolidado de ese tipo, fecha y tienda. Incluye `generated_at` y el periodo para que se distinga información vigente de atrasada. Si la organización necesita trazabilidad histórica inmutable, almacena snapshots con un ID de ejecución o conserva el historial transaccional en el POS; no sobrescribas evidencia contable sin una política definida.

### Contrato JSON

Mantén un esquema estable, versionado y con tipos numéricos consistentes. Ejemplo ilustrativo para ventas diarias:

```json
{
  "schema_version": 1,
  "report_type": "daily_sales",
  "store_id": "SUC001",
  "generated_at": "2026-11-24T18:30:00-08:00",
  "period": {
    "date": "2026-11-24",
    "start": "2026-11-24T00:00:00-08:00",
    "end": "2026-11-24T18:00:00-08:00",
    "timezone": "America/Tijuana"
  },
  "currency": "MXN",
  "totals": {
    "gross_sales": 125000.00,
    "discounts": 2500.00,
    "refunds": 1000.00,
    "net_sales": 121500.00,
    "taxes": 16758.62,
    "ticket_count": 420
  },
  "payments": [
    {"method": "cash", "amount": 35000.00, "transaction_count": 130},
    {"method": "card", "amount": 86500.00, "transaction_count": 290}
  ],
  "by_area": [
    {"area": "Piso", "net_sales": 98500.00, "ticket_count": 340},
    {"area": "En línea", "net_sales": 23000.00, "ticket_count": 80}
  ],
  "notes": []
}
```

Las cifras son datos de ejemplo, no valores de un POS real. Define con Finanzas la política de impuestos, devoluciones, descuentos, cancelaciones y redondeo antes de desplegar. Si la regla del negocio establece `net_sales = gross_sales - discounts - refunds`, calcúlala en el POS y prueba esa identidad contra registros fuente.

Para otros informes usa contratos separados, por ejemplo:

- **Cierre de caja:** importe esperado, contado, diferencia calculada, estado de conciliación, fecha/hora y tienda.
- **Inventario:** existencias y umbrales, productos agotados o bajo mínimo, fecha del snapshot.
- **Estado operativo:** cajas abiertas/cerradas, procesos pendientes, incidentes y marcas de tiempo.
- **Administración:** gastos u órdenes consolidadas, con moneda, periodo, responsable funcional y estado respaldado por el POS.

No incluyas números completos de tarjetas, credenciales, nombres/direcciones de clientes ni registros individuales innecesarios. Prefiere totales agregados y minimiza identificadores personales.

## 4. Generar los snapshots desde Express

La generación debe llamar a los servicios de dominio y consultas existentes del POS. No permitas que el navegador envíe totales para guardarlos como si fueran oficiales.

Ejemplo de escritura atómica en la carpeta común:

```js
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const configuredRoot = process.env.POS_REPORTS_ROOT;
if (!configuredRoot || !path.isAbsolute(configuredRoot)) {
  throw new Error('POS_REPORTS_ROOT debe ser una ruta absoluta accesible por el servicio');
}
const reportsRoot = path.resolve(configuredRoot);

function reportFile(...segments) {
  const file = path.resolve(reportsRoot, ...segments);
  const relative = path.relative(reportsRoot, file);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('La ruta calculada sale de POS_REPORTS_ROOT');
  }
  return file;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validStoreId(value) {
  return /^[A-Za-z0-9_-]{1,40}$/.test(value);
}

export async function writeDailySalesReport(report) {
  if (!validDate(report.period?.date) || !validStoreId(report.store_id)) {
    throw new Error('Fecha o tienda inválida para el reporte');
  }
  const target = reportFile(
    'ventas',
    'diario',
    report.period.date,
    `${report.store_id}.json`,
  );
  const temporary = `${target}.${randomUUID()}.tmp`;
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(temporary, JSON.stringify(report, null, 2), {
    encoding: 'utf8',
    flag: 'wx',
  });
  await rename(temporary, target);
  return target;
}
```

La ruta final se deriva de datos validados y segmentos constantes; nunca recibas una ruta o nombre de archivo libre desde Vue. El temporal se crea en el mismo directorio para que el reemplazo sea atómico en el recurso SMB. Implementa limpieza del temporal si `rename` falla y registra el error sin incluir secretos.

Conecta `writeDailySalesReport()` a una ruta protegida del POS, por ejemplo `POST /api/reports/daily/generate`, que invoque el servicio real de reportes:

```js
router.post('/reports/daily/generate', requireUser, requireReportRole, async (req, res, next) => {
  try {
    const { date, store_id: storeId } = req.body;
    if (!validDate(date) || !validStoreId(storeId)) {
      return res.status(400).json({ error: 'Fecha o tienda inválida' });
    }

    // Sustituye por el servicio de dominio existente en el POS.
    const report = await posReporting.dailySales({ date, storeId });
    const file = await writeDailySalesReport(report);
    res.status(201).json({
      report_type: report.report_type,
      store_id: report.store_id,
      generated_at: report.generated_at,
      saved: true,
      file_name: path.basename(file),
    });
  } catch (error) {
    next(error);
  }
});
```

La ruta `POST` es parte de la aplicación POS y requiere sesión y rol autorizado. El conector de IA no llama esta ruta para calcular ni modificar ventas.

## 5. Endpoints GET de solo lectura para Centro de Control IA

Express debe leer solo archivos bajo `POS_REPORTS_ROOT`; no expongas `/files?path=...`, exploración arbitraria del disco ni endpoints de exportación SMB genéricos.

Ejemplo de utilidades y autenticación Bearer para las rutas de lectura:

```js
import { timingSafeEqual } from 'node:crypto';

const MAX_AI_REPORT_BYTES = 128 * 1024;
const aiReadToken = process.env.POS_AI_READ_TOKEN;

function requireAiReadToken(req, res, next) {
  if (!aiReadToken) return res.status(503).json({ error: 'Acceso de lectura IA no configurado' });
  const authorization = req.get('authorization') || '';
  const supplied = Buffer.from(authorization.startsWith('Bearer ') ? authorization.slice(7) : '');
  const expected = Buffer.from(aiReadToken);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return res.status(401).json({ error: 'No autorizado' });
  }
  next();
}

async function sendJsonReport(res, file) {
  const metadata = await stat(file);
  if (metadata.size > MAX_AI_REPORT_BYTES) {
    return res.status(413).json({ error: 'Reporte demasiado grande; publica un resumen agregado' });
  }
  const contents = await readFile(file, 'utf8');
  JSON.parse(contents);
  return res.type('application/json').send(contents);
}
```

Define endpoints específicos con parámetros acotados:

```js
router.get('/ai/reports/sales-daily', requireAiReadToken, async (req, res, next) => {
  try {
    const { date, store_id: storeId } = req.query;
    if (typeof date !== 'string' || !validDate(date)
        || typeof storeId !== 'string' || !validStoreId(storeId)) {
      return res.status(400).json({ error: 'Se requiere date=YYYY-MM-DD y store_id válido' });
    }
    return await sendJsonReport(
      res,
      reportFile('ventas', 'diario', date, `${storeId}.json`),
    );
  } catch (error) {
    if (error.code === 'ENOENT') return res.status(404).json({ error: 'Reporte no encontrado' });
    next(error);
  }
});
```

Monta el router bajo el prefijo `/api` para que las rutas de este ejemplo correspondan con las URLs de la configuración del conector:

```js
app.use('/api', router);
```

Replica el patrón con rutas explícitas para `sales-by-area`, `cash-closures`, `inventory-status` y `operations-status`. Acepta solo los parámetros que necesite cada operación; valida fecha/tienda con allowlists y no aceptes `file`, `path`, `directory` ni una URL que el usuario pueda controlar. Limita la respuesta a 128 KiB, devuelve raíz JSON como objeto/lista y usa errores HTTP no exitosos ante archivos faltantes, inválidos o demasiado grandes. Los errores 5xx deben registrarse en Express con un identificador de operación, pero sin token ni datos de clientes.

En Windows, instala Express como servicio con una cuenta que pueda leer y escribir la carpeta SMB. Restringe firewall y ACL de red para que el endpoint de reportes solo sea alcanzable desde las máquinas necesarias. HTTPS debe usar un certificado confiable por el equipo de Centro de Control IA; no desactives la validación TLS.

## 6. Registrar automáticamente la conexión

Registra la conexión una vez en la vista **Integraciones** del panel de IA o usa el bootstrap de Express descrito en [la guía general Vue 3 + Express](./conectar_sistemas_vue3_express.md). Ejemplo de definición para registrar en el engine:

```json
{
  "name": "POS Operaciones",
  "base_url": "https://pos-api.interno.example/api/ai/reports",
  "auth": {
    "type": "bearer_env",
    "token_env": "POS_AI_READ_TOKEN"
  },
  "allow_private_network": true,
  "operations": [
    {
      "id": "sales-daily",
      "name": "Ventas del día",
      "description": "Totales diarios de venta por tienda",
      "path": "sales-daily",
      "query_params": ["date", "store_id"]
    },
    {
      "id": "cash-closures",
      "name": "Cierres de caja",
      "description": "Estado y diferencias de cierres por tienda",
      "path": "cash-closures",
      "query_params": ["date", "store_id"]
    },
    {
      "id": "inventory-status",
      "name": "Estado de inventario",
      "description": "Existencias y productos bajo mínimo por tienda",
      "path": "inventory-status",
      "query_params": ["date", "store_id"]
    },
    {
      "id": "operations-status",
      "name": "Estado operativo",
      "description": "Incidentes y procesos pendientes por tienda",
      "path": "operations-status",
      "query_params": ["date", "store_id"]
    }
  ]
}
```

El ejemplo usa HTTPS privado; `allow_private_network` permite al engine resolver direcciones internas confiables. Mantén la validación TLS. Si Express y Centro de Control IA no comparten máquina, registra la conexión desde el panel de IA: la API administrativa de Centro de Control IA escucha solo en loopback y no debe exponerse para que un POS remoto se autorregistre. El acceso a los datos del POS sí puede ser remoto y automático una vez registrada la conexión.

### Secretos

- Define `POS_AI_READ_TOKEN` en el entorno del servicio Express POS y en el proceso Windows que ejecuta `server.py` en el equipo IA. El valor debe ser idéntico y aleatorio; `token_env` contiene solo el nombre.
- Reinicia ambos servicios después de configurar/rotar el secreto.
- No pongas el token en Vue, en `VITE_*`, en los archivos JSON de reportes, en el código fuente ni en logs.
- El conector guarda la referencia de variable en su registro local, no el secreto.

## 7. Consulta desde el panel IA

Después de registrar la integración:

1. Abre **Integraciones** en Centro de Control IA y actualiza la lista.
2. Selecciona una o varias operaciones y los filtros permitidos; por ejemplo, `{"date":"2026-11-24","store_id":"SUC001"}`.
3. Selecciona el tipo de informe **Financiero**, **Estado / operativo** o **General**.
4. Elige un modelo local de chat y formula la pregunta.
5. El panel consulta cada endpoint GET y Ollama analiza el JSON recibido localmente.
6. La respuesta completada se archiva en la vista **Reportes** de la IA y se puede exportar a DOCX, XLSX, PPTX o PDF, volver a consultar con datos actuales o eliminar.

Ejemplo conceptual del cuerpo enviado por el panel al engine:

```json
{
  "model": "qwen3:4b",
  "report_type": "financial",
  "question": "Resume las ventas netas y diferencias de caja de SUC001 para la fecha; muestra fórmulas, estados faltantes y siguientes pasos.",
  "sources": [
    {
      "integration_id": "ID_REGISTRADO_EN_CENTRO_IA",
      "operation_id": "sales-daily",
      "params": {"date": "2026-11-24", "store_id": "SUC001"}
    },
    {
      "integration_id": "ID_REGISTRADO_EN_CENTRO_IA",
      "operation_id": "cash-closures",
      "params": {"date": "2026-11-24", "store_id": "SUC001"}
    }
  ]
}
```

El motor admite hasta 10 fuentes por consulta, cada respuesta externa tiene un máximo de 128 KiB y el contexto combinado está limitado a 40.000 caracteres. Las consultas de varias fuentes se ejecutan secuencialmente; evita endpoints lentos. Las peticiones externas expiran a los 15 segundos cada una y la síntesis local puede tardar hasta 120 segundos.

Para informes financieros, revisa los importes y fórmulas contra el reporte fuente; la IA debe separar ventas, descuentos, devoluciones, impuestos, pagos y estados conciliados. En reportes operativos, indica la fecha/hora observada y distingue estados ausentes de estados confirmados. Las acciones recomendadas no son autorizaciones ni cambios efectuados en el POS.

## 8. Vue 3 en el POS

Vue consume únicamente endpoints de su propio Express. Ejemplo para solicitar la generación de un reporte según los permisos de la sesión actual:

```js
export async function generateDailyReport({ date, storeId }) {
  const response = await fetch('/api/reports/daily/generate', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ date, store_id: storeId }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'No se pudo generar el reporte');
  return data;
}
```

La interfaz puede mostrar el resultado de generación (`saved`, fecha/hora y tienda), pero los importes deben venir del servicio de dominio POS. No coloques `POS_AI_READ_TOKEN` en esta llamada: el token solo se usa en comunicación servidor-a-servidor entre Centro de Control IA y POS Express.

## 9. Validación antes de producción

- Verifica que el servicio Express pueda leer/escribir en la UNC con su propia cuenta de servicio; prueba también el caso de archivo inexistente y carpeta SMB desconectada.
- Comprueba la generación de cada reporte contra el POS, el cierre de caja y conciliaciones conocidas. Incluye devoluciones, descuentos, cancelaciones, zona horaria, redondeo y moneda.
- Prueba con un reporte JSON válido bajo 128 KiB y otro que exceda el límite; el grande debe producir error explícito y no una respuesta incompleta.
- Confirma desde Centro de Control IA que la operación devuelve JSON, que los datos citados corresponden a la fecha/tienda y que no se filtran datos personales.
- Prueba credenciales inválidas, token ausente, errores 404/5xx, certificados inválidos y timeouts.
- Confirma que la cuenta Express no puede leer directorios ajenos y que parámetros manipulados no permiten traversal.
- Configura copias de seguridad y retención para SMB y para `C:\AI\projects\central_tasks.sqlite3`. El archivo de reportes de IA es compartido por la instalación local y no está segmentado por usuario/organización; no lo expongas a múltiples tenants sin agregar autorización y aislamiento.
- Si se requiere depositar el informe final de IA en SMB, implementa en Express una ruta separada de archivo con autenticación, permisos de rol, nombre de archivo generado por servidor, límites de tamaño y registro de auditoría. Esa escritura no forma parte del conector GET actual.
