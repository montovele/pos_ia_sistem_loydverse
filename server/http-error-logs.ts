import type { DatabaseSync } from "node:sqlite";
import type { Express, Request, RequestHandler, Response } from "express";
import { redactSensitiveText } from "./app-error-logs";

export const httpErrorLogRetentionDays = 7;
const httpErrorLogRetentionMs = httpErrorLogRetentionDays * 24 * 60 * 60 * 1000;
const maximumMessageLength = 1200;
const maximumStackLength = 6000;
const requestErrorDetails = new WeakMap<Request, { message: string; stack: string | null }>();

export function initializeHttpErrorLogSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS http_error_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      message TEXT NOT NULL,
      stack TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_http_error_logs_created_at
      ON http_error_logs(created_at DESC);
  `);
}

function safeLogText(value: string, maximumLength: number) {
  return redactSensitiveText(value)
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted email]")
    .slice(0, maximumLength);
}

function responseErrorMessage(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "";
  const record = body as Record<string, unknown>;
  const error = record.error;
  const message = typeof error === "string"
    ? error
    : error && typeof error === "object" && !Array.isArray(error) &&
      typeof (error as Record<string, unknown>).message === "string"
      ? (error as Record<string, string>).message
      : typeof record.message === "string"
        ? record.message
        : "";
  return safeLogText(message, maximumMessageLength);
}

export function setHttpErrorLogDetails(req: Request, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack || null : null;
  requestErrorDetails.set(req, {
    message: safeLogText(message, maximumMessageLength),
    stack: stack ? safeLogText(stack, maximumStackLength) || null : null
  });
}

function pruneExpiredHttpErrorLogs(db: DatabaseSync, now: Date) {
  db.prepare("DELETE FROM http_error_logs WHERE created_at<?")
    .run(new Date(now.getTime() - httpErrorLogRetentionMs).toISOString());
}

export function createHttpErrorLoggingMiddleware(db: DatabaseSync): RequestHandler {
  return (req, res, next) => {
    if (!req.path.startsWith("/api/")) {
      next();
      return;
    }

    const startedAt = Date.now();
    res.json = new Proxy(res.json, {
      apply(target, thisArg, args: unknown[]) {
        if (res.statusCode >= 400) {
          const message = responseErrorMessage(args[0]);
          if (message && !requestErrorDetails.has(req)) {
            requestErrorDetails.set(req, { message, stack: null });
          }
        }
        return Reflect.apply(target, thisArg, args);
      }
    });

    res.once("finish", () => {
      if (res.statusCode < 400) return;

      const now = new Date();
      const details = requestErrorDetails.get(req);
      const message = details?.message || `HTTP ${res.statusCode}`;
      try {
        db.prepare(`
          INSERT INTO http_error_logs(method,path,status_code,duration_ms,message,stack,created_at)
          VALUES(?,?,?,?,?,?,?)
        `).run(
          req.method.slice(0, 16),
          safeLogText(req.path, 240),
          res.statusCode,
          Math.max(0, Date.now() - startedAt),
          message,
          details?.stack || null,
          now.toISOString()
        );
        pruneExpiredHttpErrorLogs(db, now);
      } catch (error) {
        console.error("[http-error-logs] Could not persist an HTTP error log:", error);
      } finally {
        requestErrorDetails.delete(req);
      }
    });

    next();
  };
}

export function registerSuperadminHttpErrorLogRoute(
  app: Express,
  db: DatabaseSync,
  requireUser: RequestHandler,
  requireSuperadmin: RequestHandler
) {
  app.get("/api/superadmin/http-error-logs", requireUser, requireSuperadmin, (_req, res) => {
    pruneExpiredHttpErrorLogs(db, new Date());
    const logs = db.prepare(`
      SELECT id,method,path,status_code AS statusCode,duration_ms AS durationMs,
             message,stack,created_at AS createdAt
      FROM http_error_logs
      ORDER BY id DESC
      LIMIT 500
    `).all();
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ logs, retentionDays: httpErrorLogRetentionDays });
  });
}
