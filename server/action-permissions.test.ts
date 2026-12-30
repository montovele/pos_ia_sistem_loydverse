import assert from "node:assert/strict";
import test from "node:test";
import {
  actionPermissions,
  defaultActionPermissions,
  filterPermissionsByWorkspace,
  organizationAdminPermissions,
  resolveCustomAccessRolePermissions,
  validateCustomAccessRoleInput,
  validateRolePermissions,
  validateWorkspaceAccess
} from "./action-permissions";

test("default action permissions preserve sales access but limit cashiers", () => {
  const cashier = defaultActionPermissions("cashier");
  assert.ok(cashier.includes("process_sales"));
  assert.ok(cashier.includes("save_open_tickets"));
  assert.ok(!cashier.includes("manage_inventory"));
  assert.ok(!cashier.includes("refund_sales"));
  assert.ok(defaultActionPermissions("manager").includes("manage_inventory"));
});

test("organization admins receive the full application permission set", () => {
  const permissions = organizationAdminPermissions();
  assert.ok(permissions.includes("manage_inventory"));
  assert.ok(permissions.includes("manage_recipes"));
  assert.ok(permissions.includes("save_open_tickets"));
  assert.deepEqual(permissions, actionPermissions.map(({ id }) => id));
});

test("role permission validation rejects unknown and duplicate actions", () => {
  assert.deepEqual(validateRolePermissions(["manage_inventory"]), {
    ok: true,
    permissions: ["manage_inventory"]
  });
  assert.equal(validateRolePermissions(["unknown"]).ok, false);
  assert.equal(validateRolePermissions(["manage_settings"]).ok, false);
  assert.equal(validateRolePermissions(["manage_inventory", "manage_inventory"]).ok, false);
  assert.ok(actionPermissions.length > 0);
});

test("custom access roles validate their base role, workspace access, and permissions", () => {
  assert.deepEqual(validateCustomAccessRoleInput({
    name: "Ventas",
    baseRole: "cashier",
    posAccess: true,
    backOfficeAccess: false,
    permissions: ["process_sales"]
  }), {
    ok: true,
    value: {
      name: "Ventas",
      baseRole: "cashier",
      posAccess: true,
      backOfficeAccess: false,
      permissions: ["process_sales"]
    }
  });
  assert.equal(validateCustomAccessRoleInput({
    name: "X",
    baseRole: "admin",
    posAccess: true,
    backOfficeAccess: true,
    permissions: []
  }).ok, false);
  assert.equal(validateCustomAccessRoleInput({
    name: "Sin acceso",
    baseRole: "cashier",
    posAccess: false,
    backOfficeAccess: false,
    permissions: []
  }).ok, false);
});

test("custom role workspace switches enforce access separately from selected actions", () => {
  assert.deepEqual(resolveCustomAccessRolePermissions({
    posAccess: true,
    backOfficeAccess: false,
    permissions: ["process_sales", "manage_inventory", "refund_sales"]
  }), ["process_sales", "refund_sales"]);
  assert.deepEqual(resolveCustomAccessRolePermissions({
    posAccess: false,
    backOfficeAccess: true,
    permissions: ["process_sales", "manage_inventory"]
  }), ["manage_inventory"]);
});

test("base role workspace access validates and filters permissions without changing saved grants", () => {
  const validation = validateWorkspaceAccess({ posAccess: false, backOfficeAccess: true });
  assert.deepEqual(validation, {
    ok: true,
    value: { posAccess: false, backOfficeAccess: true }
  });
  assert.equal(validateWorkspaceAccess({ posAccess: false, backOfficeAccess: false }).ok, false);
  assert.equal(validateWorkspaceAccess({ posAccess: true, backOfficeAccess: "yes" }).ok, false);
  assert.deepEqual(filterPermissionsByWorkspace(
    ["process_sales", "manage_inventory"],
    { posAccess: false, backOfficeAccess: true }
  ), ["manage_inventory"]);
});
