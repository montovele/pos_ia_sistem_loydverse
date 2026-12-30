import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv } from 'node:crypto';
import { createSubscriptionService } from './subscription.service.js';
import { createSubscriptionRepository } from './repository/subscription.repository.js';
import { requireEntitlement, resolveAccount } from './subscription.middleware.js';
import { toPlanEntitlementListResponse } from './subscription.dto.js';

test('prefers the provider-linked SaaS account and falls back to the user account when missing', async () => {
  const calls = [];
  const repository = createSubscriptionRepository({
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.includes('INNER JOIN saas_account_providers')) {
        return [[]];
      }
      return [[{ id: 25, nombre: 'Cuenta usuario', estado: 'active' }]];
    }
  });

  const account = await repository.findAccountForUser(7, 34);

  assert.equal(account.id, 25);
  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /INNER JOIN saas_account_providers/);
  assert.match(calls[0].sql, /ap\.proveedor_id = \?/);
  assert.deepEqual(calls[0].params, [34]);
  assert.match(calls[1].sql, /INNER JOIN saas_account_users/);
  assert.deepEqual(calls[1].params, [7]);
});

test('allows a user-linked fallback when the provider scope is not attached to that account', async () => {
  const service = {
    findAccountForUser: async (userId, providerId) => ({ id: 25, nombre: 'Cuenta usuario', estado: 'active' }),
    isProviderInAccount: async () => false,
  };
  let continued = false;

  await resolveAccount({ service })(
    { session: { user: { id: 7, proveedor_id: 99 } } },
    { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } },
    () => { continued = true; }
  );

  assert.equal(continued, true);
});

test('passes provider scope when resolving the user subscription', async () => {
  let resolvedProviderId;
  const service = createSubscriptionService({
    repository: {
      findAccountForUser: async (userId, providerId) => {
        resolvedProviderId = providerId;
        return { id: 25 };
      },
      findEffectiveSubscription: async () => []
    }
  });

  await service.getForUser(7, 34);

  assert.equal(resolvedProviderId, 34);
});

test('serializes object-valued plan limits_json for consumers expecting JSON text', () => {
  const response = toPlanEntitlementListResponse([
    { feature_key: 'wordpress_management', enabled: 1, limits_json: { monthly_limits: { support_hours: 3 } } },
    { feature_key: 'ct', enabled: 1, limits_json: '{"providers":20}' },
    { feature_key: 'legacy', enabled: 1, limits_json: null }
  ]);

  assert.equal(response.data[0].limits_json, '{"monthly_limits":{"support_hours":3}}');
  assert.equal(response.data[1].limits_json, '{"providers":20}');
  assert.equal(response.data[2].limits_json, null);
});

test('returns active subscription with effective entitlement', async () => {
  const futureDate = new Date(Date.now() + 28 * 24 * 60 * 60 * 1000);
  const service = createSubscriptionService({ repository: { findAccountForUser: async () => ({ id: 25 }), findEffectiveSubscription: async () => [{ status: 'active', plan_id: 'enterprise', plan_name: 'Enterprise', feature_key: 'ct', enabled: 1, override_enabled: null, limits_json: '{"providers":20}', cancel_at_period_end: 0, current_period_end: futureDate }] } });
  const result = await service.getForUser(7);
  assert.equal(result.entitlements.ct, true);
  assert.equal(result.limits.providers, 20);
  assert.equal(result.access_allowed, true);
  assert.ok(result.days_remaining >= 27 && result.days_remaining <= 29);
});

test('keeps separate active plan contracts and combines their entitlement limits', async () => {
  const futureDate = new Date(Date.now() + 28 * 24 * 60 * 60 * 1000);
  const service = createSubscriptionService({
    repository: {
      findEffectiveSubscription: async () => [
        { subscription_id: 12, status: 'active', plan_id: 'wordpress-management-premium', plan_name: 'WordPress', feature_key: 'wordpress_management', enabled: 1, limits_json: '{"support_hours":3}', current_period_end: futureDate, subscription_created_at: '2026-10-25T10:00:00.000Z' },
        { subscription_id: 11, status: 'active', plan_id: 'catalog-sync', plan_name: 'Sincronización', feature_key: 'ct', enabled: 1, limits_json: '{"providers":5}', current_period_end: futureDate, subscription_created_at: '2026-10-24T10:00:00.000Z' },
        { subscription_id: 10, status: 'active', plan_id: 'expired-addon', plan_name: 'Expirado', feature_key: 'old_feature', enabled: 1, current_period_end: new Date(Date.now() - 60_000) }
      ]
    }
  });

  const result = await service.getForAccount(25);
  assert.deepEqual(result.contracted_plans.map(plan => plan.id), ['wordpress-management-premium', 'catalog-sync']);
  assert.deepEqual(result.contracted_plans[0].features, ['wordpress_management']);
  assert.deepEqual(result.contracted_plans[1].features, ['ct']);
  assert.deepEqual(result.entitlements, { wordpress_management: true, ct: true });
  assert.deepEqual(result.limits, { support_hours: 3, providers: 5 });
  assert.equal(result.plan.id, 'wordpress-management-premium');
});

test('does not grant entitlements after the subscription period ends', async () => {
  const service = createSubscriptionService({ repository: { findEffectiveSubscription: async () => [{ status: 'active', plan_id: 'enterprise', plan_name: 'Enterprise', feature_key: 'ct', enabled: 1, current_period_end: new Date('2020-01-01T00:00:00Z') }] } });
  const result = await service.getForAccount(25);
  assert.equal(result.status, 'expired');
  assert.equal(result.access_allowed, false);
  assert.equal(result.is_expired, true);
  assert.equal(result.days_remaining, 0);
  assert.deepEqual(result.entitlements, {});
  assert.equal(await service.hasEntitlement(25, 'ct'), false);
});

test('does not grant a cached entitlement after its period ends', async () => {
  const service = createSubscriptionService({
    redis: { get: async () => JSON.stringify({ status: 'active', current_period_end: '2020-01-01T00:00:00.000Z', entitlements: { ct: true } }) },
    repository: { findEffectiveSubscription: async () => { throw new Error('must use cached projection'); } }
  });
  assert.equal(await service.hasEntitlement(25, 'ct'), false);
});

test('returns an empty projection without a subscription', async () => {
  const service = createSubscriptionService({ repository: { findAccountForUser: async () => ({ id: 25 }), findEffectiveSubscription: async () => [] } });
  const result = await service.getForUser(7);
  assert.equal(result.status, 'expired');
  assert.deepEqual(result.entitlements, {});
});

test('blocks a request without the requested entitlement', async () => {
  const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
  await requireEntitlement('ct', { service: { hasEntitlement: async () => false } })({ account: { id: 25 } }, response, () => { throw new Error('must not continue'); });
  assert.equal(response.statusCode, 403);
  assert.equal(response.body.error.code, 'SUBSCRIPTION_REQUIRED');
});

test('requires a future subscription period for WordPress management endpoints', async () => {
  const { requireEntitlement: requireCurrentPeriodEntitlement } = await import('./subscription.middleware.js');
  const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
  let continued = false;
  await requireCurrentPeriodEntitlement('wordpress_management', {
    requireCurrentPeriod: true,
    service: {
      hasEntitlement: async () => true,
      getForAccount: async () => ({ current_period_end: null })
    }
  })({ account: { id: 25 } }, response, () => { continued = true; });
  assert.equal(continued, false);
  assert.equal(response.statusCode, 403);

  response.statusCode = 200;
  await requireCurrentPeriodEntitlement('wordpress_management', {
    requireCurrentPeriod: true,
    service: {
      hasEntitlement: async () => true,
      getForAccount: async () => ({ current_period_end: new Date(Date.now() + 60_000).toISOString() })
    }
  })({ account: { id: 25 } }, response, () => { continued = true; });
  assert.equal(continued, true);
});

test('invalidates the account cache key', async () => {
  let deletedKey;
  const service = createSubscriptionService({ redis: { del: async key => { deletedKey = key; } }, repository: { findEffectiveSubscription: async () => [] } });
  await service.invalidateAccount(25);
  assert.equal(deletedKey, 'saas:entitlements:account:25:v1');
});

test('refresh invalidates before rebuilding the effective projection', async () => {
  const calls = [];
  const service = createSubscriptionService({
    redis: { del: async key => calls.push(`del:${key}`), get: async () => null, set: async () => calls.push('set') },
    repository: { findAccountForUser: async () => ({ id: 25 }), findEffectiveSubscription: async () => [{ status: 'trialing', plan_id: 'legacy', plan_name: 'Legacy', feature_key: 'ct', enabled: 1 }] }
  });
  const result = await service.refreshForUser(7);
  assert.equal(result.status, 'trialing');
  assert.equal(result.entitlements.ct, true);
  assert.deepEqual(calls, ['del:saas:entitlements:account:25:v1', 'set']);
});

test('does not grant access for non-active subscription states', async () => {
  const service = createSubscriptionService({ repository: { findEffectiveSubscription: async () => [{ status: 'past_due', plan_id: 'legacy', plan_name: 'Legacy', feature_key: 'ct', enabled: 1 }] } });
  const result = await service.getForAccount(25);
  assert.equal(result.status, 'past_due');
  assert.deepEqual(result.entitlements, {});
});

test('returns a public projection after an administrative subscription update', async () => {
  const service = createSubscriptionService({
    redis: { del: async () => {} },
    repository: {
      updateSubscription: async () => [{ status: 'active', plan_id: 'enterprise', plan_name: 'Enterprise', feature_key: 'ct', enabled: 1 }]
    }
  });
  const result = await service.updateSubscription(25, { status: 'active', plan_id: 'enterprise' }, 7, '127.0.0.1');
  assert.equal(result.account_id, 25);
  assert.equal(result.entitlements.ct, true);
  assert.equal(result.plan.name, 'Enterprise');
});

test('admin role middleware rejects B2B roles', async () => {
  const requireRole = (await import('../middleware/requireRole.js')).default;
  const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
  requireRole('admin')({ session: { user: { id: 7, rol: 'proveedor' } } }, response, () => { throw new Error('must not continue'); });
  assert.equal(response.statusCode, 403);
});

test('admin marker can access SaaS permission without admin role text', async () => {
  const requirePermission = (await import('../middleware/requirePermission.js')).default;
  const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
  let continued = false;
  requirePermission('saas.subscription.read')({ session: { user: { id: 7, rol: 'proveedor', isAdminUser: true } } }, response, () => { continued = true; });
  assert.equal(continued, true);
  assert.equal(response.statusCode, 200);
});

test('does not resolve an account for a provider outside its SaaS account', async () => {
  const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
  const service = {
    findAccountForUser: async () => null,
    isProviderInAccount: async () => false
  };
  let continued = false;
  await resolveAccount({ service })(
    { session: { user: { id: 7, proveedor_id: 99 } } },
    response,
    () => { continued = true; }
  );
  assert.equal(continued, false);
  assert.equal(response.statusCode, 403);
  assert.equal(response.body.error.code, 'PROVIDER_OUTSIDE_ACCOUNT');
});

test('granular SaaS permission rejects B2B and accepts explicit permission', async () => {
  const requirePermission = (await import('../middleware/requirePermission.js')).default;
  const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
  const middleware = requirePermission('saas.subscription.update');
  middleware({ session: { user: { id: 7, rol: 'proveedor' } } }, response, () => { throw new Error('must not continue'); });
  assert.equal(response.statusCode, 403);
  assert.equal(response.body.error.code, 'PERMISSION_DENIED');

  let continued = false;
  middleware({ session: { user: { id: 7, rol: 'soporte', permisos: ['saas.subscription.update'] } } }, response, () => { continued = true; });
  assert.equal(continued, true);
});

test('admin permission catalog includes subscription creation and cancellation', async () => {
  const requirePermission = (await import('../middleware/requirePermission.js')).default;
  const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
  let continued = false;
  requirePermission('saas.subscription.create')({ session: { user: { id: 7, rol: 'admin', permisos: ['saas.subscription.create'] } } }, response, () => { continued = true; });
  assert.equal(continued, true);
  continued = false;
  requirePermission('saas.subscription.cancel')({ session: { user: { id: 7, rol: 'admin', permisos: ['saas.subscription.cancel'] } } }, response, () => { continued = true; });
  assert.equal(continued, true);
});

test('admin permission catalog includes plan management permissions', async () => {
  const { permissions } = await import('../utils/permissions.js');
  const saasPermissions = permissions.admin.saas;
  assert.ok(saasPermissions.includes('saas.plan.read'));
  assert.ok(saasPermissions.includes('saas.plan.create'));
  assert.ok(saasPermissions.includes('saas.plan.update'));
  assert.ok(saasPermissions.includes('saas.plan.delete'));
});

test('creates a subscription and invalidates its account cache', async () => {
  let created;
  let invalidated;
  const service = createSubscriptionService({
    repository: {
      createSubscription: async (accountId, values) => { created = { accountId, values }; return [{ status: 'active', plan_id: 'enterprise', plan_name: 'Enterprise', feature_key: 'ct', enabled: 1 }]; }
    },
    redis: { del: async key => { invalidated = key; } }
  });
  const result = await service.createSubscription(25, { plan_id: 'enterprise', status: 'active' }, 7, '127.0.0.1');
  assert.equal(created.accountId, 25);
  assert.equal(result.entitlements.ct, true);
  assert.equal(invalidated, 'saas:entitlements:account:25:v1');
});

test('creates the initial subscription for the authenticated user without an account id', async () => {
  let received;
  const service = createSubscriptionService({
    repository: {
      createSubscriptionForUser: async (...args) => {
        received = args;
        return { accountId: 25, rows: [{ status: 'active', plan_id: 'starter', plan_name: 'Starter', feature_key: 'ct', enabled: 1 }] };
      }
    },
    redis: { del: async () => {} }
  });

  const result = await service.createSubscriptionForUser(7, { plan_id: 'starter', status: 'active' }, 7, '127.0.0.1', 21);
  assert.equal(received[0], 7);
  assert.equal(received[4], 21);
  assert.equal(result.account_id, 25);
  assert.equal(result.entitlements.ct, true);
});

test('automatically provisions the account and provider relationship during subscription creation', async () => {
  const calls = [];
  const service = createSubscriptionService({
    repository: {
      ensureAccountForSubscription: async (accountId, values) => { calls.push(`account:${accountId}:${values.plan_id}`); return { id: accountId, nombre: 'Cuenta', estado: 'active' }; },
      ensureProviderForAccount: async (accountId, proveedorId) => { calls.push(`provider:${accountId}:${proveedorId}`); return true; },
      createSubscription: async (accountId, values) => { calls.push(`subscription:${accountId}:${values.plan_id}`); return [{ status: 'active', plan_id: 'enterprise', plan_name: 'Enterprise', feature_key: 'ct', enabled: 1 }]; }
    },
    redis: { del: async () => {} }
  });

  const result = await service.createSubscription(25, { plan_id: 'enterprise', status: 'active', proveedor_id: 21 }, 7, '127.0.0.1');
  assert.equal(result.entitlements.ct, true);
  assert.equal(calls.includes('account:25:enterprise'), true);
  assert.equal(calls.includes('provider:25:21'), true);
  assert.equal(calls.includes('subscription:25:enterprise'), true);
});

test('creates a subscription from repository payloads shaped like { rows }', async () => {
  const service = createSubscriptionService({
    repository: {
      createSubscription: async () => ({
        accountId: 25,
        rows: [{ status: 'active', plan_id: 'enterprise', plan_name: 'Enterprise', feature_key: 'ct', enabled: 1 }]
      })
    },
    redis: { del: async () => {} }
  });

  const result = await service.createSubscription(25, { plan_id: 'enterprise', status: 'active' }, 7, '127.0.0.1');
  assert.equal(result.account_id, 25);
  assert.equal(result.entitlements.ct, true);
});

test('cancels a subscription and invalidates the owning account', async () => {
  let canceled;
  const service = createSubscriptionService({
    repository: {
      cancelSubscription: async subscriptionId => { canceled = subscriptionId; return { account_id: 25 }; },
      findEffectiveSubscription: async () => []
    },
    redis: { del: async () => {} }
  });
  const result = await service.cancelSubscription(11, 7, '127.0.0.1', 'requested');
  assert.equal(canceled, 11);
  assert.equal(result.account_id, 25);
  assert.deepEqual(result.entitlements, {});
});

test('does not list subscriptions for a user without an account relationship', async () => {
  let listed = false;
  const service = createSubscriptionService({ repository: {
    findAccountForUser: async () => null,
    listSubscriptions: async () => { listed = true; return []; }
  } });
  assert.deepEqual(await service.listForUser(7, 99), []);
  assert.equal(listed, false);
});

test('admin service exposes plan and account management helpers', async () => {
  const calls = [];
  const service = createSubscriptionService({
    repository: {
      listPlans: async (filters) => { calls.push(['plans', filters]); return [{ id: 1, codigo: 'pro', nombre: 'Pro', estado: 'active' }]; },
      createPlan: async (values) => { calls.push(['create-plan', values]); return { id: 2, ...values }; },
      updatePlan: async (planId, values) => { calls.push(['update-plan', planId, values]); return { id: planId, ...values }; },
      deletePlan: async (planId) => { calls.push(['delete-plan', planId]); return { id: planId, estado: 'archived' }; },
      getAccount: async (accountId) => { calls.push(['account', accountId]); return { id: accountId, nombre: 'Demo', estado: 'active' }; },
      listAccountProviders: async (accountId) => { calls.push(['providers', accountId]); return [{ account_id: accountId, proveedor_id: 21 }]; }
    }
  });

  assert.deepEqual(await service.listPlans({ estado: 'active' }), [{ id: 1, codigo: 'pro', nombre: 'Pro', estado: 'active' }]);
  assert.deepEqual(await service.createPlan({ codigo: 'starter', nombre: 'Starter', estado: 'active' }, 7, '127.0.0.1'), { id: 2, codigo: 'starter', nombre: 'Starter', estado: 'active' });
  assert.deepEqual(await service.updatePlan(2, { nombre: 'Starter Plus' }, 7, '127.0.0.1'), { id: 2, nombre: 'Starter Plus' });
  assert.deepEqual(await service.deletePlan(2, 7, '127.0.0.1'), { id: 2, estado: 'archived' });
  assert.equal((await service.getAccount(7)).nombre, 'Demo');
  assert.deepEqual(await service.listAccountProviders(7), [{ account_id: 7, proveedor_id: 21 }]);
  assert.equal(calls.length, 6);
});

test('renewals reconcile account, provider and plan entitlements in one lifecycle call', async () => {
  const calls = [];
  const service = createSubscriptionService({
    repository: {
      ensureAccountForSubscription: async (accountId, values) => { calls.push(['ensure-account', accountId, values.plan_id]); return { id: accountId, nombre: 'Demo', estado: 'active' }; },
      ensureProviderForAccount: async (accountId, proveedorId) => { calls.push(['ensure-provider', accountId, proveedorId]); return true; },
      ensurePlanEntitlements: async (planId) => { calls.push(['ensure-plan', planId]); return true; },
      reconcileAccountEntitlements: async (accountId, planId) => { calls.push(['reconcile-entitlements', accountId, planId]); return true; },
      updateSubscription: async (accountId, values) => { calls.push(['update-subscription', accountId, values.plan_id]); return [{ status: 'active', plan_id: values.plan_id, plan_name: 'Enterprise', feature_key: 'ct', enabled: 1, current_period_end: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), cancel_at_period_end: 0 }]; }
    },
    redis: { del: async () => {} }
  });

  const result = await service.renewSubscription(25, { plan_id: 'enterprise', status: 'active', proveedor_id: 21 }, 7, '127.0.0.1');
  assert.equal(result.status, 'active');
  assert.equal(result.entitlements.ct, true);
  assert.equal(calls.some(call => call[0] === 'ensure-account'), true);
  assert.equal(calls.some(call => call[0] === 'ensure-provider'), true);
  assert.equal(calls.some(call => call[0] === 'ensure-plan'), true);
  assert.equal(calls.some(call => call[0] === 'reconcile-entitlements'), true);
});

test('repository list query orders by a selected column when DISTINCT is used', async () => {
  const pool = {
    execute: async (sql) => {
      assert.ok(sql.includes('ORDER BY s.created_at DESC'));
      return [[{ id: 1, account_id: 25, status: 'active', started_at: null, current_period_end: null, cancel_at_period_end: 0, canceled_at: null, created_at: '2026-09-02T00:00:00Z', plan_id: 'enterprise', plan_name: 'Enterprise' }]];
    }
  };

  const repo = (await import('./repository/subscription.repository.js')).createSubscriptionRepository(pool);
  const rows = await repo.listSubscriptions({ accountId: 25 });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].plan_id, 'enterprise');
});

test('effective subscription repository query returns all active account contracts', async () => {
  const expectedRows = [
    { subscription_id: 5, plan_id: 'wordpress-management-premium', feature_key: 'wordpress_management', enabled: 1 },
    { subscription_id: 4, plan_id: 'catalog-sync', feature_key: 'ct', enabled: 1 }
  ];
  const pool = {
    execute: async (sql, params) => {
      assert.match(sql, /s\.account_id = \?/);
      assert.match(sql, /s\.status IN \(\?, \?\)/);
      assert.doesNotMatch(sql, /WHERE s\.id = \(SELECT latest\.id/);
      assert.equal(params[0], 25);
      return [expectedRows];
    }
  };
  const { createSubscriptionRepository } = await import('./repository/subscription.repository.js');
  const rows = await createSubscriptionRepository(pool).findEffectiveSubscription(25);
  assert.deepEqual(rows, expectedRows);
});

test('creates a recurring Stripe price from commercial attributes only', async () => {
  let received;
  const service = createSubscriptionService({ repository: {
    getPlan: async () => ({ id: 3, codigo: 'pro', nombre: 'Pro' }),
    createPlanPrice: async (planId, values) => { received = { planId, values }; return { id: 9, plan_id: planId, amount: values.amount, currency: values.currency, status: 'active' }; }
  } });
  const stripe = {
    products: { create: async () => ({ id: 'prod_1' }) },
    prices: { create: async values => { assert.equal(values.unit_amount, 99900); assert.equal(values.recurring.interval, 'year'); return { id: 'price_private' }; } }
  };
  const result = await service.createPlanPrice(3, { amount: 999, currency: 'MXN', interval_unit: 'year', stripe_price_id: 'price_from_browser' }, 7, '127.0.0.1', stripe);
  assert.equal(result.id, 9);
  assert.equal(received.values.stripe_price_id, 'price_private');
  assert.equal(received.values.environment, 'test');
});

test('public plans are delegated with the selected environment', async () => {
  let filters;
  const service = createSubscriptionService({ repository: { listPlans: async values => { filters = values; return [{ codigo: 'pro', precio: 99, stripe_price_id: 'must_not_be_public' }]; } } });
  const plans = await service.listPublicPlans('live');
  assert.equal(filters.publicOnly, true);
  assert.equal(filters.environment, 'live');
  assert.equal(plans[0].codigo, 'pro');
});

test('subscription service delegates plan purchase resolution', async () => {
  let received;
  const service = createSubscriptionService({
    repository: {
      resolvePlanPurchase: async (...args) => {
        received = args;
        return { action: 'add', targetPlan: { codigo: 'hosting' }, relatedSubscriptions: [] };
      }
    }
  });

  const result = await service.resolvePlanPurchase(25, 'hosting', 'live');
  assert.deepEqual(received, [25, 'hosting', 'live']);
  assert.equal(result.action, 'add');
});

test('resolves a more expensive related plan as an upgrade', async () => {
  const { createSubscriptionRepository } = await import('./repository/subscription.repository.js');
  const pool = {
    execute: async (sql, params) => {
      if (sql.includes('FROM saas_plans p LEFT JOIN saas_plan_prices pp')) {
        assert.deepEqual(params, ['live', 'premium']);
        return [[{ id: 2, codigo: 'premium', estado: 'active', precio: '17988.00', moneda: 'MXN', intervalo: 'year', intervalo_cantidad: 1, price_version_id: 22, stripe_price_id: 'price_premium' }]];
      }
      assert.ok(sql.includes('FROM saas_subscriptions s'));
      assert.match(sql, /s\.created_at AS subscription_created_at/);
      assert.match(sql, /ORDER BY s\.created_at DESC, s\.id DESC/);
      return [[{ subscription_id: 8, external_subscription_id: 'sub_existing', external_customer_id: 'cus_1', plan_code: 'starter', plan_name: 'Starter', status: 'active', precio: '999.00', moneda: 'MXN', intervalo: 'month', intervalo_cantidad: 1, price_version_id: 11 }]];
    }
  };
  const repository = createSubscriptionRepository(pool);

  const result = await repository.resolvePlanPurchase(25, 'premium', 'live');
  assert.equal(result.action, 'upgrade');
  assert.equal(result.subscription.subscription_id, 8);
  assert.equal(result.targetPlan.codigo, 'premium');
});

test('resolves an unrelated plan as an additional contracted plan', async () => {
  const { createSubscriptionRepository } = await import('./repository/subscription.repository.js');
  const pool = {
    execute: async sql => {
      if (sql.includes('FROM saas_plans p LEFT JOIN saas_plan_prices pp')) {
        return [[{ id: 3, codigo: 'hosting', estado: 'active', precio: '500.00', moneda: 'MXN', intervalo: 'month', intervalo_cantidad: 1, price_version_id: 33, stripe_price_id: 'price_hosting' }]];
      }
      return [[]];
    }
  };
  const repository = createSubscriptionRepository(pool);

  const result = await repository.resolvePlanPurchase(25, 'hosting', 'test');
  assert.equal(result.action, 'add');
  assert.deepEqual(result.relatedSubscriptions, []);
});

test('does not treat a cheaper related plan as an upgrade', async () => {
  const { createSubscriptionRepository } = await import('./repository/subscription.repository.js');
  const pool = {
    execute: async sql => {
      if (sql.includes('FROM saas_plans p LEFT JOIN saas_plan_prices pp')) {
        return [[{ id: 2, codigo: 'starter', estado: 'active', precio: '899.00', moneda: 'MXN', intervalo: 'month', intervalo_cantidad: 1, price_version_id: 22, stripe_price_id: 'price_starter' }]];
      }
      return [[{ subscription_id: 8, external_subscription_id: 'sub_existing', external_customer_id: 'cus_1', plan_code: 'premium', plan_name: 'Premium', status: 'active', precio: '17988.00', moneda: 'MXN', intervalo: 'year', intervalo_cantidad: 1, price_version_id: 11 }]];
    }
  };
  const repository = createSubscriptionRepository(pool);

  const result = await repository.resolvePlanPurchase(25, 'starter', 'live');
  assert.equal(result.action, 'not_an_upgrade');
  assert.equal(result.subscription.plan_code, 'premium');
});

test('returns the subscriber website state independently from the subscription status', async () => {
  const service = createSubscriptionService({
    repository: {
      findAccountForUser: async () => ({ id: 25 }),
      getAccountWebsiteStatus: async accountId => ({ account_id: accountId, status: 'maintenance', site_url: 'https://demo.example.com', message: 'Mantenimiento programado', updated_at: '2026-10-15T08:00:00.000Z' })
    }
  });

  const state = await service.getWebsiteStatusForUser(7);
  assert.equal(state.account_id, 25);
  assert.equal(state.status, 'maintenance');
  assert.equal(state.site_url, 'https://demo.example.com');
  assert.equal(state.message, 'Mantenimiento programado');
});

test('admin updates the website state without touching the subscription lifecycle', async () => {
  const calls = [];
  const service = createSubscriptionService({
    repository: {
      upsertAccountWebsiteStatus: async (accountId, payload, actorUserId) => {
        calls.push(['website', accountId, payload.status, actorUserId]);
        return { account_id: accountId, status: payload.status, site_url: payload.site_url, message: payload.message, updated_by: actorUserId, updated_at: '2026-10-15T08:00:00.000Z' };
      }
    }
  });

  const state = await service.upsertWebsiteStatus(25, { status: 'active', site_url: 'https://demo.example.com', message: 'Sitio operativo' }, 9, '127.0.0.1');
  assert.equal(state.status, 'active');
  assert.equal(state.site_url, 'https://demo.example.com');
  assert.equal(state.updated_by, 9);
  assert.deepEqual(calls[0], ['website', 25, 'active', 9]);
});

test('returns stable null hosting metadata when the account has no website status', async () => {
  const service = createSubscriptionService({ repository: { findAccountForUser: async () => null } });
  const state = await service.getWebsiteStatusForUser(7);
  assert.equal(state.status, 'draft');
  assert.equal(state.hosting_provider, null);
  assert.equal(state.wp_admin_credentials_configured, false);
  assert.equal(state.wordpress_menu_screenshot_url, null);
  assert.equal(Object.hasOwn(state, 'wp_admin_password'), false);
});

test('enables WordPress dashboard and sidebar only for an active management entitlement', async () => {
  const service = createSubscriptionService({
    repository: {
      findAccountForUser: async () => ({ id: 25 }),
      findEffectiveSubscription: async () => [{
        status: 'active',
        plan_id: 'wordpress-management-premium',
        plan_name: 'Administración WordPress Premium',
        feature_key: 'wordpress_management',
        enabled: 1,
        current_period_end: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
      }],
      getAccountWebsiteStatus: async () => ({
        account_id: 25,
        status: 'maintenance',
        site_url: 'https://demo.example.com',
        message: 'Actualización programada',
        hosting_provider: 'Hosting Demo',
        hosting_expires_at: '2027-10-22',
        wp_admin_credentials_configured: 1,
        updated_at: '2026-10-15T08:00:00.000Z'
      })
    }
  });

  const result = await service.getWordPressManagementDashboardForUser(7);
  assert.equal(result.enabled, true);
  assert.equal(result.sidebar.visible, true);
  assert.equal(result.managed_by, 'administration');
  assert.equal(result.dashboard.site.status, 'maintenance');
  assert.equal(result.dashboard.metrics.wordpress_admin_access_configured, true);
  assert.equal(Object.hasOwn(result.dashboard.metrics, 'wp_admin_password'), false);
});

test('does not report an invalid legacy site URL as configured', async () => {
  const service = createSubscriptionService({
    repository: {
      findAccountForUser: async () => ({ id: 25 }),
      findEffectiveSubscription: async () => [{
        status: 'active',
        plan_id: 'wordpress-management-premium',
        plan_name: 'Administración WordPress Premium',
        feature_key: 'wordpress_management',
        enabled: 1,
        current_period_end: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
      }],
      getAccountWebsiteStatus: async () => ({ status: 'active', site_url: 'https://?token=secret' })
    }
  });

  const result = await service.getWordPressManagementDashboardForUser(7);
  assert.equal(result.dashboard.site.site_url, null);
  assert.equal(result.dashboard.metrics.site_url_configured, false);
});

test('enables WordPress dashboard for a current trialing management subscription', async () => {
  const service = createSubscriptionService({
    repository: {
      findAccountForUser: async () => ({ id: 25 }),
      findEffectiveSubscription: async () => [{
        status: 'trialing',
        plan_id: 'wordpress-management-premium',
        plan_name: 'Administración WordPress Premium',
        feature_key: 'wordpress_management',
        enabled: 1,
        current_period_end: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
      }]
    }
  });

  const result = await service.getWordPressManagementDashboardForUser(7);
  assert.equal(result.enabled, true);
  assert.equal(result.subscription.status, 'trialing');
});

test('uses the WordPress contract period when the account has other active plans', async () => {
  const unrelatedPeriodEnd = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  const wordpressPeriodEnd = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
  const service = createSubscriptionService({
    repository: {
      findAccountForUser: async () => ({ id: 25 }),
      findEffectiveSubscription: async () => [
        { subscription_id: 15, status: 'active', plan_id: 'catalog-sync', plan_name: 'Sincronización', feature_key: 'ct', enabled: 1, current_period_end: unrelatedPeriodEnd, subscription_created_at: '2026-10-25T10:00:00.000Z' },
        { subscription_id: 14, status: 'active', plan_id: 'wordpress-management-premium', plan_name: 'Administración WordPress', feature_key: 'wordpress_management', enabled: 1, current_period_end: wordpressPeriodEnd, subscription_created_at: '2026-10-24T10:00:00.000Z' }
      ]
    }
  });

  const result = await service.getWordPressManagementDashboardForUser(7);
  assert.equal(result.enabled, true);
  assert.equal(result.subscription.plan.id, 'wordpress-management-premium');
  assert.equal(result.subscription.current_period_end, wordpressPeriodEnd.toISOString());
});

test('hides WordPress dashboard when its plan entitlement is expired', async () => {
  const service = createSubscriptionService({
    repository: {
      findAccountForUser: async () => ({ id: 25 }),
      findEffectiveSubscription: async () => [{
        status: 'active',
        plan_id: 'wordpress-management-premium',
        plan_name: 'Administración WordPress Premium',
        feature_key: 'wordpress_management',
        enabled: 1,
        current_period_end: new Date(Date.now() - 60 * 1000)
      }],
      getAccountWebsiteStatus: async () => {
        throw new Error('No debe consultar el estado del sitio cuando expiró el plan');
      }
    }
  });

  const result = await service.getWordPressManagementDashboardForUser(7);
  assert.equal(result.enabled, false);
  assert.equal(result.sidebar.visible, false);
  assert.equal(result.unavailable_reason, 'wordpress_management_subscription_required');
  assert.equal(result.subscription.is_expired, true);
  assert.equal(result.dashboard, null);
});

test('rechecks WordPress subscription expiry when the cached projection is stale', async () => {
  const service = createSubscriptionService({
    redis: {
      get: async () => JSON.stringify({
        status: 'active',
        plan: { id: 'wordpress-management-premium', name: 'Administración WordPress Premium' },
        current_period_end: new Date(Date.now() - 60 * 1000).toISOString(),
        is_expired: false,
        entitlements: { wordpress_management: true }
      })
    },
    repository: {
      findAccountForUser: async () => ({ id: 25 }),
      getAccountWebsiteStatus: async () => {
        throw new Error('No debe consultar el estado del sitio cuando expiró el plan');
      }
    }
  });

  const result = await service.getWordPressManagementDashboardForUser(7);
  assert.equal(result.enabled, false);
  assert.equal(result.sidebar.visible, false);
  assert.equal(result.subscription.status, 'expired');
  assert.equal(result.subscription.is_expired, true);
});

test('hides WordPress dashboard when subscription period end is missing', async () => {
  const service = createSubscriptionService({
    repository: {
      findAccountForUser: async () => ({ id: 25 }),
      findEffectiveSubscription: async () => [{
        status: 'active',
        plan_id: 'wordpress-management-premium',
        plan_name: 'Administración WordPress Premium',
        feature_key: 'wordpress_management',
        enabled: 1,
        current_period_end: null
      }]
    }
  });

  const result = await service.getWordPressManagementDashboardForUser(7);
  assert.equal(result.enabled, false);
  assert.equal(result.sidebar.visible, false);
  assert.equal(result.subscription.is_expired, true);
});

test('hides WordPress dashboard when the account lacks the management plan', async () => {
  const service = createSubscriptionService({
    repository: {
      findAccountForUser: async () => ({ id: 25 }),
      findEffectiveSubscription: async () => [{
        status: 'active',
        plan_id: 'catalog-sync',
        plan_name: 'Sincronización',
        feature_key: 'ct',
        enabled: 1,
        current_period_end: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
      }]
    }
  });

  const result = await service.getWordPressManagementDashboardForUser(7);
  assert.equal(result.enabled, false);
  assert.equal(result.sidebar.visible, false);
  assert.equal(result.dashboard, null);
});

test('returns a distinct unavailable reason when no SaaS account is linked', async () => {
  const service = createSubscriptionService({
    repository: { findAccountForUser: async () => null }
  });

  const result = await service.getWordPressManagementDashboardForUser(7);
  assert.equal(result.enabled, false);
  assert.equal(result.unavailable_reason, 'saas_account_not_found');
  assert.equal(result.sidebar.visible, false);
});

test('validates hosting metadata while allowing per-account secure WordPress URLs', async () => {
  const originalHosts = process.env.WEBSITE_WORDPRESS_ALLOWED_HOSTS;
  const originalScreenshotHosts = process.env.WEBSITE_SCREENSHOT_ALLOWED_HOSTS;
  process.env.WEBSITE_WORDPRESS_ALLOWED_HOSTS = 'wp.example.com';
  process.env.WEBSITE_SCREENSHOT_ALLOWED_HOSTS = 'cdn.example.com';
  let received;
  const service = createSubscriptionService({ repository: { upsertAccountWebsiteStatus: async (_accountId, values) => { received = values; return values; } } });
  try {
    await service.upsertWebsiteStatus(25, {
      status: 'active',
      hosting_provider: 'Hostinger',
      hosting_expires_at: '2027-10-22',
      hosting_cost: '1200.00',
      hosting_currency: 'mxn',
      site_url: 'https://tienda.example.com',
      wp_admin_login_url: 'https://cliente1.example.com/login/'
    });
    assert.equal(received.hosting_cost, 1200);
    assert.equal(received.hosting_currency, 'MXN');
    assert.equal(received.site_url, 'https://tienda.example.com');
    await assert.rejects(service.upsertWebsiteStatus(25, { wp_admin_login_url: 'http://cliente2.example.com/login' }), { code: 'INVALID_WORDPRESS_LOGIN_URL' });
    await assert.rejects(service.upsertWebsiteStatus(25, { site_url: 'https://?token=secret' }), { code: 'INVALID_WEBSITE_URL' });
    await assert.rejects(service.upsertWebsiteStatus(25, { site_url: 'https://user:password@shop.example.com' }), { code: 'INVALID_WEBSITE_URL' });
    await assert.rejects(service.upsertWebsiteStatus(25, { site_url: { url: 'https://shop.example.com' } }), { code: 'INVALID_WEBSITE_URL' });
    await assert.rejects(service.upsertWebsiteStatus(25, { hosting_expires_at: '2026-99-99' }), { code: 'INVALID_HOSTING_EXPIRATION' });
    await assert.rejects(service.upsertWebsiteStatus(25, { hosting_cost: -1, hosting_currency: 'MXN' }), { code: 'INVALID_HOSTING_COST' });
    await assert.rejects(service.upsertWebsiteStatus(25, { wordpress_menu_screenshot_url: 'https://cdn.example.com/menu.svg' }), { code: 'INVALID_WEBSITE_SCREENSHOT_URL' });
    await assert.rejects(service.upsertWebsiteStatus(25, { wp_admin_password: 'must-not-be-accepted' }), { code: 'INVALID_WEBSITE_STATUS_PAYLOAD' });
  } finally {
    if (originalHosts === undefined) delete process.env.WEBSITE_WORDPRESS_ALLOWED_HOSTS;
    else process.env.WEBSITE_WORDPRESS_ALLOWED_HOSTS = originalHosts;
    if (originalScreenshotHosts === undefined) delete process.env.WEBSITE_SCREENSHOT_ALLOWED_HOSTS;
    else process.env.WEBSITE_SCREENSHOT_ALLOWED_HOSTS = originalScreenshotHosts;
  }
});

test('stores only encrypted WordPress password material and returns a configured flag', async () => {
  const previousKey = process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY;
  const previousVersion = process.env.WEBSITE_CREDENTIALS_KEY_VERSION;
  process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  process.env.WEBSITE_CREDENTIALS_KEY_VERSION = 'test-v1';
  let stored;
  const service = createSubscriptionService({ repository: { saveWordPressCredentials: async (...args) => { stored = args; return { configured: true }; } } });
  try {
    const result = await service.setWordPressCredentials(25, { username: 'site-admin', password: 'private-password' }, 9, '127.0.0.1');
    assert.deepEqual(result, { configured: true });
    assert.equal(stored[0], 25);
    assert.notEqual(stored[1].ciphertext, 'private-password');
    assert.equal(stored[1].key_version, 'test-v1');
    assert.equal(stored[2], 'site-admin');
    await assert.rejects(service.setWordPressCredentials(25, { username: 'site-admin', password: 'x', extra: true }), { code: 'INVALID_WORDPRESS_CREDENTIALS_PAYLOAD' });
  } finally {
    if (previousKey === undefined) delete process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY;
    else process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY = previousKey;
    if (previousVersion === undefined) delete process.env.WEBSITE_CREDENTIALS_KEY_VERSION;
    else process.env.WEBSITE_CREDENTIALS_KEY_VERSION = previousVersion;
  }
});

test('reveals the stored WordPress credentials only for the authenticated account owner', async () => {
  const previousKey = process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY;
  const previousVersion = process.env.WEBSITE_CREDENTIALS_KEY_VERSION;
  process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  process.env.WEBSITE_CREDENTIALS_KEY_VERSION = 'test-v1';
  const key = Buffer.from(process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY, 'base64');
  const nonce = Buffer.alloc(12, 11);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const ciphertext = Buffer.concat([cipher.update('secret-password', 'utf8'), cipher.final()]);
  const service = createSubscriptionService({
    repository: {
      findAccountForUser: async () => ({ id: 25 }),
      getWordPressCredentials: async () => ({
        username: 'site-admin',
        password_ciphertext: ciphertext.toString('base64'),
        nonce: nonce.toString('base64'),
        auth_tag: cipher.getAuthTag().toString('base64'),
        key_version: 'test-v1'
      })
    }
  });
  try {
    const result = await service.revealWordPressCredentialsForUser(9, null);
    assert.equal(result.username, 'site-admin');
    assert.equal(result.password, 'secret-password');
    assert.equal(result.configured, true);
  } finally {
    if (previousKey === undefined) delete process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY;
    else process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY = previousKey;
    if (previousVersion === undefined) delete process.env.WEBSITE_CREDENTIALS_KEY_VERSION;
    else process.env.WEBSITE_CREDENTIALS_KEY_VERSION = previousVersion;
  }
});

test('accepts localhost WordPress admin URLs during local development when the allowlist is not configured', async () => {
  const previousHosts = process.env.WEBSITE_WORDPRESS_ALLOWED_HOSTS;
  const previousNodeEnv = process.env.NODE_ENV;
  delete process.env.WEBSITE_WORDPRESS_ALLOWED_HOSTS;
  process.env.NODE_ENV = 'development';
  const service = createSubscriptionService({ repository: { upsertAccountWebsiteStatus: async (_accountId, values) => values } });
  try {
    const result = await service.upsertWebsiteStatus(25, {
      status: 'active',
      wp_admin_login_url: 'http://localhost:3001/wp-admin',
      site_url: 'http://localhost:3001'
    });
    assert.equal(result.wp_admin_login_url, 'http://localhost:3001/wp-admin');
  } finally {
    if (previousHosts === undefined) delete process.env.WEBSITE_WORDPRESS_ALLOWED_HOSTS;
    else process.env.WEBSITE_WORDPRESS_ALLOWED_HOSTS = previousHosts;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test('uses the app secret as fallback when the WordPress encryption key is missing', async () => {
  const previousKey = process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY;
  const previousVersion = process.env.WEBSITE_CREDENTIALS_KEY_VERSION;
  const previousSerialSecret = process.env.SERIAL_SECRET_KEY;
  delete process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY;
  delete process.env.WEBSITE_CREDENTIALS_KEY_VERSION;
  process.env.SERIAL_SECRET_KEY = 'fallback-secret-32-bytes-0123456789';
  let stored;
  const service = createSubscriptionService({ repository: { saveWordPressCredentials: async (...args) => { stored = args; return { configured: true }; } } });
  try {
    const result = await service.setWordPressCredentials(25, { username: 'site-admin', password: 'private-password' }, 9, '127.0.0.1');
    assert.deepEqual(result, { configured: true });
    assert.equal(stored[0], 25);
    assert.equal(stored[2], 'site-admin');
    assert.ok(stored[1].ciphertext);
    assert.equal(stored[1].key_version, 'v1');
  } finally {
    if (previousKey === undefined) delete process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY;
    else process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY = previousKey;
    if (previousVersion === undefined) delete process.env.WEBSITE_CREDENTIALS_KEY_VERSION;
    else process.env.WEBSITE_CREDENTIALS_KEY_VERSION = previousVersion;
    if (previousSerialSecret === undefined) delete process.env.SERIAL_SECRET_KEY;
    else process.env.SERIAL_SECRET_KEY = previousSerialSecret;
  }
});