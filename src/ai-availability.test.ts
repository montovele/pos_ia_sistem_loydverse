import assert from "node:assert/strict";
import test from "node:test";
import { canOpenView, canShowBackOfficePage } from "./ai-availability";

test("AI views and Back Office AI pages are unavailable until local IA is connected", () => {
  for (const availability of ["checking", "unavailable"] as const) {
    assert.equal(canOpenView("integrations", availability), false);
    assert.equal(canOpenView("backoffice-ai", availability), false);
    assert.equal(canOpenView("forecasts", availability), false);
    assert.equal(canShowBackOfficePage("production-engine", availability), false);
  }

  assert.equal(canOpenView("integrations", "connected"), true);
  assert.equal(canOpenView("backoffice-ai", "connected"), true);
  assert.equal(canOpenView("forecasts", "connected"), true);
  assert.equal(canShowBackOfficePage("production-engine", "connected"), true);
  assert.equal(canOpenView("reports", "unavailable"), true);
  assert.equal(canShowBackOfficePage("productions", "unavailable"), true);
});
