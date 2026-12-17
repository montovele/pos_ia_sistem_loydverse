function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export type LoyaltyConfigInput = {
  enabled: boolean;
  earnAmount: number;
  earnPoints: number;
  redeemPoints: number;
  redeemAmount: number;
};

export function parseLoyaltyConfigInput(value: unknown): LoyaltyConfigInput | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const { enabled, earnAmount, earnPoints, redeemPoints, redeemAmount } = input;
  if (typeof enabled !== "boolean" ||
    typeof earnAmount !== "number" || !Number.isFinite(earnAmount) || earnAmount <= 0 || earnAmount > 1000000 ||
    typeof earnPoints !== "number" || !Number.isInteger(earnPoints) || earnPoints < 1 || earnPoints > 100000 ||
    typeof redeemPoints !== "number" || !Number.isSafeInteger(redeemPoints) || redeemPoints < 1 || redeemPoints > 1000000 ||
    typeof redeemAmount !== "number" || !Number.isFinite(redeemAmount) || redeemAmount <= 0 || redeemAmount > 1000000) {
    return null;
  }
  return { enabled, earnAmount, earnPoints, redeemPoints, redeemAmount };
}

export function maximumLoyaltyRedeemPoints(
  availablePoints: number,
  eligibleAmount: number,
  redeemPoints: number,
  redeemAmount: number
) {
  if (!Number.isSafeInteger(availablePoints) || availablePoints <= 0 ||
    !Number.isFinite(eligibleAmount) || eligibleAmount <= 0 ||
    !Number.isSafeInteger(redeemPoints) || redeemPoints <= 0 ||
    !Number.isFinite(redeemAmount) || redeemAmount <= 0) return 0;
  const maxPointsForAmount = Math.floor(roundMoney(eligibleAmount) * redeemPoints / redeemAmount + Number.EPSILON);
  return Math.max(0, Math.min(availablePoints, maxPointsForAmount));
}

export function loyaltyDiscountForPoints(
  points: number,
  eligibleAmount: number,
  redeemPoints: number,
  redeemAmount: number
) {
  if (!Number.isSafeInteger(points) || points <= 0 ||
    !Number.isFinite(eligibleAmount) || eligibleAmount <= 0 ||
    !Number.isSafeInteger(redeemPoints) || redeemPoints <= 0 ||
    !Number.isFinite(redeemAmount) || redeemAmount <= 0) return 0;
  return roundMoney(Math.min(
    points * redeemAmount / redeemPoints,
    roundMoney(eligibleAmount)
  ));
}
