# Guía replicable: muestra de calidad y producción piloto de Bolillo

**Sistema:** Back Office local de Pandemana POS  
**Fecha de la última ejecución documentada:** 14/12/2026  
**Sucursales:** Bodega → Panaderia Manà  
**Propósito:** transferir 0.3 kg de Bolillo Batch, registrar 1 Bolillo como muestra y producir 2 Bolillos.  
**Alcance de calidad:** el sistema registra la operación y el consumo; la inspección física del producto debe realizarla una persona.

## Resultado de la repetición

| Registro | Resultado |
|---|---|
| TR5 | 0.3 kg de Bolillo Batch enviados desde Bodega y recibidos en Panaderia Manà |
| OP15 | 1 Bolillo para muestra; consumió 0.1 kg de Bolillo Batch |
| OP16 | 2 Bolillos piloto; consumió 0.2 kg de Bolillo Batch |
| Total | 3 Bolillos producidos; 0.3 kg de Bolillo Batch consumidos |
| Evaluación física | Pendiente; no se certifica automáticamente en el POS |

Existencias comprobadas antes de la repetición: Bodega tenía 0.6 kg de Bolillo Batch; Panaderia Manà tenía 0 kg de Bolillo Batch y 19 Bolillos. Después: Bodega 0.3 kg de Bolillo Batch; Panaderia Manà 0 kg de Bolillo Batch y 22 Bolillos.

Los costos históricos no estaban disponibles en el detalle de producción, por lo que no se reporta un costo estimado.

## Antes de comenzar

1. Abrir la sesión autorizada de `https://pandemana.ssaxxon.com/`.
2. Confirmar que Back Office carga y que la cuenta puede consultar artículos, transferencias y producciones.
3. En **Punto de venta → Cambiar sucursal**, seleccionar la sucursal cuyo inventario se va a revisar. Confirmar el nombre seleccionado antes de iniciar cualquier operación.
4. No repetir un envío o una producción solo porque la pantalla tarde, muestre un error de acceso o regrese al resumen. Primero revisar la lista correspondiente: algunas operaciones se guardan aunque la interfaz cambie de vista.
5. Registrar cada número de transferencia u operación y verificar su detalle antes de continuar.

## 1. Comprobar inventario y recetas

1. Seleccionar **Bodega** como sucursal activa.
2. Abrir **Back Office → Lista de artículos**.
3. Buscar `Bolillo Batch` y anotar el stock de Bodega.
4. Cambiar a **Panaderia Manà**, volver a **Lista de artículos** y buscar `Bolillo Batch` y `Bolillo`.
5. Calcular el batch que se necesita:

   - Muestra: 1 Bolillo × 0.1 kg = **0.1 kg**.
   - Producción piloto: 2 Bolillos × 0.1 kg = **0.2 kg**.
   - Total a recibir en Panaderia Manà: **0.3 kg**.

6. En **Back Office → Producciones**, confirmar en la receta de `Bolillo` que el ingrediente es `Bolillo Batch` y que el consumo equivale a 0.1 kg por pieza. Las operaciones OP15 y OP16 de esta ejecución confirmaron esos consumos en su detalle.
7. Solo si se necesita fabricar más `Bolillo Batch`, revisar primero que su receta tenga un rendimiento explícito y unidades/cantidades correctas. No producir con un rendimiento vacío ni inferir el rendimiento a partir de la lista resumida de recetas.

### Incidencia de receta que debe resolverse antes de fabricar más batch

En una ejecución previa, OP12 produjo 0.3 kg de Bolillo Batch y registró un consumo de **3 kg de Harina de Centeno**. La receta histórica tenía rendimiento ausente/ambiguo; el cálculo observado corresponde a un rendimiento implícito de 1 kg, no al rendimiento esperado de 10 kg con 10 kg de harina. Al reabrir el editor, el campo de rendimiento y el ingrediente no aparecieron precargados de forma fiable, aunque se había mostrado una confirmación de guardado.

Por este motivo, esta repetición **no fabricó batch**: aprovechó el stock existente de Bodega. Antes de producir batch en otra corrida, corregir y verificar la carga/guardado de la receta en el sistema y confirmar en el detalle de una prueba controlada el consumo esperado. No asumir que OP12 fue revertida: la operación permanece completada y su movimiento de 3 kg sigue en el historial.

## 2. Crear el traspaso desde Bodega

1. Seleccionar **Bodega** en **Punto de venta → Cambiar sucursal**.
2. Abrir **Back Office → Órdenes de transferencia → Nuevo traspaso**.
3. En el formulario:
   - **Sucursal de origen:** Bodega.
   - **Sucursal de destino:** Panaderia Manà.
   - **Artículo:** Bolillo Batch · kg.
   - **Cantidad:** 0.3.
   - **Referencia:** usar una referencia única, por ejemplo `PILOTO-BOLILLO-REPLICA-AAAA-MM-DD`.
   - **Notas:** indicar que se destina a una muestra de 1 Bolillo y una producción piloto de 2.
4. Verificar el indicador de existencias del formulario. Debe haber al menos 0.3 kg en origen. Confirmar que origen y destino son las sucursales previstas.
5. Pulsar **Crear borrador**.
6. En la lista, abrir **Detalle** del nuevo TR. Verificar artículo, cantidad, sucursales, referencia y nota. No enviar si alguno no coincide.
7. Pulsar **Enviar traspaso**.
8. Volver a consultar la lista y confirmar estado **Enviada** y cantidad enviada de 0.3 kg. Si la página vuelve al resumen, navegar de nuevo a Órdenes de transferencia; no crear un segundo traspaso sin comprobar el primero.

## 3. Recibir el traspaso en Panaderia Manà

1. En **Punto de venta → Cambiar sucursal**, seleccionar **Panaderia Manà**.
2. Abrir **Back Office → Órdenes de transferencia**.
3. Localizar el mismo número TR y confirmar que origen es Bodega, destino es Panaderia Manà y el estado es **Enviada**.
4. Pulsar **Recibir** en esa fila.
5. Revisar la cantidad propuesta en el diálogo (**0.3 kg** en esta ejecución) y registrar la recepción completa.
6. Confirmar en la lista que el estado cambió a **Recibida** y que lo recibido es 0.3 kg.
7. En **Lista de artículos**, seleccionar Panaderia Manà y comprobar que el stock de Bolillo Batch aumentó en 0.3 kg antes de producir.

## 4. Registrar la muestra de calidad: 1 Bolillo

1. Mantener **Panaderia Manà** como sucursal activa.
2. Abrir **Back Office → Producciones**.
3. En **Registrar operación de inventario**, elegir:
   - **Tipo:** Producción.
   - **Artículo a producir:** Bolillo.
   - **Unidad:** pieza.
   - **Sucursal de la operación:** Panaderia Manà.
   - **Cantidad:** 1.
   - **Nota:** identificar la muestra e indicar que la inspección física está pendiente.
4. Confirmar los campos y pulsar **Registrar producción** una sola vez.
5. En la lista de operaciones, abrir el detalle de la operación nueva.
6. Verificar:
   - Artículo terminado: 1 Bolillo.
   - Ingrediente consumido: 0.1 kg de Bolillo Batch.
   - Movimientos: +1 pieza de Bolillo y −0.1 kg de Bolillo Batch.
7. La muestra queda registrada, pero su aceptación de sabor, textura, apariencia u otros criterios requiere inspección humana.

## 5. Registrar la producción piloto: 2 Bolillos

1. En la misma vista **Producciones**, iniciar una operación nueva; no duplicar ni editar la operación de la muestra.
2. Elegir **Producción**, artículo **Bolillo**, unidad **pieza**, sucursal **Panaderia Manà** y cantidad **2**.
3. Escribir una nota que identifique la producción piloto y deje claro que la inspección de la muestra sigue pendiente.
4. Revisar todos los campos y pulsar **Registrar producción** una sola vez.
5. Abrir el detalle de la operación nueva y verificar:
   - Artículo terminado: 2 Bolillos.
   - Ingrediente consumido: 0.2 kg de Bolillo Batch.
   - Movimientos: +2 piezas de Bolillo y −0.2 kg de Bolillo Batch.
6. Si aparece un error de acceso o la vista cambia, regresar a Producciones y comprobar si la operación quedó registrada antes de volver a intentarlo.

## 6. Comprobación final y resumen

1. En **Órdenes de transferencia**, confirmar que TR está **Recibida** por 0.3 kg.
2. En **Lista de artículos → Panaderia Manà**, comprobar el incremento de Bolillo y que el batch quedó en 0 kg.
3. En **Lista de artículos → Bodega**, comprobar el saldo restante de Bolillo Batch.
4. Revisar los detalles de las dos operaciones y sumar consumos sin mezclar unidades:

| Artículo | Entradas de producción | Consumos | Neto del proceso |
|---|---:|---:|---:|
| Bolillo Batch en Panaderia Manà | +0.3 kg recibidos | −0.1 kg y −0.2 kg | 0 kg |
| Bolillo en Panaderia Manà | +1 y +2 piezas | — | +3 piezas |

5. Documentar TR, OP de muestra y OP de producción, sus notas, cantidades, sucursales, usuario y fecha. Anotar por separado cualquier incidencia de receta o acceso.

## Bitácora de la repetición del 14/12/2026

| ID | Sección | Acción/resultado |
|---|---|---|
| TR5 | Órdenes de transferencia | Bodega → Panaderia Manà; 0.3 kg de Bolillo Batch; referencia `PILOTO-BOLILLO-REPLICA-2026-12-14`; estado Recibida |
| OP15 | Producciones | Muestra de calidad: 1 Bolillo; consumo −0.1 kg de batch; inspección física pendiente |
| OP16 | Producciones | Producción piloto: 2 Bolillos; consumo −0.2 kg de batch |

Existencias finales verificadas: Bodega 0.3 kg de Bolillo Batch; Panaderia Manà 0 kg de Bolillo Batch y 22 Bolillos. No se fabricó Bolillo Batch durante esta repetición.

## Incidencias y recuperación

- **La app vuelve al resumen o muestra “Acceso no disponible”:** no repetir la acción de inmediato. Esperar, volver a la sección correspondiente y verificar si el TR u OP ya existe y su estado.
- **Un traspaso aparece como Borrador:** revisar su detalle; enviarlo solo después de comprobar sucursales, artículo y cantidad.
- **Un traspaso aparece como Enviada:** cambiar la sucursal activa al destino y registrar la recepción desde la fila **Recibir**. Confirmar que la cantidad recibida coincide con la enviada.
- **Reversión de producción:** el menú **Más → Revertir producción** de la app activa utiliza `prompt()`, que el navegador de esta sesión no admite. La reversión no debe darse por hecha si la interfaz lanza ese error. La operación original permanece en el historial; no compensar con ajustes manuales sin verificar el inventario físico y obtener autorización.
- **Editor de receta no carga rendimiento/ingredientes:** detener la fabricación del batch, no guardar valores por defecto y resolver primero el editor. Esta limitación fue observada en la receta de Bolillo Batch.

## Mejoras pendientes para perfeccionar el proceso

1. Corregir el editor para que al abrir una receta existente cargue rendimiento, unidad e ingredientes guardados.
2. Sustituir `prompt()` en la reversión por un diálogo compatible con el navegador, con motivo obligatorio y confirmación explícita.
3. Evitar que el formulario permita registrar una receta con rendimiento vacío o ambiguo.
4. Publicar el resumen estadístico de producción en la aplicación activa solo después de elegir y validar el árbol de código correcto. La vista está implementada en el workspace `lloydverse`, pero esta ejecución se realizó en la aplicación activa de Pandemana.

## Automatización local

El panel **Back Office → Administración de inventario → Motor IA de producción** prepara este piloto en modo segundo plano o visual Playwright. No lo ejecuta al abrirse: exige preflight y una confirmación explícita de todo el flujo. Requiere un Chrome dedicado con CDP local y sesión iniciada manualmente. La receta de Bolillo Batch no forma parte del flujo automático.

La configuración del puente, los permisos, las verificaciones, la bitácora y la recuperación ante fallas están en [MOTOR_IA_PRODUCCION_PILOTO.md](./MOTOR_IA_PRODUCCION_PILOTO.md).
