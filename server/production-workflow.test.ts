import assert from "node:assert/strict";
import test from "node:test";
import {
  isLoopbackCdpUrl,
  ProductionWorkflowError,
  validatePilotRecipe,
  type WorkflowProduct,
  type WorkflowRecipe
} from "./production-workflow";

const finishedProduct: WorkflowProduct = {
  id: 69,
  name: "Bolillo",
  sku: "10104",
  unitCode: "piece",
  stock: 22,
  active: 1
};
const batchProduct: WorkflowProduct = {
  id: 284,
  name: "Bolillo Batch",
  sku: "10226",
  unitCode: "kg",
  stock: 0.6,
  active: 1
};
const recipe: WorkflowRecipe = {
  id: 6,
  productId: finishedProduct.id,
  productName: finishedProduct.name,
  unitCode: "piece",
  active: 1,
  ingredients: [{
    productId: batchProduct.id,
    name: batchProduct.name,
    quantity: 0.1,
    unitCode: "kg"
  }]
};

test("CDP endpoint accepts only an explicit loopback HTTP address", () => {
  assert.equal(isLoopbackCdpUrl("http://127.0.0.1:9222"), true);
  assert.equal(isLoopbackCdpUrl("http://[::1]:9222"), true);
  assert.equal(isLoopbackCdpUrl("http://localhost:9222"), false);
  assert.equal(isLoopbackCdpUrl("http://192.168.1.20:9222"), false);
  assert.equal(isLoopbackCdpUrl("https://127.0.0.1:9222"), false);
  assert.equal(isLoopbackCdpUrl("http://127.0.0.1:9222/devtools"), false);
});

test("pilot preflight accepts only the verified Bolillo recipe", () => {
  assert.doesNotThrow(() => validatePilotRecipe(recipe, finishedProduct, batchProduct));
  assert.throws(
    () => validatePilotRecipe({ ...recipe, ingredients: [{ ...recipe.ingredients[0], quantity: 0.3 }] }, finishedProduct, batchProduct),
    (error: unknown) => error instanceof ProductionWorkflowError && /0\.1 kg/.test(error.message)
  );
  assert.throws(
    () => validatePilotRecipe({ ...recipe, ingredients: [...recipe.ingredients, { ...recipe.ingredients[0], productId: 7 }] }, finishedProduct, batchProduct),
    ProductionWorkflowError
  );
});
