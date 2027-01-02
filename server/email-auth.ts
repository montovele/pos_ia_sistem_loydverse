import { randomInt } from "node:crypto";
import type { Express, Request, Response } from "express";
import type { DatabaseSync } from "node:sqlite";
import { seedDemoCatalogForAccount } from "./demo-catalog";
import { linkSaasAccountOwner } from "./saas-subscriptions";
import { initializeEmailDeliveryLogSchema, recordEmailDeliveryLog } from "./email-delivery-logs";

type RegistrationSessionUser = {
  id: number;
  name: string;
  username: string;
  role: "admin";
  accessRoleId: string | null;
  isSuperadmin: number;
};

type EmailAuthOptions = {
  db: DatabaseSync;
  emailConfigured: boolean;
  hashPassword: (value: string) => string;
  verifyPassword: (value: string, encoded: string) => boolean;
  sendRegistrationCode: (to: string, code: string) => Promise<unknown>;
  sendEmailVerificationCode: (to: string, code: string) => Promise<unknown>;
  createSession: (req: Request, res: Response, user: RegistrationSessionUser, storeId: number) => void;
  audit?: (userId: number | undefined, action: string, entityType: string, entityId: string, metadata?: unknown) => void;
};

const requestMessage = "Si los datos permiten continuar, enviaremos un código al correo indicado.";
const verificationMessage = "Si la cuenta necesita verificar ese correo, enviaremos un código.";
const invalidRegistrationCodeMessage = "El código de registro no es válido o expiró. Solicita uno nuevo.";
const invalidEmailCodeMessage = "El código no es válido o expiró. Solicita uno nuevo.";
const codeLifetimeMs = 10 * 60 * 1000;
const resendDelayMs = 60 * 1000;
const requestWindowMs = 15 * 60 * 1000;
const requestLimit = 5;
const maxCodeAttempts = 5;
const maxTrackedIps = 10_000;

function isValidEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidUsername(username: string) {
  return /^[A-Za-z0-9._-]{3,32}$/.test(username);
}

function safeMailError(error: unknown) {
  if (!error || typeof error !== "object") return { errorType: typeof error };
  const detail = error as {
    name?: unknown;
    code?: unknown;
    responseCode?: unknown;
    command?: unknown;
    cause?: unknown;
    message?: unknown;
  };
  const message = typeof detail.message === "string" ? detail.message.toLowerCase() : "";
  const cause = detail.cause && typeof detail.cause === "object"
    ? detail.cause as { code?: unknown; syscall?: unknown }
    : undefined;
  const tlsError = message.includes("self-signed certificate in certificate chain")
    ? "self-signed certificate in certificate chain"
    : message.includes("unable to verify the first certificate")
      ? "unable to verify the first certificate"
      : message.includes("certificate has expired")
        ? "certificate has expired"
        : undefined;
  return {
    errorType: typeof detail.name === "string" ? detail.name : "Error",
    errorCode: typeof detail.code === "string" ? detail.code : undefined,
    responseCode: typeof detail.responseCode === "number" ? detail.responseCode : undefined,
    command: typeof detail.command === "string" ? detail.command : undefined,
    causeCode: typeof cause?.code === "string" ? cause.code : undefined,
    causeSyscall: typeof cause?.syscall === "string" ? cause.syscall : undefined,
    tlsError
  };
}

function hasExpiredCode(expiresAt: string) {
  const timestamp = Date.parse(expiresAt);
  return !Number.isFinite(timestamp) || timestamp <= Date.now();
}

export function registerEmailAuthRoutes(app: Express, options: EmailAuthOptions) {
  const {
    db,
    emailConfigured,
    hashPassword,
    verifyPassword,
    sendRegistrationCode,
    sendEmailVerificationCode,
    createSession,
    audit
  } = options;

  initializeEmailDeliveryLogSchema(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS pending_saas_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      email TEXT NOT NULL COLLATE NOCASE UNIQUE,
      organization_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      requested_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS email_verification_codes (
      user_id INTEGER PRIMARY KEY,
      code_hash TEXT NOT NULL,
      requested_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  const rateLimits = new Map<string, { count: number; resetAt: number }>();
  let nextRateLimitCleanupAt = 0;
  const isRateLimited = (req: Request) => {
    const now = Date.now();
    if (now >= nextRateLimitCleanupAt) {
      for (const [ip, attempt] of rateLimits) {
        if (attempt.resetAt <= now) rateLimits.delete(ip);
      }
      nextRateLimitCleanupAt = now + 60_000;
    }
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const current = rateLimits.get(key);
    if (!current || current.resetAt <= now) {
      if (!current && rateLimits.size >= maxTrackedIps) return true;
      rateLimits.set(key, { count: 1, resetAt: now + requestWindowMs });
      return false;
    }
    if (current.count >= requestLimit) return true;
    current.count += 1;
    return false;
  };

  const sendCodeSafely = async (
    kind: "registration" | "email-verification",
    id: number,
    email: string,
    code: string,
    codeHash: string,
    now: Date
  ): Promise<boolean> => {
    try {
      if (kind === "registration") {
        await sendRegistrationCode(email, code);
      } else {
        await sendEmailVerificationCode(email, code);
      }
      recordEmailDeliveryLog(db, { kind, outcome: "accepted", referenceId: id });
      console.info("Email verification delivery accepted", { kind, recordId: id });
      return true;
    } catch (error) {
      recordEmailDeliveryLog(db, { kind, outcome: "failed", referenceId: id, error });
      if (kind === "registration") {
        db.prepare("UPDATE pending_saas_registrations SET code_hash='',expires_at=?,requested_at=? WHERE id=? AND code_hash=?")
          .run(now.toISOString(), new Date(now.getTime() - resendDelayMs).toISOString(), id, codeHash);
      } else {
        db.prepare("DELETE FROM email_verification_codes WHERE user_id=? AND code_hash=?").run(id, codeHash);
      }
      console.error("Email verification delivery failed", {
        kind,
        recordId: id,
        stage: "send-code",
        ...safeMailError(error)
      });
      return false;
    }
  };

  app.post("/api/auth/register", async (req: Request, res: Response) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const organizationName = typeof req.body?.organizationName === "string" ? req.body.organizationName.trim() : "";
    if (name.length < 2 || name.length > 80 || !isValidUsername(username) || !isValidEmail(email) ||
      password.length < 12 || password.length > 128 || organizationName.length < 2 || organizationName.length > 160) {
      return res.status(400).json({ error: "Revisa nombre, organización, usuario, correo y contraseña. La contraseña debe tener entre 12 y 128 caracteres." });
    }
    if (!emailConfigured) {
      return res.status(503).json({ error: "El registro por correo no está configurado. Contacta al administrador del sistema." });
    }
    if (isRateLimited(req)) return res.status(202).json({ message: requestMessage });

    const now = new Date();
    db.prepare("DELETE FROM pending_saas_registrations WHERE created_at<?")
      .run(new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString());
    if (db.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE").get(username)) {
      return res.status(409).json({ error: "Ese nombre de usuario ya pertenece a otra cuenta. Debe ser único entre todas las organizaciones." });
    }

    const pendingByUsername = db.prepare("SELECT * FROM pending_saas_registrations WHERE username=? COLLATE NOCASE")
      .get(username) as {
        id: number;
        username: string;
        email: string;
        requested_at: string;
      } | undefined;
    const pendingByEmail = db.prepare("SELECT id FROM pending_saas_registrations WHERE email=? COLLATE NOCASE")
      .get(email) as { id: number } | undefined;
    if (pendingByEmail && pendingByEmail.id !== pendingByUsername?.id) {
      return res.status(409).json({ error: "Ese correo ya tiene un registro pendiente." });
    }
    if (pendingByUsername && Date.now() - Date.parse(pendingByUsername.requested_at) < resendDelayMs) {
      return res.status(202).json({ message: requestMessage });
    }

    const code = String(randomInt(100000, 1000000));
    const codeHash = hashPassword(code);
    let registrationId: number;
    if (pendingByUsername) {
      db.prepare(`
        UPDATE pending_saas_registrations
        SET name=?,email=?,organization_name=?,password_hash=?,code_hash=?,requested_at=?,expires_at=?,failed_attempts=0
        WHERE id=?
      `).run(
        name, email, organizationName, hashPassword(password), codeHash,
        now.toISOString(), new Date(now.getTime() + codeLifetimeMs).toISOString(), pendingByUsername.id
      );
      registrationId = pendingByUsername.id;
    } else {
      const result = db.prepare(`
        INSERT INTO pending_saas_registrations(
          name,username,email,organization_name,password_hash,code_hash,requested_at,expires_at,created_at
        ) VALUES(?,?,?,?,?,?,?,?,?)
      `).run(
        name, username, email, organizationName, hashPassword(password), codeHash,
        now.toISOString(), new Date(now.getTime() + codeLifetimeMs).toISOString(), now.toISOString()
      );
      registrationId = Number(result.lastInsertRowid);
    }

    if (!await sendCodeSafely("registration", registrationId, email, code, codeHash, now)) {
      return res.status(503).json({ error: "No se pudo entregar el correo. Revisa la configuración del servicio e inténtalo de nuevo." });
    }
    return res.status(202).json({ message: requestMessage });
  });

  app.post("/api/auth/register/resend", async (req: Request, res: Response) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!isValidUsername(username) || !isValidEmail(email)) {
      return res.status(400).json({ error: "Ingresa un usuario y correo válidos." });
    }
    if (!emailConfigured) {
      return res.status(503).json({ error: "El registro por correo no está configurado. Contacta al administrador del sistema." });
    }
    if (isRateLimited(req)) return res.status(202).json({ message: requestMessage });

    const registration = db.prepare(`
      SELECT id,requested_at FROM pending_saas_registrations
      WHERE username=? COLLATE NOCASE AND email=? COLLATE NOCASE
    `).get(username, email) as { id: number; requested_at: string } | undefined;
    if (!registration || Date.now() - Date.parse(registration.requested_at) < resendDelayMs) {
      return res.status(202).json({ message: requestMessage });
    }
    const now = new Date();
    const code = String(randomInt(100000, 1000000));
    const codeHash = hashPassword(code);
    db.prepare(`
      UPDATE pending_saas_registrations SET code_hash=?,requested_at=?,expires_at=?,failed_attempts=0
      WHERE id=?
    `).run(codeHash, now.toISOString(), new Date(now.getTime() + codeLifetimeMs).toISOString(), registration.id);
    if (!await sendCodeSafely("registration", registration.id, email, code, codeHash, now)) {
      return res.status(503).json({ error: "No se pudo entregar el correo. Revisa la configuración del servicio e inténtalo de nuevo." });
    }
    return res.status(202).json({ message: requestMessage });
  });

  app.post("/api/auth/register/verify", (req: Request, res: Response) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    if (!isValidUsername(username) || !isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: invalidRegistrationCodeMessage });
    }

    db.exec("BEGIN IMMEDIATE");
    let userId: number;
    let storeId: number;
    let accountId: number;
    let stage = "load-registration";
    try {
      const registration = db.prepare(`
        SELECT * FROM pending_saas_registrations
        WHERE username=? COLLATE NOCASE AND email=? COLLATE NOCASE
      `).get(username, email) as {
        id: number;
        name: string;
        username: string;
        email: string;
        organization_name: string;
        password_hash: string;
        code_hash: string;
        expires_at: string;
        failed_attempts: number;
      } | undefined;
      if (!registration || !registration.code_hash || hasExpiredCode(registration.expires_at) ||
        registration.failed_attempts >= maxCodeAttempts) {
        if (registration) {
          db.prepare("UPDATE pending_saas_registrations SET code_hash='' WHERE id=?").run(registration.id);
        }
        db.exec("COMMIT");
        return res.status(400).json({ error: invalidRegistrationCodeMessage });
      }
      stage = "verify-code";
      if (!verifyPassword(code, registration.code_hash)) {
        const failedAttempts = registration.failed_attempts + 1;
        db.prepare("UPDATE pending_saas_registrations SET failed_attempts=?,code_hash=CASE WHEN ? >= ? THEN '' ELSE code_hash END WHERE id=?")
          .run(failedAttempts, failedAttempts, maxCodeAttempts, registration.id);
        db.exec("COMMIT");
        return res.status(400).json({ error: invalidRegistrationCodeMessage });
      }
      if (db.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE").get(registration.username)) {
        db.prepare("DELETE FROM pending_saas_registrations WHERE id=?").run(registration.id);
        db.exec("COMMIT");
        return res.status(409).json({ error: "Ese nombre de usuario ya pertenece a otra cuenta. Debe ser único entre todas las organizaciones." });
      }

      const now = new Date().toISOString();
      stage = "create-user";
      const userResult = db.prepare(`
        INSERT INTO users(name,username,email,email_verified_at,password_hash,role,active,created_at)
        VALUES(?,?,?,?,?,'admin',1,?)
      `).run(registration.name, registration.username, registration.email, now, registration.password_hash, now);
      userId = Number(userResult.lastInsertRowid);
      stage = "create-account";
      const accountResult = db.prepare(`
        INSERT INTO saas_accounts(owner_user_id,name,status,created_at,updated_at)
        VALUES(?,?,'active',?,?)
      `).run(userId, registration.organization_name, now, now);
      accountId = Number(accountResult.lastInsertRowid);
      stage = "create-store";
      const storeResult = db.prepare(`
        INSERT INTO stores(name,address,active,account_id)
        VALUES(?,'',1,?)
      `).run(registration.organization_name, accountId);
      storeId = Number(storeResult.lastInsertRowid);
      stage = "link-account-owner";
      db.prepare("INSERT INTO user_stores(user_id,store_id) VALUES(?,?)").run(userId, storeId);
      linkSaasAccountOwner(db, accountId, userId, now);
      stage = "seed-demo-catalog";
      seedDemoCatalogForAccount(db, accountId, storeId, now);
      stage = "remove-pending-registration";
      db.prepare("DELETE FROM pending_saas_registrations WHERE id=?").run(registration.id);
      stage = "audit-registration";
      audit?.(userId, "auth.registration.completed", "saas_account", String(accountId), { emailVerified: true });
      db.exec("COMMIT");
    } catch (error) {
      const errorCode = error && typeof error === "object" && "code" in error &&
        typeof error.code === "string" ? error.code : undefined;
      console.error("SaaS registration verification failed", {
        stage,
        errorType: error instanceof Error ? error.name : typeof error,
        errorCode
      });
      try {
        db.exec("ROLLBACK");
      } catch (rollbackError) {
        console.error("Could not roll back SaaS registration:", rollbackError);
      }
      throw error;
    }

    const user = db.prepare(`
      SELECT id,name,username,role,access_role_id AS accessRoleId,is_superadmin AS isSuperadmin
      FROM users WHERE id=?
    `).get(userId) as RegistrationSessionUser;
    createSession(req, res, user, storeId);
    return undefined;
  });

  app.post("/api/auth/email-verification/request", async (req: Request, res: Response) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!isValidUsername(username) || !isValidEmail(email)) {
      return res.status(400).json({ error: "Ingresa un usuario y correo válidos." });
    }
    if (!emailConfigured) {
      return res.status(503).json({ error: "La verificación por correo no está configurada. Contacta al administrador del sistema." });
    }
    if (isRateLimited(req)) return res.status(202).json({ message: verificationMessage });

    const user = db.prepare(`
      SELECT id FROM users
      WHERE username=? COLLATE NOCASE AND email=? COLLATE NOCASE
        AND active=1 AND email_verified_at IS NULL
    `).get(username, email) as { id: number } | undefined;
    if (!user) return res.status(202).json({ message: verificationMessage });
    const existing = db.prepare("SELECT requested_at FROM email_verification_codes WHERE user_id=?")
      .get(user.id) as { requested_at: string } | undefined;
    if (existing && Date.now() - Date.parse(existing.requested_at) < resendDelayMs) {
      return res.status(202).json({ message: verificationMessage });
    }

    const now = new Date();
    const code = String(randomInt(100000, 1000000));
    const codeHash = hashPassword(code);
    db.prepare(`
      INSERT INTO email_verification_codes(user_id,code_hash,requested_at,expires_at,failed_attempts)
      VALUES(?,?,?,?,0)
      ON CONFLICT(user_id) DO UPDATE SET
        code_hash=excluded.code_hash,
        requested_at=excluded.requested_at,
        expires_at=excluded.expires_at,
        failed_attempts=0
    `).run(user.id, codeHash, now.toISOString(), new Date(now.getTime() + codeLifetimeMs).toISOString());
    if (!await sendCodeSafely("email-verification", user.id, email, code, codeHash, now)) {
      return res.status(503).json({ error: "No se pudo entregar el correo. Revisa la configuración del servicio e inténtalo de nuevo." });
    }
    return res.status(202).json({ message: verificationMessage });
  });

  app.post("/api/auth/email-verification/confirm", (req: Request, res: Response) => {
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    if (!isValidUsername(username) || !isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: invalidEmailCodeMessage });
    }

    db.exec("BEGIN IMMEDIATE");
    let userId: number;
    try {
      const verification = db.prepare(`
        SELECT u.id,c.code_hash,c.expires_at,c.failed_attempts
        FROM users u
        JOIN email_verification_codes c ON c.user_id=u.id
        WHERE u.username=? COLLATE NOCASE AND u.email=? COLLATE NOCASE
          AND u.active=1 AND u.email_verified_at IS NULL
      `).get(username, email) as {
        id: number;
        code_hash: string;
        expires_at: string;
        failed_attempts: number;
      } | undefined;
      if (!verification || !verification.code_hash || hasExpiredCode(verification.expires_at) ||
        verification.failed_attempts >= maxCodeAttempts) {
        if (verification) db.prepare("DELETE FROM email_verification_codes WHERE user_id=?").run(verification.id);
        db.exec("COMMIT");
        return res.status(400).json({ error: invalidEmailCodeMessage });
      }
      if (!verifyPassword(code, verification.code_hash)) {
        const failedAttempts = verification.failed_attempts + 1;
        if (failedAttempts >= maxCodeAttempts) {
          db.prepare("UPDATE email_verification_codes SET code_hash='',failed_attempts=? WHERE user_id=?")
            .run(failedAttempts, verification.id);
        } else {
          db.prepare("UPDATE email_verification_codes SET failed_attempts=? WHERE user_id=?")
            .run(failedAttempts, verification.id);
        }
        db.exec("COMMIT");
        return res.status(400).json({ error: invalidEmailCodeMessage });
      }

      userId = verification.id;
      const now = new Date().toISOString();
      db.prepare("UPDATE users SET email_verified_at=? WHERE id=?").run(now, userId);
      db.prepare("DELETE FROM email_verification_codes WHERE user_id=?").run(userId);
      audit?.(userId, "auth.email.verified", "user", String(userId), { selfService: true });
      db.exec("COMMIT");
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch (rollbackError) {
        console.error("Could not roll back email verification:", rollbackError);
      }
      throw error;
    }
    return res.json({ message: "Correo verificado. Ya puedes iniciar sesión o recuperar tu contraseña." });
  });
}
