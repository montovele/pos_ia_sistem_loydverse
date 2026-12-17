# Producción por lotes y productos intermedios

**Estado:** implementado  
**Módulo:** Back Office → Producciones  
**Modelo:** rendimiento fijo por receta, con inventario intermedio real y consumos en dos etapas.

## Objetivo

Permitir fabricar un producto intermedio (por ejemplo, un batch de masa expresado en gramos) a partir de artículos base y, posteriormente, utilizar ese stock intermedio para producir artículos finales. Cada etapa descuenta únicamente el inventario que consume directamente; los ingredientes base no se descuentan dos veces.

## Regla de rendimiento

Cada receta define:

- **Rendimiento del lote:** cantidad total del producto de salida que produce la receta.
- **Ingredientes por lote:** cantidades totales de cada ingrediente necesarias para completar ese rendimiento.

Al producir una cantidad distinta del rendimiento registrado, los ingredientes se escalan proporcionalmente:

`factor = cantidad solicitada / rendimiento del lote`

`consumo del ingrediente = cantidad configurada del ingrediente × factor`

Las unidades se convierten a la unidad base del artículo y los cálculos conservan hasta cinco decimales. El rendimiento debe usar una unidad compatible con el producto de salida.

## Ejemplo: batch en gramos y producto final

Existencias iniciales en una sucursal:

| Artículo | Unidad | Stock inicial |
|---|---:|---:|
| Harina | g | 1,000 g |
| Masa base (producto intermedio) | g | 0 g |
| Galleta (producto final) | pieza | 0 piezas |

### 1. Configurar la receta del batch

- Artículo producido: **Masa base**, con unidad de inventario **g**.
- Rendimiento del lote: **1,000 g**.
- Ingredientes del lote: **400 g de Harina**.

Registrar una producción de **1,000 g** de Masa base consume **400 g de Harina** y agrega **1,000 g** al stock de Masa base.

### 2. Configurar la receta del producto final

- Artículo producido: **Galleta**, con unidad **pieza**.
- Rendimiento del lote: **1 pieza**.
- Ingredientes del lote: **25 g de Masa base**.

Registrar una producción de **12 piezas** consume **300 g de Masa base** y agrega **12 piezas** de Galleta.

### Resultado

| Artículo | Stock final |
|---|---:|
| Harina | 600 g |
| Masa base | 700 g |
| Galleta | 12 piezas |

La segunda producción consume el stock de Masa base generado en la primera. No vuelve a consumir Harina: esos 400 g ya se descontaron al producir el batch.

## Procedimiento en Back Office

1. En **Artículos**, crea o revisa los ingredientes base y configura su unidad de inventario (por ejemplo, g).
2. Crea el producto intermedio y configura su unidad de inventario (por ejemplo, g).
3. En **Producciones → Recetas**, crea la receta intermedia. Indica el rendimiento completo y las cantidades totales de ingredientes para ese lote.
4. En **Registrar operación de inventario**, registra primero la producción del intermedio en la sucursal elegida. Confirma existencias en la sucursal y revisa el detalle/movimientos.
5. Crea el producto final con su unidad de salida (por ejemplo, pieza).
6. Crea la receta final usando el producto intermedio como ingrediente y especifica su consumo por lote (por ejemplo, 25 g para un rendimiento de 1 pieza).
7. Registra la producción final. El servidor valida y descuenta el stock disponible del intermedio.
8. Revisa el historial de Producciones y el historial de movimientos de inventario para confirmar consumos, entradas, usuario y sucursal.

Se recomienda registrar las etapas en operaciones separadas para tener un historial claro. También pueden incluirse en una misma operación multiartículo si la receta intermedia se procesa antes que la receta final; cada artículo se aplica en el orden enviado y toda la operación se revierte si una validación falla.

## Resumen estadístico de una operación

Al completar una operación, Back Office abre su detalle con un resumen estadístico que incluye:

- productos de salida, cantidades agrupadas por unidad y componentes consumidos;
- cantidad y dirección de los movimientos de inventario, más el cambio neto por artículo;
- cobertura de costos registrados y estimaciones separadas por moneda;
- estado de la operación y la nota de producción.

Las cantidades de unidades diferentes no se suman entre sí. Las estimaciones solo usan líneas con costos históricos disponibles; la vista no calcula utilidad contable. El sistema tampoco certifica calidad física: sabor, textura, apariencia, temperatura y otros criterios requieren inspección y registro humano.

## Registro automatizado desde un agente MCP

El MCP operativo ofrece `list_production_recipes` para consultar recetas activas e inventario de ingredientes por sucursal, y `execute_production_batch` para registrar una producción real. El segundo ejecuta inmediatamente: descuenta los ingredientes de la receta guardada y agrega el producto terminado usando el motor transaccional de Producciones; no crea una propuesta ni espera aprobación en Back Office.

En la instalación operativa que expone MCP, las recetas se consumen por unidad de salida: `quantity` se expresa en la unidad de inventario del producto y las cantidades guardadas de ingredientes se aplican por cada unidad. El rendimiento por lote descrito en este documento no está habilitado en ese checkout.

La credencial debe incluir el permiso `manage_recipes` y la sucursal debe estar autorizada tanto para la cuenta vinculada como para el cliente MCP. Cada solicitud incluye `store_id`, una lista ordenada de `recipe_id` y `quantity`, una nota opcional de hasta 300 caracteres y un `request_id` UUID. Si hay varias etapas, se pueden enviar recetas en el orden de procesamiento como una sola operación atómica. La cantidad máxima por artículo es 10,000 y el servidor valida receta activa, unidades y existencias antes de confirmar. Si falta stock o falla una etapa, la transacción completa se revierte.

Usa un UUID nuevo para cada producción distinta y reutiliza el mismo UUID únicamente al reintentar la misma solicitud: el servidor devuelve el resultado original sin repetir movimientos y rechaza el mismo UUID con datos diferentes. La operación queda auditada bajo el usuario POS al que está vinculada la credencial.

Para conceder acceso a todas las operaciones actuales del POS existe el permiso separado `full_system_access`, visible para administradores en **Back Office → Integraciones → Aprobaciones MCP → Conexión de clientes MCP**. Expone `list_system_operations` y `call_system_api`, que invocan rutas API existentes bajo la identidad del administrador y sin aprobación humana. Se revalida el rol de administrador en cada solicitud y se conserva la auditoría. No habilita rutas de inicio de sesión.

## Reglas y límites

- La producción consume ingredientes y agrega el artículo de salida. El desmontaje consume la salida y devuelve los ingredientes según la misma proporción del rendimiento configurado.
- Los ingredientes deben estar activos, no tener variantes activas y usar unidades compatibles. El producto de salida tampoco puede tener variantes activas.
- La validación de stock y la actualización de existencias/movimientos ocurren dentro de una transacción. Si falta stock en cualquiera de las etapas, no queda una operación parcial.
- Cada producción crea movimientos auditables por ingrediente consumido y producto generado. La reversión conserva el historial y registra movimientos compensatorios; requiere que el stock actual permita restaurar los saldos sin quedar negativo.
- La receta final no expande recursivamente la receta del intermedio. Se consume el producto intermedio como stock real; incluir otra vez los ingredientes base en la receta final los descontaría adicionalmente.
- Las recetas guardadas antes de esta función reciben rendimiento `1` en la unidad base del producto. Sus cantidades por ingrediente conservan el cálculo anterior (por una unidad de salida). No se reescriben recetas ni operaciones históricas.
- Para convertir una receta antigua a un lote real, edítala y configura explícitamente su rendimiento total y las cantidades totales correspondientes de ingredientes. Verifica los saldos y unidades antes de guardar.
- La cantidad solicitada por operación está limitada a 10,000 unidades y las cantidades admiten hasta cinco decimales.
- El coste unitario terminado continúa siendo una estimación basada en los últimos costes de recepción conocidos; no es una valoración contable ni modifica el criterio de la vista Valoración de inventario.

## Implementación y validación

- `recipes.yield_quantity` persiste el rendimiento en la unidad base del producto de salida. En bases existentes, la columna se agrega con valor predeterminado `1`.
- La interfaz de recetas permite seleccionar rendimiento y unidad, y describe el consumo proporcional.
- Las rutas de recetas convierten y validan unidades al guardar; el motor de producción escala consumos y componentes del desmontaje con el rendimiento.
- La prueba focalizada de `server/production-utils.test.ts` cubre una producción parcial de 750 g sobre un rendimiento de 1,000 g, seguida de una receta final; comprueba el escalado, el stock intermedio y que los ingredientes base no se descuentan dos veces.
- `server/recipe-utils.test.ts` cubre rendimiento explícito, unidad y rechazo de rendimientos no válidos.

## Guía de réplica del piloto

La secuencia detallada de transferencia, recepción, muestra de calidad, producción piloto, validaciones de inventario e incidencias observadas está documentada en [GUIA_REPLICA_PILOTO_BOLILLO_CALIDAD_PRODUCCION.md](./GUIA_REPLICA_PILOTO_BOLILLO_CALIDAD_PRODUCCION.md).

La automatización local con modos de segundo plano y visual Playwright, su configuración CDP, preflight, confirmación y recuperación están descritos en [MOTOR_IA_PRODUCCION_PILOTO.md](./MOTOR_IA_PRODUCCION_PILOTO.md).
