# Operaciones IA existentes en Lloydverse POS

**Fecha de revisión:** 6 de diciembre de 2026  
**Base de información:** código de Express, catálogo de configuración POS y documentación técnica existente.

## Resumen

El sistema implementa cinco operaciones GET de lectura bajo `/api/ai/reports/`.
Todas requieren `date` con formato `AAAA-MM-DD` y `store_id` dentro del alcance autorizado.

La operación `sales-by-area` aparece en propuestas y documentación histórica, pero no existe como ruta
implementada ni debe registrarse en una conexión SaaS.

## Catálogo verificable

| Orden | ID | Ruta relativa | Parámetros | Estado | Verificación realizada o pendiente |
|---:|---|---|---|---|---|
| 1 | `backoffice-summary` | `backoffice-summary` | `date`, `store_id` | **Implementada** | GET `/api/ai/reports/backoffice-summary`. Devuelve agregados de ventas, caja, inventario, compras, traspasos, personal, recuentos, descuentos y lealtad. Omite datos personales y no escribe en tablas de negocio. Debe probarse de forma autenticada desde el despliegue público. |
| 2 | `sales-daily` | `sales-daily` | `date`, `store_id` | **Implementada con limitaciones** | GET `/api/ai/reports/sales-daily`. Lee un snapshot diario previamente generado; devuelve 404 si falta. Separa importes por moneda. El campo `by_area` no es actualmente un desglose real por área y debe considerarse pendiente hasta corregirlo. |
| 3 | `sales-by-area` | `sales-by-area` | `date`, `store_id` | **No implementada** | No existe una ruta `/api/ai/reports/sales-by-area` ni debe registrarse todavía. Agregarla requiere implementar, probar y documentar la agregación por área, moneda y sucursal. |
| 4 | `cash-closures` | `cash-closures` | `date`, `store_id` | **Implementada** | GET `/api/ai/reports/cash-closures`. Consulta cierres de turno de la sucursal solicitada sin generar snapshots y omite nombres de empleados. Revisar estados, totales, diferencias y fechas con datos reales. |
| 5 | `inventory-status` | `inventory-status` | `date`, `store_id` | **Implementada** | GET `/api/ai/reports/inventory-status`. Consulta existencias y productos bajo mínimo sin escribir snapshots. Confirmar que el alcance coincide con la sucursal y documentar las limitaciones del modelo actual de inventario. |
| 6 | `operations-status` | `operations-status` | `date`, `store_id` | **Implementada** | GET `/api/ai/reports/operations-status`. Calcula turnos abiertos y productos con bajo inventario para la sucursal solicitada. Verificar que los conteos y procesos corresponden al alcance esperado. |

## Operaciones registrables

La configuración que `configure-pos` genera para la integración `POS Operaciones` contiene exactamente:

```json
[
  {
    "id": "sales-daily",
    "name": "Ventas diarias",
    "description": "Resumen de ventas por fecha y tienda.",
    "path": "sales-daily",
    "query_params": ["date", "store_id"]
  },
  {
    "id": "cash-closures",
    "name": "Cierres de caja",
    "description": "Cierres de turnos por fecha y tienda.",
    "path": "cash-closures",
    "query_params": ["date", "store_id"]
  },
  {
    "id": "inventory-status",
    "name": "Estado de inventario",
    "description": "Existencias y productos con poco inventario.",
    "path": "inventory-status",
    "query_params": ["date", "store_id"]
  },
  {
    "id": "operations-status",
    "name": "Estado operativo",
    "description": "Turnos abiertos e incidencias operativas.",
    "path": "operations-status",
    "query_params": ["date", "store_id"]
  },
  {
    "id": "backoffice-summary",
    "name": "Resumen agregado de Back Office",
    "description": "Indicadores diarios agregados y sin datos personales por sucursal.",
    "path": "backoffice-summary",
    "query_params": ["date", "store_id"]
  }
]
```

## Estado de autenticación y despliegue

- Las rutas usan autenticación Bearer con credenciales únicas por organización.
- `POS_AI_READ_CREDENTIALS` debe contener `organization_id`, `token` y `store_ids`.
- El token heredado `POS_AI_READ_TOKEN` no autoriza lecturas por sí solo.
- `store_id` debe tener el formato y el alcance configurados; las sucursales no autorizadas se rechazan.
- El despliegue público mantiene disponible `/api/health`.
- Hasta la revisión de este documento no se había confirmado una consulta autenticada exitosa a
  `backoffice-summary` en el despliegue público.
- No registrar `sales-by-area` hasta que exista y sea probada su implementación.

## Referencias

- [actualizacion_pos_centro_control_publico.md](./actualizacion_pos_centro_control_publico.md)
- [GUIA_CONEXION_IA_BACKOFFICE.md](./GUIA_CONEXION_IA_BACKOFFICE.md)
- [REPORTE_PRUEBA_CONEXION_IA_BACKOFFICE_2026-12-05.md](./REPORTE_PRUEBA_CONEXION_IA_BACKOFFICE_2026-12-05.md)
- [server/index.ts](./server/index.ts)
