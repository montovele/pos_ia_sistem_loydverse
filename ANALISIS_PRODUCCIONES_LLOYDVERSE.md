# Análisis funcional de Producciones en Lloydverse y Loyverse

**Revisión:** 12 de diciembre de 2026  
**Alcance:** módulo de Producciones/Desmontajes de Lloydverse, pantallas que consumen sus efectos de inventario y comparación con Loyverse Back Office.  
**Método:** lectura de interfaz autenticada y revisión de implementación local. Para comparar la navegación no se creó ni modificó ningún registro en Loyverse; se abrió el detalle de una producción ya existente. La operación local OP2 mencionada en la sección 5 fue una solicitud separada del usuario.

> Este informe complementa [ANALISIS_LOYVERSE.md](./ANALISIS_LOYVERSE.md). Ese análisis general es una instantánea anterior (28 de noviembre de 2026) y sus afirmaciones de que faltaban recetas, recuentos avanzados y producción ya no describen el código revisado en esta fecha. Este documento actualiza únicamente el alcance de Producciones y sus dependencias.
>
> **Actualización posterior:** la implementación de rendimiento fijo por receta y producción encadenada de productos intermedios se documenta en [PRODUCCION_POR_LOTES_Y_PRODUCTOS_INTERMEDIOS.md](./PRODUCCION_POR_LOTES_Y_PRODUCTOS_INTERMEDIOS.md). Las recetas existentes conservan rendimiento `1` por unidad base para mantener su cálculo anterior.

## 1. Resumen ejecutivo

Lloydverse implementa recetas, producción y desmontaje como operaciones de inventario de primera clase. Una operación puede procesar varias recetas dentro de una transacción atómica: la producción consume ingredientes y aumenta el stock de los productos terminados; el desmontaje consume el producto terminado y devuelve sus componentes. Las operaciones generan movimientos auditables y pueden revertirse con motivo, sujeto a que el stock actual permita restaurar el estado anterior sin quedar negativo.

La sección no funciona aislada. El cambio de stock se refleja en el catálogo, el historial, la valoración y los recuentos físicos. También cambia las existencias disponibles para ajustes posteriores y traspasos. La valoración monetaria no es una consecuencia contable directa de producir: el informe de valoración consulta el último coste de recepción, mientras Producciones conserva un coste estimado de los ingredientes cuando puede calcularlo.

En Loyverse se confirmó un módulo nativo de **Producciones** y **Desmontajes**, con listado, detalles e historial de inventario. La configuración de composición aparece asociada a artículos compuestos del catálogo; el flujo observado no mostró un editor independiente de recetas. Loyverse no mostró una acción de reversión en el detalle revisado.

### Conteo de vistas afectadas

Con un criterio explícito —vistas distintas de la sección de origen cuyo contenido o validaciones dependen del saldo o los movimientos producidos—:

| Tipo de impacto | Vistas por sistema | Total en ambos sistemas |
|---|---:|---:|
| Directo: stock de artículos, historial de inventario, valoración, recuento físico | 4 | 8 |
| Indirecto: ajustes de stock y flujo de traspasos, porque consultan o validan existencias actuales | 2 | 4 |
| **Total downstream relacionado con Producciones** | **6** | **12** |

El conteo no incluye la propia sección Producciones, que es el origen del cambio. Si también se cuenta ese módulo por sistema, el total es **14 categorías de vista** (7 por sistema). En Lloydverse, Recetas es una vista de configuración upstream dentro de Producciones; en Loyverse, la composición se gestiona desde el catálogo. Las compras/recepciones aportan costes, pero Producciones no modifica sus documentos. La integración Loyverse de Lloydverse tampoco transmite producciones: está documentada como importación de lectura.

El conteo corresponde a categorías funcionales comparables, no significa que exista una sincronización entre las 12 vistas: la integración revisada no envía las operaciones locales a Loyverse.

## 2. Mapa funcional y referencias de código

| Vista o capacidad | Función y relación con Producciones | Referencia principal |
|---|---|---|
| **Recetas** | Define un producto de salida y sus ingredientes, cantidades y unidades. El producto no puede ser ingrediente de su propia receta; los ingredientes deben ser únicos, activos y compatibles. La interfaz permite crear, editar, duplicar y archivar recetas. | [BackOfficeDataPanel.vue — sección Producciones](./src/components/BackOfficeDataPanel.vue#L7002), [validación de recetas](./server/recipe-utils.ts#L9), [API de recetas](./server/index.ts#L6273) |
| **Registrar producción/desmontaje** | Permite seleccionar sucursal, tipo de operación, una o varias recetas, cantidades, unidades y nota. El cliente limita el lote a 100 artículos y evita recetas repetidas en una operación. | [BackOfficeDataPanel.vue](./src/components/BackOfficeDataPanel.vue#L7040), [App.vue — completar operación](./src/App.vue#L5362), [API de operaciones](./server/index.ts#L6621) |
| **Listado e historial de operaciones** | Filtra por sucursal, estado, tipo y texto (número, artículo, SKU o nota), pagina y exporta CSV. Los estados registrados son completada o revertida. | [BackOfficeDataPanel.vue](./src/components/BackOfficeDataPanel.vue#L7100), [App.vue — carga y exportación](./src/App.vue#L5251), [API de listado/exportación](./server/index.ts#L6405) |
| **Detalle de producción/desmontaje** | Presenta cabecera, empleado, tienda, artículos procesados, consumos, componentes recuperados, coste estimado y movimientos. Ofrece impresión/PDF, duplicado, etiquetas y, si procede, reversión. | [BackOfficeDataPanel.vue](./src/components/BackOfficeDataPanel.vue#L7347), [App.vue — detalle/reversión](./src/App.vue#L5256), [API de detalle](./server/index.ts#L6558) |
| **Catálogo / stock de artículos** | El stock actual por sucursal cambia al producir o desmontar. El catálogo no contiene el historial completo; muestra el saldo resultante y alertas de inventario. | [BackOfficeDataPanel.vue — lista de artículos](./src/components/BackOfficeDataPanel.vue#L6258), [API de productos](./server/index.ts#L2785) |
| **Historial de inventario** | Registra consumos, productos terminados, componentes recuperados y reversiones. Permite buscar/filtrar por fecha, tienda, colaborador y motivo, y exportar CSV. | [BackOfficeDataPanel.vue](./src/components/BackOfficeDataPanel.vue#L6562), [clasificación de motivos](./server/inventory-history-utils.ts#L39), [API de historial](./server/index.ts#L4139) |
| **Valoración de inventario** | Lee cantidades actuales por artículo/sucursal y calcula valores solo donde existen precios y costes comparables. No debe interpretarse como coste contable de producción. | [BackOfficeDataPanel.vue](./src/components/BackOfficeDataPanel.vue#L6916), [cálculo de valoración](./server/inventory-valuation.ts#L3), [API de valoración](./server/index.ts#L4435) |
| **Recuento físico** | Captura el stock esperado al iniciar el recuento. El resultado físico se compara contra ese saldo; completar el recuento puede aplicar una corrección posterior. Una producción durante un recuento abierto debe considerarse al conciliar las diferencias. | [BackOfficeDataPanel.vue](./src/components/BackOfficeDataPanel.vue#L6729), [API de recuentos](./server/index.ts#L3619) |
| **Ajustes de stock** | La vista presenta existencias actuales y movimientos históricos. Producción no crea un ajuste manual: sus movimientos conservan tipos y motivos propios. | [BackOfficeDataPanel.vue](./src/components/BackOfficeDataPanel.vue#L6562), [API de ajustes](./server/index.ts#L4301) |
| **Traspasos** | El formulario de traspaso consulta existencias de origen/destino y el despacho vuelve a validar el stock disponible. Una producción puede cambiar qué cantidad puede enviarse, pero no altera por sí sola un traspaso ya guardado. | [BackOfficeDataPanel.vue](./src/components/BackOfficeDataPanel.vue#L6468), [vista previa de stock y despacho](./server/index.ts#L5023) |
| **Compras y recepciones** | No son una vista downstream de producción. La última recepción conocida es una de las entradas usadas para estimar costes de ingredientes. | [API de órdenes de compra](./server/index.ts#L4778), [coste de recepción usado por producción](./server/production-utils.ts#L66) |
| **Integración con Loyverse** | Importa recursos y existencias de lectura al POS local. La interfaz declara que las producciones y desmontajes permanecen locales y no se envían a Loyverse. | [LoyverseIntegrationPanel.vue](./src/components/LoyverseIntegrationPanel.vue#L175) |
| **Permisos** | Las rutas de recetas y producción requieren `manage_recipes`; la autorización se aplica en el servidor, no solo ocultando botones. | [action-permissions.ts](./server/action-permissions.ts#L1), [API de producción](./server/index.ts#L6295) |

Los tipos que conectan las respuestas del servidor con las vistas están en [backoffice-types.ts](./src/backoffice-types.ts#L279).

## 3. Flujo de datos en Lloydverse

```text
Receta activa + cantidad + sucursal
                 |
                 v
       POST /api/productions
                 |
       transacción BEGIN IMMEDIATE
         /                 \
 producción               desmontaje
 consume ingredientes     consume terminado
 suma terminado          suma componentes
         \                 /
          movimientos de inventario
                 |
       store_stock + inventory_movements
          /       |       |        \
    catálogo   historial valoración recuento
                    |
        ajustes / traspasos posteriores
```

### Reglas que determinan el resultado

- **Atomicidad:** una operación con varias recetas se confirma completa o se revierte completa si una línea falla. No debe quedar un lote parcialmente aplicado.
- **Stock suficiente:** producción valida existencias de cada ingrediente; desmontaje valida existencias del producto terminado.
- **Unidades y precisión:** las cantidades se convierten a la unidad base del producto y se validan a cinco decimales. El límite de entrada es 10,000 unidades por artículo en una operación.
- **Variantes:** las recetas no admiten productos con variantes activas como producto de salida ni como ingrediente.
- **Coste estimado:** se usa el último coste de recepción de cada ingrediente en la sucursal. El coste terminado solo queda calculado si todos los ingredientes tienen coste y moneda compatible. El propio registro conserva una instantánea, no un coste promedio ponderado.
- **Valoración:** la pantalla de valoración consulta el último coste de recepción y el stock actual; no usa automáticamente el coste de producción guardado como coste de compra del producto terminado. Por ello una operación puede mostrar movimientos correctos y, aun así, no tener valor monetario calculable en la vista de valoración.
- **Reversión:** requiere un motivo de 3–300 caracteres. Se revierte en transacción, genera movimientos inversos y se rechaza si el stock disponible ya no permite deshacer el efecto sin quedar negativo. El estado histórico pasa a `reversed`.
- **Auditoría:** las acciones de crear, editar/archivar recetas, completar operación y revertir registran eventos de auditoría con usuario y sucursal.

La implementación transaccional está en [production-utils.ts](./server/production-utils.ts#L216); el esquema de tablas está en [server/index.ts](./server/index.ts#L803).

## 4. Comparación con Loyverse observado

| Área | Lloydverse | Loyverse |
|---|---|---|
| **Definición de materiales** | Receta explícita en Back Office, con cantidades y unidades compatibles. | El formulario observado busca artículos compuestos del catálogo; no se observó un editor de receta independiente en Producciones. |
| **Producción y desmontaje** | Ambos tipos en el mismo formulario; permite lote multiartículo y documenta atomicidad. | Hay acciones separadas «Añadir producción» y «Añadir desmontaje»; el detalle revisado de producción contenía varias líneas terminadas. No se verificó un límite de lote ni atomicidad equivalente. |
| **Historial y filtros** | Filtros por sucursal, estado, tipo y búsqueda por número/artículo/SKU/nota; CSV filtrado. | Listado con filtros por tipo y tienda, búsqueda por número/notas y paginación. En la sesión revisada se observaron 48 páginas totales y 4 páginas de desmontajes; estas cifras son temporales. |
| **Detalle** | Incluye consumos, componentes recuperados, movimientos, usuario y costes estimados. | El registro se vincula al historial de inventario, donde se observan salidas de componentes y entradas de producto terminado. |
| **Reversión** | Acción explícita con motivo y validación de stock restante. | No se observó acción de reversión en el detalle revisado; sí opciones de duplicar, exportar/guardar e imprimir etiquetas. |
| **Sincronización** | La integración revisada importa recursos de Loyverse, pero no exporta producción/desmontaje local. | Los registros observados pertenecen a Loyverse; no se verificó un mecanismo que importe las operaciones locales de Lloydverse. |

La sesión de Loyverse confirmó que el módulo de Producciones existe. Las pantallas relacionadas que se revisaron incluyeron catálogo de artículos, historial, valoración, compras/proveedores, transferencias, ajustes y recuentos. La relación funcional más directa es entre Producciones, artículos/stock e historial; las demás vistas sirven para valorar o conciliar el saldo resultante.

### Navegación tras guardar una producción

En Loyverse, el listado utiliza `/v2/inventory/productionslist?page=0&limit=10`; el formulario se abre en `/v2/inventory/create-production`. Al abrir una producción completada existente, la interfaz navega a `/v2/inventory/productiondetail?id=<id>` y cambia el encabezado a **Detalles de producción**. La página ofrece el retorno **Producciones**, un menú **Más**, el identificador, fecha, usuario y tienda, y una tabla de artículos con coste y cantidad. La vista consultada fue PR1446. El destino posterior al POST no se verificó: hacerlo requeriría registrar una operación real en Loyverse; el detalle observado se tomó como referencia visual segura.

Después de un guardado exitoso, Lloydverse ahora abre su detalle dentro de la sección Producciones, refresca el listado y los datos de inventario, y ofrece un botón **Producciones** para volver al formulario e historial. El detalle conserva las capacidades locales de consumos, movimientos, impresión, duplicado y reversión.

**Corrección de visibilidad del detalle:** se encontró que el panel de detalle estaba anidado dentro de la tarjeta del historial, y esa misma tarjeta se ocultaba al abrir el detalle. El contenido quedaba oculto junto con su contenedor. La vista de detalle ahora es hermana de la tarjeta que se oculta; al seleccionar **Detalle** se muestra el estado de carga y, después, los datos o el error de la solicitud.

## 5. Evidencia de la sesión autenticada de Pandemana

La página abierta mostraba Back Office → Administración de inventario → Producciones dentro de un **área de trabajo local**. La evidencia de esa sesión (12 de diciembre de 2026) fue:

- Dos recetas activas y dos operaciones disponibles, incluida la producción OP2 de 1 kg de Bolillo Cheddar Batch en Panaderia Manà.
- El detalle de la operación mostró consumos de ingredientes, aumento del producto terminado y movimientos con usuario, sucursal y stock final.
- OP2 consumió 0.01 kg de Ajonjolí y 10 kg de Aceite Oliva, y registró +1 kg del artículo terminado; el coste estimado no estaba disponible.
- El coste estimado del registro no estaba disponible; la vista de valoración indicaba carencia de costes de recepción para parte del catálogo.
- El historial cargó movimientos de producción y movimientos de sincronización de inventario. Algunos registros importados se mostraban sin unidad histórica registrada y sin stock final, por lo que su conciliación es menos fiable que la de movimientos locales tipados.
- La integración Loyverse figuraba conectada pero parcial, con conflictos/omisiones y una diferencia entre las sucursales locales y las importadas. Estos datos son una instantánea de esa cuenta; no son métricas permanentes del sistema.
- El recuento físico no tenía una sesión abierta; las vistas locales de órdenes de compra y traspasos tampoco mostraron órdenes activas en la consulta realizada.

La evidencia no permite afirmar que toda diferencia de stock observada provenga de Producciones. Deben separarse movimientos locales de producción, saldos importados, ventas, recepciones, ajustes, traspasos y recuentos.

## 6. Pruebas existentes y límites comprobados

[production-utils.test.ts](./server/production-utils.test.ts#L54) contiene diez pruebas focalizadas para:

1. Consumo de ingredientes, entrada del producto y registro de movimientos.
2. Instantánea del coste de recepción por sucursal.
3. Reversión correcta y prevención de una segunda reversión.
4. Rechazo atómico de la reversión cuando el producto terminado ya se consumió.
5. Rollback por stock insuficiente.
6. Lote con varias recetas en una sola transacción.
7. Rollback de todo el lote si falla una receta posterior.
8. Desmontaje y reversión de sus componentes.
9. Cantidades fraccionarias y precisión de masa.
10. Rendimiento fijo y consumo de una receta intermedia desde una receta final sin doble descontar ingredientes base.

Estas pruebas acreditan lógica unitaria, no por sí solas la integración end-to-end del sitio público, la concurrencia entre procesos ni la equivalencia de datos entre el mirror de Loyverse y el POS local. No se ejecutaron pruebas en esta actualización documental.

## 7. Riesgos y recomendaciones

1. **Validar recetas y unidades antes de escalar:** revisar unidad base, rendimiento total del lote y cantidades totales de sus ingredientes, especialmente cuando un producto terminado se mide en masa/volumen.
2. **Acordar el criterio de coste:** decidir si la valoración del producto terminado debe usar el último coste de compra, el coste estimado de producción o un método contable distinto. La interfaz actual advierte que su cálculo no es una valoración contable.
3. **Conciliar la integración antes de comparar saldos:** resolver SKU duplicados, unidades incompatibles y mapeo de sucursales; mantener explícito que la producción local no se refleja en Loyverse.
4. **Controlar recuentos abiertos:** registrar fecha, hora y operaciones de producción concurrentes para explicar diferencias entre existencia esperada y conteo físico.
5. **Mantener la reversión como compensación auditada:** no borrar el movimiento original; exigir motivo y conservar los movimientos inversos.
6. **Validar en el despliegue:** ejecutar pruebas autenticadas de producción, desmontaje, historial, valoración, recuentos y transferencia en la versión publicada antes de dar por confirmada la paridad con el código local.

## 8. Conclusión

Producciones afecta seis categorías downstream por sistema bajo el criterio descrito: cuatro vistas que reflejan directamente stock/movimientos y dos flujos que dependen del stock para operaciones posteriores. Sumando ambos sitios son doce instancias de vistas relacionadas; la sección de Producciones es la fuente y no forma parte de ese total. La integración de Lloydverse con Loyverse es de lectura/importación para estos datos y **no sincroniza producciones ni desmontajes**, por lo que ambas operaciones deben conciliarse dentro de cada sistema por separado.
