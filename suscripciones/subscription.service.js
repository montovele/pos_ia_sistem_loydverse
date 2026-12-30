import { createSubscriptionRepository } from './repository/subscription.repository.js';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const CACHE_TTL_SECONDS = 120;
const SUBSCRIPTION_STATUSES = ['active', 'trialing', 'past_due', 'canceled', 'expired', 'suspended'];
const PRICE_CURRENCIES = /^[A-Z]{3}$/;
const PRICE_INTERVALS = ['month', 'year'];

function parseLimits(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return {}; }
}

function serializeDate(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function getExpirationState(value, now = Date.now()) {
  if (!value) return { is_expired: false, days_remaining: null };
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return { is_expired: true, days_remaining: 0 };
  const millisecondsRemaining = timestamp - now;
  return {
    is_expired: millisecondsRemaining <= 0,
    days_remaining: Math.max(0, Math.ceil(millisecondsRemaining / 86400000))
  };
}

function normalizePayload(result, fallbackAccountId = null) {
  const rows = Array.isArray(result)
    ? result
    : Array.isArray(result?.rows)
      ? result.rows
      : Array.isArray(result?.data)
        ? result.data
        : Array.isArray(result?.items)
          ? result.items
          : [];
  const accountId = result?.accountId ?? result?.account_id ?? fallbackAccountId;
  return { rows, accountId };
}

function project(rows, accountId) {
  const safeRows = Array.isArray(rows) ? rows.filter(Boolean) : [];
  const groups = new Map();
  for (const row of safeRows) {
    const key = row.subscription_id ?? `${row.plan_id}:${row.status}`;
    if (!groups.has(key)) groups.set(key, { ...row, rows: [] });
    groups.get(key).rows.push(row);
  }
  const subscriptions = [...groups.values()];
  const activeSubscriptions = subscriptions.filter(subscription => {
    const periodEnd = serializeDate(subscription.current_period_end);
    return ['active', 'trialing'].includes(subscription.status) && !getExpirationState(periodEnd).is_expired;
  });
  const first = activeSubscriptions[0] ?? subscriptions[0] ?? null;
  const currentPeriodEnd = serializeDate(first?.current_period_end);
  const expiration = getExpirationState(currentPeriodEnd);
  const status = first?.status || 'expired';
  const accessAllowed = activeSubscriptions.length > 0;
  if (!safeRows.length || !first || !accessAllowed) return { account_id: accountId, status: expiration.is_expired ? 'expired' : status, plan: null, contracted_plans: [], current_period_end: currentPeriodEnd, cancel_at_period_end: Boolean(first?.cancel_at_period_end), access_allowed: false, is_expired: expiration.is_expired, days_remaining: expiration.days_remaining, entitlements: {}, limits: {} };
  const entitlements = {};
  const limits = {};
  const entitlementOverrides = new Map();
  const limitsByFeature = new Map();
  for (const subscription of activeSubscriptions) {
    for (const row of subscription.rows) {
      if (!row.feature_key) continue;
      const override = row.override_enabled;
      if (override !== null && override !== undefined) entitlementOverrides.set(row.feature_key, Boolean(override));
      entitlements[row.feature_key] = Boolean(entitlements[row.feature_key] || row.enabled);
      if (row.enabled) {
        if (!limitsByFeature.has(row.feature_key)) limitsByFeature.set(row.feature_key, []);
        limitsByFeature.get(row.feature_key).push(parseLimits(row.limits_json));
      }
    }
  }
  for (const [feature, enabled] of entitlementOverrides) entitlements[feature] = enabled;
  for (const [feature, featureLimits] of limitsByFeature) {
    if (entitlements[feature]) for (const featureLimit of featureLimits) Object.assign(limits, featureLimit);
  }
  const contractedPlans = activeSubscriptions.map(subscription => ({
    id: subscription.plan_id,
    name: subscription.plan_name,
    status: subscription.status,
    current_period_end: serializeDate(subscription.current_period_end),
    cancel_at_period_end: Boolean(subscription.cancel_at_period_end),
    features: [...new Set(subscription.rows.filter(row => row.enabled && row.feature_key).map(row => row.feature_key))]
  }));
  return { account_id: accountId, status, plan: { id: first.plan_id, name: first.plan_name }, contracted_plans: contractedPlans, current_period_end: currentPeriodEnd, cancel_at_period_end: Boolean(first.cancel_at_period_end), access_allowed: true, is_expired: false, days_remaining: expiration.days_remaining, entitlements, limits };
}

export function createSubscriptionService({ pool, redis = null, repository = null } = {}) {
  const repo = repository || createSubscriptionRepository(pool);
  const cacheKey = accountId => `saas:entitlements:account:${accountId}:v1`;
  return {
    async getForAccount(accountId) {
      const key = cacheKey(accountId);
      if (redis?.get) {
        try { const cached = await redis.get(key); if (cached) return JSON.parse(cached); }
        catch (error) { console.warn('[subscriptions] Redis read failed:', error.message); }
      }
      const result = project(await repo.findEffectiveSubscription(accountId), accountId);
      if (redis?.set) {
        try { await redis.set(key, JSON.stringify(result), { EX: CACHE_TTL_SECONDS }); }
        catch (error) { console.warn('[subscriptions] Redis write failed:', error.message); }
      }
      return result;
    },
    async getForUser(userId, proveedorId = null) {
      const account = await repo.findAccountForUser(userId, proveedorId);
      return account ? this.getForAccount(account.id) : project([], null);
    },
    async listForUser(userId, proveedorId = null) {
      const account = await repo.findAccountForUser(userId, proveedorId);
      return account ? repo.listSubscriptions({ accountId: account.id, proveedorId }) : [];
    },
    async listSubscriptions(filters = {}) { return repo.listSubscriptions(filters); },
    async listPlans(filters = {}) { return repo.listPlans ? repo.listPlans(filters) : []; },
    async listPublicPlans(environment) { return repo.listPlans ? repo.listPlans({ publicOnly: true, environment }) : []; },
    async getCheckoutPlan(planCode, environment) { return repo.getCheckoutPlan ? repo.getCheckoutPlan(planCode, environment) : null; },
    async resolvePlanPurchase(accountId, planCode, environment) {
      if (typeof repo.resolvePlanPurchase !== 'function') {
        throw Object.assign(new Error('La comparación de planes contratados no está disponible.'), { status: 503, code: 'PLAN_PURCHASE_RESOLUTION_UNAVAILABLE' });
      }
      return repo.resolvePlanPurchase(accountId, planCode, environment);
    },
    async listPlanPrices(planId, environment) { return repo.listPlanPrices ? repo.listPlanPrices(planId, environment) : []; },
    async createPlanPrice(planId, values, actorUserId, ipAddress, stripe = null) {
      const plan = await repo.getPlan(planId);
      if (!plan) throw Object.assign(new Error('Plan no encontrado'), { status: 404, code: 'PLAN_NOT_FOUND' });
      const price = validatePrice(values);
      const environment = values.environment || currentStripeEnvironment();
      if (!stripe && !values.stripe_price_id) {
        throw Object.assign(new Error('Stripe no esta configurado para crear el Price'), { status: 503, code: 'STRIPE_UNAVAILABLE' });
      }
      let stripePriceId = null;
      if (stripe) {
        const product = await stripe.products.create({ name: plan.nombre, metadata: { plan_id: String(plan.id), plan_code: plan.codigo } });
        const stripePrice = await stripe.prices.create({ product: product.id, unit_amount: Math.round(price.amount * 100), currency: price.currency.toLowerCase(), recurring: { interval: price.interval_unit, interval_count: price.interval_count }, metadata: { plan_id: plan.codigo, environment } });
        stripePriceId = stripePrice.id;
      }
      return repo.createPlanPrice(planId, { ...price, environment, stripe_price_id: stripePriceId || values.stripe_price_id }, actorUserId, ipAddress);
    },
    async activatePlanPrice(priceVersionId, actorUserId, ipAddress) { return repo.setPlanPriceStatus ? repo.setPlanPriceStatus(priceVersionId, 'active', actorUserId, ipAddress) : null; },
    async archivePlanPrice(priceVersionId, actorUserId, ipAddress) { return repo.setPlanPriceStatus ? repo.setPlanPriceStatus(priceVersionId, 'archived', actorUserId, ipAddress) : null; },
    async getPlan(planId) { return repo.getPlan ? repo.getPlan(planId) : null; },
    async createPlan(values, actorUserId, ipAddress) {
      const plan = repo.createPlan ? await repo.createPlan(values, actorUserId, ipAddress) : null;
      console.info('[subscriptions][entitlements][service-plan-create]', { plan_id: plan?.id || null, has_entitlements: Object.prototype.hasOwnProperty.call(values, 'entitlements'), entitlement_keys: Array.isArray(values.entitlements) ? values.entitlements : Object.keys(values.entitlements || {}) });
      if (plan && values.entitlements && repo.replacePlanEntitlements) await repo.replacePlanEntitlements(plan.id, values.entitlements);
      return plan;
    },
    async updatePlan(planId, values, actorUserId, ipAddress) {
      const plan = repo.updatePlan ? await repo.updatePlan(planId, values, actorUserId, ipAddress) : null;
      console.info('[subscriptions][entitlements][service-plan-update]', { plan_id: planId, has_entitlements: Object.prototype.hasOwnProperty.call(values, 'entitlements'), entitlement_keys: Array.isArray(values.entitlements) ? values.entitlements : Object.keys(values.entitlements || {}) });
      if (plan && values.entitlements && repo.replacePlanEntitlements) await repo.replacePlanEntitlements(planId, values.entitlements);
      return plan;
    },
    async listPlanEntitlements(planId) { return repo.listPlanEntitlements ? repo.listPlanEntitlements(planId) : []; },
    async replacePlanEntitlements(planId, entitlements) { return repo.replacePlanEntitlements ? repo.replacePlanEntitlements(planId, entitlements) : []; },
    async updatePlanEntitlement(planId, featureKey, values) { return repo.updatePlanEntitlement(planId, featureKey, values); },
    async deletePlanEntitlement(planId, featureKey) {
      const result = await repo.deletePlanEntitlement(planId, featureKey);
      for (const accountId of result.accountIds || []) await this.invalidateAccount(accountId);
      return result;
    },
    async listSubscriptionEntitlements(subscriptionId) { return repo.listSubscriptionEntitlements(subscriptionId); },
    async updateSubscriptionEntitlement(subscriptionId, featureKey, values) {
      const result = await repo.updateSubscriptionEntitlement(subscriptionId, featureKey, values);
      const accountId = await repo.findSubscriptionAccountId(subscriptionId);
      await this.invalidateAccount(accountId);
      return result;
    },
    async deleteSubscriptionEntitlement(subscriptionId, featureKey) {
      const deleted = await repo.deleteSubscriptionEntitlement(subscriptionId, featureKey);
      const accountId = await repo.findSubscriptionAccountId(subscriptionId);
      await this.invalidateAccount(accountId);
      return deleted;
    },
    async deletePlan(planId, actorUserId, ipAddress) { return repo.deletePlan ? repo.deletePlan(planId, actorUserId, ipAddress) : null; },
    async listAccounts(filters = {}) { return repo.listAccounts ? repo.listAccounts(filters) : []; },
    async getAccount(accountId) { return repo.getAccount ? repo.getAccount(accountId) : null; },
    async createAccount(values, actorUserId, ipAddress) { return repo.createAccount ? repo.createAccount(values, actorUserId, ipAddress) : null; },
    async updateAccount(accountId, values, actorUserId, ipAddress) { return repo.updateAccount ? repo.updateAccount(accountId, values, actorUserId, ipAddress) : null; },
    async getWebsiteStatus(accountId) {
      if (typeof repo.getAccountWebsiteStatus !== 'function') return null;
      return withWebsiteDefaults(await repo.getAccountWebsiteStatus(accountId), accountId);
    },
    async getWebsiteStatusForUser(userId, proveedorId = null) {
      const account = await repo.findAccountForUser(userId, proveedorId);
      if (!account) return withWebsiteDefaults(null, null);
      const status = await this.getWebsiteStatus(account.id);
      return status || withWebsiteDefaults(null, account.id);
    },
    async getWordPressManagementDashboardForUser(userId, proveedorId = null) {
      const account = await repo.findAccountForUser(userId, proveedorId);
      const subscription = account ? await this.getForAccount(account.id) : project([], null);
      const managementPlan = subscription.contracted_plans?.find(plan => plan.features?.includes('wordpress_management'))
        || subscription.plan;
      const managementStatus = managementPlan?.status || subscription.status;
      const managementPeriodEnd = managementPlan?.current_period_end || subscription.current_period_end;
      const periodExpiration = getExpirationState(managementPeriodEnd);
      const subscriptionAllowsManagement = ['active', 'trialing'].includes(managementStatus)
        && Boolean(managementPeriodEnd)
        && !periodExpiration.is_expired
        && subscription.entitlements.wordpress_management === true;
      const sidebar = {
        section_key: 'wordpress-management',
        label: 'Administración WordPress',
        visible: subscriptionAllowsManagement
      };

      if (!subscriptionAllowsManagement) {
        return {
          enabled: false,
          sidebar,
          managed: false,
          unavailable_reason: account ? 'wordpress_management_subscription_required' : 'saas_account_not_found',
          subscription: {
            status: !managementPeriodEnd || periodExpiration.is_expired
              ? 'expired'
              : managementStatus,
            current_period_end: managementPeriodEnd,
            is_expired: !managementPeriodEnd || periodExpiration.is_expired
          },
          dashboard: null
        };
      }

      const website = await this.getWebsiteStatus(account.id) || withWebsiteDefaults(null, account.id);
      const publicSiteUrl = normalizePublicSiteUrl(website.site_url);
      return {
        enabled: true,
        sidebar,
        managed: true,
        managed_by: 'administration',
        management_label: 'Este sitio está siendo administrado por el equipo de administración.',
        subscription: {
          status: managementStatus,
          plan: managementPlan,
          current_period_end: managementPeriodEnd,
          is_expired: false
        },
        dashboard: {
          site: {
            status: website.status,
            site_url: publicSiteUrl,
            message: website.message,
            last_updated_at: website.updated_at
          },
          metrics: {
            site_status: website.status,
            site_url_configured: Boolean(publicSiteUrl),
            hosting_provider: website.hosting_provider,
            hosting_expires_at: website.hosting_expires_at,
            wordpress_admin_access_configured: Boolean(website.wp_admin_credentials_configured),
            last_updated_at: website.updated_at
          }
        }
      };
    },
    async upsertWebsiteStatus(accountId, values = {}, actorUserId = null, ipAddress = null) {
      const validated = validateWebsiteStatus(values);
      if (typeof repo.upsertAccountWebsiteStatus !== 'function') {
        return withWebsiteDefaults({ account_id: accountId, ...validated, updated_by: actorUserId || null, updated_at: new Date().toISOString() }, accountId);
      }
      return repo.upsertAccountWebsiteStatus(accountId, validated, actorUserId, ipAddress);
    },
    async setWordPressCredentials(accountId, values = {}, actorUserId = null, ipAddress = null) {
      const username = String(values.username || '').trim();
      const password = values.password;
      if (!username || username.length > 190 || /[\r\n\0]/.test(username)) throw websiteError('El usuario de WordPress es obligatorio y debe tener hasta 190 caracteres.', 'INVALID_WORDPRESS_USERNAME');
      if (typeof password !== 'string' || password.length < 1 || Buffer.byteLength(password, 'utf8') > 4096) throw websiteError('La contraseña debe tener entre 1 y 4096 bytes.', 'INVALID_WORDPRESS_PASSWORD');
      if (Object.keys(values).some(key => !['username', 'password'].includes(key))) throw websiteError('El body contiene campos no permitidos.', 'INVALID_WORDPRESS_CREDENTIALS_PAYLOAD');
      if (typeof repo.saveWordPressCredentials !== 'function') throw websiteError('El almacenamiento seguro de credenciales no está disponible.', 'WORDPRESS_CREDENTIALS_UNAVAILABLE', 503);
      return repo.saveWordPressCredentials(accountId, encryptWordPressPassword(password), username, actorUserId, ipAddress);
    },
    async revealWordPressCredentials(accountId) {
      if (!accountId) throw websiteError('Cuenta no especificada.', 'ACCOUNT_NOT_FOUND', 404);
      if (typeof repo.getWordPressCredentials !== 'function') throw websiteError('El almacenamiento seguro de credenciales no está disponible.', 'WORDPRESS_CREDENTIALS_UNAVAILABLE', 503);
      const credentials = await repo.getWordPressCredentials(accountId);
      if (!credentials || !credentials.username || !credentials.password_ciphertext) {
        throw websiteError('No hay credenciales WordPress configuradas para esta cuenta.', 'WORDPRESS_CREDENTIALS_NOT_FOUND', 404);
      }
      const key = getWordPressEncryptionKey();
      const nonce = Buffer.from(credentials.nonce || '', 'base64');
      const authTag = Buffer.from(credentials.auth_tag || '', 'base64');
      const ciphertext = Buffer.from(credentials.password_ciphertext || '', 'base64');
      if (nonce.length !== 12) throw websiteError('Los metadatos de cifrado no son válidos.', 'WORDPRESS_CREDENTIALS_INVALID', 500);
      const decipher = createDecipheriv('aes-256-gcm', key, nonce);
      decipher.setAuthTag(authTag);
      const password = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
      return { username: credentials.username, password, configured: true };
    },
    async revealWordPressCredentialsForUser(userId, proveedorId = null) {
      const account = await repo.findAccountForUser(userId, proveedorId);
      if (!account) throw websiteError('No tienes acceso a esta cuenta.', 'ACCOUNT_NOT_FOUND', 404);
      return this.revealWordPressCredentials(account.id);
    },
    async listAccountProviders(accountId) { return repo.listAccountProviders ? repo.listAccountProviders(accountId) : []; },
    async addAccountProvider(accountId, proveedorId, actorUserId, ipAddress) { return repo.addAccountProvider ? repo.addAccountProvider(accountId, proveedorId, actorUserId, ipAddress) : null; },
    async removeAccountProvider(accountId, proveedorId, actorUserId, ipAddress) { return repo.removeAccountProvider ? repo.removeAccountProvider(accountId, proveedorId, actorUserId, ipAddress) : null; },
    async getSubscription(subscriptionId) { return repo.findSubscription(subscriptionId); },
    async refreshForUser(userId, proveedorId = null) {
      const account = await repo.findAccountForUser(userId, proveedorId);
      if (!account) return project([], null);
      await this.invalidateAccount(account.id);
      return this.getForAccount(account.id);
    },
    async findAccountForUser(userId, proveedorId = null) { return repo.findAccountForUser(userId, proveedorId); },
    async isProviderInAccount(accountId, proveedorId) { return repo.isProviderInAccount(accountId, proveedorId); },
    async hasEntitlement(accountId, feature) {
      const subscription = await this.getForAccount(accountId);
      const expiration = getExpirationState(subscription.current_period_end);
      return ['active', 'trialing'].includes(subscription.status)
        && !expiration.is_expired
        && subscription.entitlements[feature] === true;
    },
    async reconcileSubscriptionLifecycle(accountId, values = {}, actorUserId = null, ipAddress = null) {
      const targetAccountId = accountId ?? values.account_id ?? null;
      if (targetAccountId !== null && typeof repo.ensureAccountForSubscription === 'function') {
        await repo.ensureAccountForSubscription(targetAccountId, values, actorUserId, ipAddress);
      }
      if (values.proveedor_id && typeof repo.ensureProviderForAccount === 'function') {
        await repo.ensureProviderForAccount(targetAccountId, values.proveedor_id, actorUserId, ipAddress);
      }
      if (values.plan_id && typeof repo.ensurePlanEntitlements === 'function') {
        await repo.ensurePlanEntitlements(values.plan_id, values.entitlements || null, actorUserId, ipAddress);
      }
      if (targetAccountId !== null && values.plan_id && typeof repo.reconcileAccountEntitlements === 'function') {
        await repo.reconcileAccountEntitlements(targetAccountId, values.plan_id, actorUserId, ipAddress);
      }
      return targetAccountId;
    },
    async createSubscription(accountId, values, actorUserId, ipAddress) {
      validateSubscription(values);
      const targetAccountId = accountId ?? values.account_id ?? null;
      await this.reconcileSubscriptionLifecycle(targetAccountId, values, actorUserId, ipAddress);
      const subscription = await repo.createSubscription(targetAccountId, values, actorUserId, ipAddress);
      const normalized = normalizePayload(subscription, targetAccountId);
      await this.invalidateAccount(normalized.accountId ?? targetAccountId);
      return project(normalized.rows, normalized.accountId ?? targetAccountId);
    },
    async createSubscriptionForUser(userId, values, actorUserId, ipAddress, proveedorId = null) {
      validateSubscription(values);
      if (!userId) throw Object.assign(new Error('Usuario invalido'), { status: 401, code: 'UNAUTHORIZED' });
      if (typeof repo.createSubscriptionForUser !== 'function') {
        throw Object.assign(new Error('El alta inicial de suscripcion no esta disponible'), { status: 503, code: 'SUBSCRIPTION_SIGNUP_UNAVAILABLE' });
      }
      const subscription = await repo.createSubscriptionForUser(userId, values, actorUserId ?? userId, ipAddress, proveedorId);
      const normalized = normalizePayload(subscription);
      await this.invalidateAccount(normalized.accountId);
      return project(normalized.rows, normalized.accountId);
    },
    async updateSubscription(accountId, values, actorUserId, ipAddress) {
      console.info('[subscriptions][entitlements][service-update]', {
        account_id: accountId,
        plan_id: values.plan_id || null,
        has_entitlements: Object.prototype.hasOwnProperty.call(values, 'entitlements'),
        entitlement_keys: Array.isArray(values.entitlements) ? values.entitlements : Object.keys(values.entitlements || {}),
        repository_reconcile_available: typeof repo.reconcileAccountEntitlements === 'function',
        repository_plan_sync_available: typeof repo.ensurePlanEntitlements === 'function' || typeof repo.replacePlanEntitlements === 'function'
      });
      validateSubscription(values);
      await this.reconcileSubscriptionLifecycle(accountId, values, actorUserId, ipAddress);
      const rows = await repo.updateSubscription(accountId, values, actorUserId, ipAddress);
      if (values.entitlements && values.plan_id && typeof repo.replacePlanEntitlements === 'function') {
        console.info('[subscriptions][entitlements][service-persist-plan]', { account_id: accountId, plan_id: values.plan_id });
        await repo.replacePlanEntitlements(values.plan_id, values.entitlements);
      }
      const normalized = normalizePayload(rows, accountId);
      const subscriptionId = normalized.rows[0]?.subscription_id;
      if (subscriptionId && values.plan_id && typeof repo.snapshotSubscriptionEntitlements === 'function') await repo.snapshotSubscriptionEntitlements(subscriptionId, values.plan_id);
      await this.invalidateAccount(normalized.accountId ?? accountId);
      const effectiveRows = subscriptionId && typeof repo.findEffectiveSubscription === 'function'
        ? await repo.findEffectiveSubscription(normalized.accountId ?? accountId)
        : normalized.rows;
      return project(effectiveRows, normalized.accountId ?? accountId);
    },
    async renewSubscription(accountId, values, actorUserId, ipAddress) {
      validateSubscription(values);
      await this.reconcileSubscriptionLifecycle(accountId, values, actorUserId, ipAddress);
      const updateResult = typeof repo.updateSubscription === 'function'
        ? await repo.updateSubscription(accountId, values, actorUserId, ipAddress)
        : await repo.createSubscription(accountId, values, actorUserId, ipAddress);
      const normalized = normalizePayload(updateResult, accountId);
      const effectiveRows = Array.isArray(normalized.rows) && normalized.rows.length
        ? normalized.rows
        : (typeof repo.findEffectiveSubscription === 'function' ? await repo.findEffectiveSubscription(accountId) : normalized.rows);
      const effectiveAccountId = normalized.accountId ?? accountId;
      await this.invalidateAccount(effectiveAccountId);
      return project(effectiveRows, effectiveAccountId);
    },
    async updateSubscriptionById(subscriptionId, values, actorUserId, ipAddress) {
      console.info('[subscriptions][entitlements][service-update-by-id]', {
        subscription_id: subscriptionId,
        plan_id: values.plan_id || null,
        has_entitlements: Object.prototype.hasOwnProperty.call(values, 'entitlements'),
        entitlement_keys: Array.isArray(values.entitlements) ? values.entitlements : Object.keys(values.entitlements || {}),
        repository_reconcile_available: typeof repo.reconcileAccountEntitlements === 'function',
        repository_plan_sync_available: typeof repo.ensurePlanEntitlements === 'function' || typeof repo.replacePlanEntitlements === 'function'
      });
      validateSubscription(values);
      const result = await repo.updateSubscriptionById(subscriptionId, values, actorUserId, ipAddress);
      const normalized = normalizePayload(result, result?.accountId ?? null);
      if (normalized.accountId) {
        await this.reconcileSubscriptionLifecycle(normalized.accountId, values, actorUserId, ipAddress);
      }
      if (values.entitlements && values.plan_id && typeof repo.replacePlanEntitlements === 'function') {
        console.info('[subscriptions][entitlements][service-persist-plan]', { subscription_id: subscriptionId, plan_id: values.plan_id });
        await repo.replacePlanEntitlements(values.plan_id, values.entitlements);
      }
      const effectiveSubscriptionId = normalized.rows[0]?.subscription_id;
      if (effectiveSubscriptionId && values.plan_id && typeof repo.snapshotSubscriptionEntitlements === 'function') await repo.snapshotSubscriptionEntitlements(effectiveSubscriptionId, values.plan_id);
      await this.invalidateAccount(normalized.accountId ?? result?.accountId ?? subscriptionId);
      const effectiveRows = effectiveSubscriptionId && typeof repo.findEffectiveSubscription === 'function'
        ? await repo.findEffectiveSubscription(normalized.accountId ?? result?.accountId ?? null)
        : normalized.rows;
      return project(effectiveRows, normalized.accountId ?? result?.accountId ?? null);
    },
    async cancelSubscription(subscriptionId, actorUserId, ipAddress, reason = null) {
      const subscription = await repo.cancelSubscription(subscriptionId, actorUserId, ipAddress, reason);
      await this.invalidateAccount(subscription.account_id);
      return project(await repo.findEffectiveSubscription(subscription.account_id), subscription.account_id);
    },
    async updateOverride(accountId, featureKey, values, actorUserId, ipAddress) {
      const rows = await repo.updateOverride(accountId, featureKey, values, actorUserId, ipAddress);
      await this.invalidateAccount(accountId);
      return project(rows, accountId);
    },
    async invalidateAccount(accountId) {
      if (!redis?.del) return;
      try { await redis.del(cacheKey(accountId)); }
      catch (error) { console.warn('[subscriptions] Redis invalidation failed:', error.message); }
    },
    async getOrCreateAccountForUser(userId, accountName = null, proveedorId = null, actorUserId = null, ipAddress = null) {
      if (!userId) throw Object.assign(new Error('Usuario invalido'), { status: 401, code: 'UNAUTHORIZED' });
      if (typeof repo.getOrCreateAccountForUser !== 'function') {
        throw Object.assign(new Error('La operación no está disponible'), { status: 503, code: 'ACCOUNT_OPERATION_UNAVAILABLE' });
      }
      const account = await repo.getOrCreateAccountForUser(userId, accountName, proveedorId, actorUserId ?? userId, ipAddress);
      return account;
    }
  };
}

function hasOwn(values, property) {
  return Object.prototype.hasOwnProperty.call(values, property);
}

function validateSubscription(values = {}) {
  if (!SUBSCRIPTION_STATUSES.includes(values.status)) throw Object.assign(new Error('Estado invalido'), { status: 422, code: 'INVALID_SUBSCRIPTION_STATUS' });
  if (!values.plan_id || typeof values.plan_id !== 'string') throw Object.assign(new Error('Plan invalido'), { status: 422, code: 'INVALID_PLAN' });
  if (hasOwn(values, 'current_period_end')) {
    if (values.current_period_end === '' || (values.current_period_end !== null && (typeof values.current_period_end !== 'string' || Number.isNaN(new Date(values.current_period_end).getTime())))) {
      throw Object.assign(new Error('La fecha de finalizacion debe ser ISO 8601 o null'), { status: 422, code: 'INVALID_CURRENT_PERIOD_END' });
    }
  }
  if (hasOwn(values, 'cancel_at_period_end') && typeof values.cancel_at_period_end !== 'boolean') {
    throw Object.assign(new Error('cancel_at_period_end debe ser booleano'), { status: 422, code: 'INVALID_CANCEL_AT_PERIOD_END' });
  }
}

function currentStripeEnvironment() {
  return process.env.STRIPE_ENVIRONMENT || (process.env.NODE_ENV === 'production' ? 'live' : 'test');
}

function validateWebsiteStatus(values = {}) {
  const allowed = ['draft', 'active', 'paused', 'maintenance', 'suspended'];
  const fields = ['status', 'site_url', 'message', 'hosting_provider', 'hosting_expires_at', 'hosting_cost', 'hosting_currency', 'wp_admin_login_url', 'wp_admin_username', 'wordpress_menu_screenshot_url'];
  if (Object.keys(values).some(key => !fields.includes(key))) throw websiteError('El body contiene campos no permitidos.', 'INVALID_WEBSITE_STATUS_PAYLOAD');
  const status = String(values.status || 'draft').trim().toLowerCase();
  if (!allowed.includes(status)) {
    throw websiteError('Estado del sitio invalido', 'INVALID_WEBSITE_STATUS');
  }

  if (hasOwn(values, 'site_url')) {
    if (values.site_url === null || values.site_url === '') {
      values = { ...values, site_url: null };
    } else {
      const siteUrl = normalizePublicSiteUrl(values.site_url);
      if (!siteUrl) {
        throw websiteError('La URL del sitio debe ser una URL absoluta HTTP o HTTPS sin credenciales, query ni fragmento.', 'INVALID_WEBSITE_URL');
      }
      values = { ...values, site_url: siteUrl };
    }
  }

  if (values.message !== undefined && values.message !== null && typeof values.message !== 'string') {
    throw websiteError('El mensaje debe ser texto o null', 'INVALID_WEBSITE_MESSAGE');
  }

  const result = { ...values, status };
  if (hasOwn(values, 'hosting_provider')) {
    const provider = values.hosting_provider === null ? null : typeof values.hosting_provider === 'string' ? values.hosting_provider.trim() : undefined;
    if (values.hosting_provider !== null && provider === undefined) throw websiteError('El proveedor de hosting debe ser texto.', 'INVALID_HOSTING_PROVIDER');
    if (provider !== null && (!provider || provider.length > 80)) throw websiteError('El proveedor de hosting debe tener entre 1 y 80 caracteres.', 'INVALID_HOSTING_PROVIDER');
    result.hosting_provider = provider;
  }
  if (hasOwn(values, 'hosting_expires_at')) {
    const date = values.hosting_expires_at;
    if (date !== null && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00.000Z`)) || new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) !== date)) throw websiteError('La fecha de vencimiento debe usar YYYY-MM-DD.', 'INVALID_HOSTING_EXPIRATION');
  }
  if (hasOwn(values, 'hosting_cost')) {
    const amount = values.hosting_cost;
    if (amount !== null && (typeof amount !== 'number' && (typeof amount !== 'string' || !/^\d+(\.\d{1,2})?$/.test(amount)) || !Number.isFinite(Number(amount)) || Number(amount) < 0 || Math.round(Number(amount) * 100) !== Number(amount) * 100)) throw websiteError('El costo debe ser un número no negativo con hasta dos decimales.', 'INVALID_HOSTING_COST');
    result.hosting_cost = amount === null ? null : Number(amount);
  }
  if (hasOwn(values, 'hosting_currency')) {
    const currency = values.hosting_currency === null ? null : typeof values.hosting_currency === 'string' ? values.hosting_currency.trim().toUpperCase() : undefined;
    if (values.hosting_currency !== null && currency === undefined) throw websiteError('La moneda debe ser texto.', 'INVALID_HOSTING_CURRENCY');
    if (currency !== null && !PRICE_CURRENCIES.test(currency)) throw websiteError('La moneda debe ser un código ISO de tres letras.', 'INVALID_HOSTING_CURRENCY');
    result.hosting_currency = currency;
  }
  if (result.hosting_cost !== null && result.hosting_cost !== undefined && (!result.hosting_currency || result.hosting_currency === null)) throw websiteError('La moneda es obligatoria cuando se especifica un costo.', 'HOSTING_CURRENCY_REQUIRED');
  if (hasOwn(values, 'wp_admin_login_url')) result.wp_admin_login_url = validateAllowedHttpsUrl(values.wp_admin_login_url, 'WEBSITE_WORDPRESS_ALLOWED_HOSTS', 'INVALID_WORDPRESS_LOGIN_URL', 500);
  if (hasOwn(values, 'wordpress_menu_screenshot_url')) result.wordpress_menu_screenshot_url = validateAllowedHttpsUrl(values.wordpress_menu_screenshot_url, 'WEBSITE_SCREENSHOT_ALLOWED_HOSTS', 'INVALID_WEBSITE_SCREENSHOT_URL', 1000);
  if (hasOwn(values, 'wp_admin_username')) {
    const username = values.wp_admin_username === null ? null : typeof values.wp_admin_username === 'string' ? values.wp_admin_username.trim() : undefined;
    if (values.wp_admin_username !== null && username === undefined) throw websiteError('El usuario de WordPress debe ser texto.', 'INVALID_WORDPRESS_USERNAME');
    if (username !== null && username.length > 190) throw websiteError('El usuario de WordPress no debe superar 190 caracteres.', 'INVALID_WORDPRESS_USERNAME');
    result.wp_admin_username = username || null;
  }
  return result;
}

function withWebsiteDefaults(value, accountId) {
  return {
    account_id: accountId,
    status: 'draft',
    site_url: null,
    message: null,
    updated_by: null,
    updated_at: null,
    hosting_provider: null,
    hosting_expires_at: null,
    hosting_cost: null,
    hosting_currency: null,
    wp_admin_login_url: null,
    wp_admin_username: null,
    wp_admin_credentials_configured: false,
    wordpress_menu_screenshot_url: null,
    ...(value || {})
  };
}

function normalizePublicSiteUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 500) return null;
  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname
      || url.username || url.password || value.includes('?') || value.includes('#')) return null;
    return value.trim();
  } catch {
    return null;
  }
}

function websiteError(message, code, status = 422) {
  return Object.assign(new Error(message), { status, code });
}

function isLocalDevelopmentHost(hostname) {
  const normalized = String(hostname || '').trim().toLowerCase();
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1' || normalized.endsWith('.localhost');
}

function validateAllowedHttpsUrl(value, envName, code, maxLength) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || value.length > maxLength) throw websiteError('La URL excede la longitud permitida.', code);
  let url;
  try { url = new URL(value); } catch { throw websiteError('La URL no es válida.', code); }

  const isLocalDevelopment = process.env.NODE_ENV !== 'production' && isLocalDevelopmentHost(url.hostname);
  if (url.username || url.password) throw websiteError('La URL no debe incluir credenciales.', code);

  if (url.protocol !== 'https:' && !isLocalDevelopment) {
    throw websiteError('La URL debe usar HTTPS, un host permitido y un recurso seguro.', code);
  }

  if (url.protocol === 'http:' && !isLocalDevelopment) {
    throw websiteError('La URL debe usar HTTPS, un host permitido y un recurso seguro.', code);
  }

  if (envName === 'WEBSITE_SCREENSHOT_ALLOWED_HOSTS' && url.pathname.toLowerCase().endsWith('.svg')) {
    throw websiteError('La URL debe usar HTTPS, un host permitido y un recurso seguro.', code);
  }

  return url.toString();
}

function getWordPressEncryptionKey() {
  const configuredKey = process.env.WEBSITE_CREDENTIALS_ENCRYPTION_KEY || '';
  if (configuredKey) {
    const key = Buffer.from(configuredKey, 'base64');
    if (key.length === 32 && key.toString('base64') === configuredKey) return key;
  }

  const fallbackSecret = process.env.SERIAL_SECRET_KEY || process.env.JWT_SECRET || process.env.APP_SECRET || '';
  if (!fallbackSecret) throw websiteError('La clave de cifrado de credenciales no está configurada correctamente.', 'WORDPRESS_CREDENTIALS_KEY_UNAVAILABLE', 503);

  return createHash('sha256').update(fallbackSecret, 'utf8').digest();
}

function encryptWordPressPassword(password) {
  const key = getWordPressEncryptionKey();
  const keyVersion = process.env.WEBSITE_CREDENTIALS_KEY_VERSION || 'v1';
  if (keyVersion.length > 40) throw websiteError('La versión de clave configurada no es válida.', 'WORDPRESS_CREDENTIALS_KEY_UNAVAILABLE', 503);
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const ciphertext = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    nonce: nonce.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    key_version: keyVersion
  };
}

function validatePrice(values = {}) {
  const amount = Number(values.amount ?? values.precio);
  const currency = String(values.currency ?? values.moneda ?? '').trim().toUpperCase();
  const intervalUnit = String(values.interval_unit ?? values.intervalo ?? '').trim().toLowerCase();
  const intervalCount = Number(values.interval_count ?? values.intervalo_cantidad ?? 1);
  if (!Number.isFinite(amount) || amount < 0 || Math.round(amount * 100) !== amount * 100) throw Object.assign(new Error('El importe debe ser un numero no negativo con hasta dos decimales'), { status: 422, code: 'INVALID_PRICE_AMOUNT' });
  if (!PRICE_CURRENCIES.test(currency)) throw Object.assign(new Error('La moneda debe ser un codigo ISO de tres letras'), { status: 422, code: 'INVALID_PRICE_CURRENCY' });
  if (!PRICE_INTERVALS.includes(intervalUnit) || !Number.isInteger(intervalCount) || intervalCount < 1 || intervalCount > 12) throw Object.assign(new Error('El intervalo no es valido'), { status: 422, code: 'INVALID_PRICE_INTERVAL' });
  return { amount, currency, interval_unit: intervalUnit, interval_count: intervalCount };
}