import express, { type NextFunction, type Request, type Response } from "express";
import Stripe from "stripe";
import { seedDemoCatalogForAccount } from "./demo-catalog";

type AuthRequest = Request & {
  user?: {
    id: number;
    name: string;
    username: string;
    role: "admin" | "manager" | "cashier";
    tenantAccountId?: number;
    tenantRole?: "admin" | "member";
    isSuperadmin?: boolean | number;
  };
};

type Database = {
  exec(sql: string): void;
  prepare(sql: string): any;
};

type AuditFunction = (
  userId: number | undefined,
  action: string,
  entityType: string,
  entityId: string,
  metadata?: unknown
) => void;

type StripePlan = {
  code: string;
  name: string;
  description: string;
  amount_mxn: number | null;
};

type StripePlanPrice = {
  id: string;
  active: boolean;
  amount: number | null;
  currency: string;
  interval: string | null;
  intervalCount: number | null;
  productId: string;
};

type StripePlanPriceProvider = {
  find(lookupKey: string): Promise<StripePlanPrice | null>;
  create(input: {
    lookupKey: string;
    amountMinor: number;
    plan: StripePlan;
    existingProductId?: string;
  }): Promise<{ id: string }>;
};

type ConfirmedStripeSubscription = {
  id: string;
  status: string;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: number | null;
  customerId: string | null;
};

type StripeCheckoutVerification = {
  mode: string | null;
  clientReferenceId: string | null;
  metadata: Record<string, string> | null;
  status: string | null;
  paymentStatus: string | null;
  subscription: (ConfirmedStripeSubscription & { metadata: Record<string, string> | null }) | null;
};

type StripeCheckoutSessionVerifier = (
  secret: string,
  sessionId: string
) => Promise<StripeCheckoutVerification>;

type StripeBillingPortalCreator = (
  secret: string,
  customerId: string,
  returnUrl: string
) => Promise<string>;

type StripeCheckoutSessionCreator = (
  stripe: Stripe,
  input: Stripe.Checkout.SessionCreateParams
) => Promise<{ id: string; url: string | null }>;

async function createStripeBillingPortalSession(secret: string, customerId: string, returnUrl: string) {
  const stripe = new Stripe(secret);
  const session = await stripe.billingPortal.sessions.create({ customer: customerId, return_url: returnUrl });
  return session.url;
}

async function createStripeCheckoutSession(
  stripe: Stripe,
  input: Stripe.Checkout.SessionCreateParams
) {
  const session = await stripe.checkout.sessions.create(input);
  return { id: session.id, url: session.url };
}

const ACTIVE_STATUSES = new Set(["active", "trialing"]);
const VALID_STATUSES = new Set(["trialing", "active", "past_due", "grace_period", "canceled", "expired", "incomplete", "suspended"]);

const DEFAULT_PLANS = [
  {
    code: "starter",
    name: "Starter",
    description: "POS integrado, Back Office, catalogo, inventario basico, clientes y reportes esenciales.",
    amount: 249,
    entitlements: [
      "pos", "pos.access", "backoffice", "backoffice.access",
      "catalog.management", "basic_inventory", "inventory.basic",
      "customers.management", "essential_reports", "reports.essential"
    ],
    limits: { stores: 1, branches: 1, terminals: 1, users: 2 }
  },
  {
    code: "professional",
    name: "Professional",
    description: "Compras, proveedores, inventario avanzado, empleados, roles y reportes avanzados.",
    amount: 499,
    entitlements: [
      "pos", "pos.access", "backoffice", "backoffice.access",
      "catalog.management", "basic_inventory", "inventory.basic",
      "customers.management", "essential_reports", "reports.essential",
      "purchases", "purchases.suppliers", "suppliers",
      "advanced_inventory", "inventory.advanced",
      "employees", "employees.management", "roles.permissions",
      "advanced_reports", "reports.advanced", "history.extended"
    ],
    limits: { stores: 1, branches: 1, terminals: 3, users: 10 }
  },
  {
    code: "business",
    name: "Business",
    description: "Hasta 3 sucursales, informacion centralizada e indicadores consolidados.",
    amount: 899,
    entitlements: [
      "pos", "pos.access", "backoffice", "backoffice.access",
      "catalog.management", "basic_inventory", "inventory.basic",
      "customers.management", "essential_reports", "reports.essential",
      "purchases", "purchases.suppliers", "suppliers",
      "advanced_inventory", "inventory.advanced",
      "employees", "employees.management", "roles.permissions",
      "advanced_reports", "reports.advanced", "history.extended",
      "consolidated_reports", "branches.limit", "terminals.limit", "users.limit",
      "integrations", "integrations.api", "priority_support"
    ],
    limits: { stores: 3, branches: 3, terminals: 10, users: 30 }
  },
  {
    code: "enterprise",
    name: "Enterprise",
    description: "Sucursales, usuarios y terminales configurables, API, integraciones, migracion, SLA y soporte especializado.",
    amount: null,
    entitlements: [
      "pos", "pos.access", "backoffice", "backoffice.access",
      "catalog.management", "basic_inventory", "inventory.basic",
      "customers.management", "essential_reports", "reports.essential",
      "purchases", "purchases.suppliers", "suppliers",
      "advanced_inventory", "inventory.advanced",
      "employees", "employees.management", "roles.permissions",
      "advanced_reports", "reports.advanced", "history.extended",
      "consolidated_reports", "branches.limit", "terminals.limit", "users.limit",
      "integrations", "integrations.api", "api", "priority_support", "migration", "sla"
    ],
    limits: { stores: null, branches: null, terminals: null, users: null }
  }
] as const;

function isoOrNull(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function booleanValue(value: unknown) {
  return value === true || value === 1 || value === "1" || value === "true";
}

export async function getOrCreateStripePlanPrice(plan: StripePlan, provider: StripePlanPriceProvider) {
  const lookupKey = `STRIPE_PRICE_${plan.code.toUpperCase()}_MONTHLY`;
  const amountMinor = plan.amount_mxn === null ? null : Math.round(plan.amount_mxn * 100);
  if (amountMinor === null || !Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error(`Plan ${plan.code} does not have a valid monthly amount.`);
  }

  const existing = await provider.find(lookupKey);
  if (
    existing &&
    existing.active &&
    existing.amount === amountMinor &&
    existing.currency === "mxn" &&
    existing.interval === "month" &&
    existing.intervalCount === 1
  ) {
    return existing.id;
  }

  const created = await provider.create({
    lookupKey,
    amountMinor,
    plan,
    existingProductId: existing?.productId
  });
  return created.id;
}

function stripePlanPriceProvider(stripe: Stripe): StripePlanPriceProvider {
  return {
    async find(lookupKey) {
      const prices = await stripe.prices.list({ lookup_keys: [lookupKey], limit: 1 });
      const price = prices.data[0];
      if (!price) return null;
      return {
        id: price.id,
        active: price.active,
        amount: price.unit_amount,
        currency: price.currency,
        interval: price.recurring?.interval || null,
        intervalCount: price.recurring?.interval_count || null,
        productId: typeof price.product === "string" ? price.product : price.product.id
      };
    },
    async create({ lookupKey, amountMinor, plan, existingProductId }) {
      const params: Stripe.PriceCreateParams = {
        currency: "mxn",
        unit_amount: amountMinor,
        recurring: { interval: "month", interval_count: 1 },
        lookup_key: lookupKey,
        ...(existingProductId
          ? { product: existingProductId, transfer_lookup_key: true }
          : {
              product_data: {
                name: plan.name,
                metadata: { saas_plan_code: plan.code }
              }
            })
      };
      const price = await stripe.prices.create(params, {
        idempotencyKey: `${lookupKey}_${amountMinor}`
      });
      return { id: price.id };
    }
  };
}

async function verifyStripeCheckoutSession(secret: string, sessionId: string): Promise<StripeCheckoutVerification> {
  const stripe = new Stripe(secret);
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const stripeSubscriptionId = typeof session.subscription === "string"
    ? session.subscription
    : session.subscription?.id;
  const stripeSubscription = session.mode === "subscription" && stripeSubscriptionId
    ? await stripe.subscriptions.retrieve(stripeSubscriptionId)
    : null;
  const customerId = stripeSubscription
    ? typeof stripeSubscription.customer === "string"
      ? stripeSubscription.customer
      : stripeSubscription.customer.id
    : null;
  return {
    mode: session.mode,
    clientReferenceId: session.client_reference_id,
    metadata: session.metadata,
    status: session.status,
    paymentStatus: session.payment_status,
    subscription: stripeSubscription
      ? {
          id: stripeSubscription.id,
          status: stripeSubscription.status,
          currentPeriodEnd: stripeSubscription.items.data[0]?.current_period_end || null,
          cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
          canceledAt: stripeSubscription.canceled_at,
          customerId,
          metadata: stripeSubscription.metadata
        }
      : null
  };
}

export function activateSaasSubscriptionFromStripe(
  db: Database,
  accountId: number,
  planCode: string,
  subscription: ConfirmedStripeSubscription
) {
  if (!ACTIVE_STATUSES.has(subscription.status)) return false;
  if (!db.prepare("SELECT id FROM saas_accounts WHERE id=?").get(accountId)) return false;
  if (!db.prepare("SELECT code FROM saas_plans WHERE code=? AND status='active'").get(planCode)) return false;

  const existing = db.prepare(`
    SELECT id,account_id,plan_code,status
    FROM saas_subscriptions WHERE external_subscription_id=?
  `).get(subscription.id) as
    | { id: number; account_id: number; plan_code: string; status: string }
    | undefined;
  if (existing && (existing.account_id !== accountId || existing.plan_code !== planCode)) return false;

  const now = new Date().toISOString();
  const periodEnd = subscription.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd * 1000).toISOString()
    : null;
  let subscriptionId: number;
  const activated = !existing || existing.status !== subscription.status;
  db.exec("BEGIN IMMEDIATE");
  try {
    if (existing) {
      subscriptionId = existing.id;
      db.prepare(`
        UPDATE saas_subscriptions
        SET status=?,current_period_end=?,cancel_at_period_end=?,canceled_at=?,external_customer_id=?,updated_at=?
        WHERE id=?
      `).run(
        subscription.status,
        periodEnd,
        subscription.cancelAtPeriodEnd ? 1 : 0,
        subscription.canceledAt ? new Date(subscription.canceledAt * 1000).toISOString() : null,
        subscription.customerId,
        now,
        existing.id
      );
    } else {
      const result = db.prepare(`
        INSERT INTO saas_subscriptions(
          account_id,plan_code,status,started_at,current_period_end,cancel_at_period_end,
          external_customer_id,external_subscription_id,created_at,updated_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?)
      `).run(
        accountId,
        planCode,
        subscription.status,
        now,
        periodEnd,
        subscription.cancelAtPeriodEnd ? 1 : 0,
        subscription.customerId,
        subscription.id,
        now,
        now
      );
      subscriptionId = Number(result.lastInsertRowid);
    }
    if (activated) {
      db.prepare(`
        INSERT INTO saas_subscription_events(account_id,subscription_id,event_type,payload_json,created_at)
        VALUES(?,?,?,?,?)
      `).run(
        accountId,
        subscriptionId,
        "subscription.checkout.confirmed",
        JSON.stringify({ planCode, stripeSubscriptionId: subscription.id }),
        now
      );
    }
    db.exec("COMMIT");
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch {}
    throw error;
  }
  return true;
}

export function initializeSaasSubscriptionSchema(db: Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS saas_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL UNIQUE,
      name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(owner_user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS saas_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      amount_mxn REAL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS saas_plan_entitlements (
      plan_code TEXT NOT NULL,
      feature_key TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
      limits_json TEXT,
      PRIMARY KEY(plan_code,feature_key),
      FOREIGN KEY(plan_code) REFERENCES saas_plans(code) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS saas_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL,
      plan_code TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      current_period_end TEXT,
      cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK(cancel_at_period_end IN (0,1)),
      is_trial INTEGER NOT NULL DEFAULT 0 CHECK(is_trial IN (0,1)),
      canceled_at TEXT,
      external_customer_id TEXT,
      external_subscription_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(account_id) REFERENCES saas_accounts(id),
      FOREIGN KEY(plan_code) REFERENCES saas_plans(code)
    );
    CREATE TABLE IF NOT EXISTS saas_subscription_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER,
      subscription_id INTEGER,
      event_id TEXT,
      event_type TEXT NOT NULL,
      payload_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY(account_id) REFERENCES saas_accounts(id),
      FOREIGN KEY(subscription_id) REFERENCES saas_subscriptions(id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_saas_subscription_events_event_id
      ON saas_subscription_events(event_id) WHERE event_id IS NOT NULL;
  `);
  const subscriptionColumns = db.prepare("PRAGMA table_info(saas_subscriptions)").all() as Array<{ name: string }>;
  if (!subscriptionColumns.some((column) => column.name === "is_trial")) {
    db.exec("ALTER TABLE saas_subscriptions ADD COLUMN is_trial INTEGER NOT NULL DEFAULT 0 CHECK(is_trial IN (0,1))");
  }
  db.prepare("UPDATE saas_subscriptions SET is_trial=1 WHERE status='trialing' AND is_trial=0").run();

  const now = new Date().toISOString();
  const upsertPlan = db.prepare(`
    INSERT INTO saas_plans(code,name,description,amount_mxn,status,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(code) DO UPDATE SET
      name=excluded.name,
      description=excluded.description,
      amount_mxn=excluded.amount_mxn,
      updated_at=excluded.updated_at
  `);
  const upsertEntitlement = db.prepare(`
    INSERT INTO saas_plan_entitlements(plan_code,feature_key,enabled,limits_json)
    VALUES(?,?,1,?)
    ON CONFLICT(plan_code,feature_key) DO UPDATE SET enabled=1,limits_json=excluded.limits_json
  `);
  for (const plan of DEFAULT_PLANS) {
    upsertPlan.run(plan.code, plan.name, plan.description, plan.amount, "active", now, now);
    for (const feature of plan.entitlements) upsertEntitlement.run(plan.code, feature, JSON.stringify(plan.limits));
  }
}

export function initializeSaasTenantSchema(db: Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS saas_account_users (
      account_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK(role IN ('admin','member')),
      created_at TEXT NOT NULL,
      PRIMARY KEY(account_id,user_id),
      FOREIGN KEY(account_id) REFERENCES saas_accounts(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS saas_account_stores (
      account_id INTEGER NOT NULL,
      store_id INTEGER NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      PRIMARY KEY(account_id,store_id),
      FOREIGN KEY(account_id) REFERENCES saas_accounts(id) ON DELETE CASCADE,
      FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_saas_account_users_user ON saas_account_users(user_id,account_id);
  `);

  const now = new Date().toISOString();
  const accounts = db.prepare("SELECT id,owner_user_id FROM saas_accounts ORDER BY id")
    .all() as Array<{ id: number; owner_user_id: number }>;
  for (const account of accounts) {
    linkSaasAccountOwner(db, account.id, account.owner_user_id, now);
  }

}

export function initializeTenantDataSchema(db: Database) {
  const scopedTables = [
    "categories",
    "products",
    "customers",
    "suppliers",
    "taxes",
    "discounts",
    "modifier_groups",
    "recipes",
    "custom_payment_methods"
  ];
  for (const table of scopedTables) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (columns.length === 0) continue;
    if (!columns.some((column) => column.name === "account_id")) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN account_id INTEGER REFERENCES saas_accounts(id)`);
    }
    db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_account_id ON ${table}(account_id)`);
  }
  const storeColumns = db.prepare("PRAGMA table_info(stores)").all() as Array<{ name: string }>;
  if (storeColumns.length > 0 && !storeColumns.some((column) => column.name === "account_id")) {
    db.exec("ALTER TABLE stores ADD COLUMN account_id INTEGER REFERENCES saas_accounts(id)");
  }
  const tenantStoreLinks = db.prepare(`
    SELECT 1 FROM sqlite_master WHERE type='table' AND name='saas_account_stores'
  `).get();
  if (tenantStoreLinks) {
    const sharedStores = db.prepare(`
      SELECT store_id FROM saas_account_stores
      GROUP BY store_id HAVING COUNT(DISTINCT account_id)>1 LIMIT 1
    `).get() as { store_id: number } | undefined;
    if (sharedStores) {
      throw new Error(`La sucursal ${sharedStores.store_id} está vinculada a varias organizaciones y requiere revisión.`);
    }
    const mismatchedStore = db.prepare(`
      SELECT stores.id FROM stores
      JOIN saas_account_stores ON saas_account_stores.store_id=stores.id
      WHERE stores.account_id IS NOT NULL AND stores.account_id<>saas_account_stores.account_id
      LIMIT 1
    `).get() as { id: number } | undefined;
    if (mismatchedStore) {
      throw new Error(`La organización asignada a la sucursal ${mismatchedStore.id} no coincide con su cuenta.`);
    }
    db.exec(`
      UPDATE stores
      SET account_id=(
        SELECT account_id FROM saas_account_stores WHERE store_id=stores.id LIMIT 1
      )
      WHERE account_id IS NULL AND EXISTS(
        SELECT 1 FROM saas_account_stores WHERE store_id=stores.id
      )
    `);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS saas_account_settings (
      account_id INTEGER NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(account_id,key),
      FOREIGN KEY(account_id) REFERENCES saas_accounts(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS saas_account_loyalty_config (
      account_id INTEGER PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      earn_amount REAL NOT NULL DEFAULT 10,
      earn_points INTEGER NOT NULL DEFAULT 1,
      redeem_points INTEGER NOT NULL DEFAULT 100,
      redeem_amount REAL NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(account_id) REFERENCES saas_accounts(id) ON DELETE CASCADE
    );
  `);
  migrateTenantScopedUniqueConstraints(db);
  migrateTenantScopedIdentifierConstraints(db);
}

export function migrateTenantScopedIdentifierConstraints(db: Database) {
  const migrationName = "tenant_scoped_identifier_uniqueness_v1";
  db.exec(`
    CREATE TABLE IF NOT EXISTS saas_schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);
  db.exec("DROP INDEX IF EXISTS idx_products_sku_unique");
  if (db.prepare("SELECT name FROM saas_schema_migrations WHERE name=?").get(migrationName)) return;

  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(`
      DROP INDEX IF EXISTS idx_products_sku_unique;
      CREATE UNIQUE INDEX idx_products_legacy_sku_unique
        ON products(LOWER(sku)) WHERE trim(sku)<>'' AND account_id IS NULL;
      CREATE UNIQUE INDEX idx_products_account_sku_unique
        ON products(account_id,LOWER(sku)) WHERE trim(sku)<>'' AND account_id IS NOT NULL;

      DROP INDEX IF EXISTS idx_customers_active_code;
      CREATE UNIQUE INDEX idx_customers_legacy_active_code_unique
        ON customers(customer_code COLLATE NOCASE)
        WHERE active=1 AND customer_code<>'' AND account_id IS NULL;
      CREATE UNIQUE INDEX idx_customers_account_active_code_unique
        ON customers(account_id,customer_code COLLATE NOCASE)
        WHERE active=1 AND customer_code<>'' AND account_id IS NOT NULL;

      DROP INDEX IF EXISTS custom_payment_methods_name_idx;
      CREATE UNIQUE INDEX idx_custom_payment_methods_legacy_name_unique
        ON custom_payment_methods(LOWER(name)) WHERE account_id IS NULL;
      CREATE UNIQUE INDEX idx_custom_payment_methods_account_name_unique
        ON custom_payment_methods(account_id,LOWER(name)) WHERE account_id IS NOT NULL;

      CREATE UNIQUE INDEX idx_stores_legacy_active_name_unique
        ON stores(name COLLATE NOCASE) WHERE active=1 AND account_id IS NULL;
      CREATE UNIQUE INDEX idx_stores_account_active_name_unique
        ON stores(account_id,name COLLATE NOCASE) WHERE active=1 AND account_id IS NOT NULL;
    `);
    db.prepare("INSERT INTO saas_schema_migrations(name,applied_at) VALUES(?,?)")
      .run(migrationName, new Date().toISOString());
    db.exec("COMMIT");
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch {}
    throw error;
  }
}

export function migrateTenantScopedUniqueConstraints(db: Database) {
  const migrationName = "tenant_scoped_name_uniqueness_v1";
  db.exec(`
    CREATE TABLE IF NOT EXISTS saas_schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);
  if (db.prepare("SELECT name FROM saas_schema_migrations WHERE name=?").get(migrationName)) return;

  const definitions = [
    {
      table: "categories",
      columns: ["id", "name", "color", "active", "account_id"],
      create: `id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#9e9e9e',
        active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
        account_id INTEGER REFERENCES saas_accounts(id)`,
      indexes: [
        "CREATE UNIQUE INDEX idx_categories_legacy_name_unique ON categories(name) WHERE account_id IS NULL",
        "CREATE UNIQUE INDEX idx_categories_account_name_unique ON categories(account_id,name COLLATE NOCASE) WHERE account_id IS NOT NULL"
      ]
    },
    {
      table: "discounts",
      columns: [
        "id", "name", "discount_type", "value", "restricted", "active", "created_by",
        "created_at", "updated_at", "account_id"
      ],
      create: `id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL COLLATE NOCASE,
        discount_type TEXT NOT NULL CHECK(discount_type IN ('percentage','amount')),
        value REAL CHECK(value IS NULL OR value >= 0),
        restricted INTEGER NOT NULL DEFAULT 0 CHECK(restricted IN (0,1)),
        active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
        created_by INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        account_id INTEGER REFERENCES saas_accounts(id),
        FOREIGN KEY(created_by) REFERENCES users(id)`,
      indexes: [
        "CREATE UNIQUE INDEX idx_discounts_legacy_name_unique ON discounts(name COLLATE NOCASE) WHERE account_id IS NULL",
        "CREATE UNIQUE INDEX idx_discounts_account_name_unique ON discounts(account_id,name COLLATE NOCASE) WHERE account_id IS NOT NULL"
      ]
    },
    {
      table: "modifier_groups",
      columns: [
        "id", "name", "required", "min_selections", "max_selections",
        "available_in_all_stores", "active", "created_at", "account_id"
      ],
      create: `id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        required INTEGER NOT NULL DEFAULT 0,
        min_selections INTEGER NOT NULL DEFAULT 0,
        max_selections INTEGER NOT NULL DEFAULT 1,
        available_in_all_stores INTEGER NOT NULL DEFAULT 1 CHECK(available_in_all_stores IN (0,1)),
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        account_id INTEGER REFERENCES saas_accounts(id)`,
      indexes: [
        "CREATE UNIQUE INDEX idx_modifier_groups_legacy_name_unique ON modifier_groups(name) WHERE account_id IS NULL",
        "CREATE UNIQUE INDEX idx_modifier_groups_account_name_unique ON modifier_groups(account_id,name COLLATE NOCASE) WHERE account_id IS NOT NULL"
      ]
    },
    {
      table: "suppliers",
      columns: [
        "id", "name", "contact", "phone", "email", "website", "address", "address_line_1",
        "address_line_2", "city", "region", "postal_code", "country", "notes", "active",
        "created_at", "account_id"
      ],
      create: `id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        contact TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        website TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        address_line_1 TEXT NOT NULL DEFAULT '',
        address_line_2 TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        region TEXT NOT NULL DEFAULT '',
        postal_code TEXT NOT NULL DEFAULT '',
        country TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        account_id INTEGER REFERENCES saas_accounts(id)`,
      indexes: [
        "CREATE UNIQUE INDEX idx_suppliers_legacy_name_unique ON suppliers(name) WHERE account_id IS NULL",
        "CREATE UNIQUE INDEX idx_suppliers_account_name_unique ON suppliers(account_id,name COLLATE NOCASE) WHERE account_id IS NOT NULL"
      ]
    }
  ];

  db.exec("PRAGMA foreign_keys=OFF");
  try {
    db.exec("BEGIN IMMEDIATE");
    for (const definition of definitions) {
      const currentColumns = db.prepare(`PRAGMA table_info(${definition.table})`).all() as Array<{ name: string }>;
      if (currentColumns.length === 0) continue;
      const currentNames = currentColumns.map((column) => column.name);
      const unsupportedColumns = currentNames.filter((name) => !definition.columns.includes(name));
      if (unsupportedColumns.length > 0) {
        throw new Error(
          `No se puede migrar ${definition.table}: hay columnas no contempladas (${unsupportedColumns.join(", ")}).`
        );
      }
      const targetColumns = definition.columns.filter((name) => currentNames.includes(name));
      if (!targetColumns.includes("account_id") || !targetColumns.includes("name")) {
        throw new Error(`No se puede migrar ${definition.table}: faltan columnas requeridas.`);
      }
      const temporaryTable = `_${definition.table}_tenant_migration`;
      db.exec(`DROP TABLE IF EXISTS ${temporaryTable}`);
      db.exec(`CREATE TABLE ${temporaryTable} (${definition.create})`);
      const quotedColumns = targetColumns.map((name) => `"${name}"`).join(",");
      db.exec(`
        INSERT INTO ${temporaryTable} (${quotedColumns})
        SELECT ${quotedColumns} FROM ${definition.table}
      `);
      db.exec(`DROP TABLE ${definition.table}`);
      db.exec(`ALTER TABLE ${temporaryTable} RENAME TO ${definition.table}`);
      db.exec(`CREATE INDEX idx_${definition.table}_account_id ON ${definition.table}(account_id)`);
      for (const indexSql of definition.indexes) db.exec(indexSql);
    }
    const violations = db.prepare("PRAGMA foreign_key_check").all() as unknown[];
    if (violations.length > 0) {
      throw new Error("La migración de unicidad por organización detectó relaciones foráneas inválidas.");
    }
    db.prepare("INSERT INTO saas_schema_migrations(name,applied_at) VALUES(?,?)")
      .run(migrationName, new Date().toISOString());
    db.exec("COMMIT");
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch {}
    throw error;
  } finally {
    db.exec("PRAGMA foreign_keys=ON");
  }
}

export function tenantDataScope(
  user: { tenantAccountId?: number; isSuperadmin?: boolean | number },
  tableAlias: string
) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(tableAlias)) {
    throw new Error("Invalid SQL table alias for tenant data scope.");
  }
  if (user.isSuperadmin === true || user.isSuperadmin === 1) {
    return { sql: "1=1", params: [] as number[] };
  }
  if (user.tenantAccountId !== undefined) {
    return { sql: `${tableAlias}.account_id=?`, params: [user.tenantAccountId] };
  }
  return { sql: `${tableAlias}.account_id IS NULL`, params: [] as number[] };
}

export function linkSaasAccountOwner(db: Database, accountId: number, ownerUserId: number, createdAt = new Date().toISOString()) {
  db.prepare(`
    INSERT OR IGNORE INTO saas_account_users(account_id,user_id,role,created_at)
    VALUES(?,?,'admin',?)
  `).run(accountId, ownerUserId, createdAt);
  db.prepare(`
    INSERT OR IGNORE INTO saas_account_stores(account_id,store_id,created_at)
    SELECT ?,us.store_id,? FROM user_stores us
    JOIN stores s ON s.id=us.store_id
    WHERE us.user_id=?
  `).run(accountId, createdAt, ownerUserId);
  db.prepare(`
    INSERT OR IGNORE INTO saas_account_users(account_id,user_id,role,created_at)
    SELECT DISTINCT ast.account_id,us.user_id,'member',?
    FROM saas_account_stores ast
    JOIN user_stores us ON us.store_id=ast.store_id
    WHERE ast.account_id=?
  `).run(createdAt, accountId);
}

export function getSaasTenantMembership(db: Database, userId: number) {
  return db.prepare(`
    SELECT a.id AS accountId,a.name AS accountName,a.status AS accountStatus,
           au.role AS role
    FROM saas_account_users au
    JOIN saas_accounts a ON a.id=au.account_id
    WHERE au.user_id=?
    ORDER BY CASE au.role WHEN 'admin' THEN 0 ELSE 1 END,a.id
    LIMIT 1
  `).get(userId) as {
    accountId: number;
    accountName: string;
    accountStatus: string;
    role: "admin" | "member";
  } | undefined;
}

export function getSaasTenantStores(db: Database, userId: number, accountId: number, role: "admin" | "member") {
  if (role === "admin") {
    return db.prepare(`
      SELECT s.id,s.name,s.address
      FROM stores s
      JOIN saas_account_stores ast ON ast.store_id=s.id
      WHERE ast.account_id=? AND s.active=1
      ORDER BY s.name
    `).all(accountId) as Array<{ id: number; name: string; address: string }>;
  }
  return db.prepare(`
    SELECT s.id,s.name,s.address
    FROM stores s
    JOIN saas_account_stores ast ON ast.store_id=s.id
    JOIN user_stores us ON us.store_id=s.id
    WHERE ast.account_id=? AND us.user_id=? AND s.active=1
    ORDER BY s.name
  `).all(accountId,userId) as Array<{ id: number; name: string; address: string }>;
}

export function getSaasAccount(db: Database, userId: number, accountName?: string) {
  const membership = getSaasTenantMembership(db, userId);
  if (membership) {
    const memberAccount = db.prepare(`
      SELECT id,owner_user_id,name,status,created_at,updated_at
      FROM saas_accounts WHERE id=?
    `).get(membership.accountId) as
      | { id: number; owner_user_id: number; name: string; status: string }
      | undefined;
    if (!memberAccount) throw new Error("La membresía SaaS apunta a una cuenta inexistente.");
    return memberAccount;
  }
  let account = db.prepare("SELECT id,owner_user_id,name,status,created_at,updated_at FROM saas_accounts WHERE owner_user_id=?")
    .get(userId) as { id: number; owner_user_id: number; name: string; status: string } | undefined;
  if (!account) {
    const now = new Date().toISOString();
    const owner = db.prepare("SELECT name FROM users WHERE id=?").get(userId) as { name: string } | undefined;
    const name = accountName?.trim() || owner?.name || "Empresa";
    const result = db.prepare(`
      INSERT INTO saas_accounts(owner_user_id,name,status,created_at,updated_at)
      VALUES(?,?,?,?,?)
    `).run(userId, name, "active", now, now);
    account = db.prepare("SELECT id,owner_user_id,name,status,created_at,updated_at FROM saas_accounts WHERE id=?")
      .get(Number(result.lastInsertRowid)) as { id: number; owner_user_id: number; name: string; status: string };
  }
  return account;
}

type SaasSubscriptionProjection = {
  account_id: number;
  status: string;
  plan: { id: string; name: string } | null;
  billing_portal_available: boolean;
  can_checkout: boolean;
  contracted_plans: Array<{
    id: string;
    name: string;
    status: string;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
  }>;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  access_allowed: boolean;
  is_expired: boolean;
  entitlements: Record<string, boolean>;
  limits: Record<string, unknown>;
};

export function projectSaasSubscription(db: Database, accountId: number): SaasSubscriptionProjection {
  const subscriptions = db.prepare(`
    SELECT s.*, p.name AS plan_name
    FROM saas_subscriptions s
    JOIN saas_plans p ON p.code=s.plan_code
    WHERE s.account_id=? AND p.status='active'
    ORDER BY s.created_at DESC, s.id DESC
  `).all(accountId) as Array<{
    id: number;
    account_id: number;
    plan_code: string;
    plan_name: string;
    status: string;
    started_at: string;
    current_period_end: string | null;
    cancel_at_period_end: number;
    is_trial: number;
    external_customer_id: string | null;
    external_subscription_id: string | null;
  }>;

  const active = subscriptions.find((subscription) => {
    const periodEnd = isoOrNull(subscription.current_period_end);
    return ACTIVE_STATUSES.has(subscription.status) && (!periodEnd || new Date(periodEnd).getTime() > Date.now());
  });
  if (!active) {
    return {
      account_id: accountId,
      status: subscriptions[0]?.status || "expired",
      plan: null,
      billing_portal_available: false,
      can_checkout: !db.prepare(`
        SELECT id FROM saas_subscriptions
        WHERE account_id=? AND external_subscription_id IS NOT NULL
          AND status NOT IN ('canceled','expired')
      `).get(accountId),
      contracted_plans: [],
      current_period_end: null,
      cancel_at_period_end: false,
      access_allowed: false,
      is_expired: true,
      entitlements: {},
      limits: {}
    };
  }

  const entitlements: Record<string, boolean> = {};
  const limits: Record<string, unknown> = {};
  for (const row of db.prepare(`
    SELECT feature_key,enabled,limits_json
    FROM saas_plan_entitlements
    WHERE plan_code=? AND enabled=1
  `).all(active.plan_code) as Array<{ feature_key: string; enabled: number; limits_json: string | null }>) {
    entitlements[row.feature_key] = true;
    if (row.limits_json) {
      try { Object.assign(limits, JSON.parse(row.limits_json)); } catch {}
    }
  }
  return {
    account_id: accountId,
    status: active.status,
    plan: { id: active.plan_code, name: active.plan_name },
    billing_portal_available: Boolean(active.external_customer_id),
    can_checkout: !active.external_subscription_id &&
      !active.external_customer_id &&
      !db.prepare(`
        SELECT id FROM saas_subscriptions
        WHERE account_id=? AND external_subscription_id IS NOT NULL
          AND status NOT IN ('canceled','expired')
      `).get(accountId),
    contracted_plans: [{
      id: active.plan_code,
      name: active.plan_name,
      status: active.status,
      current_period_end: isoOrNull(active.current_period_end),
      cancel_at_period_end: booleanValue(active.cancel_at_period_end)
    }],
    current_period_end: isoOrNull(active.current_period_end),
    cancel_at_period_end: booleanValue(active.cancel_at_period_end),
    access_allowed: true,
    is_expired: false,
    entitlements,
    limits
  };
}

function normalizeStatus(value: unknown) {
  const status = String(value || "").trim();
  return VALID_STATUSES.has(status) ? status : null;
}

export function registerSaasSubscriptionRoutes(
  app: express.Application,
  db: Database,
  requireUser: any,
  requireAdmin: any,
  requireSuperadmin: any,
  audit: AuditFunction,
  checkoutSessionVerifier: StripeCheckoutSessionVerifier = verifyStripeCheckoutSession,
  billingPortalCreator: StripeBillingPortalCreator = createStripeBillingPortalSession,
  checkoutSessionCreator: StripeCheckoutSessionCreator = createStripeCheckoutSession
) {
  initializeSaasSubscriptionSchema(db);
  const router = express.Router();
  router.use(express.json({ limit: "32kb" }));
  const requireAccountBillingAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
    const user = req.user;
    if (user?.isSuperadmin === true || user?.isSuperadmin === 1 ||
      user?.tenantRole === "admin") {
      next();
      return;
    }
    res.status(403).json({ error: { code: "BILLING_ADMIN_REQUIRED", message: "Solo el administrador de la organización puede iniciar o modificar una suscripción." } });
  };
  const accountForRequest = (req: AuthRequest, res: Response) => {
    const membership = req.user ? getSaasTenantMembership(db, req.user.id) : undefined;
    if (!membership || membership.accountId !== req.user?.tenantAccountId) {
      res.status(403).json({ error: { code: "SAAS_ACCOUNT_REQUIRED", message: "Esta cuenta de acceso no está vinculada a una organización SaaS." } });
      return null;
    }
    const account = db.prepare(`
      SELECT id,owner_user_id,name,status,created_at,updated_at
      FROM saas_accounts WHERE id=?
    `).get(membership.accountId) as { id: number; owner_user_id: number; name: string; status: string } | undefined;
    if (!account) {
      res.status(404).json({ error: { code: "SAAS_ACCOUNT_NOT_FOUND", message: "La organización vinculada no existe." } });
      return null;
    }
    return account;
  };
  const hasUnresolvedStripeSubscription = (accountId: number) => Boolean(db.prepare(`
    SELECT id FROM saas_subscriptions
    WHERE account_id=? AND external_subscription_id IS NOT NULL
      AND status NOT IN ('canceled','expired')
  `).get(accountId));

  router.get("/plans", (_req, res) => {
    const plans = db.prepare(`
      SELECT code,name,description,amount_mxn AS amount,status
      FROM saas_plans WHERE status='active' ORDER BY
        CASE code WHEN 'starter' THEN 1 WHEN 'professional' THEN 2 WHEN 'business' THEN 3 ELSE 4 END
    `).all() as Array<{ code: string; name: string; description: string; amount: number | null; status: string }>;
    res.json({ data: plans.map((plan) => {
      const entitlements = db.prepare(`
        SELECT feature_key,limits_json
        FROM saas_plan_entitlements
        WHERE plan_code=? AND enabled=1
        ORDER BY feature_key
      `).all(plan.code) as Array<{ feature_key: string; limits_json: string|null }>;
      let limits: Record<string, unknown> = {};
      for (const entitlement of entitlements) {
        if (entitlement.limits_json) {
          try { Object.assign(limits, JSON.parse(entitlement.limits_json)); } catch {}
        }
      }
      return {
        id: plan.code,
        codigo: plan.code,
        nombre: plan.name,
        descripcion: plan.description,
        precio: plan.amount === null ? null : Number(plan.amount),
        moneda: "MXN",
        intervalo: "month",
        estado: plan.status,
        limits,
        entitlements: entitlements.map(entitlement => entitlement.feature_key)
      };
    }) });
  });

  router.get("/subscription", requireUser as any, (req: AuthRequest, res) => {
    const account = accountForRequest(req, res);
    if (!account) return;
    res.set("Cache-Control", "private, no-store");
    res.json({ data: projectSaasSubscription(db, account.id) });
  });

  router.post(["/subscription/trial", "/account/subscription/trial"], requireUser as any, requireAccountBillingAdmin, (req: AuthRequest, res) => {
    const account = accountForRequest(req, res);
    if (!account) return;
    const planCode = String(req.body?.plan_id || "starter").trim();
    const plan = db.prepare("SELECT code FROM saas_plans WHERE code=? AND status='active'").get(planCode);
    if (!plan) return res.status(422).json({ error: { code: "INVALID_SUBSCRIPTION_PLAN", message: "El plan no esta disponible." } });
    db.exec("BEGIN IMMEDIATE");
    let result: { lastInsertRowid: number | bigint };
    try {
      const existing = db.prepare(`
        SELECT id FROM saas_subscriptions WHERE account_id=? AND is_trial=1
      `).get(account.id);
      if (existing) {
        db.exec("ROLLBACK");
        return res.status(409).json({ error: { code: "TRIAL_ALREADY_USED", message: "La cuenta ya utilizó su periodo de prueba." } });
      }
      if (projectSaasSubscription(db, account.id).access_allowed) {
        db.exec("ROLLBACK");
        return res.status(409).json({ error: { code: "SUBSCRIPTION_ALREADY_EXISTS", message: "La cuenta ya tiene una suscripción activa." } });
      }
      if (hasUnresolvedStripeSubscription(account.id)) {
        db.exec("ROLLBACK");
        return res.status(409).json({ error: { code: "BILLING_ACTION_REQUIRED", message: "La cuenta tiene un pago de Stripe pendiente o requiere atención de facturación. Contacta soporte antes de iniciar otro plan." } });
      }
      const trialStore = db.prepare(`
        SELECT stores.id FROM stores
        JOIN saas_account_stores ON saas_account_stores.store_id=stores.id
        WHERE saas_account_stores.account_id=? AND stores.active=1
        ORDER BY stores.id LIMIT 1
      `).get(account.id) as { id: number } | undefined;
      if (!trialStore) {
        db.exec("ROLLBACK");
        return res.status(409).json({ error: { code: "TRIAL_STORE_REQUIRED", message: "La cuenta necesita una sucursal activa para iniciar la prueba." } });
      }
      const now = new Date();
      const periodEnd = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();
      result = db.prepare(`
        INSERT INTO saas_subscriptions(account_id,plan_code,status,started_at,current_period_end,cancel_at_period_end,is_trial,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?)
      `).run(account.id, planCode, "trialing", now.toISOString(), periodEnd, 0, 1, now.toISOString(), now.toISOString());
      seedDemoCatalogForAccount(db, account.id, trialStore.id, now.toISOString());
      db.exec("COMMIT");
    } catch (error) {
      try { db.exec("ROLLBACK"); } catch {}
      throw error;
    }
    audit(req.user!.id, "saas.subscription.trial.started", "saas_subscription", String(result.lastInsertRowid), { accountId: account.id, planCode });
    res.status(201).json({ data: projectSaasSubscription(db, account.id) });
  });
  router.post("/subscription/portal", requireUser as any, requireAccountBillingAdmin, async (req: AuthRequest, res) => {
    const secret = process.env.STRIPE_SECRET_KEY?.trim();
    if (!secret) return res.status(503).json({ error: { code: "STRIPE_UNAVAILABLE", message: "Stripe no está configurado." } });
    const configuredFrontendUrl = process.env.FRONTEND_URL?.trim();
    let returnUrl: URL;
    try {
      if (!configuredFrontendUrl) throw new Error("FRONTEND_URL is missing.");
      returnUrl = new URL(configuredFrontendUrl);
      const localDevelopmentOrigin = returnUrl.protocol === "http:" &&
        ["127.0.0.1", "localhost", "::1"].includes(returnUrl.hostname) &&
        process.env.NODE_ENV !== "production";
      if (returnUrl.protocol !== "https:" && !localDevelopmentOrigin) {
        throw new Error("FRONTEND_URL must use HTTPS outside local development.");
      }
    } catch (error) {
      console.error("Stripe Billing Portal requires a valid FRONTEND_URL.", error);
      return res.status(503).json({ error: { code: "FRONTEND_URL_NOT_CONFIGURED", message: "La URL segura de la aplicación no está configurada." } });
    }

    const account = accountForRequest(req, res);
    if (!account) return;
    const subscription = db.prepare(`
      SELECT external_customer_id AS customerId
      FROM saas_subscriptions
      WHERE account_id=? AND external_customer_id IS NOT NULL
        AND status NOT IN ('canceled','expired')
      ORDER BY updated_at DESC,id DESC
      LIMIT 1
    `).get(account.id) as { customerId: string } | undefined;
    if (!subscription?.customerId) {
      return res.status(409).json({
        error: {
          code: "STRIPE_BILLING_PORTAL_UNAVAILABLE",
          message: "No hay una cuenta de facturación de Stripe asociada a esta organización. Contacta al administrador de la plataforma."
        }
      });
    }

    try {
      const portalUrl = await billingPortalCreator(secret, subscription.customerId, returnUrl.toString());
      audit(req.user!.id, "saas.subscription.billing_portal.opened", "saas_account", String(account.id));
      return res.json({ data: { portal_url: portalUrl } });
    } catch (error) {
      console.error("Stripe Billing Portal session creation failed.", error);
      return res.status(502).json({
        error: {
          code: "STRIPE_BILLING_PORTAL_FAILED",
          message: "No se pudo abrir la gestión de suscripción. Verifica que Billing Portal esté habilitado en Stripe."
        }
      });
    }
  });
  router.get("/account/subscription", requireUser as any, (req: AuthRequest, res) => {
    const account = accountForRequest(req, res);
    if (!account) return;
    res.set("Cache-Control", "private, no-store");
    res.json({ data: projectSaasSubscription(db, account.id) });
  });
  router.get(["/plans", "/account/plans"], (_req, res) => {
    const plans = db.prepare(`
      SELECT code,name,description,amount_mxn AS amount,status
      FROM saas_plans WHERE status='active' ORDER BY
        CASE code WHEN 'starter' THEN 1 WHEN 'professional' THEN 2 WHEN 'business' THEN 3 ELSE 4 END
    `).all() as Array<{ code: string; name: string; description: string; amount: number | null; status: string }>;
    res.json({ data: plans.map((plan) => {
      const entitlements = db.prepare(`
        SELECT feature_key,limits_json
        FROM saas_plan_entitlements
        WHERE plan_code=? AND enabled=1
        ORDER BY feature_key
      `).all(plan.code) as Array<{ feature_key: string; limits_json: string|null }>;
      let limits: Record<string, unknown> = {};
      for (const entitlement of entitlements) {
        if (entitlement.limits_json) {
          try { Object.assign(limits, JSON.parse(entitlement.limits_json)); } catch {}
        }
      }
      return {
        id: plan.code,
        codigo: plan.code,
        nombre: plan.name,
        descripcion: plan.description,
        precio: plan.amount === null ? null : Number(plan.amount),
        moneda: "MXN",
        intervalo: "month",
        estado: plan.status,
        limits,
        entitlements: entitlements.map(entitlement => entitlement.feature_key)
      };
    }) });
  });

  router.post("/subscription/checkout", requireUser as any, requireAccountBillingAdmin, async (req: AuthRequest, res) => {
    const secret = process.env.STRIPE_SECRET_KEY?.trim();
    const planCode = String(req.body?.plan_id || "").trim();
    if (!secret) return res.status(503).json({ error: { code: "STRIPE_UNAVAILABLE", message: "Stripe no esta configurado." } });
    const configuredFrontendUrl = process.env.FRONTEND_URL?.trim();
    let frontendUrl: URL;
    try {
      if (!configuredFrontendUrl) throw new Error("FRONTEND_URL is missing.");
      frontendUrl = new URL(configuredFrontendUrl);
      const localDevelopmentOrigin = frontendUrl.protocol === "http:" &&
        ["127.0.0.1", "localhost", "::1"].includes(frontendUrl.hostname) &&
        process.env.NODE_ENV !== "production";
      if (frontendUrl.protocol !== "https:" && !localDevelopmentOrigin) {
        throw new Error("FRONTEND_URL must use HTTPS outside local development.");
      }
    } catch (error) {
      console.error("Stripe Checkout requires a valid FRONTEND_URL.", error);
      return res.status(503).json({ error: { code: "FRONTEND_URL_NOT_CONFIGURED", message: "La URL segura de la aplicación no está configurada." } });
    }
    const plan = db.prepare("SELECT code,name,description,amount_mxn FROM saas_plans WHERE code=? AND status='active'").get(planCode) as
      | StripePlan
      | undefined;
    if (!plan) return res.status(422).json({ error: { code: "INVALID_SUBSCRIPTION_PLAN", message: "El plan no esta disponible." } });
    const priceEnvironmentVariable = `STRIPE_PRICE_${planCode.toUpperCase()}_MONTHLY`;
    const configuredPriceId = process.env[priceEnvironmentVariable]?.trim();
    if (!configuredPriceId && plan.amount_mxn === null) {
      return res.status(422).json({
        error: {
          code: "PLAN_PRICE_REQUIRED",
          message: `Configura ${priceEnvironmentVariable} con el Price mensual recurrente de Stripe para este plan empresarial.`
        }
      });
    }
    const account = accountForRequest(req, res);
    if (!account) return;
    const accountSubscription = projectSaasSubscription(db, account.id);
    if (accountSubscription.access_allowed && !accountSubscription.can_checkout) {
      return res.status(409).json({ error: { code: "SUBSCRIPTION_ALREADY_ACTIVE", message: "La cuenta ya tiene una suscripción activa." } });
    }
    if (!accountSubscription.can_checkout || hasUnresolvedStripeSubscription(account.id)) {
      return res.status(409).json({ error: { code: "BILLING_ACTION_REQUIRED", message: "La cuenta tiene un pago de Stripe pendiente o requiere atención de facturación. Contacta soporte antes de iniciar otro plan." } });
    }
    try {
      const stripe = new Stripe(secret);
      const priceId = configuredPriceId || await getOrCreateStripePlanPrice(plan, stripePlanPriceProvider(stripe));
      const frontendOrigin = frontendUrl.toString().replace(/\/$/, "");
      const session = await checkoutSessionCreator(stripe, {
        mode: "subscription",
        line_items: [{ price: priceId, quantity: 1 }],
        client_reference_id: String(account.id),
        success_url: `${frontendOrigin}/?subscription=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${frontendOrigin}/?subscription=cancel`,
        metadata: { account_id: String(account.id), plan_code: plan.code },
        subscription_data: { metadata: { account_id: String(account.id), plan_code: plan.code } }
      });
      res.status(201).json({ data: { checkout_url: session.url, checkout_session_id: session.id, plan_id: plan.code } });
    } catch (error) {
      console.error("Stripe Checkout session creation failed.", error);
      res.status(502).json({ error: { code: "STRIPE_CHECKOUT_FAILED", message: "No se pudo iniciar el pago." } });
    }
  });

  router.post("/subscription/checkout/confirm", requireUser as any, requireAccountBillingAdmin, async (req: AuthRequest, res) => {
    const sessionId = String(req.body?.session_id || "").trim();
    if (!sessionId.startsWith("cs_")) {
      return res.status(422).json({ error: { code: "INVALID_CHECKOUT_SESSION", message: "La sesión de pago no es válida." } });
    }
    const account = accountForRequest(req, res);
    if (!account) return;
    const secret = process.env.STRIPE_SECRET_KEY?.trim();
    if (!secret) return res.status(503).json({ error: { code: "STRIPE_UNAVAILABLE", message: "Stripe no está configurado." } });

    try {
      const session = await checkoutSessionVerifier(secret, sessionId);
      if (
        session.mode !== "subscription" ||
        session.clientReferenceId !== String(account.id) ||
        session.metadata?.account_id !== String(account.id)
      ) {
        return res.status(403).json({ error: { code: "CHECKOUT_SESSION_ACCOUNT_MISMATCH", message: "La sesión de pago no pertenece a esta organización." } });
      }
      const planCode = String(session.metadata?.plan_code || "");
      if (!db.prepare("SELECT code FROM saas_plans WHERE code=? AND status='active'").get(planCode)) {
        return res.status(409).json({ error: { code: "CHECKOUT_PLAN_UNAVAILABLE", message: "El plan asociado al pago ya no está disponible." } });
      }
      if (session.status !== "complete" || !["paid", "no_payment_required"].includes(session.paymentStatus || "")) {
        return res.status(202).json({
          error: {
            code: "CHECKOUT_PAYMENT_PENDING",
            message: "Stripe todavía está confirmando el pago. Actualiza esta página en un momento para volver a verificarlo."
          }
        });
      }
      if (!session.subscription) {
        return res.status(202).json({
          error: {
            code: "CHECKOUT_SUBSCRIPTION_PENDING",
            message: "El pago está confirmado y Stripe está creando la suscripción. Vuelve a verificar en un momento."
          }
        });
      }
      if (
        session.subscription.metadata?.account_id !== String(account.id) ||
        session.subscription.metadata?.plan_code !== planCode
      ) {
        return res.status(403).json({ error: { code: "CHECKOUT_SUBSCRIPTION_ACCOUNT_MISMATCH", message: "La suscripción de Stripe no corresponde a esta organización." } });
      }
      if (!ACTIVE_STATUSES.has(session.subscription.status)) {
        return res.status(202).json({
          error: {
            code: "CHECKOUT_SUBSCRIPTION_PENDING",
            message: "Stripe todavía no reporta la suscripción como activa. Vuelve a verificar en un momento."
          }
        });
      }
      const activated = activateSaasSubscriptionFromStripe(db, account.id, planCode, {
        id: session.subscription.id,
        status: session.subscription.status,
        currentPeriodEnd: session.subscription.currentPeriodEnd,
        cancelAtPeriodEnd: session.subscription.cancelAtPeriodEnd,
        canceledAt: session.subscription.canceledAt,
        customerId: session.subscription.customerId
      });
      if (!activated) {
        return res.status(409).json({
          error: {
            code: "CHECKOUT_SUBSCRIPTION_CONFLICT",
            message: "La suscripción está vinculada a otra cuenta o plan. Contacta soporte para conciliar el pago."
          }
        });
      }
      audit(req.user!.id, "saas.subscription.checkout.confirmed", "saas_subscription", session.subscription.id, {
        accountId: account.id,
        planCode
      });
      res.json({ data: projectSaasSubscription(db, account.id) });
    } catch (error) {
      console.error("Stripe Checkout return confirmation failed.", error);
      res.status(502).json({ error: { code: "CHECKOUT_CONFIRMATION_FAILED", message: "No se pudo confirmar la activación con Stripe. Vuelve a intentarlo." } });
    }
  });

  router.get("/admin/subscriptions", requireUser as any, requireAdmin as any, (_req, res) => {
    const rows = db.prepare(`
      SELECT s.*,a.name AS account_name,u.name AS owner_name,u.username AS owner_username,p.name AS plan_name
      FROM saas_subscriptions s
      JOIN saas_accounts a ON a.id=s.account_id
      JOIN users u ON u.id=a.owner_user_id
      JOIN saas_plans p ON p.code=s.plan_code
      ORDER BY s.updated_at DESC
    `).all() as Array<Record<string, any>>;
    res.json({ data: rows.map((row) => ({
      ...row,
      cancel_at_period_end: booleanValue(row.cancel_at_period_end),
      current_period_end: isoOrNull(row.current_period_end)
    })) });
  });

  router.post("/admin/subscriptions", requireUser as any, requireAdmin as any, (req: AuthRequest, res) => {
    const accountId = Number(req.body?.account_id);
    const planCode = String(req.body?.plan_id || "").trim();
    const status = normalizeStatus(req.body?.status);
    if (!Number.isSafeInteger(accountId) || accountId < 1 || !planCode || !status) {
      return res.status(422).json({ error: { code: "INVALID_SUBSCRIPTION_PAYLOAD", message: "Cuenta, plan o estado invalidos." } });
    }
    if (!db.prepare("SELECT id FROM saas_accounts WHERE id=?").get(accountId)) {
      return res.status(404).json({ error: { code: "ACCOUNT_NOT_FOUND", message: "Cuenta no encontrada." } });
    }
    if (!db.prepare("SELECT code FROM saas_plans WHERE code=? AND status='active'").get(planCode)) {
      return res.status(422).json({ error: { code: "INVALID_SUBSCRIPTION_PLAN", message: "Plan no valido." } });
    }
    const periodEnd = isoOrNull(req.body?.current_period_end);
    if (req.body?.current_period_end !== null && req.body?.current_period_end !== undefined && !periodEnd) {
      return res.status(422).json({ error: { code: "INVALID_SUBSCRIPTION_PERIOD", message: "Fecha de periodo invalida." } });
    }
    const now = new Date().toISOString();
    const result = db.prepare(`
      INSERT INTO saas_subscriptions(account_id,plan_code,status,started_at,current_period_end,cancel_at_period_end,external_customer_id,external_subscription_id,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)
    `).run(accountId, planCode, status, isoOrNull(req.body?.started_at) || now, periodEnd, booleanValue(req.body?.cancel_at_period_end) ? 1 : 0,
      req.body?.external_customer_id || null, req.body?.external_subscription_id || null, now, now);
    audit(req.user!.id, "saas.subscription.create", "saas_subscription", String(result.lastInsertRowid), { accountId, planCode, status });
    db.prepare(`
      INSERT INTO saas_subscription_events(account_id,subscription_id,event_type,payload_json,created_at)
      VALUES(?,?,?,?,?)
    `).run(accountId, Number(result.lastInsertRowid), "subscription.admin.created", JSON.stringify({ planCode, status }), now);
    res.status(201).json({ data: projectSaasSubscription(db, accountId) });
  });

  router.put("/admin/subscriptions/:subscriptionId", requireUser as any, requireAdmin as any, (req: AuthRequest, res) => {
    const id = Number(req.params.subscriptionId);
    const row = db.prepare("SELECT * FROM saas_subscriptions WHERE id=?").get(id) as any;
    if (!row) return res.status(404).json({ error: { code: "SUBSCRIPTION_NOT_FOUND", message: "Suscripcion no encontrada." } });
    const planCode = req.body?.plan_id !== undefined ? String(req.body.plan_id).trim() : row.plan_code;
    const status = req.body?.status !== undefined ? normalizeStatus(req.body.status) : row.status;
    if (!status) return res.status(422).json({ error: { code: "INVALID_SUBSCRIPTION_STATUS", message: "Estado invalido." } });
    if (!db.prepare("SELECT code FROM saas_plans WHERE code=? AND status='active'").get(planCode)) {
      return res.status(422).json({ error: { code: "INVALID_SUBSCRIPTION_PLAN", message: "Plan no valido." } });
    }
    let periodEnd = row.current_period_end;
    if (Object.prototype.hasOwnProperty.call(req.body || {}, "current_period_end")) {
      periodEnd = isoOrNull(req.body.current_period_end);
      if (req.body.current_period_end !== null && !periodEnd) {
        return res.status(422).json({ error: { code: "INVALID_SUBSCRIPTION_PERIOD", message: "Fecha de periodo invalida." } });
      }
    }
    const cancelAtPeriodEnd = Object.prototype.hasOwnProperty.call(req.body || {}, "cancel_at_period_end")
      ? booleanValue(req.body.cancel_at_period_end) ? 1 : 0
      : row.cancel_at_period_end;
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE saas_subscriptions SET plan_code=?,status=?,current_period_end=?,cancel_at_period_end=?,updated_at=? WHERE id=?
    `).run(planCode, status, periodEnd, cancelAtPeriodEnd, now, id);
    audit(req.user!.id, "saas.subscription.update", "saas_subscription", String(id), {
      before: { planCode: row.plan_code, status: row.status, currentPeriodEnd: row.current_period_end, cancelAtPeriodEnd: row.cancel_at_period_end },
      after: { planCode, status, currentPeriodEnd: periodEnd, cancelAtPeriodEnd }
    });
    res.json({ data: projectSaasSubscription(db, row.account_id) });
  });

  router.delete("/admin/subscriptions/:subscriptionId", requireUser as any, requireAdmin as any, (req: AuthRequest, res) => {
    const id = Number(req.params.subscriptionId);
    const row = db.prepare("SELECT * FROM saas_subscriptions WHERE id=?").get(id) as any;
    if (!row) return res.status(404).json({ error: { code: "SUBSCRIPTION_NOT_FOUND", message: "Suscripcion no encontrada." } });
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE saas_subscriptions SET status='canceled',cancel_at_period_end=1,canceled_at=?,updated_at=? WHERE id=?
    `).run(now, now, id);
    audit(req.user!.id, "saas.subscription.cancel", "saas_subscription", String(id), { reason: req.body?.reason || null });
    res.json({ data: projectSaasSubscription(db, row.account_id) });
  });

  router.get("/admin/metrics", requireUser as any, requireAdmin as any, (_req, res) => {
    const accounts = db.prepare("SELECT COUNT(*) AS count FROM saas_accounts").get() as { count: number };
    const active = db.prepare(`
      SELECT COUNT(*) AS count FROM saas_subscriptions
      WHERE status IN ('active','trialing') AND (current_period_end IS NULL OR current_period_end>?)
    `).get(new Date().toISOString()) as { count: number };
    const mrr = db.prepare(`
      SELECT COALESCE(SUM(CASE WHEN s.status IN ('active','trialing') THEN p.amount_mxn ELSE 0 END),0) AS amount
      FROM saas_subscriptions s JOIN saas_plans p ON p.code=s.plan_code
    `).get() as { amount: number };
    const events = db.prepare("SELECT COUNT(*) AS count FROM saas_subscription_events").get() as { count: number };
    res.json({ data: { accounts: accounts.count, active_subscriptions: active.count, mrr_mxn: Number(mrr.amount || 0), arr_mxn: Number(mrr.amount || 0) * 12, events: events.count } });
  });

  router.get("/admin/events", requireUser as any, requireAdmin as any, (req, res) => {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const events = db.prepare(`
      SELECT id,account_id,subscription_id,event_id,event_type,payload_json,created_at
      FROM saas_subscription_events ORDER BY created_at DESC,id DESC LIMIT ?
    `).all(limit);
    res.json({ data: events });
  });

  app.use("/api/superadmin", express.json({ limit: "32kb" }));

  app.get("/api/superadmin/status", requireUser as any, requireSuperadmin as any, (req: AuthRequest, res) => {
    const accounts = db.prepare("SELECT COUNT(*) AS count FROM saas_accounts").get() as { count: number };
    const subscriptions = db.prepare("SELECT COUNT(*) AS count FROM saas_subscriptions").get() as { count: number };
    const activeSubscriptions = db.prepare(`
      SELECT COUNT(*) AS count FROM saas_subscriptions
      WHERE status IN ('active','trialing')
        AND (current_period_end IS NULL OR current_period_end>?)
    `).get(new Date().toISOString()) as { count: number };
    res.json({
      data: {
        superadmin: req.user?.username,
        accounts: accounts.count,
        subscriptions: subscriptions.count,
        active_subscriptions: activeSubscriptions.count
      }
    });
  });

  app.get("/api/superadmin/accounts", requireUser as any, requireSuperadmin as any, (_req, res) => {
    const accounts = db.prepare(`
      SELECT a.id,a.owner_user_id,a.name,a.status,a.created_at,a.updated_at,
             u.name AS owner_name,u.username AS owner_username,u.active AS owner_active,
             (SELECT role FROM saas_account_users au WHERE au.account_id=a.id AND au.user_id=a.owner_user_id) AS tenant_role,
             (SELECT COUNT(*) FROM saas_account_stores ast WHERE ast.account_id=a.id) AS store_count
      FROM saas_accounts a
      JOIN users u ON u.id=a.owner_user_id
      ORDER BY a.updated_at DESC,a.id DESC
    `).all();
    res.json({ data: accounts });
  });

  app.get("/api/superadmin/users", requireUser as any, requireSuperadmin as any, (_req, res) => {
    const users = db.prepare(`
      SELECT id,name,username,role,active,is_superadmin AS is_superadmin
      FROM users
      WHERE active=1 AND is_superadmin=0
      ORDER BY name,username
    `).all();
    res.json({ data: users });
  });

  app.post("/api/superadmin/accounts", requireUser as any, requireSuperadmin as any, (req: AuthRequest, res) => {
    const ownerUserId = Number(req.body?.owner_user_id);
    const name = String(req.body?.name || "").trim();
    const status = ["active", "suspended"].includes(String(req.body?.status || "active"))
      ? String(req.body.status || "active")
      : null;
    if (!Number.isSafeInteger(ownerUserId) || ownerUserId < 1 || !name || !status) {
      return res.status(422).json({ error: { code: "INVALID_ACCOUNT_PAYLOAD", message: "Propietario, nombre o estado invalidos." } });
    }
    const owner = db.prepare("SELECT id,role,is_superadmin FROM users WHERE id=? AND active=1").get(ownerUserId) as
      | { id: number; role: string; is_superadmin: number }
      | undefined;
    if (!owner || owner.is_superadmin === 1) {
      return res.status(422).json({ error: { code: "INVALID_ACCOUNT_OWNER", message: "El propietario no es valido." } });
    }
    const existing = db.prepare(`
      SELECT id FROM saas_accounts WHERE owner_user_id=?
      UNION ALL
      SELECT account_id AS id FROM saas_account_users WHERE user_id=?
      LIMIT 1
    `).get(ownerUserId, ownerUserId);
    if (existing) return res.status(409).json({ error: { code: "ACCOUNT_OWNER_ALREADY_EXISTS", message: "El usuario ya tiene una cuenta SaaS." } });
    const now = new Date().toISOString();
    db.exec("BEGIN");
    let result: { lastInsertRowid: number | bigint };
    try {
      result = db.prepare(`
        INSERT INTO saas_accounts(owner_user_id,name,status,created_at,updated_at)
        VALUES(?,?,?,?,?)
      `).run(ownerUserId, name, status, now, now);
      linkSaasAccountOwner(db, Number(result.lastInsertRowid), ownerUserId, now);
      db.exec("COMMIT");
    } catch (error) {
      try { db.exec("ROLLBACK"); } catch {}
      throw error;
    }
    audit(req.user!.id, "saas.superadmin.account.create", "saas_account", String(result.lastInsertRowid), { ownerUserId, name, status });
    res.status(201).json({ data: db.prepare(`
      SELECT a.*,u.name AS owner_name,u.username AS owner_username,u.active AS owner_active,
             (SELECT role FROM saas_account_users au WHERE au.account_id=a.id AND au.user_id=a.owner_user_id) AS tenant_role,
             (SELECT COUNT(*) FROM saas_account_stores ast WHERE ast.account_id=a.id) AS store_count
      FROM saas_accounts a JOIN users u ON u.id=a.owner_user_id
      WHERE a.id=?
    `).get(Number(result.lastInsertRowid)) });
  });

  app.put("/api/superadmin/accounts/:accountId", requireUser as any, requireSuperadmin as any, (req: AuthRequest, res) => {
    const id = Number(req.params.accountId);
    const account = db.prepare("SELECT id,name,status FROM saas_accounts WHERE id=?").get(id) as
      | { id: number; name: string; status: string }
      | undefined;
    if (!account) return res.status(404).json({ error: { code: "ACCOUNT_NOT_FOUND", message: "Cuenta no encontrada." } });
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : account.name;
    const status = req.body?.status !== undefined
      ? (["active", "suspended"].includes(String(req.body.status)) ? String(req.body.status) : null)
      : account.status;
    if (!name || !status) return res.status(422).json({ error: { code: "INVALID_ACCOUNT_PAYLOAD", message: "Nombre o estado invalidos." } });
    const now = new Date().toISOString();
    db.prepare("UPDATE saas_accounts SET name=?,status=?,updated_at=? WHERE id=?").run(name, status, now, id);
    audit(req.user!.id, "saas.superadmin.account.update", "saas_account", String(id), {
      before: { name: account.name, status: account.status },
      after: { name, status }
    });
    res.json({ data: db.prepare(`
      SELECT a.*,u.name AS owner_name,u.username AS owner_username,u.active AS owner_active,
             (SELECT role FROM saas_account_users au WHERE au.account_id=a.id AND au.user_id=a.owner_user_id) AS tenant_role,
             (SELECT COUNT(*) FROM saas_account_stores ast WHERE ast.account_id=a.id) AS store_count
      FROM saas_accounts a JOIN users u ON u.id=a.owner_user_id
      WHERE a.id=?
    `).get(id) });
  });

  app.delete("/api/superadmin/accounts/:accountId", requireUser as any, requireSuperadmin as any, (req: AuthRequest, res) => {
    const id = Number(req.params.accountId);
    const account = db.prepare("SELECT id,name,status FROM saas_accounts WHERE id=?").get(id) as
      | { id: number; name: string; status: string }
      | undefined;
    if (!account) return res.status(404).json({ error: { code: "ACCOUNT_NOT_FOUND", message: "Cuenta no encontrada." } });
    const now = new Date().toISOString();
    db.exec("BEGIN");
    db.prepare("UPDATE saas_accounts SET status='suspended',updated_at=? WHERE id=?").run(now, id);
    db.prepare("UPDATE saas_subscriptions SET status='suspended',updated_at=? WHERE account_id=?").run(now, id);
    db.exec("COMMIT");
    audit(req.user!.id, "saas.superadmin.account.delete", "saas_account", String(id), {
      name: account.name,
      reason: req.body?.reason || "Cuenta suspendida y eliminacion logica"
    });
    res.json({ data: { id, status: "suspended", deleted: true } });
  });

  app.get("/api/superadmin/plans", requireUser as any, requireSuperadmin as any, (_req, res) => {
    const plans = db.prepare(`
      SELECT id,code,name,description,amount_mxn AS amount,status,created_at,updated_at
      FROM saas_plans ORDER BY id
    `).all();
    res.json({ data: plans });
  });

  app.post("/api/superadmin/plans", requireUser as any, requireSuperadmin as any, (req: AuthRequest, res) => {
    const code = String(req.body?.code || "").trim().toLowerCase();
    const name = String(req.body?.name || "").trim();
    const description = String(req.body?.description || "").trim();
    const amount = req.body?.amount === null || req.body?.amount === "" ? null : Number(req.body?.amount);
    const status = ["active", "draft", "archived"].includes(String(req.body?.status || "active"))
      ? String(req.body.status || "active")
      : null;
    if (!/^[a-z0-9_-]{2,80}$/.test(code) || !name || !status || (amount !== null && (!Number.isFinite(amount) || amount < 0))) {
      return res.status(422).json({ error: { code: "INVALID_PLAN_PAYLOAD", message: "Codigo, nombre, precio o estado invalidos." } });
    }
    if (db.prepare("SELECT id FROM saas_plans WHERE code=?").get(code)) {
      return res.status(409).json({ error: { code: "PLAN_CODE_ALREADY_EXISTS", message: "Ya existe un plan con ese codigo." } });
    }
    const now = new Date().toISOString();
    const result = db.prepare(`
      INSERT INTO saas_plans(code,name,description,amount_mxn,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?)
    `).run(code, name, description, amount, status, now, now);
    audit(req.user!.id, "saas.superadmin.plan.create", "saas_plan", code, { name, description, amount, status });
    res.status(201).json({ data: db.prepare("SELECT id,code,name,description,amount_mxn AS amount,status,created_at,updated_at FROM saas_plans WHERE id=?").get(Number(result.lastInsertRowid)) });
  });

  app.put("/api/superadmin/plans/:planCode", requireUser as any, requireSuperadmin as any, (req: AuthRequest, res) => {
    const code = String(req.params.planCode || "").trim();
    const plan = db.prepare("SELECT id,code,name,description,amount_mxn,status FROM saas_plans WHERE code=?").get(code) as
      | { id: number; code: string; name: string; description: string; amount_mxn: number | null; status: string }
      | undefined;
    if (!plan) return res.status(404).json({ error: { code: "PLAN_NOT_FOUND", message: "Plan no encontrado." } });
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : plan.name;
    const description = req.body?.description !== undefined ? String(req.body.description).trim() : plan.description;
    const amount = req.body?.amount !== undefined
      ? (req.body.amount === null || req.body.amount === "" ? null : Number(req.body.amount))
      : plan.amount_mxn;
    const status = req.body?.status !== undefined
      ? (["active", "draft", "archived"].includes(String(req.body.status)) ? String(req.body.status) : null)
      : plan.status;
    if (!name || !status || (amount !== null && (!Number.isFinite(amount) || amount < 0))) {
      return res.status(422).json({ error: { code: "INVALID_PLAN_PAYLOAD", message: "Nombre, precio o estado invalidos." } });
    }
    const now = new Date().toISOString();
    db.prepare("UPDATE saas_plans SET name=?,description=?,amount_mxn=?,status=?,updated_at=? WHERE id=?")
      .run(name, description, amount, status, now, plan.id);
    audit(req.user!.id, "saas.superadmin.plan.update", "saas_plan", code, {
      before: { name: plan.name, description: plan.description, amount: plan.amount_mxn, status: plan.status },
      after: { name, description, amount, status }
    });
    res.json({ data: db.prepare("SELECT id,code,name,description,amount_mxn AS amount,status,created_at,updated_at FROM saas_plans WHERE id=?").get(plan.id) });
  });

  app.delete("/api/superadmin/plans/:planCode", requireUser as any, requireSuperadmin as any, (req: AuthRequest, res) => {
    const code = String(req.params.planCode || "").trim();
    const plan = db.prepare("SELECT id,code,name,status FROM saas_plans WHERE code=?").get(code) as
      | { id: number; code: string; name: string; status: string }
      | undefined;
    if (!plan) return res.status(404).json({ error: { code: "PLAN_NOT_FOUND", message: "Plan no encontrado." } });
    const inUse = db.prepare("SELECT id FROM saas_subscriptions WHERE plan_code=? LIMIT 1").get(code);
    if (inUse) return res.status(409).json({ error: { code: "PLAN_IN_USE", message: "El plan no puede eliminarse porque tiene suscripciones asociadas." } });
    const now = new Date().toISOString();
    db.prepare("UPDATE saas_plans SET status='archived',updated_at=? WHERE id=?").run(now, plan.id);
    audit(req.user!.id, "saas.superadmin.plan.delete", "saas_plan", code, { name: plan.name, reason: req.body?.reason || "Archivado" });
    res.json({ data: { code, status: "archived", deleted: true } });
  });

  app.post("/api/superadmin/subscriptions/:subscriptionId/suspend", requireUser as any, requireSuperadmin as any, (req: AuthRequest, res) => {
    const id = Number(req.params.subscriptionId);
    const subscription = db.prepare("SELECT id,account_id,status FROM saas_subscriptions WHERE id=?").get(id) as
      | { id: number; account_id: number; status: string }
      | undefined;
    if (!subscription) return res.status(404).json({ error: { code: "SUBSCRIPTION_NOT_FOUND", message: "Suscripcion no encontrada." } });
    const now = new Date().toISOString();
    db.prepare("UPDATE saas_subscriptions SET status='suspended',updated_at=? WHERE id=?").run(now, id);
    audit(req.user!.id, "saas.superadmin.subscription.suspend", "saas_subscription", String(id), {
      accountId: subscription.account_id,
      previousStatus: subscription.status,
      reason: req.body?.reason || null
    });
    res.json({ data: projectSaasSubscription(db, subscription.account_id) });
  });

  app.post("/api/superadmin/subscriptions/:subscriptionId/reactivate", requireUser as any, requireSuperadmin as any, (req: AuthRequest, res) => {
    const id = Number(req.params.subscriptionId);
    const subscription = db.prepare("SELECT id,account_id,status FROM saas_subscriptions WHERE id=?").get(id) as
      | { id: number; account_id: number; status: string }
      | undefined;
    if (!subscription) return res.status(404).json({ error: { code: "SUBSCRIPTION_NOT_FOUND", message: "Suscripcion no encontrada." } });
    const now = new Date().toISOString();
    db.prepare("UPDATE saas_subscriptions SET status='active',updated_at=? WHERE id=?").run(now, id);
    audit(req.user!.id, "saas.superadmin.subscription.reactivate", "saas_subscription", String(id), {
      accountId: subscription.account_id,
      previousStatus: subscription.status,
      reason: req.body?.reason || null
    });
    res.json({ data: projectSaasSubscription(db, subscription.account_id) });
  });

  app.use("/api/saas", router);
  app.use("/suscripciones", router);

  app.post(
    "/api/stripe/subscriptions/webhook",
    express.raw({ type: "application/json" }),
    async (req, res) => {
      const secret = process.env.STRIPE_SUBSCRIPTION_WEBHOOK_SECRET?.trim() || process.env.STRIPE_WEBHOOK_SECRET?.trim();
      const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
      if (!secret || !stripeKey) return res.status(503).send("Stripe subscriptions webhook is not configured");
      let event: Stripe.Event;
      try {
        const stripe = new Stripe(stripeKey);
        event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"] as string, secret);
      } catch (error: any) {
        return res.status(400).send(`Webhook Error: ${error.message}`);
      }
      db.exec("BEGIN IMMEDIATE");
      try {
        if (db.prepare("SELECT id FROM saas_subscription_events WHERE event_id=?").get(event.id)) {
          db.exec("COMMIT");
          return res.json({ received: true });
        }
        const object = event.data.object as any;
        if (event.type === "checkout.session.completed" && object.mode === "subscription") {
          const accountId = Number(object.metadata?.account_id);
          const planCode = String(object.metadata?.plan_code || "");
          const account = Number.isSafeInteger(accountId)
            ? db.prepare("SELECT id FROM saas_accounts WHERE id=?").get(accountId)
            : undefined;
          const plan = db.prepare("SELECT code FROM saas_plans WHERE code=? AND status='active'").get(planCode);
          if (account && plan && typeof object.subscription === "string" && object.subscription) {
            const now = new Date();
            const existing = db.prepare("SELECT id FROM saas_subscriptions WHERE account_id=? AND external_subscription_id=?")
              .get(accountId, object.subscription);
            if (!existing) {
              const subscriptionResult = db.prepare(`
                INSERT INTO saas_subscriptions(account_id,plan_code,status,started_at,current_period_end,cancel_at_period_end,external_customer_id,external_subscription_id,created_at,updated_at)
                VALUES(?,?,?,?,?,?,?,?,?,?)
              `).run(accountId, planCode, "incomplete", now.toISOString(), null, 0,
                object.customer ? String(object.customer) : null,
                object.subscription,
                now.toISOString(), now.toISOString());
              db.prepare(`
                INSERT INTO saas_subscription_events(account_id,subscription_id,event_id,event_type,payload_json,created_at)
                VALUES(?,?,?,?,?,?)
              `).run(accountId, Number(subscriptionResult.lastInsertRowid), event.id, event.type, JSON.stringify({ planCode }), now.toISOString());
            } else {
              db.prepare(`
                INSERT INTO saas_subscription_events(account_id,subscription_id,event_id,event_type,payload_json,created_at)
                VALUES(?,?,?,?,?,?)
              `).run(accountId, Number(existing.id), event.id, event.type, JSON.stringify({ planCode }), now.toISOString());
            }
          } else {
            console.error("Stripe checkout webhook metadata does not match an active SaaS account and plan.", { eventId: event.id });
            db.prepare(`
              INSERT INTO saas_subscription_events(account_id,subscription_id,event_id,event_type,payload_json,created_at)
              VALUES(?,?,?,?,?,?)
            `).run(null, null, event.id, event.type, JSON.stringify({ checkoutSessionId: object.id || null }), new Date().toISOString());
          }
        } else if (
          event.type === "customer.subscription.created"
          || event.type === "customer.subscription.updated"
          || event.type === "customer.subscription.deleted"
        ) {
          const externalSubscriptionId = String(object.id || "");
          const existing = externalSubscriptionId
            ? db.prepare("SELECT id,account_id FROM saas_subscriptions WHERE external_subscription_id=?").get(externalSubscriptionId) as
              | { id: number; account_id: number }
              | undefined
            : undefined;
          const status = event.type === "customer.subscription.deleted"
            ? "canceled"
            : object.status === "trialing"
              ? "trialing"
              : object.status === "active"
                ? "active"
                : object.status === "past_due"
                  ? "past_due"
                  : object.status === "incomplete"
                    ? "incomplete"
                    : object.status === "incomplete_expired"
                      ? "expired"
                      : "suspended";
          const periodEndCandidates = [
            Number(object.current_period_end),
            ...(Array.isArray(object.items?.data)
              ? object.items.data.map((item: any) => Number(item.current_period_end))
              : [])
          ].filter((timestamp) => Number.isFinite(timestamp) && timestamp > 0);
          const periodEnd = periodEndCandidates.length
            ? new Date(Math.max(...periodEndCandidates) * 1000).toISOString()
            : null;
          const now = new Date().toISOString();
          if (existing) {
            db.prepare(`
              UPDATE saas_subscriptions
              SET status=?,current_period_end=?,cancel_at_period_end=?,canceled_at=?,updated_at=?
              WHERE id=?
            `).run(status, periodEnd, object.cancel_at_period_end ? 1 : 0,
              object.canceled_at ? new Date(object.canceled_at * 1000).toISOString() : null,
              now, existing.id);
            db.prepare(`
              INSERT INTO saas_subscription_events(account_id,subscription_id,event_id,event_type,payload_json,created_at)
              VALUES(?,?,?,?,?,?)
            `).run(existing.account_id, existing.id, event.id, event.type, JSON.stringify(object), now);
          } else {
            const accountId = Number(object.metadata?.account_id);
            const planCode = String(object.metadata?.plan_code || "");
            const account = Number.isSafeInteger(accountId)
              ? db.prepare("SELECT id FROM saas_accounts WHERE id=?").get(accountId)
              : undefined;
            const plan = db.prepare("SELECT code FROM saas_plans WHERE code=? AND status='active'").get(planCode);
            if (account && plan && externalSubscriptionId) {
              const subscriptionResult = db.prepare(`
                INSERT INTO saas_subscriptions(account_id,plan_code,status,started_at,current_period_end,cancel_at_period_end,external_customer_id,external_subscription_id,created_at,updated_at)
                VALUES(?,?,?,?,?,?,?,?,?,?)
              `).run(accountId, planCode, status, now, periodEnd, object.cancel_at_period_end ? 1 : 0,
                object.customer ? String(object.customer) : null, externalSubscriptionId, now, now);
              db.prepare(`
                INSERT INTO saas_subscription_events(account_id,subscription_id,event_id,event_type,payload_json,created_at)
                VALUES(?,?,?,?,?,?)
              `).run(accountId, Number(subscriptionResult.lastInsertRowid), event.id, event.type, JSON.stringify(object), now);
            } else {
              db.prepare(`
                INSERT INTO saas_subscription_events(account_id,subscription_id,event_id,event_type,payload_json,created_at)
                VALUES(?,?,?,?,?,?)
              `).run(null, null, event.id, event.type, JSON.stringify(object), now);
            }
          }
        } else {
          db.prepare(`
            INSERT INTO saas_subscription_events(account_id,subscription_id,event_id,event_type,payload_json,created_at)
            VALUES(?,?,?,?,?,?)
          `).run(null, null, event.id, event.type, JSON.stringify(object), new Date().toISOString());
        }
        db.exec("COMMIT");
        res.json({ received: true });
      } catch (error) {
        try { db.exec("ROLLBACK"); } catch {}
        console.error("Stripe subscriptions webhook processing failed.", error);
        res.status(500).send("Subscription webhook failed");
      }
    }
  );
}
