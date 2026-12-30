# Análisis competitivo y modelo de negocio SaaS

## Plataforma POS y Back Office para comercios en México

**Documento estratégico y técnico**\
**Mercado inicial:** México\
**Modelo propuesto:** Software como servicio (SaaS)\
**Estado del producto declarado:** Back Office desarrollado, POS
integrado y plataforma preparada para producción\
**Monetización actual:** Pendiente de implementar\
**Marca:** Independiente; no vinculada a LEMARQUET ni a Loyverse

------------------------------------------------------------------------

## 1. Resumen ejecutivo

La plataforma analizada cuenta, de acuerdo con la información
proporcionada, con una solución funcional que replica las capacidades
principales de un Back Office para comercios y dispone de un POS
integrado. La oportunidad ya no consiste principalmente en ampliar el
conjunto de funcionalidades, sino en convertir el producto en un
servicio SaaS comercializable, con contratación, cobro recurrente,
administración de licencias, control de acceso, soporte y adquisición de
clientes.

La recomendación central es construir una **capa comercial y de
suscripciones independiente del núcleo operativo**. Esta capa debe
administrar planes, suscripciones, pagos, facturación, permisos, límites
de uso y estados de cuenta. El POS y el Back Office deben seguir
operando sobre sus dominios actuales, consultando los permisos y límites
que les correspondan.

El mercado inicial recomendado es México. La propuesta comercial debe
competir mediante facilidad de implementación, soporte local, adaptación
a los procesos de los comercios mexicanos, flexibilidad, integraciones y
una relación clara entre precio y valor. No es conveniente competir
únicamente por precio ni continuar desarrollando funcionalidades solo
para igualar a un competidor.

Los precios propuestos en este documento son hipótesis iniciales para
validar con clientes piloto; no constituyen precios de mercado
garantizados ni una valoración financiera definitiva.

## 2. Situación actual y supuestos de trabajo

El análisis parte de los siguientes datos comunicados:

-   Existe una plataforma propia con funcionalidades equivalentes, en
    términos generales, a las del Back Office de Loyverse.
-   El alcance actual incluye Back Office.
-   El POS se encuentra integrado.
-   El producto se considera listo para producción.
-   La plataforma todavía no cuenta con un modelo de monetización
    implementado.
-   La solución utiliza una arquitectura multi-tenant.
-   La separación de información se realiza por empresa dentro de una
    base de datos compartida.
-   Cada empresa administra sus propios usuarios y empleados.
-   No existe actualmente una pasarela de pagos integrada.
-   La marca será independiente.

Estos puntos deben confirmarse mediante una revisión técnica y pruebas
en producción. En particular, estar listo para producción desde el punto
de vista funcional no implica necesariamente estar preparado para operar
como SaaS comercial: también se requieren procesos de alta, cobro,
renovación, suspensión, recuperación de pagos, soporte, seguridad y
observabilidad.

## 3. Análisis competitivo

### 3.1 Referencia: Loyverse

Loyverse ofrece una solución POS con Back Office y un esquema que
combina capacidades gratuitas con complementos de pago. Entre las
funciones que comunica se encuentran:

-   Punto de venta.
-   Analítica de ventas.
-   Inventario esencial.
-   Gestión de clientes y fidelización.
-   Pantallas para clientes y cocina.
-   Operación multisucursal e integraciones.
-   Historial de ventas ampliado mediante complemento.
-   Administración de empleados mediante complemento.
-   Inventario avanzado mediante complemento.

Como referencia de posicionamiento, su página de precios ha mostrado un
núcleo gratuito y complementos mensuales por tienda, incluyendo
referencias de USD 7 para historial ilimitado y USD 25 para
administración de empleados o inventario avanzado. Los precios,
disponibilidad y condiciones pueden cambiar; deben verificarse
directamente antes de utilizarlos en materiales comerciales.

La principal lección comercial es que un competidor puede reducir la
barrera de entrada mediante una oferta gratuita y monetizar capacidades
avanzadas. Por ello, una nueva plataforma debe definir con claridad qué
valor adicional justifica una suscripción desde el inicio.

### 3.2 Otros referentes en México

**Poster POS** publica planes mensuales en pesos mexicanos. Como
referencia observada en su página de precios, se han mostrado niveles
aproximados de \$495, \$837 y \$1,179 MXN mensuales, antes de IVA. Estos
importes pueden cambiar y no deben interpretarse como una cotización
vigente.

**Bind ERP** utiliza un enfoque más orientado a cotización y paquetes
empresariales, con límites y capacidades que dependen del plan. Este
modelo puede ser adecuado para clientes con necesidades de operación,
administración e integración más complejas.

### 3.3 Posicionamiento recomendado

La plataforma debe presentarse como un sistema propio de gestión
comercial y punto de venta, no como una copia o producto afiliado a otro
proveedor.

Ejes de diferenciación recomendados:

1.  **Soporte local:** atención en español y conocimiento de los
    procesos de los comercios mexicanos.
2.  **Implementación asistida:** configuración, carga de catálogo,
    capacitación y acompañamiento.
3.  **Flexibilidad:** adaptación de flujos, roles, sucursales y reglas
    operativas.
4.  **Integraciones:** pagos, contabilidad, comercio electrónico,
    mensajería y servicios externos.
5.  **Operación multisucursal:** control centralizado y visibilidad
    consolidada.
6.  **Transparencia comercial:** planes, límites y costos fáciles de
    comprender.

No se debe utilizar la marca, logotipo, textos, imágenes, interfaz
protegida ni otros activos de Loyverse de manera que sugiera afiliación
o autorización. Conviene revisar la marca propia y la propiedad
intelectual del producto antes del lanzamiento.

## 4. Mercado objetivo

Se recomienda iniciar en México y concentrar la primera etapa en
segmentos que puedan adoptar la plataforma sin ciclos de venta
excesivamente largos.

### 4.1 Segmentos prioritarios

  -----------------------------------------------------------------------
  Segmento                Necesidad principal     Propuesta de valor
  ----------------------- ----------------------- -----------------------
  Comercios               Control de ventas,      POS y Back Office
  independientes          productos e inventario  fáciles de implementar

  Abarrotes, papelerías y Catálogo, existencias,  Operación diaria
  boutiques               caja y reportes         centralizada

  Restaurantes y          Ventas, productos,      POS integrado y
  cafeterías              empleados y operación   herramientas operativas

  Comercios con varias    Supervisión y           Administración
  sucursales              consolidación           centralizada

  Cadenas y franquicias   Control, permisos,      Plan empresarial y
                          estandarización e       configuración avanzada
                          informes                
  -----------------------------------------------------------------------

### 4.2 Estrategia de entrada

En la primera etapa conviene seleccionar un segmento principal y un
segmento secundario, en lugar de intentar vender simultáneamente a todos
los tipos de comercio. Esto permite adaptar el discurso, los demos, la
configuración inicial y el soporte.

Se recomienda entrevistar a los primeros prospectos para identificar:

-   Cómo administran actualmente sus ventas e inventario.
-   Qué sistema utilizan y por qué cambiarían.
-   Qué funciones consideran indispensables.
-   Cuánto pagan actualmente por software y servicios relacionados.
-   Qué problemas tienen con soporte, capacitación o reportes.
-   Qué integraciones requieren para contratar.

## 5. Modelo de negocio SaaS

### 5.1 Fuentes de ingresos

La fuente principal debe ser la suscripción recurrente por empresa o
establecimiento, con reglas de precio transparentes.

Fuentes adicionales posibles:

-   Suscripción mensual.
-   Suscripción anual con descuento.
-   Establecimientos o sucursales adicionales.
-   Terminales adicionales, si el modelo operativo lo justifica.
-   Paquetes de usuarios o empleados adicionales.
-   Implementación y configuración inicial.
-   Migración de datos desde otros sistemas.
-   Capacitación.
-   Integraciones especiales.
-   Soporte prioritario o extendido.
-   Desarrollo de adaptaciones empresariales.

Se recomienda separar los ingresos recurrentes de los servicios de
implementación. Así se puede medir con mayor precisión el ingreso
recurrente mensual y la rentabilidad de los servicios profesionales.

### 5.2 Planes y precios iniciales propuestos

Los siguientes precios son una hipótesis para pruebas comerciales en
México. Se expresan en pesos mexicanos, antes de IVA.

  Plan             Precio mensual propuesto Perfil objetivo
  -------------- -------------------------- -------------------------------------
  Starter                         \$249 MXN Comercio independiente
  Professional                    \$499 MXN Comercio con operación más completa
  Business                        \$899 MXN Comercio con varias sucursales
  Enterprise                     Cotización Cadenas y operaciones especiales

#### Starter --- \$249 MXN/mes

-   POS integrado.
-   Back Office.
-   Administración de catálogo.
-   Inventario básico.
-   Clientes.
-   Reportes esenciales.
-   1 establecimiento.
-   1 terminal o punto de venta, sujeto a validación del costo de
    soporte y operación.

#### Professional --- \$499 MXN/mes

Incluye Starter, además de:

-   Compras y proveedores.
-   Herramientas de inventario avanzado disponibles en el producto.
-   Administración de empleados.
-   Roles y permisos.
-   Reportes avanzados.
-   Historial ampliado.
-   1 establecimiento.

#### Business --- \$899 MXN/mes

Incluye Professional, además de:

-   Hasta 3 sucursales.
-   Administración centralizada.
-   Indicadores consolidados.
-   Gestión avanzada de usuarios.
-   Integraciones disponibles.
-   Soporte prioritario.

#### Enterprise --- Cotización

-   Número de sucursales configurable.
-   Condiciones de usuarios y terminales personalizadas.
-   API e integraciones especiales.
-   Migración de datos.
-   Capacitación.
-   Acuerdos de nivel de servicio (SLA).
-   Soporte y acompañamiento especializado.

**Importante:** la matriz definitiva debe basarse en funcionalidades
realmente disponibles y probadas. No se debe anunciar como incluida una
capacidad que todavía no esté implementada o que dependa de un
desarrollo futuro.

### 5.3 Prueba gratuita y modalidad anual

Se recomienda comenzar con una prueba gratuita de 14 días, con acceso
suficiente para que el negocio pueda completar una operación real. Al
terminar la prueba, el cliente debe poder contratar un plan sin perder
su configuración ni sus datos.

Una alternativa futura es ofrecer un nivel gratuito limitado. Sin
embargo, lanzar inicialmente un plan gratuito ilimitado puede elevar los
costos de soporte e infraestructura y dificultar la conversión,
especialmente frente a competidores que ya tienen una oferta gratuita
consolidada.

Para el pago anual puede probarse un descuento equivalente a dos
mensualidades, siempre que el margen lo permita. La oferta anual debe
mostrar claramente el ahorro y las condiciones de renovación.

## 6. Servicios complementarios

Los servicios adicionales permiten generar ingresos de implementación y
reducir la fricción de adopción.

  Servicio                                  Modalidad comercial sugerida
  ----------------------------------------- ------------------------------
  Configuración inicial                     Cuota única
  Importación de catálogo                   Cuota según volumen
  Migración desde otro POS                  Cotización
  Instalación y configuración de hardware   Cuota por sitio
  Capacitación                              Por sesión o paquete
  Integraciones especiales                  Proyecto cotizado
  Soporte extendido                         Complemento recurrente
  Sucursal adicional                        Complemento mensual

La migración desde otros sistemas puede convertirse en un argumento
comercial importante, pero debe presupuestarse según la calidad, formato
y volumen de los datos de origen.

## 7. Arquitectura técnica de monetización

### 7.1 Principio arquitectónico

No se recomienda mezclar la lógica de suscripciones con la lógica
transaccional del POS o del Back Office. La monetización debe
construirse como una capa SaaS independiente, conectada al núcleo
mediante servicios y permisos.

La plataforma operativa debe seguir gestionando ventas, productos,
inventario, usuarios y sucursales. La capa SaaS debe determinar qué
empresa tiene derecho a utilizar cada función y bajo qué límites.

### 7.2 Dominios recomendados

-   **SaaSAdminDomain:** administración global de la plataforma.
-   **TenantDomain:** empresas y contexto multi-tenant.
-   **PlanDomain:** planes, precios y características.
-   **SubscriptionDomain:** ciclo de vida de suscripciones.
-   **BillingDomain:** cargos, periodos, facturas y saldos.
-   **PaymentDomain:** integración con proveedores de pago.
-   **EntitlementDomain:** permisos y derechos de uso.
-   **UsageDomain:** medición de consumo y límites.
-   **NotificationDomain:** avisos de renovación, pagos y vencimientos.

### 7.3 Servicios recomendados

  -----------------------------------------------------------------------
  Servicio                            Responsabilidad
  ----------------------------------- -----------------------------------
  PlanService                         Consultar y administrar planes

  SubscriptionService                 Crear, renovar, cancelar y cambiar
                                      suscripciones

  BillingService                      Calcular periodos, importes y
                                      documentos de cobro

  PaymentService                      Abstraer proveedores de pago

  EntitlementService                  Resolver permisos y límites
                                      efectivos

  UsageService                        Medir consumo por empresa y periodo

  SubscriptionWebhookService          Procesar eventos externos de forma
                                      segura

  DunningService                      Gestionar reintentos y recuperación
                                      de pagos
  -----------------------------------------------------------------------

Los nombres son referencias de diseño; deben adaptarse a la nomenclatura
y estructura real del proyecto.

### 7.4 Modelo de datos conceptual

El siguiente esquema es una base de diseño, no una migración lista para
ejecutar. Debe ajustarse a la base de datos, convenciones, tipos, claves
y relaciones existentes.

#### plans

  Campo            Propósito
  ---------------- -------------------------
  id               Identificador
  name             Nombre comercial
  code             Código único del plan
  price            Precio
  currency         Moneda, por ejemplo MXN
  billing_period   Periodicidad
  status           Estado del plan

#### plan_features

  Campo          Propósito
  -------------- -----------------------------
  id             Identificador
  plan_id        Relación con el plan
  feature_code   Código de la función
  enabled        Indica si está habilitada
  limit_value    Límite permitido, si aplica

#### subscriptions

  Campo                  Propósito
  ---------------------- ---------------------------------
  id                     Identificador
  tenant_id              Empresa propietaria
  plan_id                Plan contratado
  status                 Estado de la suscripción
  start_at               Inicio
  current_period_start   Inicio del periodo actual
  current_period_end     Fin del periodo actual
  trial_end              Fin de prueba, si aplica
  canceled_at            Fecha de cancelación, si aplica

#### payments

  Campo                 Propósito
  --------------------- -----------------------------
  id                    Identificador
  tenant_id             Empresa
  subscription_id       Suscripción relacionada
  provider              Proveedor de pago
  external_payment_id   Identificador del proveedor
  amount                Importe
  currency              Moneda
  status                Estado del pago
  paid_at               Fecha de pago

#### invoices

  Campo             Propósito
  ----------------- ----------------------
  id                Identificador
  tenant_id         Empresa
  subscription_id   Suscripción
  invoice_number    Folio interno
  subtotal          Subtotal
  tax               Impuestos
  total             Total
  status            Estado
  due_at            Fecha de vencimiento
  paid_at           Fecha de pago

#### tenant_entitlements

  Campo          Propósito
  -------------- ---------------------
  id             Identificador
  tenant_id      Empresa
  feature_code   Función habilitada
  enabled        Estado
  limit_value    Límite efectivo
  valid_until    Vigencia, si aplica

#### usage_records

  Campo          Propósito
  -------------- --------------------
  id             Identificador
  tenant_id      Empresa
  metric_code    Métrica medida
  quantity       Cantidad consumida
  period_start   Inicio del periodo
  period_end     Fin del periodo

También conviene contemplar tablas o registros para historial de cambios
de plan, intentos de cobro, eventos de webhook, cupones, descuentos,
métodos de pago y auditoría administrativa.

### 7.5 Entitlements: permisos y límites

El control de acceso comercial debe resolverse mediante derechos de uso
(*entitlements*), no mediante condiciones dispersas por todo el código.

Ejemplos de códigos de características:

-   `pos.access`
-   `backoffice.access`
-   `inventory.advanced`
-   `employees.management`
-   `reports.advanced`
-   `branches.limit`
-   `terminals.limit`
-   `users.limit`
-   `integrations.api`

Cada plan define las características y límites base. La suscripción de
una empresa determina el plan vigente. El sistema calcula los derechos
efectivos y los expone al POS y al Back Office.

Los permisos de negocio y los permisos comerciales son conceptos
diferentes:

-   **RBAC:** determina qué puede hacer un usuario dentro de su empresa.
-   **Entitlements:** determina qué funciones tiene contratadas la
    empresa.
-   **Límites de uso:** determinan cuántos recursos puede utilizar la
    empresa según su plan.

Una acción debe estar permitida únicamente cuando el usuario tenga el
permiso RBAC correspondiente y la empresa tenga habilitada la capacidad
comercial requerida.

## 8. Ciclo de vida de suscripción

Se recomienda definir explícitamente los estados y transiciones de la
suscripción.

Estados posibles:

-   `trialing`: periodo de prueba.
-   `active`: suscripción activa.
-   `past_due`: pago vencido o pendiente.
-   `grace_period`: periodo de gracia.
-   `canceled`: cancelada.
-   `expired`: vencida y sin acceso a funciones de pago.
-   `incomplete`: contratación iniciada, pero no completada.

El estado exacto y las transiciones deben alinearse con el proveedor de
pagos elegido, sin delegarle toda la lógica de negocio.

### 8.1 Reglas operativas esenciales

1.  Un pago fallido no debe borrar ni alterar los datos del cliente.
2.  La cancelación debe conservar el acceso hasta el fin del periodo
    pagado, salvo que el contrato indique otra cosa.
3.  Debe existir un periodo de gracia configurable.
4.  La reactivación debe recuperar el acceso sin reconstruir la cuenta.
5.  La suspensión comercial no debe eliminar ventas, productos,
    inventarios ni históricos.
6.  Debe existir un mecanismo administrativo para corregir incidencias,
    con auditoría.
7.  El usuario debe recibir avisos antes y después de un vencimiento.
8.  Los cambios de plan deben tener reglas claras de prorrateo o
    aplicación al siguiente periodo.

### 8.2 Flujo de contratación

1.  El administrador de la empresa selecciona un plan.
2.  El sistema valida la empresa y el estado de la cuenta.
3.  Se crea una contratación pendiente.
4.  El cliente completa el proceso de pago con el proveedor.
5.  El proveedor envía un evento de confirmación.
6.  El backend valida la firma y procesa el evento.
7.  Se registra el pago y se activa la suscripción.
8.  Se calculan o actualizan los entitlements.
9.  Se notifica al administrador de la empresa.

No se debe activar una suscripción únicamente porque el navegador
regrese a una URL de éxito. La confirmación debe depender de un evento
verificado del proveedor o de una consulta autenticada de conciliación.

## 9. Integración de pagos

### 9.1 Proveedores candidatos

**Stripe Billing**

Puede gestionar suscripciones, planes recurrentes, facturas, cobros y
eventos del ciclo de vida. Su documentación y página de precios deben
revisarse para conocer las tarifas, disponibilidad y condiciones
aplicables a la cuenta y al país.

**Mercado Pago**

Ofrece herramientas de suscripciones y cobros recurrentes en México.
Puede ser una alternativa conveniente por su presencia local y los
medios de pago disponibles. Las comisiones dependen del método y plazo
de disponibilidad, por lo que deben validarse en sus condiciones
vigentes.

### 9.2 Recomendación de diseño

Implementar una interfaz interna de proveedor de pagos, por ejemplo:

-   Crear cliente.
-   Crear suscripción o preferencia de cobro.
-   Consultar pago.
-   Cancelar suscripción.
-   Reembolsar, cuando aplique.
-   Procesar webhook.
-   Conciliar transacciones.

El núcleo de la plataforma debe depender de esta interfaz y no de
llamadas directas dispersas a Stripe o Mercado Pago. Así se puede
cambiar o incorporar un proveedor sin modificar los dominios operativos.

### 9.3 Seguridad e integridad

-   Validar la firma de cada webhook.
-   Verificar que el evento corresponda a una cuenta y suscripción
    conocidas.
-   Implementar idempotencia para no procesar dos veces el mismo evento.
-   Registrar el identificador externo y el resultado del procesamiento.
-   No almacenar datos sensibles de tarjetas.
-   Utilizar tokens o componentes alojados por el proveedor.
-   Conciliar periódicamente el estado local con el estado del
    proveedor.
-   Registrar cambios administrativos y eventos relevantes.

## 10. Seguridad y arquitectura multi-tenant

La separación multi-tenant es uno de los componentes críticos del
producto SaaS.

Controles recomendados:

1.  Cada registro de negocio debe asociarse a `tenant_id` o al
    identificador empresarial equivalente.
2.  El contexto de empresa debe obtenerse de la sesión autenticada y de
    las autorizaciones del servidor; no debe confiarse en un `tenant_id`
    enviado libremente por el frontend.
3.  Todas las consultas deben aplicar el ámbito de empresa
    correspondiente.
4.  Las claves únicas e índices deben considerar el tenant cuando la
    unicidad sea por empresa.
5.  Los procesos en segundo plano deben transportar y validar el
    contexto de tenant.
6.  La caché, los archivos, las exportaciones, los logs y las
    notificaciones deben aislarse por empresa.
7.  El administrador global debe tener un mecanismo de autorización
    separado del administrador de cada empresa.
8.  Deben existir pruebas automatizadas que intenten acceder a datos de
    otra empresa y confirmen que el acceso es rechazado.
9.  Puede evaluarse Row Level Security (RLS) en PostgreSQL como defensa
    adicional, si la tecnología y el diseño actual lo permiten.
10. La arquitectura puede reservar una opción de base de datos dedicada
    para clientes Enterprise en el futuro.

### 10.1 Riesgo de aislamiento

Un error de filtrado por tenant puede exponer información comercial de
una empresa a otra. Por ello, el aislamiento no debe depender únicamente
de que cada desarrollador recuerde agregar un filtro. Conviene
centralizar el contexto empresarial en repositorios, middleware,
políticas de acceso o mecanismos equivalentes y probarlo
sistemáticamente.

## 11. Consideraciones para POS y operación offline

Si el POS opera sin conexión o permite capturar ventas localmente, la
monetización no debe romper el flujo de caja del comercio ante una
interrupción temporal de internet.

Se recomienda:

-   Mantener una política explícita de funcionamiento offline.
-   Sincronizar transacciones con identificadores idempotentes.
-   Evitar duplicados al reintentar operaciones.
-   Definir cómo se resuelven conflictos de inventario y precios.
-   Distinguir entre el derecho de uso local y la validación periódica
    de la suscripción.
-   Definir un comportamiento seguro cuando no se pueda consultar el
    estado de la licencia.
-   No bloquear una venta ya iniciada de forma que se corrompan los
    datos.

La política de acceso offline debe considerar el riesgo comercial, la
continuidad operativa y la capacidad real de sincronización del
producto.

## 12. Administración global de la plataforma

Además del panel de cada empresa, se necesita un panel de administración
SaaS para el operador de la plataforma.

Capacidades recomendadas:

-   Consultar empresas y estado de sus cuentas.
-   Crear, editar y desactivar planes.
-   Consultar suscripciones y renovaciones.
-   Consultar pagos fallidos y pendientes.
-   Gestionar periodos de prueba.
-   Aplicar extensiones o ajustes autorizados.
-   Consultar uso y límites por empresa.
-   Revisar eventos y errores de webhook.
-   Consultar métricas comerciales.
-   Gestionar tickets o incidencias, si se incorpora ese módulo.
-   Auditar las acciones del personal administrador.

Las acciones sensibles deben requerir permisos específicos, motivo de
intervención y registro de auditoría.

## 13. Estrategia comercial y adquisición de clientes

### 13.1 Canales recomendados

-   Sitio web con páginas por segmento y casos de uso.
-   SEO y contenido educativo.
-   Campañas de búsqueda pagada.
-   Demostraciones comerciales.
-   Distribuidores de hardware POS.
-   Despachos contables y consultores de negocio.
-   Programa de referidos.
-   Alianzas con integradores y proveedores tecnológicos.
-   Redes sociales con demostraciones concretas del producto.

### 13.2 Programa de partners

Un programa de socios puede ampliar la distribución sin crear una fuerza
de ventas interna demasiado grande.

Elementos posibles:

-   Comisión por cliente activado.
-   Comisión recurrente limitada, condicionada a que el cliente
    permanezca activo y pagado.
-   Cuenta demo para el socio.
-   Capacitación y materiales comerciales.
-   Registro de oportunidades para evitar conflictos.
-   Reglas de soporte y responsabilidades claras.

### 13.3 Mensaje comercial

El mensaje debe centrarse en el resultado que obtiene el comercio, no en
una lista extensa de módulos.

Ejemplo de posicionamiento:

> Administra las ventas, productos, inventario y operación de tu negocio
> desde una sola plataforma. Controla tu punto de venta y tu Back
> Office, y consulta la información de tu comercio desde un entorno
> centralizado.

El mensaje debe ajustarse a las capacidades reales y al segmento al que
se dirige.

## 14. Plan de lanzamiento de 90 días

Las metas siguientes son referencias de planificación, no resultados
garantizados.

### Días 1--30: validación y preparación

-   Confirmar estabilidad del POS y Back Office.
-   Definir planes, límites y condiciones.
-   Implementar alta de empresas y prueba gratuita.
-   Construir el primer flujo de suscripción y cobro.
-   Preparar el panel de administración SaaS.
-   Seleccionar entre 10 y 20 negocios piloto.
-   Medir activación, uso, incidencias y disposición de pago.
-   Preparar sitio web, demo y materiales comerciales.

### Días 31--60: conversión y ajuste

-   Convertir pilotos a clientes de pago.
-   Revisar objeciones y motivos de abandono.
-   Ajustar precios y límites.
-   Mejorar onboarding y documentación.
-   Medir costos de soporte por cliente.
-   Probar canales de adquisición.
-   Validar renovación y recuperación de pagos.

### Días 61--90: repetibilidad comercial

-   Formalizar un programa de referidos o partners.
-   Estandarizar demostraciones y proceso de venta.
-   Crear casos de éxito con autorización de los clientes.
-   Mejorar reportes comerciales.
-   Automatizar avisos de renovación y cobranza.
-   Evaluar qué segmento presenta mejor conversión y retención.

Como objetivo inicial de validación puede plantearse alcanzar entre 20 y
30 clientes piloto o primeros clientes pagados, sujeto a capacidad de
soporte y calidad del producto. Una meta posterior de 30 a 50 clientes
activos debe tratarse como hipótesis operativa, no como pronóstico.

## 15. Proyecciones de ingresos recurrentes

Para visualizar el potencial del modelo se utiliza un ingreso promedio
supuesto de **\$499 MXN por cliente al mes**.

    Clientes activos   MRR estimado   ARR estimado
  ------------------ -------------- --------------
                  50       \$24,950      \$299,400
                 100       \$49,900      \$598,800
                 250      \$124,750    \$1,497,000
                 500      \$249,500    \$2,994,000
               1,000      \$499,000    \$5,988,000

-   **MRR:** ingreso recurrente mensual estimado.
-   **ARR:** MRR multiplicado por 12.
-   Los importes son brutos, antes de IVA, comisiones, devoluciones,
    descuentos, infraestructura, soporte, personal, adquisición y demás
    gastos.
-   No representan utilidad ni flujo de caja.
-   El ARPU real dependerá de la mezcla de planes, sucursales,
    complementos y descuentos.

### 15.1 Objetivo de referencia a 12 meses

Un escenario de planificación podría considerar:

-   250 clientes activos.
-   ARPU de \$499 MXN.
-   MRR aproximado de \$124,750 MXN.
-   ARR aproximado de \$1,497,000 MXN.

Este objetivo debe revisarse con datos de conversión, churn, CAC,
capacidad de soporte y margen bruto. No debe presentarse como una
proyección garantizada.

## 16. Indicadores clave (KPIs)

  -----------------------------------------------------------------------
  Indicador               Qué mide                Uso
  ----------------------- ----------------------- -----------------------
  MRR                     Ingreso recurrente      Evolución de ingresos
                          mensual                 

  ARR                     Ingreso recurrente      Escala del negocio
                          anualizado              

  ARPU                    Ingreso promedio por    Mezcla de planes y
                          cliente                 monetización

  Churn                   Cancelación de clientes Retención
                          o ingresos              

  CAC                     Costo de adquisición    Eficiencia comercial

  LTV                     Valor económico         Rentabilidad a largo
                          estimado del cliente    plazo

  CAC Payback             Tiempo para recuperar   Eficiencia de
                          CAC                     adquisición

  Conversión de prueba    Pruebas que se          Calidad del onboarding
                          convierten en pago      

  Dunning recovery        Pagos recuperados tras  Eficiencia de cobranza
                          fallos                  

  Retención por cohortes  Permanencia según fecha Calidad del producto
                          de alta                 

  Costo de soporte por    Esfuerzo de atención    Escalabilidad
  cliente                                         

  Margen bruto            Ingreso menos costos    Viabilidad del SaaS
                          directos                
  -----------------------------------------------------------------------

Como metas iniciales de gestión pueden evaluarse churn mensual inferior
al 3% y recuperación del CAC en menos de seis meses. Son objetivos de
referencia que deben ajustarse al segmento, precio y etapa del negocio.

## 17. Adaptación al mercado mexicano

Las siguientes capacidades pueden ser diferenciadores importantes, pero
deben considerarse oportunidades de producto hasta confirmar su
implementación:

-   Moneda MXN y configuración regional.
-   Impuestos y reglas fiscales aplicables.
-   Integración con un proveedor autorizado de certificación (PAC) para
    CFDI, si se ofrece facturación electrónica.
-   Catálogos y claves del SAT.
-   Manejo correcto de unidades, impuestos y datos fiscales.
-   Integración con medios de pago utilizados en México.
-   Cortes y conciliación de caja.
-   Integración con herramientas contables.
-   Notificaciones y comunicación por WhatsApp, conforme a sus políticas
    y requisitos.
-   Reportes por sucursal y consolidación empresarial.

La facturación electrónica y cualquier función fiscal deben diseñarse y
validarse con asesoría especializada y documentación oficial vigente. No
se debe prometer cumplimiento fiscal solo por almacenar datos fiscales o
generar un archivo.

## 18. Riesgos principales y mitigaciones

  -----------------------------------------------------------------------
  Riesgo                  Impacto potencial       Mitigación
  ----------------------- ----------------------- -----------------------
  Aislamiento             Exposición de datos     Pruebas de aislamiento,
  multi-tenant                                    políticas centralizadas
  insuficiente                                    y auditoría

  Webhooks duplicados o   Activación o cobro      Firma, idempotencia y
  falsos                  incorrecto              conciliación

  Dependencia de un       Riesgo operativo y      Adaptador de
  proveedor de pago       comercial               proveedores

  Precio inferior al      Pérdida por cliente     Medición de costos y
  costo de servicio                               pruebas de precio

  Onboarding complejo     Baja conversión         Asistencia, importación
                                                  y tutoriales

  Soporte no escalable    Costos elevados         Base de conocimiento,
                                                  procesos y
                                                  automatización

  Fallos offline          Pérdida o duplicación   Sincronización
                          de ventas               idempotente y pruebas

  Funciones anunciadas no Pérdida de confianza    Matriz comercial basada
  disponibles                                     en capacidades
                                                  verificadas

  Cancelaciones elevadas  Ingresos inestables     Seguimiento de uso,
                                                  cohortes y recuperación

  Confusión de marca o    Riesgo legal            Marca propia y revisión
  propiedad intelectual                           legal
  -----------------------------------------------------------------------

## 19. Hoja de ruta priorizada

### Prioridad 1: monetización mínima viable

-   Definir catálogo de planes y características.
-   Implementar suscripciones.
-   Integrar un proveedor de pagos.
-   Procesar webhooks con seguridad.
-   Activar y actualizar entitlements.
-   Implementar periodo de prueba.
-   Construir administración global básica.
-   Registrar pagos, facturas o comprobantes según el alcance legal y
    operativo.
-   Crear notificaciones de vencimiento y pago fallido.

### Prioridad 2: operación comercial

-   Portal de contratación y cambio de plan.
-   Renovación y cancelación.
-   Gestión de métodos de pago mediante el proveedor.
-   Recuperación de pagos.
-   Métricas MRR, churn y conversión.
-   Onboarding guiado.
-   Importación de catálogo y herramientas de migración.

### Prioridad 3: crecimiento

-   Plan anual.
-   Cupones y promociones.
-   Complementos por sucursal, terminal o usuario.
-   Programa de partners.
-   Integraciones adicionales.
-   Paquetes Enterprise.
-   Facturación e integraciones fiscales, si forman parte de la
    estrategia.

## 20. Recomendación final

La plataforma debe pasar de ser un producto funcional a una operación
SaaS con un sistema comercial y administrativo completo.

La recomendación es **no modificar innecesariamente el núcleo del POS y
del Back Office**. El siguiente desarrollo estratégico debe concentrarse
en una capa de SaaS Billing y Subscription que permita:

1.  Registrar empresas y administrar sus cuentas.
2.  Ofrecer planes y periodos de prueba.
3.  Cobrar suscripciones de forma recurrente.
4.  Activar funciones según el plan contratado.
5.  Controlar límites de sucursales, terminales y usuarios.
6.  Gestionar pagos fallidos, renovaciones y cancelaciones.
7.  Administrar clientes desde un panel global.
8.  Medir ingresos, retención, uso y rentabilidad.

La prioridad comercial no debe ser acumular más módulos, sino demostrar
que los negocios pueden adoptar el producto, obtener valor, pagar por él
y permanecer como clientes.

El éxito dependerá de validar el precio con comercios reales, mantener
un aislamiento multi-tenant robusto, ofrecer una experiencia de
incorporación sencilla y construir canales de adquisición repetibles.

------------------------------------------------------------------------

## Anexo A. Decisiones que deben validarse antes de implementar

1.  ¿El cobro será por empresa, sucursal, terminal, usuario o una
    combinación?
2.  ¿Qué funcionalidades exactas están disponibles y estables en
    producción?
3.  ¿El POS requiere operar offline y durante cuánto tiempo?
4.  ¿Qué proveedor de pago ofrece mejores condiciones para el mercado
    objetivo?
5.  ¿Se emitirá CFDI por la suscripción y qué proveedor o proceso se
    utilizará?
6.  ¿Cómo se tratarán los cambios de plan a mitad del periodo?
7.  ¿Qué periodo de gracia se ofrecerá ante pagos fallidos?
8.  ¿Qué datos y funciones estarán disponibles después de cancelar?
9.  ¿Qué soporte se incluye en cada plan?
10. ¿Qué costos reales genera cada empresa en infraestructura,
    almacenamiento, mensajería y soporte?

## Anexo B. Fuentes de referencia

Las páginas siguientes se utilizaron como referencias generales para el
análisis competitivo y de proveedores. Los precios y condiciones son
dinámicos y deben comprobarse antes de tomar decisiones o publicar
comparativas.

-   Loyverse --- Precios: https://loyverse.com/es/pricing
-   Loyverse --- Funciones: https://loyverse.com/es
-   Poster POS --- Precios: https://joinposter.com/mx/pricing
-   Bind ERP: https://bind.com.mx/
-   Stripe Billing: https://stripe.com/mx/billing
-   Stripe --- Precios: https://stripe.com/mx/pricing
-   Mercado Pago --- Suscripciones: https://www.mercadopago.com.mx/
    herramientas-de-pago/suscripciones
-   Mercado Pago --- Costos:
    https://www.mercadopago.com.mx/ayuda/costos-recibir-pagos_220

**Nota:** Este documento es un análisis estratégico y una propuesta de
arquitectura. No sustituye una auditoría técnica del código, una
validación fiscal o legal, ni un estudio financiero basado en costos y
datos reales de operación.
