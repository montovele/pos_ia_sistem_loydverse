export type ForecastConfidence = "high" | "medium" | "low" | "insufficient";
export type ForecastHorizon = 7 | 30;

export type ForecastPoint = {
  date: string;
  value: number;
};

export type ForecastProjection = {
  total: number;
  averagePerDay: number;
};

export type ForecastSeries = {
  historyDays: number;
  activeDays: number;
  confidence: ForecastConfidence;
  historyAveragePerDay: number;
  trendPercent: number;
  projections: Record<ForecastHorizon, ForecastProjection>;
};

const HISTORY_DAYS = 56;

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function round(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function forecastSeries(
  points: ForecastPoint[],
  referenceDate: string,
  allowNegative = false
): ForecastSeries {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(referenceDate)) {
    throw new Error("La fecha de referencia del pronóstico no es válida.");
  }
  const reference = new Date(`${referenceDate}T00:00:00.000Z`);
  if (Number.isNaN(reference.getTime()) || dateKey(reference) !== referenceDate) {
    throw new Error("La fecha de referencia del pronóstico no es válida.");
  }

  const start = new Date(reference);
  start.setUTCDate(start.getUTCDate() - HISTORY_DAYS);
  const byDate = new Map<string, number>();
  for (const point of points) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(point.date) || !Number.isFinite(point.value)) continue;
    byDate.set(point.date, (byDate.get(point.date) || 0) + point.value);
  }

  const history = Array.from({ length: HISTORY_DAYS }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + index);
    const value = byDate.get(dateKey(date)) || 0;
    return allowNegative ? value : Math.max(0, value);
  });
  const activeDays = history.filter((value) => value !== 0).length;
  const last28 = history.slice(-28);
  const previous14 = history.slice(-28, -14);
  const recent14 = history.slice(-14);
  const average = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const baseline = average(last28);
  const previousAverage = average(previous14);
  const recentAverage = average(recent14);
  const trendPercent = previousAverage === 0
    ? 0
    : round(((recentAverage - previousAverage) / Math.abs(previousAverage)) * 100);
  const confidence: ForecastConfidence = activeDays >= 35
    ? "high"
    : activeDays >= 14
      ? "medium"
      : activeDays > 0 ? "low" : "insufficient";

  const weekdayValues = Array.from({ length: 7 }, () => [] as number[]);
  for (let index = 0; index < history.length; index += 1) {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + index);
    weekdayValues[date.getUTCDay()].push(history[index]);
  }
  const overallAverage = average(history);
  const recentDifferencePerDay = (recentAverage - previousAverage) / 14;
  const trendLimit = Math.max(Math.abs(previousAverage), Math.abs(recentAverage), 1) * 0.02;
  const boundedTrend = clamp(recentDifferencePerDay, -trendLimit, trendLimit);

  const forecasts = (horizon: ForecastHorizon): ForecastProjection => {
    let total = 0;
    for (let offset = 1; offset <= horizon; offset += 1) {
      const date = new Date(reference);
      date.setUTCDate(date.getUTCDate() + offset);
      const weekday = weekdayValues[date.getUTCDay()];
      const weekdayAverage = average(weekday);
      if (allowNegative) {
        const seasonalAdjustment = weekday.length >= 4 ? weekdayAverage - overallAverage : 0;
        total += baseline + seasonalAdjustment + boundedTrend * offset;
      } else {
        const seasonalFactor = overallAverage > 0 && weekday.length >= 4
          ? clamp(weekdayAverage / overallAverage, 0, 2)
          : 1;
        const trendFactor = clamp(1 + (boundedTrend / Math.max(baseline, 1)) * offset, 0.5, 1.5);
        total += Math.max(0, baseline * seasonalFactor * trendFactor);
      }
    }
    return {
      total: round(total),
      averagePerDay: round(total / horizon)
    };
  };

  return {
    historyDays: HISTORY_DAYS,
    activeDays,
    confidence,
    historyAveragePerDay: round(baseline),
    trendPercent,
    projections: {
      7: forecasts(7),
      30: forecasts(30)
    }
  };
}
