export const actionPermissions = [
  { id: "process_sales", label: "Procesar ventas", area: "pos" },
  { id: "save_open_tickets", label: "Guardar y recuperar tickets abiertos", area: "pos" },
  { id: "view_reports", label: "Consultar informes", area: "backoffice" },
  { id: "manage_catalog", label: "Administrar artículos y modificadores", area: "backoffice" },
  { id: "manage_inventory", label: "Administrar inventario y compras", area: "backoffice" },
  { id: "manage_customers", label: "Administrar clientes", area: "backoffice" },
  { id: "import_customers", label: "Importar clientes en lote", area: "backoffice" },
  { id: "delete_customers", label: "Eliminar clientes", area: "backoffice" },
  { id: "manage_discounts", label: "Administrar descuentos", area: "backoffice" },
  { id: "manage_employees", label: "Administrar empleados", area: "backoffice" },
  { id: "manage_recipes", label: "Administrar recetas y producciones", area: "backoffice" },
  { id: "manage_order_types", label: "Configurar tipos de pedido", area: "backoffice" },
  { id: "manage_printers", label: "Configurar impresoras de cocina", area: "backoffice" },
  { id: "manage_system_settings", label: "Administrar ajustes globales del TPV", area: "backoffice" },
  { id: "refund_sales", label: "Reembolsar ventas", area: "pos" }
] as const;

export type ActionPermission = typeof actionPermissions[number]["id"];
export type ManagedRole = "manager" | "cashier";
export type WorkspaceAccess = {
  posAccess: boolean;
  backOfficeAccess: boolean;
};
export type CustomAccessRoleInput = {
  name: string;
  baseRole: ManagedRole;
  posAccess: boolean;
  backOfficeAccess: boolean;
  permissions: ActionPermission[];
};

export function organizationAdminPermissions(): ActionPermission[] {
  return actionPermissions.map(({ id }) => id);
}

const managerDefaults: readonly ActionPermission[] = [
  "process_sales",
  "save_open_tickets",
  "view_reports",
  "manage_inventory",
  "manage_customers",
  "manage_discounts",
  "manage_recipes",
  "manage_order_types",
  "manage_printers",
  "refund_sales"
];

const cashierDefaults: readonly ActionPermission[] = [
  "process_sales",
  "save_open_tickets",
  "view_reports",
  "manage_customers"
];

export function defaultActionPermissions(role: ManagedRole): ActionPermission[] {
  return [...(role === "manager" ? managerDefaults : cashierDefaults)];
}

export function isActionPermission(value: unknown): value is ActionPermission {
  return typeof value === "string" &&
    actionPermissions.some((permission) => permission.id === value);
}

export function validateRolePermissions(value: unknown):
  | { ok: true; permissions: ActionPermission[] }
  | { ok: false; error: string } {
  if (!Array.isArray(value) || value.some((entry) => !isActionPermission(entry))) {
    return { ok: false, error: "La lista contiene permisos no válidos." };
  }
  if (new Set(value).size !== value.length) {
    return { ok: false, error: "La lista contiene permisos duplicados." };
  }
  return { ok: true, permissions: value };
}

export function validateWorkspaceAccess(value: unknown):
  | { ok: true; value: WorkspaceAccess }
  | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "La configuración de acceso no es válida." };
  }
  const input = value as Record<string, unknown>;
  if (typeof input.posAccess !== "boolean" || typeof input.backOfficeAccess !== "boolean") {
    return { ok: false, error: "Indica si el rol puede acceder al TPV y al Back Office." };
  }
  if (!input.posAccess && !input.backOfficeAccess) {
    return { ok: false, error: "El rol debe tener acceso al TPV, al Back Office o a ambos." };
  }
  return {
    ok: true,
    value: { posAccess: input.posAccess, backOfficeAccess: input.backOfficeAccess }
  };
}

export function validateCustomAccessRoleInput(value: unknown):
  | { ok: true; value: CustomAccessRoleInput }
  | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "La configuración del rol no es válida." };
  }
  const input = value as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 2 || name.length > 50) {
    return { ok: false, error: "El nombre del rol debe tener entre 2 y 50 caracteres." };
  }
  if (input.baseRole !== "manager" && input.baseRole !== "cashier") {
    return { ok: false, error: "El alcance base debe ser Gerente o Cajero." };
  }
  const workspaceAccess = validateWorkspaceAccess(input);
  if (!workspaceAccess.ok) return workspaceAccess;
  const permissions = validateRolePermissions(input.permissions);
  if (!permissions.ok) return permissions;
  return {
    ok: true,
    value: {
      name,
      baseRole: input.baseRole,
      ...workspaceAccess.value,
      permissions: permissions.permissions
    }
  };
}

export function resolveCustomAccessRolePermissions(
  role: Pick<CustomAccessRoleInput, "posAccess" | "backOfficeAccess" | "permissions">
) {
  return filterPermissionsByWorkspace(role.permissions, role);
}

export function filterPermissionsByWorkspace(
  permissions: readonly ActionPermission[],
  workspaceAccess: WorkspaceAccess
) {
  const granted = new Set(permissions);
  return actionPermissions
    .filter((action) =>
      granted.has(action.id) &&
      (action.area === "pos" ? workspaceAccess.posAccess : workspaceAccess.backOfficeAccess)
    )
    .map(({ id }) => id);
}
