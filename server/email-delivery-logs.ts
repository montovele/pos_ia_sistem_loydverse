import type { DatabaseSync } from "node:sqlite";
import type { Express, RequestHandler } from "express";

export const emailDeliveryLogRetentionDays = 30;
const retentionMs = emailDeliveryLogRetentionDays * 24 * 60 * 60 * 1000;

export type EmailDeliveryKind = "registration" | "email-verification" | "password-recovery";

type EmailDeliveryOutcome = "accepted" | "failed";
type EmailDeliveryError = {
  name?: unknown;
  code?: unknown;
  responseCode?: unknown;
  command?: unknown;
  cause?: unknown;
  message?: unknown;
};

function safeDiagnosticToken(value: unknown) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null;
}

function pruneExpiredLogs(db: DatabaseSync, now: Date) {
  db.prepare("DELETE FROM email_delivery_logs WHERE created_at<?")
    .run(new Date(now.getTime() - retentionMs).toISOString());
}

export function initializeEmailDeliveryLogSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS email_delivery_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK(kind IN ('registration','email-verification','password-recovery')),
      outcome TEXT NOT NULL CHECK(outcome IN ('accepted','failed')),
      stage TEXT NOT NULL,
      reference_id INTEGER,
      error_type TEXT,
      error_code TEXT,
      response_code INTEGER,
      command TEXT,
      cause_code TEXT,
      tls_error TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_email_delivery_logs_created_at
      ON email_delivery_logs(created_at DESC);
  `);
}

export function recordEmailDeliveryLog(
  db: DatabaseSync,
  entry: {
    kind: EmailDeliveryKind;
    outcome: EmailDeliveryOutcome;
    referenceId?: number;
    error?: unknown;
  }
) {
  const error = entry.error && typeof entry.error === "object"
    ? entry.error as EmailDeliveryError
    : undefined;
  const cause = error?.cause && typeof error.cause === "object"
    ? error.cause as { code?: unknown }
    : undefined;
  const errorType = error
    ? safeDiagnosticToken(error.name) || (entry.error instanceof Error ? "Error" : "UnknownError")
    : null;
  const responseCode = typeof error?.responseCode === "number" &&
    Number.isInteger(error.responseCode) && error.responseCode >= 100 && error.responseCode <= 599
    ? error.responseCode
    : null;
  const message = typeof error?.message === "string" ? error.message.toLowerCase() : "";
  const tlsError = message.includes("self-signed certificate in certificate chain")
    ? "self-signed certificate in certificate chain"
    : message.includes("unable to verify the first certificate")
      ? "unable to verify the first certificate"
      : message.includes("certificate has expired")
        ? "certificate has expired"
        : null;
  const now = new Date();

  try {
    db.prepare(`
      INSERT INTO email_delivery_logs(
        kind,outcome,stage,reference_id,error_type,error_code,response_code,command,cause_code,tls_error,created_at
      ) VALUES(?,?,'smtp-send',?,?,?,?,?,?,?,?)
    `).run(
      entry.kind,
      entry.outcome,
      entry.referenceId ?? null,
      errorType,
      safeDiagnosticToken(error?.code),
      responseCode,
      safeDiagnosticToken(error?.command),
      safeDiagnosticToken(cause?.code),
      tlsError,
      now.toISOString()
    );
    pruneExpiredLogs(db, now);
  } catch (cause) {
    console.error("[email-delivery-logs] Could not persist email delivery log:", cause);
  }
}

export function registerSuperadminEmailDeliveryLogRoute(
  app: Express,
  db: DatabaseSync,
  requireUser: RequestHandler,
  requireSuperadmin: RequestHandler
) {
  app.get("/api/superadmin/email-delivery-logs", requireUser, requireSuperadmin, (_req, res) => {
    pruneExpiredLogs(db, new Date());
    const logs = db.prepare(`
      SELECT id,kind,outcome,stage,reference_id AS referenceId,
             error_type AS errorType,error_code AS errorCode,
             response_code AS responseCode,command,cause_code AS causeCode,tls_error AS tlsError,
             created_at AS createdAt
      FROM email_delivery_logs
      ORDER BY id DESC
      LIMIT 500
    `).all();
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ logs, retentionDays: emailDeliveryLogRetentionDays });
  });
}
