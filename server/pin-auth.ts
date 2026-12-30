import type { Express, Request, Response } from "express";
import type { DatabaseSync } from "node:sqlite";

type PinAuthUser = {
  id: number;
  name: string;
  username: string;
  role: "cashier";
  accessRoleId: string | null;
  isSuperadmin: number;
  pinHash: string;
};

type PinAuthStore = {
  id: number;
  name: string;
  address: string;
};

type PinLoginAttempt = {
  count: number;
  blockedUntil: number;
};

type PinAuthOptions = {
  db: DatabaseSync;
  attempts: Map<string, PinLoginAttempt>;
  verifyPin: (pin: string, encoded: string) => boolean;
  getStoresForUser: (userId: number, role: string, isSuperadmin: boolean) => PinAuthStore[];
  hasPosAccess: (user: PinAuthUser) => boolean;
  createSession: (req: Request, res: Response, user: PinAuthUser, storeId: number) => void;
};

export function registerPinLoginRoute(app: Express, options: PinAuthOptions) {
  const { db, attempts, verifyPin, getStoresForUser, hasPosAccess, createSession } = options;

  app.post("/api/auth/pin-login", (req: Request, res: Response) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const pin = typeof req.body?.pin === "string" ? req.body.pin : "";
    const requestedStoreId = req.body?.storeId === undefined || req.body.storeId === null || req.body.storeId === ""
      ? null
      : Number(req.body.storeId);
    if (!/^[A-Za-z0-9._-]{3,32}$/.test(username) ||
      (requestedStoreId !== null && (!Number.isSafeInteger(requestedStoreId) || requestedStoreId < 1))) {
      return res.status(401).json({ error: "El usuario o el PIN no son correctos." });
    }

    const attemptKey = `${req.ip || req.socket.remoteAddress || "unknown"}:${username.toLowerCase()}`;
    const attempt = attempts.get(attemptKey);
    if (attempt && attempt.blockedUntil > Date.now()) {
      res.setHeader("Retry-After", String(Math.ceil((attempt.blockedUntil - Date.now()) / 1000)));
      return res.status(429).json({ error: "Demasiados intentos. Espera antes de volver a intentarlo." });
    }

    const cashier = db.prepare(`
      SELECT u.id,u.name,u.username,u.role,u.access_role_id AS accessRoleId,
        u.is_superadmin AS isSuperadmin,pin.pin_hash AS pinHash
      FROM users u
      JOIN cashier_login_pins pin ON pin.user_id=u.id
      WHERE u.username=? COLLATE NOCASE AND u.role='cashier' AND u.active=1
    `).get(username) as PinAuthUser | undefined;

    if (!cashier || !/^\d{4,6}$/.test(pin) ||
      !options.verifyPin(pin, cashier.pinHash) || !hasPosAccess(cashier)) {
      const nextAttempt = attempt && attempt.blockedUntil === 0
        ? { count: attempt.count + 1, blockedUntil: 0 }
        : { count: 1, blockedUntil: 0 };
      if (nextAttempt.count >= 5) nextAttempt.blockedUntil = Date.now() + 15 * 60 * 1000;
      attempts.set(attemptKey, nextAttempt);
      if (nextAttempt.blockedUntil > Date.now()) {
        res.setHeader("Retry-After", String(Math.ceil((nextAttempt.blockedUntil - Date.now()) / 1000)));
        return res.status(429).json({ error: "Demasiados intentos. Espera antes de volver a intentarlo." });
      }
      return res.status(401).json({ error: "El usuario o el PIN no son correctos." });
    }

    attempts.delete(attemptKey);
    const accessibleStores = getStoresForUser(cashier.id, cashier.role, cashier.isSuperadmin === 1);
    if (accessibleStores.length === 0) {
      return res.status(403).json({ error: "No tienes sucursales activas asignadas." });
    }
    if (requestedStoreId === null && accessibleStores.length > 1) {
      return res.json({
        requiresStoreSelection: true,
        stores: accessibleStores.map(({ id, name }) => ({ id, name }))
      });
    }

    const storeId = requestedStoreId ?? accessibleStores[0].id;
    if (!accessibleStores.some((store) => store.id === storeId)) {
      return res.status(403).json({ error: "No tienes acceso a la sucursal seleccionada." });
    }

    createSession(req, res, cashier, storeId);
  });
}
