import assert from "node:assert/strict";
import test from "node:test";
import {
  decryptLoyverseSecret,
  encryptLoyverseSecret,
  exchangeLoyverseAuthorizationCode,
  externalLoyverseId,
  fetchLoyverseResourcePages,
  serializeLoyverseRecord
} from "./loyverse-api";

const encryptionKey = Buffer.alloc(32, 7).toString("base64");

test("Loyverse secrets are encrypted with authenticated, non-repeating ciphertext", () => {
  const first = encryptLoyverseSecret("refresh-secret", encryptionKey);
  const second = encryptLoyverseSecret("refresh-secret", encryptionKey);
  assert.notEqual(first, second);
  assert.equal(decryptLoyverseSecret(first, encryptionKey), "refresh-secret");
  const [iv, tag, data] = first.split(".");
  assert.throws(() => decryptLoyverseSecret(`${iv}.${tag[0] === "A" ? "B" : "A"}${tag.slice(1)}.${data}`, encryptionKey));
  assert.throws(() => encryptLoyverseSecret("value", "invalid-key"));
});

test("OAuth exchanges the authorization code only through the server token endpoint", async () => {
  let requestUrl = "";
  const requestBodies: URLSearchParams[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    requestUrl = String(input);
    requestBodies.push(new URLSearchParams(String(init?.body)));
    return new Response(JSON.stringify({
      access_token: "access",
      refresh_token: "refresh",
      expires_in: 3600,
      scope: "ITEMS_READ"
    }), { status: 200 });
  };
  const token = await exchangeLoyverseAuthorizationCode({
    clientId: "client",
    clientSecret: "server-secret",
    redirectUri: "https://pos.example/api/loyverse/oauth/callback",
    code: "authorization-code"
  }, fetcher);
  const requestBody = requestBodies[0];
  assert.ok(requestBody);
  assert.equal(requestUrl, "https://api.loyverse.com/oauth/token");
  assert.equal(requestBody?.get("grant_type"), "authorization_code");
  assert.equal(requestBody?.get("code"), "authorization-code");
  assert.equal(requestBody?.get("client_secret"), "server-secret");
  assert.deepEqual(token, { accessToken: "access", refreshToken: "refresh", expiresIn: 3600, scope: "ITEMS_READ" });
});

test("paginated resources follow cursors and preserve their remote records", async () => {
  const requests: URL[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    requests.push(url);
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-access");
    const body = url.searchParams.get("cursor")
      ? { items: [{ id: "two" }] }
      : { items: [{ id: "one" }], cursor: "next-page" };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  const resource = {
    id: "items", label: "Artículos", path: "/items", collectionKey: "items", paginated: true, showDeleted: true
  };
  const pages = [];
  for await (const page of fetchLoyverseResourcePages(resource, "test-access", fetcher)) pages.push(page);
  assert.deepEqual(pages, [[{ id: "one" }], [{ id: "two" }]]);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].searchParams.get("limit"), "250");
  assert.equal(requests[0].searchParams.get("show_deleted"), "true");
  assert.equal(requests[1].searchParams.get("cursor"), "next-page");
});

test("non-paginated resources do not receive unsupported pagination parameters", async () => {
  const requestUrls: URL[] = [];
  const fetcher: typeof fetch = async (input) => {
    requestUrls.push(new URL(input instanceof Request ? input.url : String(input)));
    return new Response(JSON.stringify([{ id: "cash" }]), { status: 200 });
  };
  const resource = { id: "webhooks", label: "Webhooks", path: "/webhooks/", collectionKey: "webhooks" };
  const pages = [];
  for await (const page of fetchLoyverseResourcePages(resource, "test-access", fetcher)) pages.push(page);
  assert.deepEqual(pages, [[{ id: "cash" }]]);
  const requestUrl = requestUrls[0];
  assert.ok(requestUrl);
  assert.equal(requestUrl.search, "");
});

test("resource identifiers and receipt snapshots are stable and omit payment details", () => {
  assert.equal(externalLoyverseId("inventory_levels", { variant_id: "v-1", store_id: "s-2" }), "v-1:s-2");
  assert.equal(externalLoyverseId("variants", { variant_id: "v-1", item_id: "i-1" }), "v-1");
  assert.equal(externalLoyverseId("receipts", { receipt_number: "R-100" }), "R-100");
  assert.equal(externalLoyverseId("merchant", { business_name: "Store" }), "merchant");
  assert.equal(
    serializeLoyverseRecord("receipts", {
      receipt_number: "R-100",
      payments: [{ payment_details: { card_number: "masked", authorization_code: "private" }, amount: 10 }]
    }),
    JSON.stringify({ receipt_number: "R-100", payments: [{ amount: 10 }] })
  );
  assert.throws(() => externalLoyverseId("items", { name: "missing id" }));
});
