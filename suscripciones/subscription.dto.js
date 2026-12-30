function toBoolean(value) {
	return value === true || value === 1 || value === '1' || value === 'true';
}

function toIsoDate(value) {
	if (value === null || value === undefined || value === '') return null;
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizePlanEntitlement(entitlement) {
	if (!entitlement || typeof entitlement !== 'object') return entitlement;
	const limitsJson = entitlement.limits_json;
	return {
		...entitlement,
		limits_json: limitsJson === null || limitsJson === undefined || typeof limitsJson === 'string'
			? limitsJson
			: JSON.stringify(limitsJson)
	};
}

export function normalizeSubscription(subscription) {
	if (!subscription) return subscription;
	const plan = subscription.plan || null;
	return {
		...subscription,
		plan_id: subscription.plan_id ?? plan?.id ?? null,
		current_period_end: toIsoDate(subscription.current_period_end),
		cancel_at_period_end: toBoolean(subscription.cancel_at_period_end),
		contracted_plans: Array.isArray(subscription.contracted_plans)
			? subscription.contracted_plans.map(contractedPlan => ({
				...contractedPlan,
				current_period_end: toIsoDate(contractedPlan.current_period_end),
				cancel_at_period_end: toBoolean(contractedPlan.cancel_at_period_end),
				features: Array.isArray(contractedPlan.features) ? contractedPlan.features : []
			}))
			: subscription.contracted_plans
	};
}

export function toSubscriptionResponse(subscription) {
	return { data: normalizeSubscription(subscription) };
}

export function toSubscriptionListResponse(subscriptions) {
	return { data: (subscriptions || []).map(normalizeSubscription) };
}

export function toPlanEntitlementResponse(entitlement) {
	return { data: normalizePlanEntitlement(entitlement) };
}

export function toPlanEntitlementListResponse(entitlements) {
	return { data: (entitlements || []).map(normalizePlanEntitlement) };
}
