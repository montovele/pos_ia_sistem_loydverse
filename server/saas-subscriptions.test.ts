import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import Stripe from "stripe";
import { DatabaseSync } from "node:sqlite";
import {
  getSaasAccount,
  getSaasTenantMembership,
  getSaasTenantStores,
  activateSaasSubscriptionFromStripe,
  getOrCreateStripePlanPrice,
  registerSaasSubscriptionRoutes,
  migrateTenantScopedIdentifierConstraints,
  initializeSaasTenantSchema,
  initializeSaasSubscriptionSchema,
  initializeTenantDataSchema,
  projectSaasSubscription
} from "./saas-subscriptions";

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      username TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      active INTEGER NOT NULL DEFAULT 1,
      is_superadmin INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE stores (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE user_stores (
      user_id INTEGER NOT NULL,
      store_id INTEGER NOT NULL,
      PRIMARY KEY(user_id,store_id)
    );
    CREATE TABLE categories (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#9e9e9e',
      active INTEGER NOT NULL DEFAULT 1,
      account_id INTEGER
    );
    CREATE TABLE products (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      sku TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL,
      category_id INTEGER,
      color1 TEXT NOT NULL,
      color2 TEXT NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      account_id INTEGER
    );
    CREATE TABLE store_stock (
      product_id INTEGER NOT NULL,
      store_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(product_id,store_id)
    );
    INSERT INTO users(id,name,username) VALUES
      (1,'Owner','owner'),
      (2,'Employee','employee'),
      (3,'Other Owner','other-owner'),
      (4,'New Owner','new-owner');
    INSERT INTO stores(id,name) VALUES
      (1,'North'),(2,'South'),(3,'Other Tenant'),(4,'New Owner Store');
    INSERT INTO user_stores(user_id,store_id) VALUES
      (1,1),(1,2),(2,1),(3,3),(4,4);
  `);
  initializeSaasSubscriptionSchema(db);
  initializeSaasTenantSchema(db);
  return db;
}

test("startup removes the stale global product SKU index after tenant scoping was already migrated", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE products(id INTEGER PRIMARY KEY,sku TEXT NOT NULL,account_id INTEGER);
      CREATE UNIQUE INDEX idx_products_sku_unique ON products(LOWER(sku)) WHERE trim(sku)<>'';
      CREATE UNIQUE INDEX idx_products_account_sku_unique
        ON products(account_id,LOWER(sku)) WHERE trim(sku)<>'' AND account_id IS NOT NULL;
      CREATE TABLE saas_schema_migrations(name TEXT PRIMARY KEY,applied_at TEXT NOT NULL);
      INSERT INTO saas_schema_migrations(name,applied_at)
      VALUES('tenant_scoped_identifier_uniqueness_v1','2026-12-25T21:35:58.886Z');
    `);
    migrateTenantScopedIdentifierConstraints(db);

    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_products_sku_unique'").get(), undefined);
    db.prepare("INSERT INTO products(sku,account_id) VALUES(?,?)").run("DEMO-ESPRESSO", 1);
    db.prepare("INSERT INTO products(sku,account_id) VALUES(?,?)").run("DEMO-ESPRESSO", 2);
  } finally {
    db.close();
  }
});

test("seeds commercial plans and starts a 14-day trial with entitlements", () => {
  const db = createDatabase();
  const account = getSaasAccount(db, 1);
  const now = new Date();
  const periodEnd = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(`
    INSERT INTO saas_subscriptions(account_id,plan_code,status,started_at,current_period_end,cancel_at_period_end,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?)
  `).run(account.id, "starter", "trialing", now.toISOString(), periodEnd, 0, now.toISOString(), now.toISOString());

  const projection = projectSaasSubscription(db, account.id);
  assert.equal(projection.status, "trialing");
  assert.equal(projection.access_allowed, true);
  assert.equal(projection.plan?.id, "starter");
  assert.equal((projection.entitlements as Record<string, boolean>).pos, true);
  assert.equal((projection.limits as Record<string, unknown>).stores, 1);
});

test("Stripe Checkout return activates only the matching paid organization subscription", () => {
  const db = createDatabase();
  const account = getSaasAccount(db, 1, "Checkout confirmation account");
  const otherAccount = getSaasAccount(db, 3, "Other checkout account");
  const stripeSubscription = {
    id: "sub_checkout_confirmation",
    status: "active",
    currentPeriodEnd: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
    cancelAtPeriodEnd: false,
    canceledAt: null,
    customerId: "cus_checkout_confirmation"
  };

  assert.equal(activateSaasSubscriptionFromStripe(db, account.id, "starter", stripeSubscription), true);
  assert.equal(activateSaasSubscriptionFromStripe(db, account.id, "starter", stripeSubscription), true);
  assert.equal(activateSaasSubscriptionFromStripe(db, otherAccount.id, "starter", stripeSubscription), false);
  assert.equal(activateSaasSubscriptionFromStripe(db, account.id, "starter", {
    ...stripeSubscription,
    id: "sub_incomplete_checkout",
    status: "incomplete"
  }), false);
  assert.equal(projectSaasSubscription(db, account.id).access_allowed, true);
  assert.equal(projectSaasSubscription(db, otherAccount.id).access_allowed, false);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM saas_subscriptions WHERE external_subscription_id=?").get(stripeSubscription.id) as { count: number }).count, 1);
});

test("Checkout return endpoint validates Stripe ownership before activating the account", async () => {
  const db = createDatabase();
  const account = getSaasAccount(db, 1, "Checkout return account");
  initializeSaasTenantSchema(db);
  const app = express();
  const previousStripeKey = process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_SECRET_KEY = "sk_test_local";
  const verification = {
    mode: "subscription",
    clientReferenceId: "9999",
    metadata: { account_id: "9999", plan_code: "starter" },
    status: "complete",
    paymentStatus: "paid",
    subscription: {
      id: "sub_verified_checkout",
      status: "active",
      currentPeriodEnd: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
      cancelAtPeriodEnd: false,
      canceledAt: null,
      customerId: "cus_verified_checkout",
      metadata: { account_id: String(account.id), plan_code: "starter" }
    }
  };
  registerSaasSubscriptionRoutes(
    app,
    db,
    (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      Object.assign(req, {
        user: { id: 1, name: "Owner", username: "owner", role: "admin", tenantAccountId: account.id, tenantRole: "admin" }
      });
      next();
    },
    (_req: unknown, _res: unknown, next: (error?: unknown) => void) => next(),
    (_req: unknown, _res: unknown, next: (error?: unknown) => void) => next(),
    () => {},
    async (_secret, sessionId) => {
      assert.equal(sessionId, "cs_test_checkout_return");
      return verification;
    }
  );
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("The checkout confirmation test server did not bind to a TCP port.");
    const endpoint = `http://127.0.0.1:${address.port}/api/saas/subscription/checkout/confirm`;
    const request = () => fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: "cs_test_checkout_return" })
    });

    const mismatch = await request();
    assert.equal(mismatch.status, 403);
    verification.clientReferenceId = String(account.id);
    verification.metadata.account_id = String(account.id);

    const confirmed = await request();
    const confirmedPayload = await confirmed.json() as { data?: { access_allowed: boolean }; error?: { code: string } };
    assert.equal(confirmed.status, 200, JSON.stringify(confirmedPayload));
    assert.equal(confirmedPayload.data?.access_allowed, true);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM saas_subscriptions WHERE external_subscription_id=?").get("sub_verified_checkout") as { count: number }).count, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    db.close();
    if (previousStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = previousStripeKey;
  }
});

test("Stripe Billing Portal is limited to account admins and returns an injected portal session", async () => {
  const db = createDatabase();
  const account = getSaasAccount(db, 1, "Billing portal account");
  initializeSaasTenantSchema(db);
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO saas_subscriptions(account_id,plan_code,status,started_at,cancel_at_period_end,external_customer_id,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?)
  `).run(account.id, "starter", "active", now, 0, "cus_billing_portal", now, now);
  db.prepare("UPDATE saas_account_users SET role='member' WHERE account_id=? AND user_id=2").run(account.id);

  const app = express();
  const previousStripeKey = process.env.STRIPE_SECRET_KEY;
  const previousFrontendUrl = process.env.FRONTEND_URL;
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.STRIPE_SECRET_KEY = "sk_test_billing_portal";
  process.env.FRONTEND_URL = "http://127.0.0.1:4173";
  delete process.env.NODE_ENV;
  let isBillingAdmin = true;
  let creatorCalls = 0;
  registerSaasSubscriptionRoutes(
    app,
    db,
    (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      Object.assign(req, {
        user: {
          id: isBillingAdmin ? 1 : 2,
          name: isBillingAdmin ? "Owner" : "Employee",
          username: isBillingAdmin ? "owner" : "employee",
          role: isBillingAdmin ? "admin" : "cashier",
          tenantAccountId: account.id,
          tenantRole: isBillingAdmin ? "admin" : "member"
        }
      });
      next();
    },
    (_req: unknown, _res: unknown, next: (error?: unknown) => void) => next(),
    (_req: unknown, _res: unknown, next: (error?: unknown) => void) => next(),
    () => {},
    undefined,
    async (secret, customerId, returnUrl) => {
      creatorCalls += 1;
      assert.equal(secret, "sk_test_billing_portal");
      assert.equal(customerId, "cus_billing_portal");
      assert.equal(returnUrl, "http://127.0.0.1:4173/");
      return "https://billing.stripe.test/session";
    }
  );
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("The Billing Portal test server did not bind to a TCP port.");
    const endpoint = `http://127.0.0.1:${address.port}/api/saas/subscription/portal`;
    const request = () => fetch(endpoint, { method: "POST" });

    const opened = await request();
    const openedPayload = await opened.json() as { data?: { portal_url: string } };
    assert.equal(opened.status, 200);
    assert.equal(openedPayload.data?.portal_url, "https://billing.stripe.test/session");
    assert.equal(creatorCalls, 1);

    isBillingAdmin = false;
    const forbidden = await request();
    assert.equal(forbidden.status, 403);
    assert.equal(creatorCalls, 1);

    isBillingAdmin = true;
    db.prepare("UPDATE saas_subscriptions SET external_customer_id=NULL WHERE account_id=?").run(account.id);
    const missingCustomer = await request();
    assert.equal(missingCustomer.status, 409);
    assert.equal(creatorCalls, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    db.close();
    if (previousStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = previousStripeKey;
    if (previousFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = previousFrontendUrl;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test("a local subscription without Stripe links can start Checkout without a Billing Portal customer", async () => {
  const db = createDatabase();
  const account = getSaasAccount(db, 1, "Local trial checkout");
  initializeSaasTenantSchema(db);
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO saas_subscriptions(account_id,plan_code,status,started_at,current_period_end,cancel_at_period_end,is_trial,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?)
  `).run(account.id, "starter", "active", now, new Date(Date.now() + 86400000).toISOString(), 0, 0, now, now);
  assert.equal(projectSaasSubscription(db, account.id).billing_portal_available, false);
  assert.equal(projectSaasSubscription(db, account.id).can_checkout, true);

  const app = express();
  const saved = {
    stripeKey: process.env.STRIPE_SECRET_KEY,
    frontendUrl: process.env.FRONTEND_URL,
    nodeEnv: process.env.NODE_ENV,
    priceId: process.env.STRIPE_PRICE_STARTER_MONTHLY
  };
  process.env.STRIPE_SECRET_KEY = "sk_test_local_trial_checkout";
  process.env.FRONTEND_URL = "http://127.0.0.1:4173";
  process.env.STRIPE_PRICE_STARTER_MONTHLY = "price_starter_monthly_test";
  delete process.env.NODE_ENV;
  const capturedCheckouts: Stripe.Checkout.SessionCreateParams[] = [];
  registerSaasSubscriptionRoutes(
    app,
    db,
    (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      Object.assign(req, {
        user: { id: 1, name: "Owner", username: "owner", role: "admin", tenantAccountId: account.id, tenantRole: "admin" }
      });
      next();
    },
    (_req: unknown, _res: unknown, next: (error?: unknown) => void) => next(),
    (_req: unknown, _res: unknown, next: (error?: unknown) => void) => next(),
    () => {},
    undefined,
    undefined,
    async (_stripe, input) => {
      capturedCheckouts.push(input);
      return { id: "cs_local_trial", url: "https://checkout.stripe.test/local-trial" };
    }
  );
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("The trial Checkout test server did not bind to a TCP port.");
    const response = await fetch(`http://127.0.0.1:${address.port}/api/saas/subscription/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan_id: "starter" })
    });
    const payload = await response.json() as { data?: { checkout_url: string }; error?: unknown };
    assert.equal(response.status, 201, JSON.stringify(payload));
    assert.equal(payload.data?.checkout_url, "https://checkout.stripe.test/local-trial");
    assert.equal(capturedCheckouts[0]?.mode, "subscription");
    assert.equal(capturedCheckouts[0]?.line_items?.[0]?.price, "price_starter_monthly_test");
    assert.equal(capturedCheckouts[0]?.client_reference_id, String(account.id));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    db.close();
    if (saved.stripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = saved.stripeKey;
    if (saved.frontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = saved.frontendUrl;
    if (saved.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = saved.nodeEnv;
    if (saved.priceId === undefined) delete process.env.STRIPE_PRICE_STARTER_MONTHLY;
    else process.env.STRIPE_PRICE_STARTER_MONTHLY = saved.priceId;
  }
});

test("migrates historical trial subscriptions so the one-trial rule survives upgrades", () => {
  const db = createDatabase();
  const account = getSaasAccount(db, 1);
  db.exec(`
    DROP TABLE saas_subscription_events;
    DROP TABLE saas_subscriptions;
    CREATE TABLE saas_subscriptions (
      id INTEGER PRIMARY KEY,
      account_id INTEGER NOT NULL,
      plan_code TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      current_period_end TEXT,
      cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
      canceled_at TEXT,
      external_customer_id TEXT,
      external_subscription_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  db.prepare(`
    INSERT INTO saas_subscriptions(account_id,plan_code,status,started_at,created_at,updated_at)
    VALUES(?, 'starter', 'trialing', ?, ?, ?)
  `).run(account.id, new Date().toISOString(), new Date().toISOString(), new Date().toISOString());

  initializeSaasSubscriptionSchema(db);
  const migrated = db.prepare("SELECT is_trial FROM saas_subscriptions WHERE account_id=?").get(account.id) as { is_trial: number };
  assert.equal(migrated.is_trial, 1);
});

test("Stripe webhook verifies signatures and processes duplicate events once", async () => {
  const db = createDatabase();
  const account = getSaasAccount(db, 1, "Stripe test account");
  initializeSaasTenantSchema(db);
  const app = express();
  const secret = "whsec_local_test_secret";
  const previousStripeKey = process.env.STRIPE_SECRET_KEY;
  const previousWebhookSecret = process.env.STRIPE_SUBSCRIPTION_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = "sk_test_local";
  process.env.STRIPE_SUBSCRIPTION_WEBHOOK_SECRET = secret;
  registerSaasSubscriptionRoutes(
    app,
    db,
    (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      Object.assign(req, {
        user: { id: 1, name: "Owner", username: "owner", role: "admin", tenantAccountId: account.id, tenantRole: "admin" }
      });
      next();
    },
    (_req: unknown, _res: unknown, next: (error?: unknown) => void) => next(),
    (_req: unknown, _res: unknown, next: (error?: unknown) => void) => next(),
    () => {}
  );
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("The webhook test server did not bind to a TCP port.");
    const payload = JSON.stringify({
      id: "evt_test_checkout_once",
      object: "event",
      api_version: "2025-03-31.basil",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: "cs_test_checkout",
          object: "checkout.session",
          mode: "subscription",
          metadata: { account_id: String(account.id), plan_code: "starter" },
          subscription: "sub_test_checkout",
          customer: "cus_test_checkout"
        }
      },
      livemode: false,
      pending_webhooks: 1,
      type: "checkout.session.completed"
    });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret });
    const endpoint = `http://127.0.0.1:${address.port}/api/stripe/subscriptions/webhook`;
    const invalidSignature = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Stripe-Signature": `${signature}invalid` },
      body: payload
    });
    assert.equal(invalidSignature.status, 400);
    const accepted = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Stripe-Signature": signature },
      body: payload
    });
    assert.equal(accepted.status, 200);
    assert.equal(projectSaasSubscription(db, account.id).access_allowed, false);
    const trialDuringCheckout = await fetch(`http://127.0.0.1:${address.port}/api/saas/subscription/trial`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan_id: "starter" })
    });
    assert.equal(trialDuringCheckout.status, 409);
    const duplicate = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Stripe-Signature": signature },
      body: payload
    });
    assert.equal(duplicate.status, 200);
    const subscriptionPayload = JSON.stringify({
      id: "evt_test_subscription_active",
      object: "event",
      api_version: "2025-03-31.basil",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: "sub_test_checkout",
          object: "subscription",
          status: "active",
          items: {
            object: "list",
            data: [{ id: "si_test_checkout", current_period_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60 }]
          },
          cancel_at_period_end: false,
          customer: "cus_test_checkout",
          metadata: { account_id: String(account.id), plan_code: "starter" }
        }
      },
      livemode: false,
      pending_webhooks: 1,
      type: "customer.subscription.created"
    });
    const subscriptionSignature = Stripe.webhooks.generateTestHeaderString({ payload: subscriptionPayload, secret });
    const activated = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Stripe-Signature": subscriptionSignature },
      body: subscriptionPayload
    });
    assert.equal(activated.status, 200);
    assert.equal(projectSaasSubscription(db, account.id).access_allowed, true);
    const duplicateActivation = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Stripe-Signature": subscriptionSignature },
      body: subscriptionPayload
    });
    assert.equal(duplicateActivation.status, 200);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM saas_subscriptions WHERE account_id=?").get(account.id) as { count: number }).count, 1);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM saas_subscription_events WHERE event_id IN ('evt_test_checkout_once','evt_test_subscription_active')").get() as { count: number }).count, 2);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    db.close();
    if (previousStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = previousStripeKey;
    if (previousWebhookSecret === undefined) delete process.env.STRIPE_SUBSCRIPTION_WEBHOOK_SECRET;
    else process.env.STRIPE_SUBSCRIPTION_WEBHOOK_SECRET = previousWebhookSecret;
  }
});

test("an organization cannot start another trial after its first trial", async () => {
  const db = createDatabase();
  const account = getSaasAccount(db, 1, "Trial test account");
  initializeSaasTenantSchema(db);
  const app = express();
  registerSaasSubscriptionRoutes(
    app,
    db,
    (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      Object.assign(req, {
        user: { id: 1, name: "Owner", username: "owner", role: "admin", tenantAccountId: account.id, tenantRole: "admin" }
      });
      next();
    },
    (_req: unknown, _res: unknown, next: (error?: unknown) => void) => next(),
    (_req: unknown, _res: unknown, next: (error?: unknown) => void) => next(),
    () => {}
  );
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("The trial test server did not bind to a TCP port.");
    const endpoint = `http://127.0.0.1:${address.port}/api/saas/subscription/trial`;
    const request = () => fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan_id: "starter" })
    });
    const trialResponse = await request();
    assert.equal(trialResponse.status, 201);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM products WHERE account_id=? AND is_demo=1").get(account.id) as { count: number }).count, 11);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM store_stock WHERE store_id=(SELECT MIN(store_id) FROM saas_account_stores WHERE account_id=?) AND quantity>0").get(account.id) as { count: number }).count, 11);
    const repeatedTrial = await request();
    assert.equal(repeatedTrial.status, 409);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM saas_subscriptions WHERE account_id=? AND is_trial=1").get(account.id) as { count: number }).count, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    db.close();
  }
});

test("checkout automatically creates and reuses a recurring Stripe plan Price", async () => {
  const plan = { code: "starter", name: "Starter", description: "POS plan", amount_mxn: 249 };
  let saved: {
    id: string;
    active: boolean;
    amount: number | null;
    currency: string;
    interval: string | null;
    intervalCount: number | null;
    productId: string;
  } | null = null;
  let createdCount = 0;
  const provider = {
    find: async (lookupKey: string) => {
      assert.equal(lookupKey, "STRIPE_PRICE_STARTER_MONTHLY");
      return saved;
    },
    create: async (input: {
      lookupKey: string;
      amountMinor: number;
      plan: typeof plan;
      existingProductId?: string;
    }) => {
      createdCount++;
      assert.equal(input.lookupKey, "STRIPE_PRICE_STARTER_MONTHLY");
      assert.equal(input.amountMinor, 24900);
      assert.equal(input.plan, plan);
      assert.equal(input.existingProductId, undefined);
      saved = {
        id: "price_auto_starter",
        active: true,
        amount: input.amountMinor,
        currency: "mxn",
        interval: "month",
        intervalCount: 1,
        productId: "prod_auto_starter"
      };
      return { id: saved.id };
    }
  };

  assert.equal(await getOrCreateStripePlanPrice(plan, provider), "price_auto_starter");
  assert.equal(await getOrCreateStripePlanPrice(plan, provider), "price_auto_starter");
  assert.equal(createdCount, 1);
});

test("superadmin console reads and applies account, plan, and subscription CRUD routes", async () => {
  const db = createDatabase();
  const account = getSaasAccount(db, 1, "Existing company");
  initializeSaasTenantSchema(db);
  const app = express();
  registerSaasSubscriptionRoutes(
    app,
    db,
    (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      Object.assign(req, {
        user: { id: 1, name: "Platform Admin", username: "platform-admin", role: "admin", isSuperadmin: true, active: 1 }
      });
      next();
    },
    (_req: unknown, _res: express.Response, next: express.NextFunction) => next(),
    (_req: unknown, _res: express.Response, next: express.NextFunction) => next(),
    () => {}
  );
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("The superadmin test server did not bind to a TCP port.");
    const origin = `http://127.0.0.1:${address.port}`;
    const request = (path: string, method = "GET", body?: unknown) => fetch(`${origin}${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });

    for (const path of [
      "/api/superadmin/status",
      "/api/superadmin/accounts",
      "/api/superadmin/users",
      "/api/superadmin/plans",
      "/api/saas/admin/subscriptions"
    ]) {
      assert.equal((await request(path)).status, 200, `${path} should load in the superadmin console`);
    }

    const createdAccountResponse = await request("/api/superadmin/accounts", "POST", {
      owner_user_id: 4, name: "New company", status: "active"
    });
    assert.equal(createdAccountResponse.status, 201);
    const createdAccount = await createdAccountResponse.json() as { data: { id: number } };
    const accountId = createdAccount.data.id;
    const updatedAccountResponse = await request(`/api/superadmin/accounts/${accountId}`, "PUT", { name: "Updated company" });
    assert.equal(updatedAccountResponse.status, 200);
    const suspendedAccountResponse = await request(`/api/superadmin/accounts/${accountId}`, "DELETE", { reason: "Test" });
    assert.equal(suspendedAccountResponse.status, 200);
    const suspendedAccount = await suspendedAccountResponse.json() as { data: { status: string } };
    assert.equal(suspendedAccount.data.status, "suspended");

    const createdPlanResponse = await request("/api/superadmin/plans", "POST", {
      code: "custom-plan", name: "Custom", description: "Test plan", amount: 125, status: "draft"
    });
    assert.equal(createdPlanResponse.status, 201);
    const updatedPlanResponse = await request("/api/superadmin/plans/custom-plan", "PUT", { status: "active", amount: 150 });
    assert.equal(updatedPlanResponse.status, 200);

    const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const createdSubscriptionResponse = await request("/api/saas/admin/subscriptions", "POST", {
      account_id: account.id, plan_id: "starter", status: "active", current_period_end: periodEnd
    });
    assert.equal(createdSubscriptionResponse.status, 201);
    const createdSubscription = await createdSubscriptionResponse.json() as { data: { status: string } };
    assert.equal(createdSubscription.data.status, "active");
    const subscriptionRow = db.prepare("SELECT id FROM saas_subscriptions WHERE account_id=?").get(account.id) as { id: number };
    assert.equal((await request(`/api/saas/admin/subscriptions/${subscriptionRow.id}`, "PUT", { status: "suspended" })).status, 200);
    assert.equal((await request(`/api/superadmin/subscriptions/${subscriptionRow.id}/reactivate`, "POST", {})).status, 200);
    assert.equal((await request(`/api/saas/admin/subscriptions/${subscriptionRow.id}`, "DELETE", { reason: "Test" })).status, 200);

    const archivedPlanResponse = await request("/api/superadmin/plans/custom-plan", "DELETE", { reason: "Test" });
    assert.equal(archivedPlanResponse.status, 200);
    assert.equal((db.prepare("SELECT status FROM saas_accounts WHERE id=?").get(accountId) as { status: string }).status, "suspended");
    assert.equal((db.prepare("SELECT status FROM saas_plans WHERE code='custom-plan'").get() as { status: string }).status, "archived");
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    db.close();
  }
});

test("tenant admins and members only receive stores belonging to their account", () => {
  const db = createDatabase();
  const firstAccount = getSaasAccount(db, 1, "First company");
  const secondAccount = getSaasAccount(db, 3, "Second company");
  initializeSaasTenantSchema(db);

  const ownerMembership = getSaasTenantMembership(db, 1);
  const employeeMembership = getSaasTenantMembership(db, 2);
  const otherOwnerMembership = getSaasTenantMembership(db, 3);

  assert.equal(ownerMembership?.role, "admin");
  assert.equal(employeeMembership?.accountId, firstAccount.id);
  assert.equal(employeeMembership?.role, "member");
  assert.equal(otherOwnerMembership?.accountId, secondAccount.id);
  assert.deepEqual(
    getSaasTenantStores(db, 1, firstAccount.id, "admin").map(store => store.id),
    [1, 2]
  );
  assert.deepEqual(
    getSaasTenantStores(db, 2, firstAccount.id, "member").map(store => store.id),
    [1]
  );
  assert.deepEqual(
    getSaasTenantStores(db, 3, secondAccount.id, "admin").map(store => store.id),
    [3]
  );
});

test("expired active subscriptions do not grant entitlements", () => {
  const db = createDatabase();
  const account = getSaasAccount(db, 1);
  const now = new Date();
  db.prepare(`
    INSERT INTO saas_subscriptions(account_id,plan_code,status,started_at,current_period_end,cancel_at_period_end,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?)
  `).run(account.id, "professional", "active", now.toISOString(), "2020-01-01T00:00:00.000Z", 0, now.toISOString(), now.toISOString());

  const projection = projectSaasSubscription(db, account.id);
  assert.equal(projection.access_allowed, false);
  assert.equal(projection.is_expired, true);
  assert.deepEqual(projection.entitlements, {});
});

test("seeds the commercial plan matrix from the business analysis", () => {
  const db = createDatabase();
  const plans = db.prepare(`
    SELECT code,amount_mxn,status
    FROM saas_plans
    WHERE code IN ('starter','professional','business','enterprise')
    ORDER BY CASE code
      WHEN 'starter' THEN 1
      WHEN 'professional' THEN 2
      WHEN 'business' THEN 3
      ELSE 4
    END
  `).all() as Array<{ code: string; amount_mxn: number|null; status: string }>;

  assert.deepEqual(plans.map(plan => [plan.code, plan.amount_mxn, plan.status]), [
    ["starter", 249, "active"],
    ["professional", 499, "active"],
    ["business", 899, "active"],
    ["enterprise", null, "active"]
  ]);

  const starterEntitlements = db.prepare(`
    SELECT feature_key
    FROM saas_plan_entitlements
    WHERE plan_code='starter' AND enabled=1
  `).all() as Array<{ feature_key: string }>;
  assert.ok(starterEntitlements.some(row => row.feature_key === "pos.access"));
  assert.ok(starterEntitlements.some(row => row.feature_key === "backoffice.access"));

  const starterLimits = db.prepare(`
    SELECT limits_json
    FROM saas_plan_entitlements
    WHERE plan_code='starter' AND feature_key='pos.access'
  `).get() as { limits_json: string };
  assert.deepEqual(JSON.parse(starterLimits.limits_json), { stores: 1, branches: 1, terminals: 1, users: 2 });
});

test("administrative cancellation removes entitlement access while preserving history", () => {
  const db = createDatabase();
  const account = getSaasAccount(db, 1);
  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const result = db.prepare(`
    INSERT INTO saas_subscriptions(account_id,plan_code,status,started_at,current_period_end,cancel_at_period_end,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?)
  `).run(account.id, "business", "active", now.toISOString(), periodEnd, 0, now.toISOString(), now.toISOString());
  db.prepare(`
    UPDATE saas_subscriptions SET status='canceled',cancel_at_period_end=1,canceled_at=?,updated_at=? WHERE id=?
  `).run(now.toISOString(), now.toISOString(), result.lastInsertRowid);

  const projection = projectSaasSubscription(db, account.id);
  assert.equal(projection.access_allowed, false);
  assert.equal(projection.status, "canceled");
  const count = db.prepare("SELECT COUNT(*) AS count FROM saas_subscriptions").get() as { count: number };
  assert.equal(count.count, 1);
});

test("migrates global name uniqueness to account scope without losing related records", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE users(id INTEGER PRIMARY KEY);
      CREATE TABLE stores(
        id INTEGER PRIMARY KEY,name TEXT NOT NULL,address TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE saas_accounts(id INTEGER PRIMARY KEY);
      INSERT INTO saas_accounts(id) VALUES(1),(2);
      CREATE TABLE saas_account_stores(
        account_id INTEGER NOT NULL,store_id INTEGER NOT NULL,
        PRIMARY KEY(account_id,store_id)
      );
      INSERT INTO stores(id,name) VALUES(1,'Tenant store'),(2,'Tenant store');
      INSERT INTO saas_account_stores(account_id,store_id) VALUES(1,1),(2,2);
      CREATE TABLE categories(
        id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL UNIQUE,
        color TEXT NOT NULL DEFAULT '#9e9e9e',active INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE products(
        id INTEGER PRIMARY KEY,sku TEXT NOT NULL DEFAULT '',category_id INTEGER,
        FOREIGN KEY(category_id) REFERENCES categories(id)
      );
      CREATE TABLE kitchen_printers(
        id INTEGER PRIMARY KEY,category_id INTEGER,FOREIGN KEY(category_id) REFERENCES categories(id)
      );
      CREATE TABLE discounts(
        id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        discount_type TEXT NOT NULL CHECK(discount_type IN ('percentage','amount')),
        value REAL,restricted INTEGER NOT NULL DEFAULT 0,active INTEGER NOT NULL DEFAULT 1,
        created_by INTEGER,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,
        FOREIGN KEY(created_by) REFERENCES users(id)
      );
      CREATE TABLE discount_store_assignments(
        discount_id INTEGER NOT NULL,FOREIGN KEY(discount_id) REFERENCES discounts(id) ON DELETE CASCADE
      );
      CREATE TABLE sale_discount_usage(
        id INTEGER PRIMARY KEY,discount_id INTEGER NOT NULL,FOREIGN KEY(discount_id) REFERENCES discounts(id)
      );
      CREATE TABLE modifier_groups(
        id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL UNIQUE,
        required INTEGER NOT NULL DEFAULT 0,min_selections INTEGER NOT NULL DEFAULT 0,
        max_selections INTEGER NOT NULL DEFAULT 1,
        available_in_all_stores INTEGER NOT NULL DEFAULT 1,active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE TABLE modifier_group_stores(
        group_id INTEGER NOT NULL,FOREIGN KEY(group_id) REFERENCES modifier_groups(id) ON DELETE CASCADE
      );
      CREATE TABLE modifier_options(
        id INTEGER PRIMARY KEY,group_id INTEGER NOT NULL,
        FOREIGN KEY(group_id) REFERENCES modifier_groups(id) ON DELETE CASCADE
      );
      CREATE TABLE product_modifiers(
        product_id INTEGER NOT NULL,group_id INTEGER NOT NULL,
        FOREIGN KEY(group_id) REFERENCES modifier_groups(id) ON DELETE CASCADE
      );
      CREATE TABLE suppliers(
        id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL UNIQUE,
        contact TEXT NOT NULL DEFAULT '',phone TEXT NOT NULL DEFAULT '',email TEXT NOT NULL DEFAULT '',
        website TEXT NOT NULL DEFAULT '',address TEXT NOT NULL DEFAULT '',
        address_line_1 TEXT NOT NULL DEFAULT '',address_line_2 TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',region TEXT NOT NULL DEFAULT '',
        postal_code TEXT NOT NULL DEFAULT '',country TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL
      );
      CREATE TABLE purchase_orders(
        id INTEGER PRIMARY KEY,supplier_id INTEGER NOT NULL,
        FOREIGN KEY(supplier_id) REFERENCES suppliers(id)
      );
      CREATE TABLE customers(
        id INTEGER PRIMARY KEY,customer_code TEXT NOT NULL DEFAULT '',active INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE custom_payment_methods(
        id INTEGER PRIMARY KEY,name TEXT NOT NULL COLLATE NOCASE
      );
      INSERT INTO categories(id,name) VALUES(1,'Legacy category');
      INSERT INTO products(id,category_id) VALUES(1,1);
      INSERT INTO kitchen_printers(id,category_id) VALUES(1,1);
      INSERT INTO discounts(id,name,discount_type,created_at,updated_at)
        VALUES(1,'Legacy discount','amount','now','now');
      INSERT INTO discount_store_assignments(discount_id) VALUES(1);
      INSERT INTO sale_discount_usage(id,discount_id) VALUES(1,1);
      INSERT INTO modifier_groups(id,name,created_at) VALUES(1,'Legacy group','now');
      INSERT INTO modifier_group_stores(group_id) VALUES(1);
      INSERT INTO modifier_options(id,group_id) VALUES(1,1);
      INSERT INTO product_modifiers(product_id,group_id) VALUES(1,1);
      INSERT INTO suppliers(id,name,created_at) VALUES(1,'Legacy supplier','now');
      INSERT INTO purchase_orders(id,supplier_id) VALUES(1,1);
    `);

    initializeTenantDataSchema(db);

    const insertTenantNamedRow = (table: string, name: string, accountId: number) => {
      if (table === "categories") {
        db.prepare("INSERT INTO categories(name,account_id) VALUES(?,?)").run(name, accountId);
      } else if (table === "discounts") {
        db.prepare(`
          INSERT INTO discounts(name,discount_type,created_at,updated_at,account_id)
          VALUES(?,'amount','now','now',?)
        `).run(name, accountId);
      } else if (table === "modifier_groups") {
        db.prepare("INSERT INTO modifier_groups(name,created_at,account_id) VALUES(?,'now',?)").run(name, accountId);
      } else {
        db.prepare("INSERT INTO suppliers(name,created_at,account_id) VALUES(?,'now',?)").run(name, accountId);
      }
    };
    for (const [table, name] of [
      ["categories", "Legacy category"],
      ["discounts", "Legacy discount"],
      ["modifier_groups", "Legacy group"],
      ["suppliers", "Legacy supplier"]
    ]) {
      insertTenantNamedRow(table, name, 1);
      insertTenantNamedRow(table, name, 2);
      assert.throws(
        () => insertTenantNamedRow(table, name.toUpperCase(), 1),
        /UNIQUE/
      );
    }

    for (const table of [
      "products", "kitchen_printers", "discount_store_assignments", "sale_discount_usage",
      "modifier_group_stores", "modifier_options", "product_modifiers", "purchase_orders"
    ]) {
      assert.equal((db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count, 1);
    }
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    db.prepare("INSERT INTO products(id,sku,account_id) VALUES(2,'SAME-SKU',1)").run();
    db.prepare("INSERT INTO products(id,sku,account_id) VALUES(3,'same-sku',2)").run();
    assert.throws(() => db.prepare("INSERT INTO products(id,sku,account_id) VALUES(4,'same-sku',1)").run(), /UNIQUE/);
    db.prepare("INSERT INTO customers(id,customer_code,account_id) VALUES(1,'CODE',1)").run();
    db.prepare("INSERT INTO customers(id,customer_code,account_id) VALUES(2,'code',2)").run();
    assert.throws(() => db.prepare("INSERT INTO customers(id,customer_code,account_id) VALUES(3,'code',1)").run(), /UNIQUE/);
    db.prepare("INSERT INTO custom_payment_methods(id,name,account_id) VALUES(1,'Card',1)").run();
    db.prepare("INSERT INTO custom_payment_methods(id,name,account_id) VALUES(2,'card',2)").run();
    assert.throws(() => db.prepare("INSERT INTO custom_payment_methods(id,name,account_id) VALUES(3,'CARD',1)").run(), /UNIQUE/);
    assert.equal((db.prepare("SELECT account_id AS accountId FROM stores WHERE id=1").get() as { accountId: number }).accountId, 1);
    assert.equal((db.prepare("SELECT account_id AS accountId FROM stores WHERE id=2").get() as { accountId: number }).accountId, 2);
    assert.throws(
      () => db.prepare("INSERT INTO stores(id,name,address,account_id) VALUES(3,'TENANT STORE','',1)").run(),
      /UNIQUE/
    );
    initializeTenantDataSchema(db);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
});
