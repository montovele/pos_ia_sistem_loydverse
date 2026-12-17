# Informe de incidencia: fallo de impresion Bluetooth

**Fecha del informe:** 9 de diciembre de 2026  
**Componente:** Pandemana Print POS para Android  
**Estado:** Diagnostico tecnico; requiere validacion con la tablet y la impresora fisicas

## Resumen

Se registraron dos fallos de impresion desde Android, ambos asociados a `android-print` y reportados por el usuario Administrator en la sucursal Bodega. El mensaje indica que la conexion Bluetooth se cerro o agoto el tiempo de espera durante la operacion de impresion.

Los registros confirman que el mecanismo de captura y envio de errores esta funcionando. No indican un fallo del endpoint de logs.

## Evidencia

Se observaron estos eventos:

| Fecha y hora mostrada | Plataforma | Mensaje |
|---|---|---|
| 9/12/2026, 19:35:46 | Android | `No se pudo imprimir: read failed, socket might closed or timeout, read ret: -1` |
| 9/12/2026, 19:55:44 | Android | `No se pudo imprimir: read failed, socket might closed or timeout, read ret: -1` |

El mensaje se registro dos veces con aproximadamente veinte minutos de diferencia. No se dispone de modelo de impresora, version exacta instalada en la tablet, estado de Bluetooth ni traza nativa del error.

## Analisis del codigo

En [`MainActivity.kt`](./print_pos/app/src/main/java/com/pandemana/printpos/MainActivity.kt), `queuePrint` serializa los trabajos fuera del hilo de UI y reporta errores mediante el evento de resultado de impresion. En Bluetooth, la app:

1. Reutiliza el socket RFCOMM SPP mientras la sesion siga conectada; abre una sesion al primer ticket o despues de detectar desconexion.
2. Si falla `connect()` antes de transmitir, hace un segundo intento tras 250 ms.
3. Envia el ticket y conserva la sesion para el siguiente trabajo.
4. Si falla la escritura o el vaciado, cierra la sesion y no reenvia el trabajo porque pudo haberse impreso parcialmente.

El codigo no lee del flujo de entrada de la impresora. Por ello, `read failed` es un mensaje originado por la capa Bluetooth de Android; no demuestra que la aplicacion haya intentado leer una respuesta. Los registros originales no permiten determinar si el cierre ocurrio durante `connect()`, `write()` o `flush()`.

El cobro no espera el transporte de impresion; el ticket se agrega al ejecutor nativo despues de completar la venta. Android omite la generacion del QR para este puente, que no lo consume. La confirmacion disponible indica que los datos se enviaron al socket, no es una confirmacion fisica de papel impreso.

La seleccion Bluetooth/USB es impresion directa de la app; no invoca manejadores instalados por el usuario. RawBT y aplicaciones equivalentes pueden ofrecer un servicio de impresion Android, que es una ruta distinta de RFCOMM/SPP. Por eso una impresora visible en la configuracion Bluetooth de la app no demuestra que acepte el UUID SPP usado por esta ruta.

## Compatibilidad con RawBT y otros servicios Android

Se agrego una opcion explicita **Servicio de impresion Android (RawBT y otros)** en la configuracion nativa. Al elegirla, la app convierte los datos del ticket a una pagina HTML de ancho 58/80 mm y abre Android Print mediante `PrintManager`; el usuario elige un servicio habilitado y, cuando aplique, una impresora. No se envia el flujo ESC/POS Bluetooth directo al servicio.

Para probar RawBT u otro manejador:

1. Instalar el servicio correspondiente y habilitarlo en **Configurar servicios de impresion Android** (Ajustes de impresion).
2. En Pandemana Print POS, abrir **Configurar**, elegir **Servicio de impresion Android (RawBT y otros)**, fijar el ancho y guardar.
3. Imprimir el ticket de prueba y elegir el servicio y la impresora en el dialogo de Android.
4. Si el servicio no aparece, comprobar en Ajustes de Android que este habilitado y que admita impresion del sistema.

La impresion mediante Android Print puede mostrar un dialogo o pedir confirmacion en cada trabajo, segun el servicio. No se garantiza compatibilidad con aplicaciones que no implementen Android Print Service ni con BLE, SDK propietarios o integraciones por intent no documentadas.

En Bluetooth directo, la nueva compilacion identifica si la excepcion sucede al conectar, transmitir, vaciar el flujo o cerrar el socket. Esto mejora el siguiente diagnostico, pero no cambia el protocolo SPP ni puede determinar retrospectivamente la fase de los dos registros existentes.

## Causa probable y nivel de certeza

**Causa tecnica inmediata probable:** el socket Bluetooth SPP se cerro o dejo de responder mientras Android conectaba o transmitia los datos.

**Posibles causas externas que deben comprobarse:**

- Impresora apagada, fuera de alcance o con poca energia.
- Impresora conectada simultaneamente a otro dispositivo.
- Emparejamiento Bluetooth dañado o direccion vinculada a otro dispositivo.
- Impresora que solo ofrece Bluetooth LE, o que no implementa Bluetooth Classic SPP.
- Firmware o emulacion ESC/POS incompatible.
- Interferencia o desconexion durante la transmision.

Estas son hipotesis, no causas confirmadas por los registros disponibles.

## Impacto

El ticket no se confirma como impreso correctamente. Como el cierre puede ocurrir despues de que algunos bytes hayan sido transmitidos, verificar la impresora antes de repetir la venta o reimprimir el ticket para evitar duplicados.

## Pasos de diagnostico recomendados

1. Verificar que la impresora este encendida, cargada y cerca de la tablet.
2. Desconectarla de otros telefonos/tablets y apagarla y encenderla.
3. Quitar el emparejamiento Bluetooth en Android y emparejarla nuevamente.
4. Confirmar con el fabricante que el modelo admite Bluetooth Classic SPP (UUID `00001101-0000-1000-8000-00805F9B34FB`) y modo ESC/POS.
5. Imprimir varios tickets de prueba consecutivos y observar cortes/reconexiones tras periodos de inactividad.
6. Registrar el modelo de impresora, version de firmware, version de la app y la fase del fallo, si aparece.

## Mejoras tecnicas implementadas y pendientes

- **Implementado:** ofrecer Android Print como adaptador separado para servicios como RawBT, conservando Bluetooth Classic SPP y USB directos.
- **Implementado:** reportar la fase Bluetooth (`conectar`, `transmitir` o `vaciar el flujo`) y el tipo de excepcion; no se registran el recibo ni los datos de venta.
- **Publicado para piloto autenticado:** `print_pos/releases/app-debug.apk`, version `1.0.3-pilot`, compilado como `com.pandemana.printpos.pilot` para instalarlo junto a la app estable. La tarjeta del Back Office lo identifica como piloto y no como release de produccion.
- **Optimizacion del piloto 1.0.4:** el cobro ya no espera el trabajo de impresion ni la generacion del QR en Android; Bluetooth SPP reutiliza la sesion entre tickets y reintenta la conexion hasta dos veces solo antes de transmitir datos. Si falla la escritura o el vaciado, no reenvia a ciegas porque podria duplicar un ticket.
- **APK actualizado para pruebas:** `print_pos/releases/app-debug-1.0.4-pilot.apk`, mismo identificador de paquete piloto y firma debug, actualizable sobre el piloto 1.0.3 sin reemplazar la version estable.
- **Pendiente de validar fisicamente:** confirmar el comportamiento con RawBT, los modelos de impresora, el firmware y las versiones Android de las tabletas.
- **Reintento limitado:** dos intentos de conexion con 250 ms de espera antes de transmitir; nunca despues de empezar a escribir el recibo.

## Conclusion

La captura de errores de la app registra correctamente los fallos de impresion. Los dos eventos disponibles apuntan a un cierre o timeout del socket SPP, pero no permiten atribuirlo definitivamente a la impresora, al emparejamiento, a la cobertura ni a una fase concreta. El Back Office ofrece el piloto autenticado 1.0.4 para validar la sesion Bluetooth reutilizable y el cobro no bloqueante, ademas de Android Print con RawBT/otros servicios. La optimizacion requiere validacion fisica; el APK debug no es una version de produccion.
