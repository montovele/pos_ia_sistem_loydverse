# Plan de impresión de tickets para Android y Windows

## Recomendación ejecutiva

Crear una solución multiplataforma con **dos paquetes nativos** y un contrato de impresión común:

- **Android:** conservar y ampliar `print_pos`, que ya abre el POS público en un WebView y utiliza un puente JavaScript nativo para imprimir por Bluetooth Classic.
- **Windows:** crear un cliente de escritorio ligero con WebView2 que abra el mismo POS público y exponga un puente nativo equivalente.
- **Contrato compartido:** ambos clientes reciben el mismo objeto de ticket JSON y aplican las mismas reglas de formato, selección de impresora, confirmación y resultado.

El resultado es una experiencia única para el usuario, pero no un solo binario: Android requiere APK/AAB y Windows requiere un instalador o paquete propio. Un `.exe` de Windows no se puede instalar en Android, ni un APK ejecutarse directamente en Windows.

Esta estrategia conserva la instalación Android existente, evita cambios al servidor público y elimina la dependencia de que el navegador normal pueda acceder directamente a Bluetooth o USB.

## Restricciones que condicionan el diseño

### No existe un ejecutable universal único

Android y Windows tienen formatos de aplicación, permisos, controladores e interfaces de impresión diferentes. Se puede distribuir un ZIP o una página de descarga con ambos instaladores, pero cada dispositivo instala su paquete nativo.

### La detección no puede saltarse permisos del sistema

El cliente puede detectar impresoras ya emparejadas, instaladas o autorizadas. El usuario debe aprobar el emparejamiento Bluetooth y conceder el permiso USB que solicite Android o Windows. No se debe intentar emparejar, abrir o imprimir en dispositivos nuevos de manera silenciosa.

La aplicación puede elegir automáticamente una impresora previamente configurada y mostrar el tipo de conexión detectado. Si hay varias impresoras o conexiones válidas, debe conservar la selección guardada o pedir al usuario que elija; cambiar de impresora sin aviso puede enviar un ticket al dispositivo incorrecto.

### El navegador público no ofrece acceso universal al hardware

`https://pandemana.ssaxxon.com` puede abrirse en un navegador común, pero las páginas web no tienen acceso universal a Bluetooth Classic ni a impresoras USB. WebBluetooth/WebUSB dependen del navegador, permisos explícitos, modelos y protocolos; no son una base compatible para todo Windows y Android.

El POS debe continuar teniendo su impresión normal del navegador como alternativa. La impresión Bluetooth/USB directa se ofrece cuando el sitio está abierto dentro de la aplicación nativa compatible.

### Atom no es una base recomendable de desarrollo

Atom fue archivado y dejó de mantenerse en 2022. Puede usarse para editar texto, pero no proporciona una ruta mantenida de compilación, firma, depuración o publicación de Android y Windows. Para un proyecto actual:

- Android: Android Studio, Android SDK y Gradle.
- Windows: Visual Studio con .NET SDK, o VS Code más .NET SDK.
- CI y compilaciones reproducibles: Gradle y `dotnet` CLI.

Si la organización exige conservar Atom como editor, puede emplearse solo como editor auxiliar; no debe ser requisito de compilación ni herramienta de firma.

## Estado actual del proyecto

El repositorio ya contiene la app Android `print_pos`:

- Abre `https://pandemana.ssaxxon.com` dentro de Android WebView.
- Expone `window.AndroidPosPrinter.printReceipt(...)` al POS.
- Envía tickets a impresoras Bluetooth Classic SPP emparejadas.
- Admite impresoras USB Host con endpoint bulk OUT y permiso explícito de Android.
- Permite elegir impresora y ancho de papel de 58 mm o 80 mm.
- Usa Android 8.0 como versión mínima en su configuración actual.

El POS en Vue llama a los puentes nativos cuando están disponibles y usa `window.print()` como alternativa. No se implementan Bluetooth LE ni impresión por red. El cliente web abierto fuera de una de las apps nativas no puede invocar esos puentes.

### Estado de implementación inicial

- Android conserva Bluetooth Classic y añade selección de impresoras USB Host con endpoint bulk OUT, permiso del sistema, prueba de impresión y ancho 58/80 mm.
- `print_pos/windows` contiene un primer cliente WPF con WebView2, origen limitado al POS oficial, selección de cola de Windows, formato ESC/POS y envío RAW al spooler. El POS conserva `window.print()` cuando no hay puente nativo.
- El panel autenticado **Impresión móvil** consulta un catálogo de releases y solo ofrece archivos presentes en el directorio de releases. La respuesta incluye SHA-256 y la descarga requiere sesión POS.
- Aún no se publican instaladores: esta fase no tiene clave Android de producción ni certificado Windows disponible y falta probar impresoras físicas. El APK debug no se anuncia como release. Android USB vendor-specific/BLE y los puertos COM directos de Windows quedan fuera de esta iteración.

Archivos de referencia:

- [App Android existente](./print_pos/README.md)
- [Código del puente y la impresión Bluetooth](./print_pos/app/src/main/java/com/pandemana/printpos/MainActivity.kt)
- [Cliente de impresión Windows](./print_pos/windows/MainWindow.xaml.cs)
- [Integración de impresión en el POS web](./src/App.vue)
- [Catálogo de releases descargables](./print_pos/releases/manifest.json)
- [Guía de compilación Android](./print_pos/GUIA_COMPILAR_E_INSTALAR_APK.md)

## Arquitectura objetivo

```text
https://pandemana.ssaxxon.com
              │
              ├── Android WebView ── puente Android ── Bluetooth SPP / USB Host
              │
              ├── Windows WebView2 ── puente Windows ── cola/spooler / COM / Bluetooth
              │
              └── navegador normal ── diálogo de impresión existente

                 Contrato común: ticket JSON versionado
                 Formato común: ESC/POS y reglas del recibo
```

Los clientes nativos deben verificar que la página cargada pertenece exactamente al origen permitido del POS antes de aceptar llamadas de impresión. El puente debe exponer únicamente operaciones de impresión necesarias; no debe permitir ejecutar JavaScript arbitrario, leer archivos locales ni recibir rutas de dispositivo desde la página.

## Diseño del contrato entre el POS y el agente

Versionar el objeto del ticket y mantenerlo independiente del transporte:

```json
{
  "schemaVersion": 1,
  "jobId": "identificador-unico",
  "sale": {
    "receiptNumber": "T-0001",
    "lines": [],
    "subtotal": 0,
    "discount": 0,
    "tax": 0,
    "total": 0,
    "payments": []
  },
  "storeName": "Sucursal",
  "displayCreatedAt": "01/12/2026 18:00",
  "paperWidthMm": 58
}
```

El contrato real debe basarse en el modelo `Sale` del POS y conservar los campos necesarios que ya consume Android. El ejemplo es ilustrativo, no reemplaza el tipo existente.

El puente debería ofrecer, como mínimo:

1. `getPrinterStatus()`: disponibilidad, nombre y transporte de la impresora seleccionada.
2. `printReceipt(ticket)`: aceptar el ticket y devolver un resultado explícito de envío o fallo.
3. `onPrintResult(jobId, status, message)`: notificar el resultado final, no solo que el ticket entró a una cola local.

Validaciones mínimas:

- Rechazar JSON inválido, versión desconocida y tickets sobre el tamaño máximo.
- Limitar la comunicación al origen exacto de Lloydverse POS.
- Tratar `jobId` como identificador de idempotencia para evitar duplicados al reintentar.
- No guardar ni registrar nombres, datos de pago o tickets completos si no es necesario.
- Mostrar al cajero si la impresión fue confirmada, falló o requiere reimpresión.

## Descubrimiento y selección automática

Al iniciar la app y después de una reconexión:

1. Consultar las impresoras configuradas previamente.
2. Verificar qué transportes autorizados siguen disponibles.
3. Si la impresora guardada está disponible, seleccionarla automáticamente.
4. Si no está disponible, informar el estado y permitir una selección manual.
5. Si hay más de una impresora válida, no elegir una nueva silenciosamente.
6. Mostrar nombre, tipo de conexión y estado antes de procesar tickets.

Prioridad recomendada:

1. Impresora guardada por el usuario y actualmente accesible.
2. Solo si no existe una selección guardada: ofrecer la lista de dispositivos compatibles detectados.
3. Nunca cambiar de Bluetooth a USB sin mostrarlo al usuario y permitir una impresión de prueba.

La detección automática significa detectar conexiones disponibles y previamente autorizadas; no garantiza que todos los fabricantes expongan los mismos perfiles o comandos.

## Adaptadores por plataforma

### Android

Mantener el adaptador Bluetooth Classic existente y añadir un adaptador USB separado.

**Bluetooth Classic SPP**

- Usar dispositivos emparejados por el usuario y el perfil SPP/RFCOMM que admita la impresora.
- Solicitar `BLUETOOTH_CONNECT` en Android 12 o posterior; manejar denegación y revocación del permiso.
- Ejecutar la conexión y escritura fuera del hilo de UI.
- Cerrar sockets en éxito, excepción, timeout y cancelación.

**USB por cable/OTG**

- Usar Android USB Host API (`UsbManager`) y detectar dispositivos conectados.
- Solicitar permiso por dispositivo con el flujo del sistema antes de abrirlo.
- Seleccionar interfaz y endpoint de salida correctos; no asumir que todas las impresoras usan la misma clase USB.
- Contemplar impresoras que requieren driver USB-serial, VID/PID conocido o SDK del fabricante.
- Informar cuando la tableta o el cable no admitan USB Host/OTG.

Bluetooth LE no equivale a SPP: solo debe añadirse como adaptador aparte si los modelos objetivo documentan un servicio GATT compatible.

### Windows

Crear una app de escritorio con WebView2 para alojar el POS y un puente nativo de impresión. La impresión debe usar las capacidades instaladas del sistema:

- **USB:** preferir la impresora instalada en Windows con su driver del fabricante y la cola/spooler. El envío RAW ESC/POS solo funciona si el driver y el dispositivo admiten passthrough.
- **Bluetooth:** emparejar desde la configuración de Windows. Usar la cola de impresión instalada o el puerto COM Bluetooth cuando el modelo exponga SPP.
- **COM/serial:** permitir una selección explícita de puerto y parámetros cuando el fabricante lo requiera.

No asumir que cualquier impresora USB aparece como puerto serial, ni que todas las impresoras Bluetooth de Windows soportan SPP. Detectar cola, perfil o puerto; si la detección no basta, pedir una selección manual y guardar la elección.

### Formato ESC/POS

Compartir reglas y casos de prueba para:

- Anchos de papel 58/80 mm y columnas reales del modelo.
- Codificación de acentos y símbolos; IBM850 no representa correctamente todos los caracteres en todas las impresoras.
- Alineación, negrita, totales, corte de papel y avance final.
- Modelos que usan comandos ESC/POS diferentes o no soportan corte automático.

No enviar comandos ESC/POS desde datos controlados por el navegador. El formateador nativo genera los bytes a partir de campos validados del recibo.

## Cambios mínimos en el POS web

1. Mantener el comportamiento actual de `window.print()` para Chrome/Edge y otras instalaciones sin agente.
2. Mantener `AndroidPosPrinter` para que las tabletas con la app Android actual sigan funcionando.
3. Añadir la detección de un puente Windows, por ejemplo `WindowsPosPrinter`, solo cuando el POS se abra dentro del cliente Windows oficial.
4. Centralizar la construcción del ticket para que Android, Windows y el diálogo web impriman los mismos valores.
5. Mostrar el resultado final del agente y conservar una acción manual de reimpresión.
6. No enviar tickets a una API pública de impresión ni abrir un puerto local HTTP para evitar incompatibilidades del navegador y riesgos de acceso local.

El POS no necesita cambiar de dominio ni de configuración de Cloudflare para que los clientes nativos accedan al hardware local.

## Distribución y retrocompatibilidad

Publicar dos instaladores claramente identificados:

| Plataforma | Paquete | Compatibilidad |
|---|---|---|
| Android | APK firmado para instalación controlada o AAB para Google Play | Mantener Android 8.0 o posterior si se conserva `minSdk 26`; probar permisos Bluetooth en versiones actuales y USB Host en tabletas objetivo. |
| Windows | MSIX firmado o instalador firmado que incluya/verifique WebView2 Runtime | Definir explícitamente versiones mínimas de Windows y arquitecturas x64/ARM64 que se van a soportar. |

Un ZIP opcional puede contener ambos paquetes y sus instrucciones, pero no elimina la necesidad de instalar el paquete correcto en cada sistema.

Para compatibilidad progresiva:

- No retirar el puente `AndroidPosPrinter` mientras existan APK anteriores instalados.
- Versionar el contrato y mantener compatibilidad hacia atrás con los campos que consume la versión Android vigente.
- Conservar `window.print()` como ruta alternativa.
- Separar funciones por capacidad: Bluetooth, USB, tamaño de papel y corte disponible.
- Firmar versiones de distribución; no usar APK debug como versión productiva.

## Plan de implementación por fases

### Fase 1: consolidar impresión Android actual

- Documentar modelos de impresora probados, perfil, ancho, codificación y firmware.
- Mejorar confirmación de estado y errores de impresión sin cambiar el contrato existente.
- Añadir tests de tickets de referencia para subtotales, descuentos, impuestos, pagos, acentos y corte.

### Fase 2: añadir USB en Android

- Probar en las tabletas reales con USB Host/OTG y los modelos de impresora seleccionados.
- Implementar permisos por dispositivo y manejar desconexión durante la impresión.
- Mantener Bluetooth sin regresiones y ofrecer selección de transporte en configuración.

### Fase 3: crear cliente Windows

- Crear una app WebView2 que abra el dominio público permitido.
- Implementar el mismo puente, el contrato de ticket y el formateador.
- Integrar impresoras instaladas por Windows y, de forma explícita, COM Bluetooth/serial cuando aplique.
- Probar instalador, firma, actualización y desinstalación en equipos limpios.

### Fase 4: piloto y publicación

- Probar en cada combinación real de OS, navegador/WebView, impresora, interfaz y papel.
- Publicar APK y Windows installer con versiones y checksums.
- Habilitar despliegue gradual y conservar la impresión web normal para recuperación.

## Matriz de pruebas obligatoria

- [ ] Android 8, Android 11 y Android 12 o posterior, según las tabletas soportadas.
- [ ] Windows en cada edición y arquitectura declaradas como compatibles.
- [ ] Bluetooth SPP: emparejada, fuera de alcance, apagada, sin permiso y reconectada.
- [ ] USB: desconectada, reconectada, cable OTG no compatible, permiso denegado y driver faltante.
- [ ] Dos impresoras simultáneas: la app conserva la selección y no cambia de destino.
- [ ] Tickets largos, caracteres en español, descuentos, impuestos, pagos divididos y propinas si están habilitadas.
- [ ] Pérdida de conexión a mitad del envío: estado de fallo claro y reimpresión controlada sin duplicado silencioso.
- [ ] El bridge rechaza páginas de un origen distinto al POS autorizado.
- [ ] Sin agente nativo, el botón de impresión web sigue abriendo el diálogo del sistema.
- [ ] Prueba física de ancho, legibilidad, corte, avance y totales antes de usar ventas reales.

## Criterios de decisión final

Antes de comprometer compatibilidad con “cualquier impresora”, elaborar una lista de modelos concretos. Bluetooth Classic, BLE, USB-serial, USB vendor-specific y colas de Windows son interfaces distintas; ningún cliente puede prometer impresión universal sin probar los perfiles y drivers reales.

La solución recomendada es **un POS web, un contrato de ticket, dos clientes nativos y adaptadores de impresión por plataforma**. Así se conserva la app Android existente, se añade Windows sin depender de APIs experimentales del navegador y se mantiene la alternativa de impresión estándar.
