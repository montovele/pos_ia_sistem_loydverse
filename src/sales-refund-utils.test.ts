import assert from "node:assert/strict";
import test from "node:test";
import { allocateRefundPayments, validateRefundPaymentAllocations } from "./sales-refund-utils";

test("refund allocations preserve custom payment method names", () => {
  assert.deepEqual(allocateRefundPayments(30, [
    { method: "Transferencia", amount: 10 },
    { method: "Cash", amount: 20 }
  ]), [
    { method: "Cash", amount: 20 },
    { method: "Transferencia", amount: 10 }
  ]);
  assert.deepEqual(validateRefundPaymentAllocations([
    { method: "Transferencia", amount: 10 },
    { method: "Cash", amount: 20 }
  ], 30, new Set(["Cash", "Transferencia"])), {
    ok: true,
    value: [
      { method: "Cash", amount: 20 },
      { method: "Transferencia", amount: 10 }
    ]
  });
  assert.equal(validateRefundPaymentAllocations([
    { method: "No autorizado", amount: 30 }
  ], 30, new Set(["Cash", "Transferencia"])).ok, false);
});
