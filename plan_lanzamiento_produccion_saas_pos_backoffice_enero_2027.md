# Plan de implementación en producción y lanzamiento comercial
## Plataforma SaaS POS + Back Office para comercios en México

**Versión:** 1.0  
**Fecha de elaboración:** 24 de diciembre de 2026  
**Objetivo de salida comercial:** enero de 2027  
**Mercado inicial:** México  
**Modelo:** Software como servicio (SaaS)  
**Estado funcional comunicado:** plataforma POS + Back Office probada durante seis meses en una panadería  
**Prioridad inmediata:** completar la preparación comercial y operativa, desplegar la capa SaaS necesaria y comenzar a vender en enero de 2027.

---

## 1. Resumen ejecutivo

El objetivo de este documento es convertir la estrategia y el programa piloto previamente planteados en un plan de ejecución orientado a producción y ventas. La meta ya no es diseñar un producto desde cero ni esperar a completar un piloto exploratorio de ocho semanas antes de comercializarlo. La meta es preparar la plataforma existente para operar como un servicio SaaS comercial, publicar la oferta y comenzar a incorporar clientes de pago durante enero de 2027.

### 1.1 Información nueva incorporada

El propietario del proyecto confirma que:

- Se trata de un sistema nuevo e independiente, distinto de otros sistemas y proyectos mencionados anteriormente.
- La plataforma ya fue probada durante seis meses en una panadería.
- Por lo tanto, existe experiencia de uso real y una validación operativa inicial en ese giro comercial.
- El propósito inmediato es llevarla a producción y comenzar ventas en enero de 2027.

Esta experiencia de seis meses debe considerarse evidencia relevante de validación en operación real. No debe presentarse como una certificación, auditoría externa ni garantía de que todos los giros comerciales, configuraciones, cargas o condiciones de infraestructura estén validados. La salida comercial debe aprovechar lo aprendido en la panadería y verificar los controles específicos de operación SaaS: contratación, cobro, licencias, aislamiento de empresas, soporte, respaldos, monitoreo y recuperación.

### 1.2 Cambio de enfoque

El programa inicial proponía preparar y ejecutar un piloto de 20–30 negocios durante diez semanas. Con la información nueva, se recomienda modificar su función:

- La prueba de seis meses en la panadería constituye la validación operativa inicial ya realizada.
- No se debe retrasar el inicio de ventas para repetir un piloto largo como requisito previo.
- Los 20–30 negocios pasan a ser una meta de incorporación comercial controlada y diversificación de clientes, no una barrera que impida comenzar a vender.
- Se mantiene la incorporación por cohortes para controlar soporte, incidencias y calidad del servicio.
- La expansión a otros giros debe ser gradual y basada en las funciones realmente disponibles y verificadas.

**Decisión estratégica:** lanzar comercialmente en enero de 2027 con un alcance inicial controlado, siempre que se cumplan los criterios de salida a producción definidos en este documento.

---

## 2. Objetivo general y resultados esperados

### Objetivo general

Implementar en producción la capa comercial y operativa SaaS de la plataforma POS + Back Office, habilitar contratación y cobro, preparar los procesos de administración y soporte, y comenzar la adquisición e incorporación de clientes durante enero de 2027.

### Resultados esperados para el lanzamiento

1. Plataforma productiva accesible mediante dominios y certificados válidos.
2. POS y Back Office disponibles para clientes bajo condiciones de servicio definidas.
3. Catálogo comercial de planes, precios, límites y características publicado.
4. Flujo funcional de alta de empresas y usuarios.
5. Suscripciones y estados de cuenta administrables.
6. Proveedor de pagos seleccionado e integrado, o un procedimiento de cobro inicial controlado y conciliable si la integración recurrente no alcanza a quedar lista.
7. Panel administrativo global para consultar empresas, planes, suscripciones, pagos y eventos relevantes.
8. Aislamiento multi-tenant comprobado.
9. Respaldos y procedimiento de recuperación probados.
10. Canales, horarios y niveles de soporte definidos.
11. Material comercial, demostración y proceso de contratación preparados.
12. Primeros clientes de pago incorporados durante enero.
13. Indicadores de uso, ingresos, conversión, incidencias y costos disponibles.

Las metas numéricas de clientes e ingresos deberán definirse con base en la capacidad comercial y de soporte disponible. La meta de referencia de 20–30 negocios se conserva como objetivo de incorporación inicial, no como resultado garantizado.

---

## 3. Estado del producto y alcance de la validación

### 3.1 Validación existente

La prueba de seis meses en una panadería debe documentarse como caso de uso de referencia. Antes de utilizarla públicamente como testimonio o caso de éxito, conviene recopilar:

- Fecha de inicio y duración efectiva de uso.
- Módulos utilizados: POS, Back Office, inventario, reportes, usuarios, sucursales u otros.
- Volumen aproximado de productos, usuarios y operaciones, cuando pueda compartirse.
- Procesos que se ejecutan diariamente.
- Incidencias relevantes registradas y su resolución.
- Continuidad del servicio y condiciones de conectividad.
- Funciones que todavía se realizan fuera del sistema.
- Comentarios del responsable y usuarios.
- Autorización expresa para utilizar el nombre, logotipo, imágenes o testimonio del establecimiento.

No se deben inventar métricas, resultados económicos, porcentajes de mejora ni testimonios. Si no hay registros históricos confiables, el caso se presentará como experiencia de uso de seis meses, sin atribuir resultados cuantitativos.

### 3.2 Alcance de la primera versión comercial

La primera versión comercial debe incluir únicamente capacidades que existan y hayan sido verificadas.

**Incluido como alcance objetivo:**

- Alta y administración de empresas.
- Usuarios, empleados, roles y permisos.
- Sucursales y terminales según los límites del plan.
- Catálogo, productos, precios e inventario, conforme a las funciones disponibles.
- Operación POS.
- Back Office y reportes disponibles.
- Suscripción, plan y estado de cuenta.
- Control de acceso por derechos contratados.
- Atención y seguimiento de incidencias.
- Respaldo, monitoreo y auditoría de operaciones administrativas.

**Fuera del compromiso comercial inicial, salvo verificación expresa:**

- Funciones fiscales o emisión de CFDI no implementadas y validadas.
- Integraciones de terceros que no estén probadas.
- Hardware o periféricos no verificados.
- Migraciones complejas sin evaluación.
- Personalizaciones exclusivas no incluidas en el producto.
- Garantías de resultados financieros o comerciales para el cliente.
- Funciones futuras que estén únicamente en el roadmap.

### 3.3 Validación por giro

La panadería representa una validación real en un entorno comercial específico. Para ampliar el mercado, se recomienda incorporar nuevos negocios en grupos pequeños y registrar diferencias operativas. Los primeros segmentos sugeridos son:

1. Panaderías y comercios de alimentos con procesos similares.
2. Abarrotes y tiendas de conveniencia.
3. Boutiques, papelerías y comercios especializados.
4. Cafeterías y restaurantes, únicamente cuando el flujo actual cubra sus necesidades.
5. Negocios con más de una sucursal, después de verificar el comportamiento multisucursal.

La experiencia de la panadería reduce incertidumbre sobre el uso cotidiano en ese entorno, pero no sustituye la validación de procesos distintos.

---

## 4. Arquitectura objetivo para operar como SaaS

La recomendación es mantener separados el núcleo operativo del POS/Back Office y la capa comercial SaaS. No se debe reescribir el sistema operativo si ya cumple su función. La nueva capa debe controlar contratación, cobro, licencias, límites y administración de clientes.

### 4.1 Dominios funcionales

- **TenantDomain:** empresas, cuentas y contexto de cada cliente.
- **PlanDomain:** planes, precios y características.
- **SubscriptionDomain:** altas, renovaciones, cambios y cancelaciones.
- **BillingDomain:** periodos, cargos, saldos y documentos de cobro.
- **PaymentDomain:** integración con el proveedor de pagos.
- **EntitlementDomain:** derechos de uso habilitados por plan.
- **UsageDomain:** medición de consumo y límites.
- **NotificationDomain:** avisos de pago, vencimiento y renovación.
- **SaaSAdminDomain:** administración global de la plataforma.

Los nombres son referencias conceptuales; deben adaptarse a la estructura y convenciones del repositorio real.

### 4.2 Separación de autorizaciones

Deben existir tres controles distintos:

1. **RBAC:** qué puede hacer cada usuario dentro de su empresa.
2. **Entitlements:** qué funcionalidades contrató y tiene habilitadas la empresa.
3. **Límites de uso:** cuántas sucursales, terminales, usuarios u otros recursos permite su plan.

Una operación debe respetar tanto los permisos del usuario como los derechos y límites de la empresa. No basta con ocultar botones en el frontend; la API debe validar los permisos y límites en el servidor.

### 4.3 Aislamiento multi-tenant

Antes de aceptar clientes externos, se debe verificar:

- El `tenant_id` o identificador equivalente se obtiene de una sesión o contexto validado en servidor, no de un valor confiado del frontend.
- Las consultas y escrituras se limitan al tenant correspondiente.
- Los procesos en segundo plano, reportes, exportaciones, archivos y notificaciones conservan el contexto correcto.
- Las claves, índices y relaciones respetan la separación por empresa.
- Las operaciones administrativas globales están separadas de los accesos de clientes.
- Se ejecutan pruebas automatizadas intentando acceder desde una empresa a datos de otra.
- Los registros de auditoría permiten identificar acciones administrativas sensibles.

**Criterio de bloqueo:** cualquier exposición confirmada de información entre empresas impide ampliar el lanzamiento hasta corregir y volver a probar el aislamiento.

### 4.4 Operación POS y conectividad

Si el POS opera sin conexión, se debe probar expresamente:

- Qué operaciones pueden realizarse offline.
- Cuánto tiempo puede mantenerse esa condición.
- Cómo se sincronizan las ventas al recuperar conexión.
- Cómo se evitan duplicados mediante identificadores e idempotencia.
- Cómo se resuelven conflictos.
- Qué ocurre si el dispositivo se cierra o reinicia durante una operación.
- Qué datos quedan disponibles localmente y cómo se protegen.

No se debe anunciar capacidad offline ni prometer continuidad bajo cualquier condición sin pruebas verificables.

---

## 5. Monetización y oferta comercial

Los documentos estratégicos proponen los siguientes precios de referencia. Deben tratarse como una propuesta inicial y no como precios de mercado garantizados. Antes de publicarlos se debe cerrar la matriz de funciones, límites, impuestos y condiciones.

| Plan | Precio mensual propuesto | Alcance de referencia |
|---|---:|---|
| Starter | $249 MXN | 1 establecimiento y 1 terminal; POS, Back Office, catálogo, inventario básico, clientes y reportes esenciales |
| Professional | $499 MXN | Funciones de Starter más compras/proveedores, inventario avanzado disponible, empleados, roles, reportes avanzados e historial ampliado |
| Business | $899 MXN | Hasta 3 sucursales, información centralizada, indicadores consolidados, usuarios avanzados, integraciones y soporte prioritario |
| Enterprise | Cotización | Límites configurables, API/integraciones, migración, capacitación, SLA y soporte especializado |

**Todos los precios anteriores son antes de IVA**, sujetos a confirmación comercial y fiscal.

### 5.1 Decisiones comerciales que deben cerrarse

- Cobro por empresa, sucursal, terminal, usuario o combinación.
- Límites exactos por plan.
- Funciones incluidas y excluidas.
- Precio de sucursal adicional.
- Precio de implementación, configuración y migración.
- Duración y condiciones de prueba gratuita.
- Política de renovación, cancelación y reembolso.
- Periodo de gracia ante un pago fallido.
- Soporte incluido por plan.
- Condiciones del pago anual y descuentos.
- Tratamiento de cambios de plan durante un periodo vigente.

### 5.2 Prueba gratuita

Se propone evaluar una prueba de 14 días, con acceso suficiente para que el negocio realice operaciones. Al finalizar, el cliente debe poder contratar un plan sin perder configuración ni datos.

La prueba debe tener fecha de inicio y fin, seguimiento comercial y reglas claras de conversión. No se recomienda ofrecer acceso gratuito ilimitado desde el lanzamiento.

### 5.3 Servicios complementarios

Se pueden cotizar por separado:

- Configuración inicial.
- Importación de catálogo.
- Migración desde otro POS.
- Instalación y configuración de hardware.
- Capacitación adicional.
- Integraciones especiales.
- Soporte extendido.
- Sucursal adicional.

El precio de estos servicios debe basarse en horas reales y costos directos, no en estimaciones arbitrarias.

---

## 6. Suscripciones, pagos y ciclo de vida de clientes

### 6.1 Funciones mínimas

La capa SaaS debe permitir:

- Consultar planes disponibles.
- Registrar una contratación.
- Asociar una suscripción con una empresa.
- Registrar el estado de la suscripción.
- Activar derechos de uso al confirmar el pago o autorización correspondiente.
- Renovar, cancelar y cambiar de plan.
- Registrar pagos exitosos, fallidos y pendientes.
- Gestionar periodo de prueba.
- Notificar vencimientos y pagos fallidos.
- Consultar historial de eventos.
- Recuperar pagos pendientes y conciliar movimientos.

### 6.2 Estados sugeridos

- `trialing`
- `active`
- `past_due`
- `grace_period`
- `canceled`
- `expired`
- `incomplete`

La transición entre estados debe quedar documentada y probada. Un pago fallido no debe borrar información del negocio. Se debe definir el acceso durante el periodo de gracia y el comportamiento posterior a la suspensión o cancelación.

### 6.3 Proveedor de pagos

Los documentos contemplan Stripe Billing y Mercado Pago como candidatos. La decisión debe basarse en disponibilidad para el modelo de cobro requerido, comisiones, recurrencia, experiencia del cliente, conciliación, webhooks, soporte y condiciones contractuales vigentes.

La integración debe:

- Verificar firmas de webhooks.
- Ser idempotente ante eventos duplicados.
- Registrar el identificador del proveedor y la transacción.
- Conciliar pagos con la suscripción correspondiente.
- No activar una suscripción solo porque el navegador regrese a una URL de éxito.
- No almacenar datos sensibles de tarjetas.
- Registrar errores y permitir su revisión desde administración.

Si la integración de cobro recurrente no puede completarse y probarse antes de la fecha comercial, se puede iniciar con un procedimiento de cobro manual controlado, siempre que el contrato, el registro del pago, la conciliación y la activación administrativa sean trazables. No se debe simular una automatización que todavía no existe.

### 6.4 Facturación y CFDI

Debe definirse si la empresa emitirá CFDI por las suscripciones, cómo se recopilarán los datos fiscales, qué proveedor o proceso se utilizará y quién será responsable de la emisión y corrección. No se debe anunciar facturación electrónica como disponible hasta verificar el proceso completo con asesoría fiscal y documentación vigente.

---

## 7. Panel administrativo SaaS

El operador de la plataforma necesita una consola global independiente de los paneles de los comercios.

### Funciones mínimas para el lanzamiento

- Listado y búsqueda de empresas.
- Estado de cada empresa.
- Alta, activación y suspensión controlada.
- Consulta y edición autorizada de planes.
- Consulta de suscripciones y fechas de renovación.
- Historial de pagos.
- Pagos fallidos y pendientes.
- Gestión de periodos de prueba.
- Consulta de límites y uso.
- Registro de eventos de webhooks.
- Métricas comerciales básicas.
- Registro de incidencias o acceso a la herramienta de soporte.
- Auditoría de acciones administrativas.

Las acciones sensibles deben exigir permisos específicos, motivo de intervención y registro de auditoría.

---

## 8. Preparación de producción

La experiencia de seis meses de uso en una panadería es una base funcional importante, pero la operación SaaS requiere controles adicionales para atender varias empresas y cobrar por el servicio.

### 8.1 Infraestructura y despliegue

- Definir dominios de producción y subdominios necesarios.
- Configurar DNS, HTTPS y certificados.
- Separar configuración de desarrollo, pruebas y producción.
- Gestionar secretos y credenciales fuera del código fuente.
- Definir procesos de despliegue y reversión.
- Verificar límites de recursos y capacidad de crecimiento.
- Configurar monitoreo de disponibilidad, errores y recursos.
- Centralizar logs sin exponer datos sensibles.
- Definir responsable de guardia y escalamiento.

### 8.2 Base de datos y recuperación

- Ejecutar respaldo completo antes de cambios importantes.
- Programar respaldos automáticos.
- Mantener copias fuera del servidor principal cuando sea viable.
- Probar restauración en un entorno separado.
- Documentar RPO y RTO objetivo.
- Probar migraciones de base de datos.
- Evitar cambios destructivos sin plan de reversión.
- Verificar integridad de ventas, inventarios y movimientos.

Tener un respaldo programado no es suficiente: debe existir evidencia de que puede restaurarse.

### 8.3 Seguridad

- HTTPS en todas las conexiones.
- Contraseñas protegidas mediante algoritmos adecuados.
- Control de sesión y expiración.
- Protección de endpoints administrativos.
- Validación de entradas y autorización en servidor.
- Rate limiting donde corresponda.
- Gestión segura de secretos.
- Registro de actividad sensible.
- Revisión de dependencias y vulnerabilidades conocidas.
- Procedimiento de respuesta ante incidentes.

### 8.4 Pruebas de aceptación previas al lanzamiento

| Área | Prueba mínima | Criterio de aceptación |
|---|---|---|
| Registro | Crear empresa nueva | Alta correcta y trazable |
| Usuarios | Invitar y asignar roles | Acceso limitado al rol |
| Multi-tenant | Intentar consultar datos de otra empresa | Acceso denegado |
| POS | Registrar venta y consultar resultado | Venta íntegra y consistente |
| Inventario | Registrar movimiento | Existencia y trazabilidad correctas |
| Back Office | Consultar reportes | Datos consistentes con operaciones |
| Suscripción | Activar, renovar y cancelar | Estado y derechos coherentes |
| Pago | Simular aprobado, rechazado y duplicado | Conciliación correcta e idempotente |
| Límites | Superar límite contratado | Bloqueo controlado y mensaje claro |
| Offline | Perder y recuperar conexión, si aplica | Sin pérdida ni duplicación |
| Respaldo | Restaurar copia | Datos recuperables |
| Soporte | Registrar y escalar incidencia | Responsable y seguimiento definidos |

---

## 9. Operación, incorporación y soporte

El proceso de incorporación debe ser repetible para que cada nuevo cliente no dependa de improvisaciones.

### 9.1 Flujo estándar de onboarding

1. Calificar al prospecto y confirmar que el giro es compatible con las funciones disponibles.
2. Presentar demostración y alcance.
3. Seleccionar plan y condiciones.
4. Aceptar contrato, términos y aviso de privacidad.
5. Crear empresa y administrador.
6. Configurar sucursal, usuarios y permisos.
7. Importar o capturar catálogo.
8. Validar precios, impuestos e inventario inicial.
9. Probar hardware y conectividad compatibles.
10. Capacitar al administrador y usuarios operativos.
11. Completar una venta de prueba.
12. Revisar reportes y procesos clave.
13. Activar la suscripción y registrar fecha de inicio.
14. Entregar canal de soporte y guía de uso.
15. Realizar seguimiento durante los primeros días.

### 9.2 Niveles de incidencia

- **P0 — Crítica:** exposición de datos, pérdida de datos o indisponibilidad general. Atención inmediata; detener altas o expansión cuando corresponda.
- **P1 — Alta:** impide cobrar o completar un proceso esencial. Prioridad máxima después de P0.
- **P2 — Media:** función secundaria afectada con alternativa temporal.
- **P3 — Baja:** problema visual o menor sin impacto operativo importante.

No se deben solicitar contraseñas ni datos completos de tarjetas a los clientes.

### 9.3 Capacidad de soporte

Antes de ampliar el número de clientes se debe conocer:

- Tiempo medio de incorporación.
- Horas de soporte por negocio.
- Incidencias por módulo.
- Tiempo de primera respuesta.
- Tiempo de resolución.
- Solicitudes repetidas.
- Costo real de atención por cliente.

La incorporación debe crecer por cohortes de acuerdo con la capacidad real del equipo.

---

## 10. Estrategia de lanzamiento comercial

### 10.1 Posicionamiento

La comunicación debe enfocarse en el resultado para el comercio: administrar ventas, productos, inventario y operación desde una plataforma integrada de POS y Back Office.

La experiencia de seis meses en una panadería puede utilizarse como evidencia de uso real, siempre con autorización del establecimiento y sin exagerar los resultados.

### 10.2 Canales de adquisición

- Sitio web comercial con planes y solicitud de demostración.
- Demostraciones presenciales o remotas.
- Prospección directa a comercios.
- Referidos de clientes.
- Distribuidores de hardware POS.
- Despachos contables y consultores de negocio.
- Integradores y proveedores tecnológicos.
- Redes sociales con demostraciones concretas.
- SEO y contenido educativo.
- Campañas de búsqueda pagada cuando el costo de adquisición pueda medirse.

### 10.3 Proceso comercial

1. Prospecto identificado.
2. Contacto y calificación.
3. Demostración.
4. Identificación de necesidades y compatibilidad.
5. Presentación de plan y precio.
6. Propuesta y condiciones.
7. Contratación y pago.
8. Alta y configuración.
9. Capacitación.
10. Seguimiento de adopción y renovación.

El interés verbal no debe contarse como venta. Los indicadores comerciales deben distinguir prospectos, demostraciones, propuestas, contratos y pagos efectivamente recibidos.

### 10.4 Material comercial necesario

- Página principal del producto.
- Tabla comparativa de planes.
- Presentación comercial breve.
- Video de demostración.
- Guía de incorporación.
- Preguntas frecuentes.
- Condiciones de servicio.
- Aviso de privacidad.
- Contrato o términos de suscripción.
- Formato de levantamiento de necesidades.
- Caso de uso de la panadería, si existe autorización.

---

## 11. Calendario de ejecución hacia enero de 2027

Este calendario es un objetivo de gestión elaborado el 24 de diciembre de 2026. Debe ajustarse a la disponibilidad del equipo y al resultado de la auditoría técnica. No presupone que las funciones de monetización ya estén implementadas.

### Fase 1 — Diagnóstico y congelamiento del alcance
**24–26 de diciembre de 2026**

- Confirmar repositorio, ramas y entorno productivo del sistema nuevo.
- Revisar arquitectura, frontend, backend y base de datos.
- Inventariar módulos existentes.
- Identificar funciones que ya están probadas durante los seis meses.
- Documentar incidencias conocidas y pendientes.
- Confirmar modelo multi-tenant y estrategia de aislamiento.
- Definir matriz de funciones comerciales.
- Congelar alcance de la primera versión de lanzamiento.

**Entregable:** diagnóstico técnico y matriz de estado: implementado, parcial, pendiente y por validar.

### Fase 2 — Cierre de monetización y administración
**27–30 de diciembre de 2026**

- Confirmar planes, precios y límites.
- Implementar o terminar el alta de empresas.
- Implementar planes y suscripciones.
- Implementar entitlements y límites.
- Seleccionar proveedor de pagos.
- Integrar checkout, webhooks y conciliación, o formalizar un cobro inicial manual controlado.
- Preparar panel SaaS administrativo.
- Definir ciclo de vida de suscripciones.
- Definir procedimiento fiscal y de comprobantes.

**Entregable:** contratación y administración SaaS operables en entorno de pruebas.

### Fase 3 — Validación de producción y operación
**31 de diciembre de 2026 – 3 de enero de 2027**

- Ejecutar pruebas de aceptación.
- Probar aislamiento entre empresas.
- Probar cobros aprobados, rechazados y duplicados.
- Probar activación y suspensión.
- Probar respaldos y restauración.
- Verificar monitoreo, logs y alertas.
- Revisar términos, privacidad y condiciones comerciales.
- Preparar soporte y documentación.
- Realizar prueba integral desde registro hasta operación.

**Entregable:** acta de salida a producción con bloqueantes cerrados y responsables identificados.

### Fase 4 — Inicio de ventas
**4–10 de enero de 2027**

- Publicar página comercial y precios aprobados.
- Habilitar solicitud de demostración y contratación.
- Iniciar prospección y demostraciones.
- Incorporar primeros clientes de pago.
- Registrar tiempo de alta y soporte.
- Recopilar retroalimentación de los primeros clientes.

**Entregable:** primeras contrataciones y clientes operando bajo condiciones comerciales claras.

### Fase 5 — Expansión controlada
**11–31 de enero de 2027**

- Incorporar negocios por cohortes.
- Priorizar giros cercanos a la experiencia de la panadería.
- Ampliar a otros segmentos conforme se comprueben sus flujos.
- Medir conversión, uso, incidencias y costos.
- Ajustar documentación y onboarding.
- Revisar semanalmente estabilidad y soporte.
- Decidir ritmo de adquisición para febrero.

**Entregable:** informe de enero con clientes incorporados, ventas cobradas, uso, retención temprana, incidencias y costos.

---

## 12. Criterios de salida a producción (Go / No-Go)

El lanzamiento debe decidirse mediante criterios objetivos.

### Bloqueantes: no lanzar hasta resolver

- Exposición o posibilidad demostrada de acceso cruzado entre empresas.
- Pérdida, corrupción o duplicación no controlada de ventas.
- Imposibilidad de recuperar la base de datos.
- Accesos administrativos inseguros.
- Cobros que puedan duplicarse o activar cuentas incorrectamente.
- Fallos críticos que impidan operar el POS o consultar información esencial.
- Ausencia de responsable de soporte y respuesta ante incidentes.

### Requisitos para lanzamiento comercial

- POS y Back Office funcionales en producción.
- Alta de empresa repetible.
- Roles y permisos verificados.
- Plan y límites definidos.
- Método de cobro y conciliación operativo.
- Suscripción y derechos de uso consistentes.
- Respaldo y restauración probados.
- Monitoreo y registro de errores.
- Condiciones comerciales y privacidad publicadas.
- Proceso de onboarding documentado.
- Canal de soporte activo.
- Material comercial basado en funciones reales.

Si la automatización de pagos recurrentes no está lista, se podrá evaluar una modalidad inicial de contratación y cobro manual controlado, siempre que no se confunda con una pasarela automatizada y que cada operación sea verificable.

---

## 13. Indicadores de gestión

### Producto y operación

- Empresas creadas.
- Empresas activas en los últimos 7 días.
- Usuarios activos por empresa.
- Días activos por semana.
- Ventas procesadas.
- Uso de POS y Back Office.
- Errores por módulo.
- Tiempo de respuesta.
- Incidencias de sincronización.
- Incidentes de seguridad.
- Tiempo de incorporación.
- Tickets por negocio.
- Tiempo de resolución.

### Comercial y financiero

- Prospectos.
- Demostraciones.
- Propuestas.
- Contratos firmados.
- Clientes con primer pago recibido.
- Conversión por segmento.
- Plan contratado.
- MRR (ingreso mensual recurrente).
- ARR (ingreso anual recurrente).
- ARPU (ingreso promedio por cliente).
- Churn (cancelación).
- CAC (costo de adquisición).
- LTV (valor de vida del cliente).
- Margen por cliente.
- Costo de onboarding y soporte.

### Referencias de conversión del programa original

El documento del piloto sugería como señales de referencia activación de al menos 80%, uso recurrente de al menos 70% de los activados y conversión a pago de al menos 30% de los activados. Estos umbrales pueden orientar la evaluación de cohortes, pero no deben convertirse en promesas ni confundirse con resultados ya obtenidos.

---

## 14. Proyección comercial de referencia

El documento de modelo de negocio utiliza un ARPU hipotético de $499 MXN mensuales. Con ese supuesto, los ingresos recurrentes brutos serían:

| Clientes de pago | MRR estimado | ARR estimado |
|---:|---:|---:|
| 50 | $24,950 MXN | $299,400 MXN |
| 100 | $49,900 MXN | $598,800 MXN |
| 250 | $124,750 MXN | $1,497,000 MXN |
| 500 | $249,500 MXN | $2,994,000 MXN |
| 1,000 | $499,000 MXN | $5,988,000 MXN |

Son escenarios aritméticos, no pronósticos. No descuentan IVA, comisiones, devoluciones, impuestos, infraestructura, personal, soporte, CAC ni otros costos. El ARPU real dependerá de la mezcla de planes y servicios adicionales.

---

## 15. Riesgos y controles prioritarios

| Riesgo | Control |
|---|---|
| Suponer que la prueba de una panadería valida todos los giros | Lanzamiento por segmentos y cohortes |
| Aislamiento multi-tenant insuficiente | Pruebas automatizadas y revisión de seguridad |
| Cobro duplicado o evento falso | Firma, idempotencia y conciliación |
| Dependencia del proveedor de pagos | Adaptador interno y procedimiento de contingencia |
| Onboarding complejo | Guías, plantillas y seguimiento |
| Soporte no escalable | Medición de horas y capacidad máxima |
| Pérdida o duplicación de ventas | Idempotencia, respaldos y reconciliación |
| Funciones anunciadas que no existen | Matriz comercial verificada |
| Incumplimiento fiscal o contractual | Revisión especializada antes de prometer funciones |
| Precio inferior al costo de servicio | Medir infraestructura, soporte y margen por cliente |
| Personalizaciones descontroladas | Alcance cerrado y cotización separada |

---

## 16. Decisiones pendientes que deben resolverse durante la ejecución

1. ¿Cuál será el dominio y la marca comercial definitiva?
2. ¿Qué repositorio, rama y entorno corresponden exclusivamente a este sistema nuevo?
3. ¿Qué módulos exactos fueron utilizados durante los seis meses en la panadería?
4. ¿Qué incidencias se presentaron durante ese periodo y cuáles siguen abiertas?
5. ¿El POS trabaja offline? ¿Qué escenarios están probados?
6. ¿El cobro será por empresa, sucursal, terminal, usuario o combinación?
7. ¿Qué límites exactos tendrá cada plan?
8. ¿Qué proveedor de pagos se utilizará?
9. ¿Se habilitará cobro recurrente automatizado desde el primer día o se comenzará con cobro manual controlado?
10. ¿Cómo se emitirá CFDI por las suscripciones?
11. ¿Qué periodo de gracia y política de suspensión se aplicarán?
12. ¿Qué soporte estará incluido en cada plan?
13. ¿Cuántos negocios puede incorporar y atender el equipo durante enero?
14. ¿Qué presupuesto está disponible para infraestructura, comercialización, soporte y revisión legal/fiscal?
15. ¿El establecimiento de la prueba autoriza utilizar su nombre o testimonio como referencia comercial?

Estas decisiones no deben bloquear el trabajo técnico que pueda avanzar en paralelo, pero sí deben quedar resueltas antes de publicar condiciones comerciales definitivas.

---

## 17. Organización y responsables

Aunque una persona pueda asumir más de una función, cada responsabilidad debe tener un propietario explícito.

| Rol | Responsabilidad |
|---|---|
| Responsable del proyecto | Prioridades, calendario, presupuesto y decisiones |
| Responsable técnico | Código, arquitectura, despliegues y estabilidad |
| Responsable de seguridad/infraestructura | Accesos, respaldos, monitoreo y recuperación |
| Responsable SaaS/monetización | Planes, suscripciones, pagos y entitlements |
| Responsable de onboarding | Alta, configuración, importación y capacitación |
| Responsable comercial | Prospección, demostraciones, propuestas y cierre |
| Responsable de soporte | Incidencias, comunicación y seguimiento |
| Responsable administrativo/fiscal | Contratos, privacidad, cobros y CFDI |

---

## 18. Plan de trabajo inmediato

El orden recomendado de ejecución es:

1. **Identificar y auditar el sistema correcto.** No reutilizar supuestos, rutas, credenciales ni diagnósticos de otros proyectos.
2. **Documentar la prueba de seis meses.** Registrar módulos, operación, incidencias y evidencia disponible.
3. **Congelar el alcance comercial inicial.** No incorporar desarrollos no esenciales que retrasen el lanzamiento.
4. **Auditar multi-tenant y recuperación.** Son controles de liberación, no mejoras opcionales.
5. **Implementar monetización mínima viable.** Planes, suscripciones, pagos, derechos de uso y panel SaaS.
6. **Preparar la operación.** Alta, soporte, documentación, privacidad y monitoreo.
7. **Ejecutar pruebas integrales.** Desde el registro hasta la operación y conciliación.
8. **Publicar la oferta y comenzar ventas.** Incorporar clientes por cohortes durante enero.
9. **Medir semanalmente.** Conversión, MRR, uso, incidencias y costo de servicio.

### Principio de ejecución

La prioridad no es reconstruir el POS ni agregar funcionalidades por acumulación. La prioridad es convertir el sistema ya probado en una operación SaaS comercializable, confiable y sostenible. Se debe reutilizar lo que ya funciona, corregir únicamente lo necesario para la salida y construir la capa comercial que permita cobrar, administrar y crecer.

---

## 19. Base documental y alcance de este plan

Este documento consolida y adapta:

1. **Análisis competitivo y modelo de negocio SaaS — Plataforma POS y Back Office para comercios en México.**
2. **Programa piloto comercial y operativo — Validación de una plataforma SaaS POS + Back Office con 20–30 negocios.**
3. **Información adicional comunicada por el propietario del proyecto:** sistema nuevo e independiente, probado durante seis meses en una panadería, con objetivo de salida a producción e inicio de ventas en enero de 2027.

Las recomendaciones de arquitectura, monetización, planes, riesgos y piloto se mantienen como base de los documentos originales. El calendario de diciembre de 2026 y enero de 2027 y la adaptación del piloto a incorporación comercial controlada son decisiones de planificación derivadas del nuevo objetivo.

Este plan no sustituye una auditoría del código, una revisión de seguridad, asesoría legal o fiscal ni una validación de las condiciones vigentes de los proveedores de pago. Los precios y escenarios son referencias iniciales que requieren aprobación antes de su publicación.
