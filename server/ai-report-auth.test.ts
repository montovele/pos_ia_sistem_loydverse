import assert from "node:assert/strict";
import test from "node:test";
import {
  aiCredentialAllowsStore,
  findAiReportCredential,
  parseAiReportCredentials,
  parseReportStoreId
} from "./ai-report-auth";

const firstToken = "first-org-token-that-is-at-least-thirty-two-characters";
const secondToken = "second-org-token-that-is-at-least-thirty-two-characters";

test("AI report credentials require unique organization-scoped store grants", () => {
  const credentials = parseAiReportCredentials(JSON.stringify([
    { organization_id: "org-one", token: firstToken, store_ids: [1, 4] },
    { organization_id: "org-two", token: secondToken, store_ids: [8] }
  ]));

  assert.deepEqual(credentials.map(({ organizationId, storeIds }) => ({ organizationId, storeIds })), [
    { organizationId: "org-one", storeIds: [1, 4] },
    { organizationId: "org-two", storeIds: [8] }
  ]);
  assert.equal(findAiReportCredential(`Bearer ${firstToken}`, credentials)?.organizationId, "org-one");
  assert.equal(aiCredentialAllowsStore(credentials[0], 1), true);
  assert.equal(aiCredentialAllowsStore(credentials[0], 8), false);
  assert.equal(findAiReportCredential(`Bearer ${secondToken}`, credentials)?.organizationId, "org-two");
  assert.equal(aiCredentialAllowsStore(credentials[1], 1), false);
  assert.equal(aiCredentialAllowsStore(credentials[1], 8), true);
  assert.equal(findAiReportCredential(firstToken, credentials), null);
  assert.equal(findAiReportCredential("Bearer unknown-token", credentials), null);
});

test("AI report credentials reject invalid, duplicate, or unscoped entries", () => {
  assert.throws(() => parseAiReportCredentials("{"), /JSON válido/);
  assert.throws(() => parseAiReportCredentials(JSON.stringify([
    { organization_id: "org-one", token: firstToken, store_ids: [1] },
    { organization_id: "org-two", token: firstToken, store_ids: [2] }
  ])), /reutilizar tokens/);
  assert.throws(() => parseAiReportCredentials(JSON.stringify([
    { organization_id: "org-one", token: "short", store_ids: [] }
  ])), /alcance no válido/);
  assert.deepEqual(parseAiReportCredentials(undefined), []);
});

test("AI report store codes map only to positive numeric store IDs", () => {
  assert.equal(parseReportStoreId("SUC001"), 1);
  assert.equal(parseReportStoreId("SUC004"), 4);
  assert.equal(parseReportStoreId("other-store"), null);
  assert.equal(parseReportStoreId("SUC0"), null);
  assert.equal(parseReportStoreId("SUC9999999999999999"), null);
});
