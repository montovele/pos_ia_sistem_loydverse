export interface BackOfficePage {
  id: string;
  label: string;
}

export interface BackOfficeSection {
  id: string;
  label: string;
  pages: readonly BackOfficePage[];
}

export const backOfficeSections: readonly BackOfficeSection[] = [
  {
    id: "reports",
    label: "Informes",
    pages: [
      { id: "sales-summary", label: "Resumen de ventas" },
      { id: "sales-by-item", label: "Ventas por artículo" },
      { id: "sales-by-category", label: "Ventas por categoría" },
      { id: "sales-by-employee", label: "Ventas por empleado" },
      { id: "sales-by-payment-type", label: "Ventas por tipo de pago" },
      { id: "receipts", label: "Recibos" },
      { id: "sales-by-modifier", label: "Ventas por modificador" },
      { id: "discounts", label: "Descuentos" },
      { id: "taxes", label: "Impuestos" },
      { id: "cash", label: "Caja" }
    ]
  },
  {
    id: "items",
    label: "Artículos",
    pages: [
      { id: "item-list", label: "Lista de artículos" },
      { id: "categories", label: "Categorías" },
      { id: "modifiers", label: "Modificadores" },
      { id: "item-discounts", label: "Descuentos" }
    ]
  },
  {
    id: "inventory",
    label: "Administración de inventario",
    pages: [
      { id: "purchase-orders", label: "Órdenes de compra" },
      { id: "transfer-orders", label: "Órdenes de transferencia" },
      { id: "stock-adjustments", label: "Ajustes de stock" },
      { id: "inventory-counts", label: "Recuentos de inventario" },
      { id: "productions", label: "Producciones" },
      { id: "production-engine", label: "Motor IA de producción" },
      { id: "suppliers", label: "Proveedores" },
      { id: "inventory-history", label: "Historial de inventario" },
      { id: "inventory-valuation", label: "Valoración de inventario" }
    ]
  },
  {
    id: "employees",
    label: "Empleados",
    pages: [
      { id: "employee-list", label: "Lista de empleados" },
      { id: "access-rights", label: "Derechos de acceso" },
      { id: "time-cards", label: "Tarjetas de asistencia" },
      { id: "hours-worked", label: "Total de horas trabajadas" }
    ]
  },
  {
    id: "customers",
    label: "Clientes",
    pages: [{ id: "customer-database", label: "Base de clientes" }]
  },
  {
    id: "integrations",
    label: "Integraciones",
    pages: [
      { id: "loyverse-sync", label: "Loyverse" },
      { id: "apps", label: "Apps" },
      { id: "access-keys", label: "Fichas de acceso" },
      { id: "mcp-approvals", label: "Aprobaciones MCP" },
      { id: "mcp-metrics", label: "Métricas MCP" }
    ]
  },
  {
    id: "settings",
    label: "Configuración",
    pages: [
      { id: "features", label: "Funciones" },
      { id: "billing-subscriptions", label: "Facturación y suscripciones" },
      { id: "payment-methods", label: "Métodos de pago" },
      { id: "loyalty", label: "Lealtad" },
      { id: "settings-taxes", label: "Impuestos" },
      { id: "receipt-settings", label: "Recibo" },
      { id: "printers", label: "Impresoras" },
      { id: "open-tickets", label: "Tickets abiertos" },
      { id: "kitchen-printers", label: "Impresoras de cocina" },
      { id: "order-type", label: "Tipo de pedido" },
      { id: "stores", label: "Tiendas" },
      { id: "pos-devices", label: "Dispositivos TPV" }
    ]
  },
  {
    id: "help",
    label: "Ayuda",
    pages: [
      { id: "help-center", label: "Centro de asistencia" },
      { id: "community", label: "Comunidad" },
      { id: "live-chat", label: "Chat en vivo" }
    ]
  },
  {
    id: "logs",
    label: "Logs",
    pages: [{ id: "app-logs", label: "Errores de la app" }]
  }
];

export function findBackOfficePage(pageId: string) {
  for (const section of backOfficeSections) {
    const page = section.pages.find((entry) => entry.id === pageId);
    if (page) return { section, page };
  }
  return undefined;
}
