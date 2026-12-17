import assert from "node:assert/strict";
import test from "node:test";
import { parseApplicationErrorPayload } from "./app-error-logs";

test("validates and redacts secrets from application error reports", () => {
  const parsed = parseApplicationErrorPayload({
    source: "window",
    platform: "android",
    message: "Authorization: Bearer abc123 failed for https://pos.test/api?token=hidden access_token=hidden",
    stack: "Error: password=secret"
  });

  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(
    parsed.value.message,
    "Authorization: [redacted] failed for https://pos.test/api?[redacted] access_token=[redacted]"
  );
  assert.equal(parsed.value.stack, "Error: password=[redacted]");
});

test("accepts native Android dialog errors", () => {
  const parsed = parseApplicationErrorPayload({
    source: "android-native",
    platform: "android",
    message: "No se concedió permiso para la impresora USB."
  });

  assert.equal(parsed.ok, true);
});

test("rejects invalid error sources and empty messages", () => {
  assert.equal(parseApplicationErrorPayload({
    source: "unknown",
    platform: "android",
    message: "failure"
  }).ok, false);
  assert.equal(parseApplicationErrorPayload({
    source: "promise",
    platform: "web",
    message: "  "
  }).ok, false);
});

test("limits the length of error messages and stacks", () => {
  const parsed = parseApplicationErrorPayload({
    source: "vue",
    platform: "web",
    message: "m".repeat(1500),
    stack: "s".repeat(7000)
  });

  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.value.message.length, 1200);
  assert.equal(parsed.value.stack?.length, 6000);
});
