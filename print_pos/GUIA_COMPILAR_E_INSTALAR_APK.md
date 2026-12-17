# Guía para compilar e instalar Pandemana Print POS

## Entorno de compilación

En esta PC están instalados:

- Android Studio 2026.2.2 Patch 3.
- Microsoft OpenJDK 17.
- Android SDK Platform 35 y Android Build Tools 35.0.0.
- Gradle Wrapper 8.9, incluido en este proyecto.

El proyecto compila contra Android SDK 35 y tiene `targetSdk` 34. El archivo `local.properties` apunta al SDK instalado en esta PC; es una configuración local y no se debe compartir con otras computadoras.

## Compilar con Android Studio

1. Abre la carpeta `print_pos` en Android Studio.
2. Espera a que termine la sincronización de Gradle.
3. Selecciona **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. El APK de depuración se genera en:

   ```text
   app\build\outputs\apk\debug\app-debug.apk
   ```

## Compilar desde PowerShell

Desde la carpeta `print_pos`, ejecuta:

```powershell
.\gradlew.bat --no-daemon --console=plain assembleDebug
```

La compilación con este comando se verificó correctamente en esta PC.

## Instalar en la tablet

1. Copia `app\build\outputs\apk\debug\app-debug.apk` a la tablet, por ejemplo, mediante USB.
2. Abre el archivo en la tablet y, si Android lo solicita, permite instalar aplicaciones desconocidas para la aplicación desde la que abriste el APK.
3. Completa la instalación y abre **Pandemana Print POS**.

Este APK es una compilación **debug** firmada para pruebas e instalación directa; no es una versión de publicación para Google Play.

## Configurar la impresora

1. Empareja la impresora Bluetooth desde los ajustes de Android. Debe admitir Bluetooth Classic SPP; para USB, conecta una impresora compatible con USB Host/OTG.
2. Abre **Pandemana Print POS**, pulsa **Configurar** y concede el permiso Bluetooth cuando Android lo solicite.
3. Selecciona la impresora emparejada, el ancho del papel (58/80 mm) y pulsa **Guardar**.
4. Usa **Imprimir ticket de prueba** para comprobar la conexión y el formato.

Al imprimir tickets desde el POS abierto en **Pandemana Print POS**, el cliente envía los datos directamente a la impresora configurada, sin el diálogo de Chrome ni confirmación por ticket. Si la impresora está apagada, desvinculada o no admite SPP, se informa el error. Chrome fuera de este cliente mantiene su propio diálogo del sistema. La impresión física debe probarse con la tablet y la impresora reales.

## Publicación

El APK de `assembleDebug` es solo para pruebas y no se debe cargar al panel público como instalador de producción. La publicación requiere compilar `assembleRelease` con la clave permanente de la organización y verificar el APK en una tableta. Gradle obtiene `PRINT_POS_RELEASE_STORE_FILE`, `PRINT_POS_RELEASE_STORE_PASSWORD`, `PRINT_POS_RELEASE_KEY_ALIAS` y `PRINT_POS_RELEASE_KEY_PASSWORD` del entorno del proceso o del `.env` ignorado en la raíz del proyecto. Mantén la clave y sus contraseñas fuera de los archivos versionados y con respaldo seguro; Gradle rechaza el release si falta la configuración.

## Nota sobre Android Studio

Android Studio está instalado en el perfil de usuario. Durante la preparación de esta PC, su primera apertura no mostró una ventana utilizable; por ello, la compilación se realizó y verificó mediante Gradle Wrapper.
