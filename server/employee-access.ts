export function canManageEmployeeWithinScope(
  actorRole: string,
  employeeRole: string,
  employeeStoreIds: readonly number[],
  currentStoreId: number
) {
  return actorRole === "admin" ||
    (employeeRole === "cashier" &&
      employeeStoreIds.length === 1 &&
      employeeStoreIds[0] === currentStoreId);
}

export function filterManageableEmployees<T extends { role: string; storeIds: readonly number[] }>(
  employees: readonly T[],
  actorRole: string,
  currentStoreId: number
) {
  return employees.filter((employee) =>
    canManageEmployeeWithinScope(actorRole, employee.role, employee.storeIds, currentStoreId)
  );
}

export interface EmployeeStatusCandidate {
  id: number;
  name: string;
  role: string;
  active: number;
  storeIds: readonly number[];
}

export type EmployeeStatusChangePlan =
  | {
      ok: true;
      employeeIds: number[];
      active: boolean;
      employees: EmployeeStatusCandidate[];
    }
  | {
      ok: false;
      status: 400 | 404 | 409;
      error: string;
    };

export function planEmployeeStatusChange(
  employeeIds: unknown,
  active: unknown,
  employees: readonly EmployeeStatusCandidate[],
  actorRole: string,
  currentStoreId: number
): EmployeeStatusChangePlan {
  if (
    !Array.isArray(employeeIds) ||
    employeeIds.length < 1 ||
    employeeIds.length > 100 ||
    !employeeIds.every((id) => Number.isSafeInteger(id) && id > 0) ||
    new Set(employeeIds).size !== employeeIds.length
  ) {
    return { ok: false, status: 400, error: "Selecciona entre 1 y 100 empleados con identificadores válidos y únicos." };
  }
  if (typeof active !== "boolean") {
    return { ok: false, status: 400, error: "El estado solicitado no es válido." };
  }

  const employeesById = new Map(employees.map((employee) => [employee.id, employee]));
  const selectedEmployees: EmployeeStatusCandidate[] = [];
  for (const id of employeeIds as number[]) {
    const employee = employeesById.get(id);
    if (
      !employee ||
      !canManageEmployeeWithinScope(actorRole, employee.role, employee.storeIds, currentStoreId)
    ) {
      return { ok: false, status: 404, error: "No se encontraron todos los empleados seleccionados." };
    }
    selectedEmployees.push(employee);
  }

  if (!active) {
    const selectedIds = new Set(employeeIds as number[]);
    const remainingActiveAdmins = employees.filter((employee) =>
      employee.role === "admin" &&
      employee.active === 1 &&
      !(selectedIds.has(employee.id))
    ).length;
    if (remainingActiveAdmins === 0) {
      return { ok: false, status: 409, error: "Debe permanecer al menos un administrador activo." };
    }
  }

  return {
    ok: true,
    employeeIds: employeeIds as number[],
    active,
    employees: selectedEmployees
  };
}
