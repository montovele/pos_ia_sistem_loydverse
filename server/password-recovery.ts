import { randomInt } from "node:crypto";
import type { Express, Request, Response } from "express";
import type { DatabaseSync } from "node:sqlite";
import { initializeEmailDeliveryLogSchema, recordEmailDeliveryLog } from "./email-delivery-logs";

type SessionRecord = { userId: number; storeId: number; expiresAt: number; posMode: boolean };
type PasswordRecoveryOptions = {
  db: DatabaseSync;
  sessions: Map<string, SessionRecord>;
  hashPassword: (password: string) => string;
  verifyPassword: (password: string, encoded: string) => boolean;
  sendVerificationCode: (to: string, code: string) => Promise<unknown>;
  emailConfigured: boolean;
  audit?: (userId: number | undefined, action: string, entityType: string, entityId: string, metadata?: unknown) => void;
};

const requestMessage = "Si los datos coinciden con una cuenta activa, recibirás un código en el correo registrado.";
const invalidCodeMessage = "El código no es válido o expiró. Solicita uno nuevo e inténtalo otra vez.";
const requestWindowMs = 15 * 60 * 1000;
const requestLimit = 5;
const recoveryWindowMs = 10 * 60 * 1000;
const resendDelayMs = 60 * 1000;
const maxCodeAttempts = 5;
const maxTrackedRecoveryIps = 10_000;

function isValidIdentity(username: string, email: string) {
  return /^[A-Za-z0-9._-]{3,32}$/.test(username) &&
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function responseError(error: unknown) {
  if (!error || typeof error !== "object") return { errorType: typeof error };
  const detail = error as { name?: unknown; code?: unknown; responseCode?: unknown; command?: unknown };
  return {
    errorType: typeof detail.name === "string" ? detail.name : "Error",
    errorCode: typeof detail.code === "string" ? detail.code : undefined,
    responseCode: typeof detail.responseCode === "number" ? detail.responseCode : undefined,
    command: typeof detail.command === "string" ? detail.command : undefined
  };
}

export function registerPasswordRecoveryRoutes(app: Express, options: PasswordRecoveryOptions) {
  const { db, sessions, hashPassword, verifyPassword, sendVerificationCode, emailConfigured, audit } = options;
  initializeEmailDeliveryLogSchema(db);
  const requestAttempts = new Map<string, { count: number; resetAt: number }>();
  let nextRateLimitCleanupAt = 0;
  const isRecoveryRequestRateLimited = (req: Request) => {
    const now = Date.now();
    if (now >= nextRateLimitCleanupAt) {
      for (const [ip, attempt] of requestAttempts) {
        if (attempt.resetAt <= now) requestAttempts.delete(ip);
      }
      nextRateLimitCleanupAt = now + 60_000;
    }
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const current = requestAttempts.get(key);
    if (!current || current.resetAt <= now) {
      if (!current && requestAttempts.size >= maxTrackedRecoveryIps) return true;
      requestAttempts.set(key, { count: 1, resetAt: now + requestWindowMs });
      return false;
    }
    if (current.count >= requestLimit) return true;
    current.count += 1;
    return false;
  };

  app.post("/api/auth/recovery/request", async (req: Request, res: Response) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!isValidIdentity(username, email)) {
      return res.status(400).json({ error: "Ingresa un nombre de usuario y correo válidos." });
    }
    if (!emailConfigured) {
      return res.status(503).json({ error: "La recuperación por correo no está configurada. Contacta al administrador del sistema." });
    }

    if (isRecoveryRequestRateLimited(req)) {
      return res.status(202).json({ message: requestMessage });
    }

    const user = db.prepare(`
      SELECT id FROM users
      WHERE username=? COLLATE NOCASE AND email=? COLLATE NOCASE
        AND active=1 AND email_verified_at IS NOT NULL
    `).get(username, email) as { id: number } | undefined;
    if (!user) return res.status(202).json({ message: requestMessage });

    const now = new Date();
    const existing = db.prepare("SELECT requested_at FROM password_recovery_codes WHERE user_id=?")
      .get(user.id) as { requested_at: string } | undefined;
    if (existing && now.getTime() - Date.parse(existing.requested_at) < resendDelayMs) {
      return res.status(202).json({ message: requestMessage });
    }

    const code = String(randomInt(100000, 1000000));
    const codeHash = hashPassword(code);
    db.prepare(`
      INSERT INTO password_recovery_codes(user_id,code_hash,requested_at,expires_at,failed_attempts)
      VALUES(?,?,?,?,0)
      ON CONFLICT(user_id) DO UPDATE SET
        code_hash=excluded.code_hash,
        requested_at=excluded.requested_at,
        expires_at=excluded.expires_at,
        failed_attempts=0
    `).run(
      user.id,
      codeHash,
      now.toISOString(),
      new Date(now.getTime() + recoveryWindowMs).toISOString()
    );

    try {
      await sendVerificationCode(email, code);
      recordEmailDeliveryLog(db, { kind: "password-recovery", outcome: "accepted", referenceId: user.id });
    } catch (error) {
      recordEmailDeliveryLog(db, { kind: "password-recovery", outcome: "failed", referenceId: user.id, error });
      db.prepare(`
        UPDATE password_recovery_codes SET code_hash='',expires_at=?
        WHERE user_id=? AND code_hash=?
      `).run(now.toISOString(), user.id, codeHash);
      console.error("Password recovery email delivery failed", { userId: user.id, ...responseError(error) });
    }
    return res.status(202).json({ message: requestMessage });
  });

  app.post("/api/auth/recovery/reset", (req: Request, res: Response) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!isValidIdentity(username, email) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: invalidCodeMessage });
    }
    if (password.length < 12 || password.length > 128) {
      return res.status(400).json({ error: "La nueva contraseña debe tener entre 12 y 128 caracteres." });
    }

    db.exec("BEGIN IMMEDIATE");
    let userId: number;
    let revokedSessionIds: string[];
    try {
      const recovery = db.prepare(`
        SELECT u.id,r.code_hash,r.expires_at,r.failed_attempts
        FROM users u
        JOIN password_recovery_codes r ON r.user_id=u.id
        WHERE u.username=? COLLATE NOCASE AND u.email=? COLLATE NOCASE
          AND u.active=1 AND u.email_verified_at IS NOT NULL
      `).get(username, email) as {
        id: number;
        code_hash: string;
        expires_at: string;
        failed_attempts: number;
      } | undefined;
      const expiresAt = recovery ? Date.parse(recovery.expires_at) : Number.NaN;

      if (!recovery || !recovery.code_hash || !Number.isFinite(expiresAt) || expiresAt <= Date.now() ||
        recovery.failed_attempts >= maxCodeAttempts) {
        if (recovery) db.prepare("DELETE FROM password_recovery_codes WHERE user_id=?").run(recovery.id);
        db.exec("COMMIT");
        return res.status(400).json({ error: invalidCodeMessage });
      }

      if (!verifyPassword(code, recovery.code_hash)) {
        const nextAttempts = recovery.failed_attempts + 1;
        if (nextAttempts >= maxCodeAttempts) {
          db.prepare("UPDATE password_recovery_codes SET code_hash='',failed_attempts=? WHERE user_id=?")
            .run(nextAttempts, recovery.id);
        } else {
          db.prepare("UPDATE password_recovery_codes SET failed_attempts=? WHERE user_id=?")
            .run(nextAttempts, recovery.id);
        }
        db.exec("COMMIT");
        return res.status(400).json({ error: invalidCodeMessage });
      }

      userId = recovery.id;
      revokedSessionIds = (db.prepare("SELECT id FROM sessions WHERE user_id=?").all(userId) as Array<{ id: string }>)
        .map((session) => session.id);
      db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(hashPassword(password), userId);
      db.prepare("DELETE FROM password_recovery_codes WHERE user_id=?").run(userId);
      db.prepare("DELETE FROM sessions WHERE user_id=?").run(userId);
      audit?.(undefined, "auth.password.reset", "user", String(userId), { selfService: true });
      db.exec("COMMIT");
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch (rollbackError) {
        console.error("Could not roll back password recovery:", rollbackError);
      }
      throw error;
    }

    for (const sessionId of revokedSessionIds) sessions.delete(sessionId);
    return res.json({ message: "La contraseña se cambió correctamente. Inicia sesión con tu nueva contraseña." });
  });
}
