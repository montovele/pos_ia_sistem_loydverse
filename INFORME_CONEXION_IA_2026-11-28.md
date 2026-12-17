# Informe de diagnóstico: conexión con Centro de Control IA

**Fecha:** 28 de noviembre de 2026  
**Sistema:** Loydverse POS / Centro de Control IA  
**Resultado:** conexión de red disponible; integración API bloqueada por autenticación.

## Resumen ejecutivo

El mensaje **“No se pudo conectar al servicio de IA — HTTP 503”** no indica que Centro de Control IA esté apagado ni que `CENTRAL_AI_URL` apunte a una dirección incorrecta. La dirección configurada resuelve al servicio local en `127.0.0.1:9500`, que responde, pero sus rutas API devuelven **HTTP 401** con el mensaje **“Inicia sesión para continuar”**.

El POS llama esas rutas desde su servidor Express sin proporcionar la sesión que exige Centro de Control IA. Además, el endpoint de estado del POS transforma cualquier respuesta no exitosa del servicio central en HTTP 503. Por eso la interfaz presenta un 503 aunque el problema observado en el servicio central es de autenticación.

## Evidencia recopilada

Se hicieron solicitudes locales a las siguientes rutas del Centro de Control IA:

| Ruta | Resultado observado |
|---|---|
| `/api/health` | HTTP 401 — “Inicia sesión para continuar” |
| `/api/status` | HTTP 401 — “Inicia sesión para continuar” |
| `/api/integrations` | HTTP 401 — “Inicia sesión para continuar” |
| `/api/models` | HTTP 401 — “Inicia sesión para continuar” |

La URL de conexión configurada apunta a `127.0.0.1:9500`; no se incluye aquí el contenido de `.env`.

## Causa técnica

1. En `server.py`, el manejador HTTP del servicio central invoca `authorize_local_panel()` antes de despachar `/api/status`, `/api/models` y `/api/integrations`. Sin una sesión reconocida, la solicitud se rechaza.
2. En `server/index.ts`, el POS solicita `/api/status` con una llamada `fetch` de servidor a servidor, sin una cookie de sesión de Centro de Control IA.
3. La ruta `/api/office-systems/status` solo expone si la respuesta fue exitosa: convierte toda respuesta no exitosa a HTTP 503 y devuelve `{ "available": false }`. Así oculta el 401 original.
4. Las solicitudes del POS para integraciones y modelos también se reenvían sin sesión central, por lo que esas funciones tampoco pueden operar con la configuración de autenticación actual.

El token `POS_AI_READ_TOKEN` resuelve el flujo inverso: permite a Centro de Control IA consultar reportes protegidos del POS. No autentica al POS frente a las API de Centro de Control IA.

## Impacto

- El indicador de conexión muestra un 503, aunque la evidencia observada es un 401 por falta de sesión.
- No se pueden cargar correctamente el estado, el catálogo de modelos ni las integraciones desde el POS.
- No es posible determinar desde este fallo si el motor de IA o los modelos están disponibles: la autorización impide alcanzar y evaluar ese estado.
- Cambiar `CENTRAL_AI_URL` o reiniciar el servicio no resolverá por sí solo esta incompatibilidad de autenticación.

## Corrección recomendada

Implementar autenticación de servicio a servicio entre Express POS y Centro de Control IA:

1. Definir un mecanismo de credenciales backend-a-backend independiente de la sesión interactiva del panel.
2. Validar esas credenciales en las rutas centrales necesarias, manteniendo protegidas las rutas administrativas.
3. Hacer que Express envíe las credenciales en sus llamadas al servicio central; no exponerlas al navegador ni registrarlas en logs.
4. Mantener el endpoint de estado separado de las rutas administrativas y devolver un resultado que distinga disponibilidad, falta de autenticación y errores de red.
5. Añadir pruebas que cubran autorización válida/ausente, errores aguas arriba y la propagación correcta del estado HTTP.
6. Después del cambio, validar estado, modelos, integraciones y una consulta real con una fuente autorizada.

No se recomienda quitar globalmente la autenticación de Centro de Control IA ni publicar el puerto `9500` a Internet. El estado actual requiere un cambio coordinado en ambos servicios para establecer una confianza de servicio segura.

## Archivos relacionados

- POS: [`server/index.ts`](./server/index.ts), rutas de proxy e indicador de estado.
- Interfaz POS: [`src/App.vue`](./src/App.vue), presentación del estado y errores.
- Centro de Control IA: `IAADVANCEDDIRECTORY/central-app/server.py`, autenticación del panel y rutas API.

## Alcance y limitaciones

Este diagnóstico verifica conectividad local y respuestas HTTP de las rutas indicadas. No se inspeccionaron ni copiaron secretos, no se autenticó una sesión administrativa central y no se probó una consulta contra un modelo. El resultado describe el estado observado el 28 de noviembre de 2026 y puede cambiar si se modifica la configuración o el mecanismo de autenticación.
