# Restablecer la conexión POS con Centro de Control IA

Fecha de referencia: 28 de noviembre de 2026  
Alcance: recuperar la conexión local POS → Centro de Control IA sin solicitar una segunda sesión de IA dentro del POS.

## Objetivo

Restablecer el flujo de un clic que registraba **POS Operaciones** en Centro de Control IA y permitía consultar sus reportes desde el asistente del POS. La sesión normal del usuario en el POS se conserva; el navegador no inicia sesión en IA ni recibe credenciales de servicio.

Esta guía describe la conexión local heredada en `127.0.0.1:9500`. No es una guía para registrar el POS en el SaaS multiempresa público.

## Cómo funcionaba la versión anterior

El flujo anterior era:

```text
Navegador POS ── sesión POS ──> Express POS
                                  │
                                  ├── API local Centro de Control IA (127.0.0.1:9500)
                                  │     estado, modelos, integraciones y consultas
                                  │
                                  └── API de reportes POS (127.0.0.1:4174)
                                        autenticada con POS_AI_READ_TOKEN
```

El botón del POS llamaba a `POST /api/office-systems/configure-pos`. Express comprobaba la conexión existente y registraba **POS Operaciones** con cuatro operaciones: `sales-daily`, `cash-closures`, `inventory-status` y `operations-status`.

`POS_AI_READ_TOKEN` protege el sentido **Centro de Control IA → POS**. No autentica las llamadas de Express hacia Centro de Control IA. La conexión anterior respondía porque la API local central aceptaba esas solicitudes sin inicio de sesión; el estado actual devuelve HTTP 401 **“Inicia sesión para continuar”**.

## Requisito de seguridad para restablecerla

No se debe quitar globalmente la autenticación de Centro de Control IA ni enviar su sesión de navegador desde el POS. Para conservar el flujo automático sin pedir otra sesión, habilita autenticación de servicio a servicio:

- Crear una credencial aleatoria independiente, llamada aquí `POS_CENTRAL_SERVICE_TOKEN`, e instalar el mismo valor en el entorno de Express y Centro de Control IA.
- Express la envía desde el servidor en `Authorization: Bearer ...`. No debe aparecer en Vue, en respuestas HTTP, en registros ni en el repositorio.
- Centro de Control IA valida el token en comparación de tiempo constante y solo en las rutas de API requeridas por el POS. El acceso interactivo del panel mantiene su autenticación habitual.
- Mantener `POS_AI_READ_TOKEN` separado: autentica la lectura de reportes del POS desde IA. No reutilizarlo para Express → IA.
- Mantener el servicio local enlazado a `127.0.0.1:9500`. Si los servicios se separan entre equipos, usar HTTPS con validación TLS y una política de red limitada; no enviar un Bearer por HTTP remoto.

Las rutas centrales que usa el POS incluyen estado, modelos, listado/registro de integraciones y consultas. La ruta de exportación central también debe usar el mismo mecanismo si se habilitan exportaciones desde el asistente. Las acciones de registro siguen protegidas además por el rol administrador del POS.

## Pasos de restauración

### 1. Confirmar el modo local

En `.env` del POS, comprobar la URL central local:

```text
CENTRAL_AI_URL=http://127.0.0.1:9500
PORT=4174
POS_REPORTS_ROOT=\\FS01\Operaciones\POS\reportes
```

No reemplazar `CENTRAL_AI_URL` por `https://centrodecontrol.ssaxxon.com` ni por la URL del espacio SaaS: el API de registro heredado pertenece al servicio local y no es el mecanismo de conexión por organización del SaaS.

### 2. Configurar las dos credenciales separadas

Generar un secreto aleatorio de al menos 32 bytes y guardarlo en el gestor de secretos o en el entorno protegido de ambos servicios:

```text
POS_CENTRAL_SERVICE_TOKEN=<secreto de servicio, idéntico en Express y Centro de Control IA>
POS_AI_READ_TOKEN=<secreto de lectura, idéntico en Express y Centro de Control IA>
```

No copiar valores secretos a este documento, a la interfaz, a comandos compartidos ni a logs. Reiniciar ambos servicios después de modificar su entorno.

### 3. Habilitar la autenticación de servicio en Centro de Control IA

En el backend central:

1. Añadir la validación del Bearer de `POS_CENTRAL_SERVICE_TOKEN` en las rutas API necesarias para POS.
2. No aceptar el token como sesión de navegador ni permitir con él acceso al panel interactivo.
3. Mantener el registro de integraciones limitado al servicio POS y validar el esquema y las cuatro operaciones esperadas.
4. Rechazar credenciales ausentes o incorrectas con HTTP 401; no cambiar el middleware global a acceso anónimo.
5. No registrar el encabezado `Authorization`, las cookies ni el secreto.
6. Añadir pruebas para token correcto/ausente/incorrecto y para conservar la autenticación del panel.

La variable y la validación del servicio central aún deben implementarse en el repositorio de Centro de Control IA; no basta con agregar la variable al `.env` del POS.

### 4. Enviar el token únicamente desde Express

En el POS, el helper servidor-a-servidor que consulta `CENTRAL_AI_URL` debe agregar el encabezado Bearer desde `process.env.POS_CENTRAL_SERVICE_TOKEN`. El mismo helper debe usarse para estado, modelos, integraciones, consultas y exportaciones centrales.

No enviar ese encabezado desde Vue. Las rutas `/api/office-systems/*` del POS deben seguir exigiendo la sesión propia del POS; el usuario no necesita una sesión aparte en IA.

### 5. Registrar la conexión con un clic

Una vez que los endpoints centrales acepten el token de servicio:

1. Iniciar Express y Centro de Control IA.
2. Iniciar sesión normalmente en el POS con un usuario administrador.
3. Abrir **Asistente de IA** y pulsar **Conectar POS automáticamente**.
4. Confirmar que Express registra o reconoce idempotentemente **POS Operaciones** y que carga las cuatro operaciones.
5. Verificar que la base local del conector apunte al servicio Express previsto, actualmente `http://127.0.0.1:4174/api/ai/reports`.

La conexión local puede apuntar a loopback porque ambos servicios deben ejecutarse en el mismo equipo. Centro de Control IA debe permitir únicamente ese destino local previsto; no habilitar acceso general a redes privadas ni aceptar URLs arbitrarias. Para una instalación distribuida se requiere HTTPS y un destino de POS explícitamente aprobado.

### 6. Validar reportes

Las rutas disponibles y sus parámetros requeridos son:

| Operación | Parámetros | Validación adicional |
|---|---|---|
| `sales-daily` | `date`, `store_id` | Debe existir previamente el snapshot diario correspondiente. |
| `cash-closures` | `date`, `store_id` | Revisar los datos personales que devuelve antes de compartirlos. |
| `inventory-status` | `date`, `store_id` | Revisar el alcance de sucursal: el inventario actual puede ser global. |
| `operations-status` | `date`, `store_id` | Revisar que los conteos correspondan al alcance esperado. |

Probar primero con datos de prueba. Verificar que una llamada sin `POS_AI_READ_TOKEN` devuelve 401 y una llamada autenticada devuelve JSON para una fecha y sucursal autorizadas. No habilitar datos reales hasta confirmar aislamiento y permisos por sucursal.

## Diagnóstico del error actual

| Resultado | Significado y acción |
|---|---|
| `/api/office-systems/status` muestra **“Inicia sesión para continuar”** o HTTP 401 | Centro de Control IA aún no acepta la credencial de servicio o Express no la está enviando. No iniciar sesión en IA desde el POS ni quitar la autenticación global. |
| HTTP 503 en el POS | Revisar configuración ausente, disponibilidad del servicio central o timeout. Consultar el error aguas arriba sin registrar secretos. |
| `/api/integrations` devuelve 404 | El servicio central ejecutado no expone la API de integraciones requerida; actualizar/iniciar el backend correcto. |
| El botón indica que `POS_AI_READ_TOKEN` no está configurado | Falta la credencial de lectura IA → POS en Express. Es distinta del token de servicio Express → IA. |
| Una fuente devuelve 404 | Para `sales-daily`, generar el snapshot con la misma fecha y `store_id` antes de consultar. |
| Una integración ya existe con otra configuración | Revisarla en Centro de Control IA; no sobrescribirla automáticamente. |

## Criterios de aceptación

- [ ] El usuario solo inicia sesión en el POS; la interfaz no solicita credenciales de IA.
- [ ] La conexión Express → IA funciona con el token de servicio, sin exponerlo al navegador.
- [ ] Las APIs centrales siguen protegidas y rechazan solicitudes sin credenciales.
- [ ] El botón registra o reconoce idempotentemente la integración local.
- [ ] Centro de Control IA consulta los reportes del POS con el token separado `POS_AI_READ_TOKEN`.
- [ ] Los errores 401/403/404 se muestran como fallos; no se presenta una conexión falsa como exitosa.
- [ ] El servicio local central no se publica directamente a Internet.
- [ ] Se han probado fechas y sucursales permitidas y se revisaron las limitaciones de datos.

## Estado y alcance

El POS ya contiene el proxy a Centro de Control IA y el endpoint de configuración automática, pero el servicio central observado responde 401 a las APIs que el POS necesita. Este documento define la restauración segura; **por sí solo no corrige ese 401**. La modificación coordinada del backend central es un requisito previo.

La ruta heredada `/api/integrations` registra una integración local/global. No usarla para el SaaS público multiempresa: las conexiones compartidas SaaS deben configurarse dentro de la organización y requieren credenciales con alcance organizacional.

Consulta también:

- [Diagnóstico del error de conexión](./INFORME_CONEXION_IA_2026-11-28.md)
- [Guía de conexión pública y aislamiento multiempresa](./actualizacion_pos_centro_control_publico.md)
- [Contrato de reportes POS Vue 3 + Express](./integracion_punto_venta_vue3_express_reportes.md)
