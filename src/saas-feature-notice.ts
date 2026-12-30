const posViews = new Set(["pos", "receipts", "shifts"]);
const backOfficeViews = new Set([
  "items",
  "inventory-import",
  "purchasing",
  "stores",
  "customers",
  "employees",
  "reports",
  "integrations",
  "backoffice-ai",
  "backups",
  "settings",
  "forecasts",
  "print-downloads",
  "back-office"
]);

const entitlementViews: Record<string, ReadonlySet<string>> = {
  "catalog.management": new Set(["items", "inventory-import"]),
  "customers.management": new Set(["customers"]),
  "employees.management": new Set(["employees"]),
  purchases: new Set(["purchasing"]),
  suppliers: new Set(["purchasing"]),
  "inventory.advanced": new Set(["items", "inventory-import", "purchasing", "back-office"]),
  "inventory.basic": new Set(["items", "inventory-import", "purchasing", "back-office"]),
  "reports.essential": new Set(["reports"]),
  "reports.advanced": new Set(["reports"]),
  integrations: new Set(["integrations"]),
  "pos.access": posViews
};

export function saasFeatureNoticeAppliesToView(entitlement: string, view: string) {
  if (entitlement === "backoffice.access") return backOfficeViews.has(view);
  return entitlementViews[entitlement]?.has(view) === true;
}
