# Motor local de producción: piloto de Bolillo

## Alcance implementado

El panel **Back Office → Administración de inventario → Motor IA de producción** prepara un único flujo documentado para Pandemana:

La primera versión es determinista: no consulta un LLM para elegir receta, cantidades ni acciones. Esto mantiene el piloto sujeto a la guía revisada y a una confirmación humana explícita.

1. Traspasar 0.3 kg de Bolillo Batch desde Bodega a Panaderia Manà.
2. Recibir el traspaso.
3. Registrar 1 Bolillo como muestra de calidad.
4. Registrar 2 Bolillos como producción piloto.
5. Verificar los detalles de ambas operaciones y el balance final de inventario.

No fabrica Bolillo Batch. El preflight exige stock suficiente en Bodega y una receta activa de Bolillo que consuma únicamente 0.1 kg del batch por pieza. La inspección física de la muestra permanece pendiente y humana.

## Conexión del navegador

El backend local se conecta por CDP únicamente a `127.0.0.1` o `::1`. No admite una URL de CDP remota ni controla la pestaña integrada del editor. La sesión actual de Pandemana debe abrirse en un perfil de Chrome separado que el usuario inicie sesión manualmente.

1. Configura `POS_WORKFLOW_CDP_URL=http://127.0.0.1:9222` en el entorno del servidor local.
2. Inicia un perfil de Chrome dedicado con PowerShell:

   ```powershell
   $chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
   if (!(Test-Path $chrome)) { $chrome = "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe" }
   & $chrome --remote-debugging-port=9222 --user-data-dir="$env:LOCALAPPDATA\LloydversePandemanaCDP" "https://pandemana.ssaxxon.com"
   ```

3. Inicia sesión en Pandemana en esa nueva ventana. No exportes ni copies cookies.
4. En Lloydverse, abre el panel del motor y pulsa **Comprobar conexión**.

El servidor se enlaza a loopback. Mantén el puerto 9222 fuera de la red y no uses un perfil de navegador que contenga sesiones personales. El origen destino está restringido a `https://pandemana.ssaxxon.com`.

## Modos

- **Segundo plano:** opera mediante las API autenticadas del POS desde el contexto Playwright de la pestaña CDP. La interfaz Lloydverse permanece disponible para observar el progreso.
- **Visual Playwright:** navega por las vistas de Órdenes de transferencia y Producciones y guarda capturas temporales de cada paso. Las escrituras se hacen por las API autenticadas del mismo contexto Playwright para evitar selectores de formulario frágiles. El panel muestra los campos, las acciones, verificaciones y capturas.

Las capturas se conservan solo en memoria durante la vida del proceso y no se escriben en la base de datos. El registro auditable persistente guarda el modo, estados, campos de operación, referencias, verificaciones y errores, pero no credenciales ni contenido de cookies.

## Confirmación y recuperación

- Preparar el plan es de solo lectura respecto al inventario; puede cambiar temporalmente la sucursal activa de la sesión remota durante el preflight y la restaura al final.
- Antes de cualquier escritura, el panel presenta sucursales, artículo, cantidades, receta, consumo esperado y referencia única. **Confirmar y ejecutar todo el flujo** autoriza las operaciones completas.
- Se exige `manage_inventory` y `manage_recipes` en Lloydverse; el propio POS remoto también valida la sesión y los permisos.
- Cada ejecución usa referencias y marcadores únicos. Antes de crear un recurso se consulta el historial; los errores con resultado incierto no se reintentan automáticamente.
- Si hay una interrupción después de iniciar escrituras, el estado queda como **Requiere revisión** y bloquea nuevos planes. Revisa TR, OP y existencias en Pandemana antes de cerrar esa incidencia desde el panel.
- La cancelación solo se aplica entre operaciones. Si hubo escrituras, la ejecución puede quedar pendiente de revisión; no se hacen ajustes compensatorios automáticos.
- Un reinicio del servidor durante una ejecución también la deja pendiente de revisión. No se reanuda automáticamente.

## Validación antes de usar

La implementación no ejecuta el piloto al iniciar ni durante pruebas. Primero valida el panel, las rutas locales y el preflight contra un Chrome/CDP local. Antes de una corrida real, comprueba en el panel el stock vigente y la receta y revisa el plan completo.
