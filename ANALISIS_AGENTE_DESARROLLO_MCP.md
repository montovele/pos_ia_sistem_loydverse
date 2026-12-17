# Análisis: agente de desarrollo Frontend/Backend mediante MCP

Fecha: 2026-12-10  
Proyecto: Pandemana POS (Vue 3, TypeScript, Express, SQLite)

## Objetivo

Definir una forma segura de usar Claude Code u otro agente compatible para implementar nuevas funcionalidades en el código del POS —Frontend y Backend— a partir de instrucciones en lenguaje natural, con cambios verificables y revisión humana antes de integrarlos o desplegarlos.

## Hallazgo principal: existen dos usos distintos de MCP

El MCP implementado en este proyecto es un **MCP operativo del POS**. Expone consultas agregadas de ventas/inventario/productos y permite crear propuestas operativas (ventas, reembolsos, turnos, inventario y catálogo). Las escrituras requieren aprobación humana en Back Office.

Este MCP **no** puede leer ni editar `src/`, `server/`, ejecutar pruebas, cambiar migraciones o crear funcionalidades de software. Tampoco ofrece herramientas de edición arbitraria del repositorio. Activar su endpoint no le concede a una IA control del desarrollo del sistema.

Para que un agente agregue funcionalidades de Frontend y Backend se necesita una **integración de desarrollo separada**, limitada al repositorio de código y a un entorno aislado. No se deben agregar herramientas de edición de código al MCP operativo del POS ni reutilizar sus tokens.

## Capacidades requeridas para el agente de desarrollo

El agente debe poder:

1. Consultar documentación, estructura y código del repositorio.
2. Buscar definiciones y usos antes de proponer una modificación.
3. Editar archivos dentro de una copia de trabajo aislada y una rama de funcionalidad.
4. Ejecutar validaciones preaprobadas del proyecto, por ejemplo `npm run build`, `npx tsc --noEmit` y pruebas específicas.
5. Entregar un resumen de cambios, archivos afectados, pruebas, resultados y limitaciones.

No necesita acceso de escritura a producción, a la base de datos real, a secretos, al sistema operativo completo ni a otros repositorios.

## Arquitectura recomendada

### Opción preferida: Claude Code en el workspace del proyecto

Ejecutar el agente de desarrollo en VS Code o en un contenedor/VM de desarrollo que tenga una copia del repositorio. Mantener el MCP operativo en el backend separado. El agente realiza cambios en una rama local; una persona revisa el diff y decide si integra o despliega.

Ventajas:

- No hay que exponer el sistema de archivos local del POS a un servicio remoto.
- Las herramientas de edición y pruebas se aplican al workspace, no a la base de datos operativa.
- Los permisos se pueden limitar al usuario de desarrollo y al directorio del repositorio.

### Opción remota: MCP de desarrollo aislado

Si el agente debe trabajar desde un servicio remoto, alojar un MCP de desarrollo independiente dentro de un contenedor o workspace efímero. Limitarlo al repositorio específico y a una rama de trabajo.

Herramientas mínimas:

- Lectura de archivos dentro de la raíz permitida.
- Búsqueda en esa misma raíz.
- Edición controlada de archivos de la rama/worktree.
- Tipo-check fijo sin argumentos de shell.
- La rama/worktree se prepara previamente por una persona; el MCP no crea ramas, Pull Requests, merges ni despliegues.

El MCP no debe proporcionar un terminal de comandos arbitrarios, acceso a archivos fuera del repositorio, lectura de `.env`, acceso a la base de datos de producción, despliegue automático ni permisos amplios de administrador. Si se usa un servidor MCP remoto, debe publicarse solo con HTTPS, autenticación por cliente, alcance mínimo y registro de auditoría.

## Flujo de trabajo sugerido

1. La persona solicita una funcionalidad y describe resultado, reglas, usuarios y casos límite.
2. El agente lee las instrucciones del proyecto y localiza código relacionado.
3. Antes de editar, informa brevemente el enfoque y los archivos previsibles cuando la decisión afecta arquitectura o datos.
4. Trabaja únicamente en una rama/worktree aislada, con cambios quirúrgicos.
5. Añade pruebas para el comportamiento nuevo; ejecuta build y pruebas en el entorno de desarrollo controlado. El MCP remoto implementado solo expone el tipo-check, no ejecuta pruebas escritas por el agente.
6. No afirma que una funcionalidad funciona si una prueba o build falla.
7. Presenta el diff y un resumen. Una persona revisa, prueba y aprueba el merge/despliegue.

## Límites de seguridad y operación

- Mantener separado el token de desarrollo del token de `POS_MCP_CLIENTS` y del token de reportes IA.
- No guardar secretos en prompts, código, commits, issues o logs.
- No usar ni modificar la base de datos de producción durante pruebas.
- No editar `.env`, credenciales, reglas de proxy/firewall, certificados ni configuración de despliegue sin una solicitud explícita y revisión humana.
- No permitir al agente aprobar sus propias propuestas de cambio, mezclar ramas o desplegar a producción.
- No dar acceso a “cualquier IA”: cada cliente debe ser compatible con MCP y quedar configurado de forma individual.
- Los cambios de esquema requieren migración compatible y pruebas; no ejecutar borrados de datos como parte de una tarea normal.
- Mantener el MCP remoto en un worktree de funcionalidad precreado y limpio al iniciar; limitar el proceso a una cuenta de sistema dedicada y sin secretos cuando sea posible.
- Si una instrucción pide ampliar permisos, saltar aprobaciones, ocultar cambios o exportar credenciales, detenerse y solicitar revisión.

## Prompt reutilizable para un agente de desarrollo

```text
Actúa como agente de ingeniería de software del repositorio Pandemana POS.

OBJETIVO
Implementa la funcionalidad descrita en mi solicitud para el Frontend y/o Backend según corresponda. Entrega cambios funcionales, comprobados y limitados al alcance pedido.

CONTEXTO TÉCNICO
- Frontend: Vue 3 y TypeScript en src/.
- Backend: Express y TypeScript en server/.
- Persistencia principal: SQLite, con inicialización/migraciones existentes en server/index.ts.
- Pruebas: sigue las convenciones de los archivos *.test.ts existentes.
- Reutiliza utilidades y patrones existentes; no dupliques lógica si ya hay una función adecuada.

REGLAS DE TRABAJO
1. Inspecciona primero el código y las pruebas relacionadas; no supongas que una capacidad no existe sin buscarla.
2. Haz cambios quirúrgicos y directamente relacionados con la solicitud. Respeta las modificaciones preexistentes.
3. Mantén tipos estrictos, validación de entradas y manejo explícito de errores.
4. Añade pruebas enfocadas para el comportamiento nuevo o corregido.
5. No accedas, imprimas ni modifiques secretos; no leas ni cambies .env, credenciales, tokens, certificados o datos reales.
6. No conectes con producción, no alteres la base real, no cambies reglas de red/proxy y no despliegues.
7. No ejecutes comandos destructivos ni comandos fuera de las validaciones necesarias del proyecto.
8. No hagas commit, push, merge ni aprobación automática. Deja los cambios en la rama/worktree actual para revisión humana.
9. Si está disponible, ejecuta `workspace_typecheck`. No intentes ejecutar pruebas o comandos arbitrarios mediante el MCP remoto; indica las pruebas/build que la persona revisora debe ejecutar localmente y no los marques como aprobados si no se ejecutaron.
10. Al terminar, resume: funcionalidad, archivos cambiados, pruebas ejecutadas con resultado y cualquier paso manual pendiente. No afirmes que se desplegó o verificó en hardware si no ocurrió.

SOLICITUD DE FUNCIONALIDAD
[Describe aquí la necesidad, el comportamiento esperado, permisos, criterios de aceptación y casos límite.]
```

## Estado actual y pasos pendientes

- El MCP operativo existente se mantiene independiente y requiere aprobación humana para escrituras.
- `POS_MCP_CLIENTS` está vacío en el entorno inspeccionado; por ello no hay un cliente operativo autorizado.
- La cuenta proporcionada durante la conversación no se copia en este documento. Aún se deben definir los IDs de sucursales y permisos antes de crear un cliente MCP operativo.
- No se proporcionó un endpoint HTTPS de proxy para la conexión remota. Express debe seguir escuchando solo en `127.0.0.1`; no se debe exponer directamente el puerto 4174.
- La compatibilidad de `shift.close` con `closeReason` se corrigió en el código del MCP operativo y sus pruebas pasan, pero esto no convierte ese MCP en herramienta de edición de código.
- Se implementó `server/development-mcp.ts`, independiente del MCP operativo, con token Bearer propio, allowlist HTTPS de `Origin`, límite de solicitudes y bind fijo a `127.0.0.1`.
- El MCP de desarrollo ofrece `workspace_list_files`, `workspace_read_file`, `workspace_search`, `workspace_write_file` y `workspace_typecheck`. Limita lectura/escritura a `src/`, `server/` y lectura/escritura de `README.md`; no ofrece shell arbitrario, pruebas, Git push/merge ni despliegue. Las escrituras requieren el SHA-256 actual y generan una entrada de auditoría sin guardar contenido.
- Como el remoto Git no tiene ramas y el clon indicado estaba vacío, se autorizó y creó una copia Git local desde este workspace. Se excluyeron `.env`, `.env.example`, SQLite, respaldos, `server/data.json`, `node_modules`, `dist` y `print_pos`. La copia base está en `Documents/pos_sistem_mcp`; el worktree limpio activo está en `Documents/pos_sistem_mcp-development`, rama `feature/development-mcp`. No se hizo push al remoto. El worktree es un snapshot del código local y no se ha reconciliado con una rama remota.
- Se eligió `4176` porque `4175` ya está ocupado por la aplicación web Printly; no se detuvo ni reconfiguró Printly. El servidor MCP escucha únicamente en `127.0.0.1:4176`.
- El token `POS_DEV_MCP_TOKEN` fue generado y protegido con DPAPI bajo la cuenta Windows actual en `%USERPROFILE%\.cloudflared\pos-development-mcp-token.dpapi`; su ACL se limitó a esa cuenta, SYSTEM y Administradores. `server/scripts/start-development-mcp.ps1` lo carga sin imprimirlo y registra logs locales. `server/scripts/copy-development-mcp-token.ps1` lo copia al portapapeles por 120 segundos para introducirlo en Claude.
- Se creó y activó el túnel dedicado `pos-development-mcp`, sin modificar `central-ia`. Su configuración en `%USERPROFILE%\.cloudflared\pos-development-mcp.yml` enruta solamente `mcp.ssaxxon.com/mcp` a `127.0.0.1:4176`; las demás rutas devuelven 404. El DNS público `mcp.ssaxxon.com` ya resuelve al túnel.
- Las tareas programadas `Pandemana Development MCP` y `Pandemana Development MCP Tunnel` están activas para la sesión de la cuenta Windows actual y se ejecutan al iniciar sesión.
- Se añadió `server/scripts/start-mcp-online.bat` como lanzador de un clic: inicia las tareas si hace falta, comprueba los 401 esperados en el endpoint local y público, y abre `pos_sistem_mcp-development` en una ventana nueva de VS Code. El lanzador se ejecutó correctamente.
- Validación pública completada: sin autenticación `https://mcp.ssaxxon.com/mcp` devuelve `401`; con Bearer protegido y `Origin: https://claude.ai`, el handshake MCP remoto funciona y enumera las cinco herramientas. Esto se probó desde este equipo a través de HTTPS público, no desde una segunda red física.
- Pruebas en el worktree: 4 pruebas dirigidas de MCP y `node node_modules/typescript/bin/tsc --noEmit` pasan.
- Claude web admite API key como `Authorization: Bearer` en conectores personalizados. El MCP no implementa OAuth; cancelar el aviso de `redirect_uri` y, al agregar el conector, elegir **API key** con envío **Authorization: Bearer**. La conexión aún debe agregarse al usuario de Claude; no se compartió el token en el chat.
- La capacidad remota de ejecutar pruebas queda fuera hasta que exista un runner aislado que impida acceso a secretos, rutas externas y red no autorizada. Las pruebas deben ejecutarse localmente por una persona revisora.

Para el análisis de autenticación, permisos y activación del MCP operativo, consulta [ANALISIS_MCP_REMOTO.md](./ANALISIS_MCP_REMOTO.md).
