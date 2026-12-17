import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  calculateWorkedMinutes,
  timeClockIntervalsOverlap,
  validateManualTimeClockEntry
} from "./timeclock-utils";

test("worked time uses complete minutes and supports open entries", () => {
  assert.equal(
    calculateWorkedMinutes("2026-12-03T08:00:00.000Z", "2026-12-03T16:30:59.000Z"),
    510
  );
  assert.equal(
    calculateWorkedMinutes("2026-12-03T08:00:00.000Z", null, Date.parse("2026-12-03T09:15:00.000Z")),
    75
  );
});

test("worked time rejects invalid or reversed timestamps", () => {
  assert.throws(() => calculateWorkedMinutes("not-a-date", null), /fecha no válida/);
  assert.throws(() =>
    calculateWorkedMinutes("2026-12-03T10:00:00.000Z", "2026-12-03T09:00:00.000Z"),
  /anterior a la hora de entrada/);
});

test("SQLite attendance totals preserve exact-minute boundaries", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE time_clock_entries(
        user_id INTEGER,
        store_id INTEGER,
        store_name TEXT,
        clocked_in_at TEXT,
        clocked_out_at TEXT
      );
      INSERT INTO time_clock_entries VALUES
        (1,1,'Main','2026-12-03T08:00:00.000Z','2026-12-03T09:00:00.000Z'),
        (1,1,'Main','2026-12-03T08:00:00.000Z','2026-12-03T08:59:59.999Z'),
        (1,2,'Patio','2026-12-03T08:00:00.000Z','2026-12-03T09:00:00.000Z');
    `);
    const totals = db.prepare(`
      SELECT entry.user_id AS userId,entry.store_id AS storeId,entry.store_name AS storeName,
        COUNT(*) AS entryCount,
        SUM(CAST(ROUND((julianday(COALESCE(entry.clocked_out_at,?))-julianday(entry.clocked_in_at))*86400000.0)/60000 AS INTEGER)) AS durationMinutes
      FROM time_clock_entries entry
      GROUP BY entry.user_id,entry.store_id,entry.store_name
      ORDER BY entry.user_id,entry.store_id
    `).all("2026-12-03T10:00:00.000Z") as Array<{
      userId: number; storeId: number; storeName: string; entryCount: number; durationMinutes: number;
    }>;

    assert.deepEqual(totals.map(({ userId, storeId, storeName, entryCount, durationMinutes }) =>
      ({ userId, storeId, storeName, entryCount, durationMinutes })), [
      { userId: 1, storeId: 1, storeName: "Main", entryCount: 2, durationMinutes: 119 },
      { userId: 1, storeId: 2, storeName: "Patio", entryCount: 1, durationMinutes: 60 }
    ]);
  } finally {
    db.close();
  }
});

test("manual attendance cards require a valid closed interval ending in the past", () => {
  assert.deepEqual(validateManualTimeClockEntry({
    userId: 7,
    storeId: 3,
    clockedInAt: "2026-12-08T16:00:00.000Z",
    clockedOutAt: "2026-12-08T21:00:00.000Z"
  }, Date.parse("2026-12-09T00:00:00.000Z")), {
    ok: true,
    value: {
      userId: 7,
      storeId: 3,
      clockedInAt: "2026-12-08T16:00:00.000Z",
      clockedOutAt: "2026-12-08T21:00:00.000Z"
    }
  });
  assert.equal(validateManualTimeClockEntry({
    userId: 7,
    storeId: 3,
    clockedInAt: "2026-12-08T16:00:00.000Z",
    clockedOutAt: "2026-12-08T15:00:00.000Z"
  }, Date.parse("2026-12-09T00:00:00.000Z")).ok, false);
  assert.equal(validateManualTimeClockEntry({
    userId: 7,
    storeId: 3,
    clockedInAt: "2026-12-08T16:00:00.000Z",
    clockedOutAt: "2026-12-09T01:00:00.000Z"
  }, Date.parse("2026-12-09T00:00:00.000Z")).ok, false);
});

test("attendance intervals permit adjacent cards but reject overlapping or open records", () => {
  assert.equal(timeClockIntervalsOverlap(
    "2026-12-08T08:00:00.000Z", "2026-12-08T12:00:00.000Z",
    "2026-12-08T12:00:00.000Z", "2026-12-08T16:00:00.000Z"
  ), false);
  assert.equal(timeClockIntervalsOverlap(
    "2026-12-08T08:00:00.000Z", "2026-12-08T12:00:00.000Z",
    "2026-12-08T11:59:00.000Z", "2026-12-08T16:00:00.000Z"
  ), true);
  assert.equal(timeClockIntervalsOverlap(
    "2026-12-08T08:00:00.000Z", null,
    "2026-12-08T09:00:00.000Z", "2026-12-08T10:00:00.000Z"
  ), true);
});
