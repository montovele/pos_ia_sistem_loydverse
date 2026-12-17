import assert from "node:assert/strict";
import test from "node:test";
import {
  canManageEmployeeWithinScope,
  filterManageableEmployees,
  planEmployeeStatusChange
} from "./employee-access";

test("admin can manage employees across roles and branches", () => {
  assert.equal(canManageEmployeeWithinScope("admin", "manager", [2, 3], 1), true);
});

test("delegated employee management is limited to cashiers exclusive to the active branch", () => {
  assert.equal(canManageEmployeeWithinScope("manager", "cashier", [2], 2), true);
  assert.equal(canManageEmployeeWithinScope("manager", "cashier", [3], 2), false);
  assert.equal(canManageEmployeeWithinScope("manager", "cashier", [2, 3], 2), false);
  assert.equal(canManageEmployeeWithinScope("manager", "manager", [2], 2), false);
});

test("employee listings apply the same branch scope while admin retains global visibility", () => {
  const employees = [
    { id: 1, role: "cashier", storeIds: [2] },
    { id: 2, role: "cashier", storeIds: [3] },
    { id: 3, role: "cashier", storeIds: [2, 3] },
    { id: 4, role: "manager", storeIds: [2] }
  ];

  assert.deepEqual(filterManageableEmployees(employees, "manager", 2).map(({ id }) => id), [1]);
  assert.deepEqual(filterManageableEmployees(employees, "admin", 2).map(({ id }) => id), [1, 2, 3, 4]);
});

test("bulk employee status change validates unique IDs and boolean target state", () => {
  const employees = [
    { id: 1, name: "Ana", role: "admin", active: 1, storeIds: [] },
    { id: 2, name: "Luis", role: "cashier", active: 0, storeIds: [2] }
  ];

  assert.equal(planEmployeeStatusChange([], true, employees, "admin", 2).ok, false);
  assert.equal(planEmployeeStatusChange([2, 2], true, employees, "admin", 2).ok, false);
  assert.equal(planEmployeeStatusChange([2], "true", employees, "admin", 2).ok, false);
  assert.equal(
    planEmployeeStatusChange(Array.from({ length: 101 }, (_, index) => index + 1), true, employees, "admin", 2).ok,
    false
  );
});

test("bulk employee status change enforces manager branch scope", () => {
  const employees = [
    { id: 3, name: "Ana", role: "admin", active: 1, storeIds: [] },
    { id: 1, name: "Luis", role: "cashier", active: 1, storeIds: [2] },
    { id: 2, name: "Marta", role: "cashier", active: 1, storeIds: [3] }
  ];

  assert.equal(planEmployeeStatusChange([1], false, employees, "manager", 2).ok, true);
  const outOfScope = planEmployeeStatusChange([2], false, employees, "manager", 2);
  assert.equal(outOfScope.ok, false);
  if (!outOfScope.ok) assert.equal(outOfScope.status, 404);
});

test("bulk employee deactivation cannot remove the last active administrator", () => {
  const onlyAdmin = [
    { id: 1, name: "Ana", role: "admin", active: 1, storeIds: [] },
    { id: 2, name: "Luis", role: "cashier", active: 1, storeIds: [2] }
  ];
  const blocked = planEmployeeStatusChange([1], false, onlyAdmin, "admin", 2);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.status, 409);

  const twoAdmins = [
    ...onlyAdmin,
    { id: 3, name: "Eva", role: "admin", active: 1, storeIds: [] }
  ];
  assert.equal(planEmployeeStatusChange([1], false, twoAdmins, "admin", 2).ok, true);
});
