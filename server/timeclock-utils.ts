export type ManualTimeClockEntry = {
  userId: number;
  storeId: number;
  clockedInAt: string;
  clockedOutAt: string;
};

export function validateManualTimeClockEntry(value: unknown, now = Date.now()):
  | { ok: true; value: ManualTimeClockEntry }
  | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Los datos de la tarjeta no son válidos." };
  }
  const input = value as Record<string, unknown>;
  if (!Number.isSafeInteger(input.userId) || Number(input.userId) < 1 ||
    !Number.isSafeInteger(input.storeId) || Number(input.storeId) < 1) {
    return { ok: false, error: "Selecciona un empleado y una sucursal válidos." };
  }
  if (typeof input.clockedInAt !== "string" || typeof input.clockedOutAt !== "string") {
    return { ok: false, error: "Indica la fecha y hora de entrada y salida." };
  }
  const start = Date.parse(input.clockedInAt);
  const end = Date.parse(input.clockedOutAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return { ok: false, error: "La fecha u hora de la tarjeta no es válida." };
  }
  if (end <= start) {
    return { ok: false, error: "La salida debe ser posterior a la entrada." };
  }
  if (end > now) {
    return { ok: false, error: "No se pueden registrar tarjetas con salida futura." };
  }
  return {
    ok: true,
    value: {
      userId: Number(input.userId),
      storeId: Number(input.storeId),
      clockedInAt: new Date(start).toISOString(),
      clockedOutAt: new Date(end).toISOString()
    }
  };
}

export function timeClockIntervalsOverlap(
  firstStart: string,
  firstEnd: string | null,
  secondStart: string,
  secondEnd: string | null
) {
  const firstStartAt = Date.parse(firstStart);
  const firstEndAt = firstEnd === null ? Number.POSITIVE_INFINITY : Date.parse(firstEnd);
  const secondStartAt = Date.parse(secondStart);
  const secondEndAt = secondEnd === null ? Number.POSITIVE_INFINITY : Date.parse(secondEnd);
  if (!Number.isFinite(firstStartAt) || !Number.isFinite(secondStartAt) ||
    (!Number.isFinite(firstEndAt) && firstEndAt !== Number.POSITIVE_INFINITY) ||
    (!Number.isFinite(secondEndAt) && secondEndAt !== Number.POSITIVE_INFINITY) ||
    firstEndAt < firstStartAt || secondEndAt < secondStartAt) {
    throw new Error("La tarjeta de asistencia contiene una fecha no válida.");
  }
  return firstStartAt < secondEndAt && secondStartAt < firstEndAt;
}

export function calculateWorkedMinutes(clockInAt: string, clockOutAt: string | null, now = Date.now()) {
  const start = Date.parse(clockInAt);
  const end = clockOutAt === null ? now : Date.parse(clockOutAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new Error("La entrada de asistencia contiene una fecha no válida.");
  }
  if (end < start) {
    throw new Error("La hora de salida no puede ser anterior a la hora de entrada.");
  }
  return Math.floor((end - start) / 60000);
}
