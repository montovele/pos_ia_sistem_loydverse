import assert from "node:assert/strict";
import test from "node:test";
import { isDailyBackupDue, isSnapshotExpired, localDateBounds, localDateKey } from "./backup-utils";

test("daily scheduler runs once after the configured local time", () => {
  const before = new Date(2026, 10, 25, 22, 59);
  const due = new Date(2026, 10, 25, 23, 0);
  assert.equal(isDailyBackupDue(before, "23:00", null), false);
  assert.equal(isDailyBackupDue(due, "23:00", null), true);
  assert.equal(isDailyBackupDue(due, "23:00", "2026-11-25"), false);
});

test("local date bounds preserve calendar-day boundaries across timezone offsets", () => {
  const bounds = localDateBounds("2026-11-25");
  assert.equal(localDateKey(new Date(bounds.start)), "2026-11-25");
  assert.equal(localDateKey(new Date(new Date(bounds.end).getTime() - 1)), "2026-11-25");
  assert.throws(() => localDateBounds("2026-02-30"), /Fecha inválida/);
});

test("snapshot retention expires only dates older than the 90-day cutoff", () => {
  assert.equal(isSnapshotExpired("2026-08-27", "2026-11-25", 90), false);
  assert.equal(isSnapshotExpired("2026-08-26", "2026-11-25", 90), true);
  assert.equal(isSnapshotExpired("not-a-date", "2026-11-25", 90), false);
});
