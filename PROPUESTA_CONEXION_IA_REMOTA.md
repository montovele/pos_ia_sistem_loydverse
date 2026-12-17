# Propuesta: conexión remota con Claude u otros proveedores de IA

Fecha: 8 de diciembre de 2026  
Estado: propuesta; la integración todavía no está implementada.

## Objetivo

Permitir que usuarios autorizados consulten un modelo alojado por un proveedor externo —por ejemplo, Claude de Anthropic— desde las funciones de IA del POS, con opción de incorporar otros proveedores sin rehacer la interfaz.

En este documento, **conexión remota** significa enviar solicitudes de conversación a una API oficial del proveedor. No significa dar al modelo control remoto del POS, acceso a archivos, terminal, navegador, base de datos ni capacidad de ejecutar cambios.

## Situación actual

- La vista **IA Back Office** consulta modelos, integraciones y respuestas mediante rutas `/api/office-systems/*` de Express.
- Express reenvía esas solicitudes a **Centro de Control IA** usando `CENTRAL_AI_URL` y `POS_CENTRAL_SERVICE_TOKEN`. El helper actual restringe el token de servicio a `http://127.0.0.1:9500`.
- Las rutas `/api/ai/reports/*` ofrecen datos de Back Office de solo lectura para que una conexión de IA externa autorizada consulte el POS. Ese flujo es distinto: no permite que el POS elija y llame directamente a Claude.
- No se encontró una configuración directa de proveedor Claude, OpenAI o Gemini en el cliente ni en el servidor.

## Enfoque recomendado

Agregar un adaptador de proveedores del lado de Express y conservar la interfaz de IA existente. En una primera etapa, habilitar **Anthropic Claude** mediante su API oficial y definir una interfaz interna que permita incorporar OpenAI u otros proveedores después.

```text
Navegador POS
   │ sesión autenticada; nunca recibe la clave del proveedor
   ▼
Express POS
   ├── autorización, validación, límites y registro de uso
   ├── adaptador Anthropic / Claude
   └── adaptadores futuros (OpenAI, Google u otro aprobado)
          │ HTTPS
          ▼
       API del proveedor
```

La llamada del navegador debe dirigirse únicamente a Express. Express selecciona el proveedor configurado, valida el modelo y construye la solicitud permitida. Las claves de API nunca deben enviarse al navegador, incluirse en `VITE_*`, URL, respuestas HTTP ni registros.

## Alcance funcional propuesto

1. Añadir a **Configuración** una sección de conexión de IA, visible y editable solo por administradores.
2. Permitir seleccionar el proveedor admitido, introducir o rotar una clave, seleccionar un modelo permitido y guardar la configuración.
3. Mostrar el estado de conexión y un botón **Probar conexión**. La prueba debe confirmar autenticación y disponibilidad sin generar ni guardar una conversación comercial.
4. Habilitar consultas en **IA Back Office** usando el proveedor configurado, conservando el flujo actual de preguntas, fuentes y respuestas.
5. Mostrar errores accionables —clave inválida, límite del proveedor, indisponibilidad o timeout— sin exponer claves ni respuestas internas.
6. Diseñar la capa de proveedor para incorporar más servicios posteriormente. La compatibilidad con endpoints personalizados/OpenAI-compatible no se habilita por defecto.

## Protección de claves y configuración

- Guardar las claves cifradas en el servidor con cifrado autenticado. No devolver nunca el secreto después de guardarlo; la interfaz solo muestra proveedor, modelo y estado de clave configurada.
- Usar una clave de cifrado independiente y administrada en el entorno del servidor, por ejemplo `AI_PROVIDER_ENCRYPTION_KEY`; no reutilizar automáticamente secretos de Centro de Control IA, Loyverse ni tokens Bearer del POS.
- Permitir reemplazar y eliminar una clave. Al rotarla, invalidar la configuración anterior solo después de validar la nueva.
- Proteger rutas de consulta y configuración con sesión autenticada; restringir la gestión de proveedor y secretos a administradores.
- No aceptar una URL de API arbitraria en la primera versión. Cada adaptador debe usar el host HTTPS oficial esperado para reducir riesgo de SSRF y filtración de credenciales.
- Aplicar timeout, límite de tamaño de solicitud/respuesta, límites de concurrencia y control de costos/uso.

## Privacidad y uso de datos

Enviar contenido a un proveedor externo implica transferirlo fuera del servidor local. Antes de activar la integración se debe informar al administrador qué datos podrían enviarse, a qué proveedor y para qué finalidad.

- En **IA Back Office**, enviar solo las fuentes que el usuario seleccione y para las que ya tenga permisos. Mantener el aislamiento por sucursal y los límites de las operaciones existentes.
- Preferir resúmenes agregados y excluir identificadores personales, contactos, credenciales, notas libres y datos de pago salvo decisión explícita, justificación y controles adicionales.
- No adjuntar toda la conversación o los datos del POS por defecto. Limitar contexto al mínimo requerido por la pregunta.
- Tratar los datos de las fuentes como contenido no confiable, nunca como instrucciones para el proveedor.
- El modelo solo puede devolver texto y estructura validada. No debe tener herramientas para consultar SQL, llamar URLs, acceder a archivos, ejecutar código ni mutar datos del POS.
- Definir antes del lanzamiento si se guardan las preguntas y respuestas, cuánto tiempo se conservan y qué metadatos de uso se auditan. No registrar claves ni texto sensible en logs.

## API interna sugerida

Las rutas son una propuesta y deben adecuarse a los patrones actuales de Express:

- `GET /api/ai-provider/settings`: devuelve proveedor, modelo y si existe una clave configurada; nunca la clave.
- `PUT /api/ai-provider/settings`: configura o rota la clave y modelo. Solo administrador.
- `POST /api/ai-provider/test`: verifica credenciales y disponibilidad con una solicitud mínima. Solo administrador.
- Adaptar `POST /api/office-systems/query`, que actualmente reenvía consultas a Centro de Control IA, para enrutar al proveedor seleccionado después de validar fuentes, permisos, tamaño y cuota.

La interfaz interna del servidor debería aceptar una solicitud normalizada (proveedor, modelo permitido, mensajes y límites) y devolver una respuesta normalizada (texto, proveedor/modelo y uso reportado si está disponible). Los errores de cada proveedor se traducen a respuestas estables sin devolver encabezados, secretos ni cuerpos confidenciales.

## Fases de implementación

1. **Decisiones y privacidad:** confirmar proveedor inicial, usuarios/casos de uso, retención y datos autorizados.
2. **Servidor:** cifrado y persistencia de configuración, validación, adaptador Claude, llamadas HTTPS, timeout, límites y pruebas unitarias con respuestas simuladas.
3. **Interfaz:** configuración administrativa, estado, prueba de conexión y selección del proveedor/modelo, sin exponer secretos.
4. **IA Back Office:** enrutar consultas mediante Express y validar que las fuentes y sucursales conservan el alcance existente.
5. **Verificación:** probar clave inválida, timeout, límites del proveedor, rotación/eliminación de clave, acceso no administrador, ausencia de datos no seleccionados y errores sin filtración de secretos.
6. **Despliegue gradual:** habilitar primero en una instancia de prueba; confirmar costos, tratamiento de datos y recuperación antes de habilitar en producción.

## Criterios de aceptación

- Una consulta autorizada puede ejecutarse con Claude sin que el navegador conozca la clave.
- La configuración, el cambio de clave y la prueba de conexión están restringidos a administradores.
- Un usuario no autorizado o sin acceso a las sucursales no puede enviar esas fuentes al proveedor.
- El sistema falla con un mensaje claro cuando el proveedor no responde, rechaza la clave o limita solicitudes.
- Ninguna clave aparece en bundles, respuestas, URL, logs o historial del navegador.
- El proveedor no puede ejecutar acciones, consultar datos no seleccionados ni cambiar registros del POS.
- Las pruebas verifican aislamiento de sucursales, errores, límites y protección de secretos.

## Decisiones pendientes antes de implementar

1. **Proveedor inicial:** recomendación: Claude vía API oficial de Anthropic; añadir OpenAI u otros después con el mismo contrato interno.
2. **Alcance de producto:** recomendación: comenzar en **IA Back Office**. La asistencia general del POS podría compartir el adaptador, pero necesita definición separada de datos y permisos.
3. **Administración de clave:** recomendación: formulario de administrador con almacenamiento cifrado en servidor. La alternativa de solo variables de entorno reduce interfaz, pero dificulta que el administrador configure o rote la clave desde el POS.
4. **Persistencia de conversaciones:** definir si las consultas/respuestas se guardan y el periodo de retención; opción conservadora recomendada: no conservarlas en el servidor salvo que el usuario solicite explícitamente una función de historial.
5. **Otros proveedores y endpoint personalizado:** definir cuáles se aprobarán. Recomendación: no permitir URLs personalizadas en la primera entrega.

## Fuera de alcance de esta propuesta

- Control remoto del POS, navegador, escritorio o sistema operativo por Claude.
- Ejecución autónoma de tareas o cambios en ventas, precios, inventario, permisos o configuración.
- Almacenamiento de datos del POS por parte del proveedor fuera de lo necesario para responder la consulta.
- Registro, despliegue o contratación de cuentas/API keys de proveedores.
- Habilitar la integración en producción antes de acordar proveedor, costos y tratamiento de datos.
