# Pandemana Print POS

Clientes nativos para abrir el POS y enviar tickets a impresoras. Windows usa el spooler; Android envía ESC/POS directamente a una impresora Bluetooth Classic SPP o USB Host configurada. La impresión normal del navegador se conserva como alternativa.

## Android

- Android 8.0 o posterior.
- Empareja la impresora Bluetooth en Android antes de configurarla en el cliente.
- Bluetooth Classic SPP, USB Host y los servicios de impresión de Android son compatibles; la impresión por red y Bluetooth LE directo no están implementados. En Bluetooth directo, la app conserva y reutiliza la sesión SPP entre tickets, y reintenta la conexión una vez antes de enviar datos; no repite automáticamente trabajos cuya escritura pudo ser parcial.
- La dirección predeterminada del POS es `https://pandemana.ssaxxon.com`.

En **Pandemana Print POS**, el botón **Configurar** permite elegir una impresora Bluetooth emparejada, una USB conectada o **Servicio de impresión Android**. Esta última opción abre el diálogo nativo de Android para seleccionar RawBT u otro servicio compatible; instala y habilita previamente el servicio desde **Configurar servicios de impresión Android**. El servicio puede pedir seleccionar la impresora o confirmar cada trabajo. Bluetooth/USB directos siguen enviando ESC/POS sin ese diálogo. Se puede abrir el selector desde **Back Office → Configuración → Impresoras**, consultar el estado e imprimir una prueba. La sección de descargas autenticada ofrece releases de producción y, cuando se publica expresamente con el canal `pilot`, un APK debug de prueba claramente identificado. El APK piloto no es para uso en caja y se compila con identificador de app separado para no reemplazar la versión estable. La configuración pertenece a la tableta y debe repetirse en cada terminal. La impresión física requiere probar la tablet y la impresora reales.

Los errores de Vue/JavaScript, diálogos/avisos de error nativos y fallos de carga o impresión Android se envían al servidor autenticado y pueden revisarse en **Back Office → Logs → Errores de la app** (solo administradores). Los reportes sin conexión o sesión se conservan localmente y se reintentan automáticamente. Se guardan mensajes y trazas con credenciales saneadas; no se adjuntan recibos ni payloads de ventas, y los registros vencen a los 90 días.

Compila el cliente Android desde `print_pos` con `.\gradlew.bat --no-daemon --console=plain assembleDebug`. El APK de depuración sirve para pruebas, **no es un instalador de producción**.

## Windows

El cliente WPF de `windows` abre el mismo POS mediante WebView2 y envía ESC/POS a una cola instalada en Windows usando el spooler. Selecciona la cola y el ancho (58/80 mm) en la barra superior. Bluetooth y USB dependen del emparejamiento, del controlador y de la cola configurada en Windows; los puertos COM Bluetooth/serial directos no se implementan aún.

Requiere Windows x64, .NET 8 Desktop Runtime si se publica dependiente del framework o el paquete autocontenido, y Microsoft Edge WebView2 Runtime. Compila/publica con:

```powershell
dotnet publish .\windows\Pandemana.PrintPos.Windows.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true
```

La cola debe admitir paso RAW ESC/POS; no todos los controladores de Windows lo permiten. Prueba la impresora antes de usarla en caja.

## Descargas y publicación

El panel **Impresión móvil** del POS requiere iniciar sesión y solo lista archivos descritos en `print_pos/releases/manifest.json` que existan en el servidor. El servidor calcula SHA-256 y entrega los paquetes desde una ruta autenticada, no desde los estáticos públicos. Los APK debug se rechazan salvo que el metadato `channel: "pilot"` los publique explícitamente como pruebas; nunca deben marcarse como releases de producción.

Antes de publicar una versión final, compila el APK release con la clave permanente de la organización, firma el ejecutable Windows con un certificado de código confiable y carga los paquetes y sus metadatos de versión al directorio de releases. Conserva la clave fuera del repositorio y en respaldo seguro: perderla impide actualizar la app instalada. Gradle lee `PRINT_POS_RELEASE_STORE_FILE`, `PRINT_POS_RELEASE_STORE_PASSWORD`, `PRINT_POS_RELEASE_KEY_ALIAS` y `PRINT_POS_RELEASE_KEY_PASSWORD` del entorno del proceso o, para compilaciones locales, del `.env` ignorado en la raíz del proyecto. No compartas ni confirmes esos valores en logs y nunca los guardes en archivos versionados. Hasta completar firma y pruebas físicas, no hay instaladores de producción en el panel.

El catálogo usa esta forma (solo agrega entradas después de copiar el paquete firmado al directorio):

```json
{
  "releases": [
    {
      "id": "android-1-0-0",
      "platform": "android",
      "version": "1.0.0",
      "fileName": "pandemana-print-android-1.0.0.apk",
      "minOs": "Android 8.0 o posterior",
      "updatedAt": "2026-03-01T00:00:00.000Z",
      "description": "Bluetooth Classic y USB Host."
    }
  ]
}
```
