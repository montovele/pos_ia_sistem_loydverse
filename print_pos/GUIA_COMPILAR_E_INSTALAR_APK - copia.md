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

1. Empareja la impresora Bluetooth desde los ajustes de Android.
2. En la app, pulsa **Configurar** y selecciona la impresora emparejada y el ancho del papel.
3. Pulsa **Imprimir prueba** antes de procesar ventas.

La app requiere una impresora Bluetooth Classic compatible con ESC/POS.

## Nota sobre Android Studio

Android Studio está instalado en el perfil de usuario. Durante la preparación de esta PC, su primera apertura no mostró una ventana utilizable; por ello, la compilación se realizó y verificó mediante Gradle Wrapper.
