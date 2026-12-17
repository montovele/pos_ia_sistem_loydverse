import assert from "node:assert/strict";
import test from "node:test";
import { forecastSeries } from "./forecast-utils";

test("forecast uses recent daily history and returns both requested horizons", () => {
  const points = Array.from({ length: 56 }, (_, index) => {
    const date = new Date("2026-01-01T00:00:00.000Z");
    date.setUTCDate(date.getUTCDate() + index);
    return { date: date.toISOString().slice(0, 10), value: 10 };
  });

  const result = forecastSeries(points, "2026-02-26");

  assert.equal(result.historyDays, 56);
  assert.equal(result.activeDays, 56);
  assert.equal(result.confidence, "high");
  assert.equal(result.projections[7].total, 70);
  assert.equal(result.projections[30].total, 300);
});

test("forecast reports insufficient history instead of inventing activity", () => {
  const result = forecastSeries([], "2026-02-26");

  assert.equal(result.confidence, "insufficient");
  assert.equal(result.historyAveragePerDay, 0);
  assert.equal(result.projections[7].total, 0);
  assert.equal(result.projections[30].total, 0);
});

test("forecast marks sparse history with lower confidence", () => {
  const points = Array.from({ length: 14 }, (_, index) => {
    const date = new Date("2026-02-12T00:00:00.000Z");
    date.setUTCDate(date.getUTCDate() + index);
    return { date: date.toISOString().slice(0, 10), value: 10 };
  });

  const result = forecastSeries(points, "2026-02-26");

  assert.equal(result.activeDays, 14);
  assert.equal(result.confidence, "medium");
});

test("cash-flow forecasts preserve negative net days", () => {
  const points = Array.from({ length: 56 }, (_, index) => {
    const date = new Date("2026-01-01T00:00:00.000Z");
    date.setUTCDate(date.getUTCDate() + index);
    return { date: date.toISOString().slice(0, 10), value: -5 };
  });

  const result = forecastSeries(points, "2026-02-26", true);

  assert.equal(result.historyAveragePerDay, -5);
  assert.equal(result.projections[7].total, -35);
  assert.equal(result.projections[30].total, -150);
});

test("forecast rejects an invalid reference date", () => {
  assert.throws(() => forecastSeries([], "2026-02-30"), /fecha de referencia/);
});
