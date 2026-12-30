import assert from "node:assert/strict";
import test from "node:test";
import { saasFeatureNoticeAppliesToView } from "./saas-feature-notice";

test("feature notices are limited to the view that uses the denied entitlement", () => {
  assert.equal(saasFeatureNoticeAppliesToView("reports.advanced", "reports"), true);
  assert.equal(saasFeatureNoticeAppliesToView("reports.advanced", "pos"), false);
  assert.equal(saasFeatureNoticeAppliesToView("catalog.management", "customers"), false);
  assert.equal(saasFeatureNoticeAppliesToView("catalog.management", "items"), true);
});

test("back-office access notices do not appear in POS or subscription views", () => {
  assert.equal(saasFeatureNoticeAppliesToView("backoffice.access", "settings"), true);
  assert.equal(saasFeatureNoticeAppliesToView("backoffice.access", "pos"), false);
  assert.equal(saasFeatureNoticeAppliesToView("backoffice.access", "subscription"), false);
  assert.equal(saasFeatureNoticeAppliesToView("unknown.entitlement", "reports"), false);
});
