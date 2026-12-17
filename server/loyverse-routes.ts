import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir } from "node:fs/promises";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { projectLoyverseData } from "./loyverse-projector";
import {
  decryptLoyverseSecret,
  encryptLoyverseSecret,
  exchangeLoyverseAuthorizationCode,
  externalLoyverseId,
  fetchLoyverseResourcePages,
  loyverseResources,
  LOYVERSE_READ_SCOPES,
  refreshLoyverseAccessToken,
  serializeLoyverseRecord
} from "./loyverse-api";

type IntegrationRequest = Request & { user?: { id: number; role: string } };
type TokenRow = {
  merchant_id: string;
  access_token_cipher: string;
  refresh_token_cipher: string;
  scope: string;
  expires_at: string;
  updated_by: number | null;
};
type RuntimeConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  encryptionKey: string;
};
type SyncError = { resource: string; error: string };

function getRuntimeConfig(): { config: RuntimeConfig | null; missing: string[] } {
  const config: RuntimeConfig = {
    clientId: process.env.LOYVERSE_CLIENT_ID?.trim() || "",
    clientSecret: process.env.LOYVERSE_CLIENT_SECRET?.trim() || "",
    redirectUri: process.env.LOYVERSE_REDIRECT_URI?.trim() || "",
    encryptionKey: process.env.LOYVERSE_TOKEN_ENCRYPTION_KEY?.trim() || ""
  };
  const missing = [
    !config.clientId && "LOYVERSE_CLIENT_ID",
    !config.clientSecret && "LOYVERSE_CLIENT_SECRET",
    !config.redirectUri && "LOYVERSE_REDIRECT_URI",
    !config.encryptionKey && "LOYVERSE_TOKEN_ENCRYPTION_KEY"
  ].filter((value): value is string => Boolean(value));
  if (!missing.length) {
    try {
      encryptLoyverseSecret("configuration-check", config.encryptionKey);
    } catch {
      missing.push("LOYVERSE_TOKEN_ENCRYPTION_KEY (debe codificar 32 bytes)");
    }
    if (!isValidRedirectUri(config.redirectUri)) {
      missing.push("LOYVERSE_REDIRECT_URI (debe ser HTTPS o localhost durante desarrollo)");
    }
  }
  return { config: missing.length ? null : config, missing };
}

function safeErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "Error desconocido durante la sincronización.";
  return message.replace(/[\r\n]/g, " ").slice(0, 500);
}

function recordAudit(
  audit: (userId: number | undefined, action: string, entityType: string, entityId: string, metadata?: unknown) => void,
  userId: number | undefined,
  action: string,
  entityId: string,
  metadata?: unknown
) {
  try {
    audit(userId, action, "loyverse", entityId, metadata);
  } catch (error) {
    console.error("No se pudo guardar la auditoría de Loyverse:", safeErrorMessage(error));
  }
}

function queryString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function hasSameState(left: string, right: string) {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

function cookieSecure() {
  return process.env.POS_COOKIE_SECURE === "true" || process.env.NODE_ENV === "production";
}

function oauthCookie(state: string, maxAge: number) {
  return `loyverse_oauth_state=${state}; Max-Age=${maxAge}; Path=/api/loyverse/oauth; HttpOnly; SameSite=Lax${cookieSecure() ? "; Secure" : ""}`;
}

function parseCookies(header: string | undefined) {
  const result: Record<string, string> = {};
  for (const part of (header || "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rest.join("="));
    } catch {
      continue;
    }
  }
  return result;
}

function isValidRedirectUri(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ||
      (process.env.NODE_ENV !== "production" && (url.hostname === "localhost" || url.hostname === "127.0.0.1"));
  } catch {
    return false;
  }
}

export function registerLoyverseRoutes(
  app: Express,
  db: DatabaseSync,
  requireUser: (req: Request, res: Response, next: NextFunction) => void,
  requireAdmin: (req: Request, res: Response, next: NextFunction) => void,
  audit: (userId: number | undefined, action: string, entityType: string, entityId: string, metadata?: unknown) => void
) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS loyverse_oauth_states (
      state_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS loyverse_tokens (
      id INTEGER PRIMARY KEY CHECK(id=1),
      merchant_id TEXT NOT NULL,
      access_token_cipher TEXT NOT NULL,
      refresh_token_cipher TEXT NOT NULL,
      scope TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      updated_by INTEGER,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS loyverse_sync_records (
      merchant_id TEXT NOT NULL,
      resource TEXT NOT NULL,
      external_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      synced_at TEXT NOT NULL,
      last_seen_run_id TEXT NOT NULL,
      is_present INTEGER NOT NULL DEFAULT 1 CHECK(is_present IN (0,1)),
      PRIMARY KEY(merchant_id,resource,external_id)
    );
    CREATE INDEX IF NOT EXISTS idx_loyverse_sync_records_resource
      ON loyverse_sync_records(merchant_id,resource,is_present);
    CREATE TABLE IF NOT EXISTS loyverse_sync_runs (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('running','completed','partial','failed','interrupted')),
      started_by INTEGER NOT NULL,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      counts_json TEXT NOT NULL DEFAULT '{}',
      errors_json TEXT NOT NULL DEFAULT '[]'
    );
    CREATE TABLE IF NOT EXISTS loyverse_entity_mappings (
      merchant_id TEXT NOT NULL,
      resource TEXT NOT NULL,
      external_id TEXT NOT NULL,
      local_entity TEXT NOT NULL,
      local_id INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(merchant_id,resource,external_id)
    );
    CREATE TABLE IF NOT EXISTS loyverse_import_backups (
      merchant_id TEXT PRIMARY KEY,
      backup_path TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    UPDATE loyverse_sync_runs SET status='interrupted',finished_at=datetime('now')
      WHERE status='running';
  `);

  const router = express.Router();
  let activeSyncRunId: string | null = null;

  function getTokenRow() {
    return db.prepare("SELECT merchant_id,access_token_cipher,refresh_token_cipher,scope,expires_at,updated_by FROM loyverse_tokens WHERE id=1")
      .get() as TokenRow | undefined;
  }

  async function createFirstImportBackup(merchantId: string, runId: string) {
    const existing = db.prepare("SELECT backup_path FROM loyverse_import_backups WHERE merchant_id=?")
      .get(merchantId) as { backup_path: string } | undefined;
    if (existing) return;
    const mainDatabase = db.prepare("PRAGMA database_list").all().find((entry) =>
      (entry as { name?: string }).name === "main"
    ) as { file?: string } | undefined;
    const databasePath = mainDatabase?.file || "";
    if (!databasePath) return;
    const directory = resolve(process.cwd(), "server", "backups", "loyverse");
    await mkdir(directory, { recursive: true });
    const backupPath = resolve(directory, `pre-import-${runId}.sqlite`);
    db.exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
    db.prepare(`
      INSERT INTO loyverse_import_backups(merchant_id,backup_path,created_at)
      VALUES(?,?,?)
    `).run(merchantId, backupPath, new Date().toISOString());
  }

  function saveTokens(
    token: { accessToken: string; refreshToken?: string; expiresIn: number; scope: string },
    config: RuntimeConfig,
    updatedBy: number,
    merchantId: string,
    previousRefreshToken?: string
  ) {
    const refreshToken = token.refreshToken || previousRefreshToken;
    if (!refreshToken) throw new Error("Loyverse no devolvió un token de renovación.");
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + token.expiresIn * 1000).toISOString();
    db.prepare(`
      INSERT INTO loyverse_tokens(id,merchant_id,access_token_cipher,refresh_token_cipher,scope,expires_at,updated_by,updated_at)
      VALUES(1,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        merchant_id=excluded.merchant_id,
        access_token_cipher=excluded.access_token_cipher,
        refresh_token_cipher=excluded.refresh_token_cipher,
        scope=excluded.scope,
        expires_at=excluded.expires_at,
        updated_by=excluded.updated_by,
        updated_at=excluded.updated_at
    `).run(
      merchantId,
      encryptLoyverseSecret(token.accessToken, config.encryptionKey),
      encryptLoyverseSecret(refreshToken, config.encryptionKey),
      token.scope,
      expiresAt,
      updatedBy,
      now
    );
  }

  async function getValidAccessToken(config: RuntimeConfig) {
    const row = getTokenRow();
    if (!row) throw new Error("Conecta una cuenta Loyverse antes de sincronizar.");
    const expiresAt = Date.parse(row.expires_at);
    if (!Number.isFinite(expiresAt)) throw new Error("La fecha de expiración del token Loyverse no es válida.");
    if (expiresAt > Date.now() + 60_000) {
      return { accessToken: decryptLoyverseSecret(row.access_token_cipher, config.encryptionKey), merchantId: row.merchant_id };
    }
    const refreshToken = decryptLoyverseSecret(row.refresh_token_cipher, config.encryptionKey);
    const refreshed = await refreshLoyverseAccessToken({
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      refreshToken
    });
    saveTokens(refreshed, config, row.updated_by ?? 0, row.merchant_id, refreshToken);
    return { accessToken: refreshed.accessToken, merchantId: row.merchant_id };
  }

  async function runSync(runId: string, userId: number, merchantId: string, config: RuntimeConfig) {
    const counts: Record<string, number> = {};
    const errors: SyncError[] = [];
    const successfulResources = new Set<string>();
    try {
      await createFirstImportBackup(merchantId, runId);
      const { accessToken, merchantId: tokenMerchantId } = await getValidAccessToken(config);
      if (tokenMerchantId !== merchantId) throw new Error("La cuenta Loyverse conectada cambió durante la sincronización.");
      for (const resource of loyverseResources) {
        let count = 0;
        try {
          for await (const page of fetchLoyverseResourcePages(resource, accessToken)) {
            const syncedAt = new Date().toISOString();
            db.exec("BEGIN");
            try {
              const insert = db.prepare(`
                INSERT INTO loyverse_sync_records(merchant_id,resource,external_id,payload_json,synced_at,last_seen_run_id,is_present)
                VALUES(?,?,?,?,?,?,1)
                ON CONFLICT(merchant_id,resource,external_id) DO UPDATE SET
                  payload_json=excluded.payload_json,
                  synced_at=excluded.synced_at,
                  last_seen_run_id=excluded.last_seen_run_id,
                  is_present=1
              `);
              for (const record of page) {
                insert.run(
                  merchantId,
                  resource.id,
                  externalLoyverseId(resource.id, record),
                  serializeLoyverseRecord(resource.id, record),
                  syncedAt,
                  runId
                );
                count++;
              }
              db.exec("COMMIT");
            } catch (error) {
              try { db.exec("ROLLBACK"); } catch {}
              throw error;
            }
          }
          if (resource.purgeMissing) {
            db.prepare(`
              DELETE FROM loyverse_sync_records
              WHERE merchant_id=? AND resource=? AND last_seen_run_id<>?
            `).run(merchantId, resource.id, runId);
          } else {
            db.prepare(`
              UPDATE loyverse_sync_records SET is_present=0
              WHERE merchant_id=? AND resource=? AND last_seen_run_id<>?
            `).run(merchantId, resource.id, runId);
          }
          counts[resource.id] = count;
          successfulResources.add(resource.id);
        } catch (error) {
          errors.push({ resource: resource.id, error: safeErrorMessage(error) });
        }
      }
      try {
        const projection = projectLoyverseData(db, merchantId, userId, successfulResources);
        Object.assign(counts, projection.counts);
        errors.push(...projection.issues.map((issue) => ({
          resource: issue.resource,
          error: issue.error
        })));
      } catch (error) {
        errors.push({ resource: "pos_projection", error: safeErrorMessage(error) });
      }
      const status = errors.length === 0 ? "completed" : Object.keys(counts).length ? "partial" : "failed";
      db.prepare(`
        UPDATE loyverse_sync_runs
        SET status=?,finished_at=?,counts_json=?,errors_json=?
        WHERE id=?
      `).run(status, new Date().toISOString(), JSON.stringify(counts), JSON.stringify(errors), runId);
      recordAudit(audit, userId, "loyverse.sync", runId, { status, counts, errors: errors.length });
    } catch (error) {
      const message = safeErrorMessage(error);
      db.prepare(`
        UPDATE loyverse_sync_runs SET status='failed',finished_at=?,errors_json=?
        WHERE id=?
      `).run(new Date().toISOString(), JSON.stringify([{ resource: "connection", error: message }]), runId);
      recordAudit(audit, userId, "loyverse.sync", runId, { status: "failed" });
    } finally {
      if (activeSyncRunId === runId) activeSyncRunId = null;
    }
  }

  router.get("/oauth/start", requireUser, requireAdmin, (req: IntegrationRequest, res) => {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: "Debes iniciar sesión para continuar." });
      return;
    }
    const { config, missing } = getRuntimeConfig();
    if (!config) {
      res.status(503).json({ error: "Configura las variables OAuth de Loyverse en el servidor.", missing });
      return;
    }
    if (!isValidRedirectUri(config.redirectUri)) {
      res.status(503).json({ error: "LOYVERSE_REDIRECT_URI debe ser HTTPS (o localhost durante desarrollo)." });
      return;
    }
    const state = randomBytes(32).toString("base64url");
    const stateHash = createHash("sha256").update(state).digest("hex");
    db.prepare("DELETE FROM loyverse_oauth_states WHERE expires_at<=?").run(new Date().toISOString());
    db.prepare("INSERT INTO loyverse_oauth_states(state_hash,user_id,expires_at) VALUES(?,?,?)")
      .run(stateHash, userId, new Date(Date.now() + 10 * 60 * 1000).toISOString());
    const authorizationUrl = new URL("https://api.loyverse.com/oauth/authorize");
    authorizationUrl.searchParams.set("client_id", config.clientId);
    authorizationUrl.searchParams.set("scope", LOYVERSE_READ_SCOPES.join(" "));
    authorizationUrl.searchParams.set("response_type", "code");
    authorizationUrl.searchParams.set("redirect_uri", config.redirectUri);
    authorizationUrl.searchParams.set("state", state);
    res.setHeader("Set-Cookie", oauthCookie(state, 600));
    res.redirect(302, authorizationUrl.toString());
  });

  router.get("/oauth/callback", (req, res) => {
    const queryState = queryString(req.query.state);
    const cookieState = parseCookies(req.headers.cookie).loyverse_oauth_state || "";
    const fail = () => {
      res.setHeader("Set-Cookie", oauthCookie("", 0));
      res.redirect(302, "/?integration=loyverse-error");
    };
    if (!queryState || !cookieState || !hasSameState(queryState, cookieState)) {
      fail();
      return;
    }
    const stateHash = createHash("sha256").update(queryState).digest("hex");
    const storedState = db.prepare("SELECT user_id,expires_at FROM loyverse_oauth_states WHERE state_hash=?")
      .get(stateHash) as { user_id: number; expires_at: string } | undefined;
    db.prepare("DELETE FROM loyverse_oauth_states WHERE state_hash=?").run(stateHash);
    if (!storedState || Date.parse(storedState.expires_at) <= Date.now()) {
      fail();
      return;
    }
    const initiator = db.prepare("SELECT role,active FROM users WHERE id=?")
      .get(storedState.user_id) as { role: string; active: number } | undefined;
    if (initiator?.role !== "admin" || initiator.active !== 1) {
      fail();
      return;
    }
    if (queryString(req.query.error)) {
      fail();
      return;
    }
    const code = queryString(req.query.code);
    const { config } = getRuntimeConfig();
    if (!code || !config || !isValidRedirectUri(config.redirectUri)) {
      fail();
      return;
    }
    void exchangeLoyverseAuthorizationCode({
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      redirectUri: config.redirectUri,
      code
    }).then(async (token) => {
      const merchantResource = loyverseResources.find((resource) => resource.id === "merchant");
      if (!merchantResource) throw new Error("No se encontró el recurso de comercio de Loyverse.");
      let merchantId = "";
      for await (const page of fetchLoyverseResourcePages(merchantResource, token.accessToken)) {
        const merchant = page[0];
        if (typeof merchant === "object" && merchant !== null && "id" in merchant && typeof merchant.id === "string") {
          merchantId = merchant.id;
        }
      }
      if (!merchantId) throw new Error("Loyverse no devolvió el identificador de comercio.");
      saveTokens(token, config, storedState.user_id, merchantId);
      recordAudit(audit, storedState.user_id, "loyverse.connect", "account", { scope: token.scope });
      res.setHeader("Set-Cookie", oauthCookie("", 0));
      res.redirect(302, "/?integration=loyverse-connected");
    }).catch((error: unknown) => {
      console.error("No se pudo completar OAuth de Loyverse:", safeErrorMessage(error));
      res.setHeader("Set-Cookie", oauthCookie("", 0));
      res.redirect(302, "/?integration=loyverse-error");
    });
  });

  router.get("/status", requireUser, requireAdmin, (_req, res) => {
    const { config, missing } = getRuntimeConfig();
    const token = getTokenRow();
    const lastRun = token ? db.prepare(`
      SELECT id,status,started_at,finished_at,counts_json,errors_json
      FROM loyverse_sync_runs WHERE merchant_id=? ORDER BY started_at DESC LIMIT 1
    `).get(token.merchant_id) as {
      id: string; status: string; started_at: string; finished_at: string | null;
      counts_json: string; errors_json: string;
    } | undefined : undefined;
    const records = token ? db.prepare(`
      SELECT resource,COUNT(*) AS total,
        SUM(CASE WHEN is_present=1 THEN 1 ELSE 0 END) AS present,
        MAX(synced_at) AS synced_at
      FROM loyverse_sync_records WHERE merchant_id=?
      GROUP BY resource
    `).all(token.merchant_id) as Array<{ resource: string; total: number; present: number; synced_at: string }> : [];
    res.setHeader("Cache-Control", "no-store");
    res.json({
      configured: Boolean(config),
      missingConfiguration: missing,
      connected: Boolean(token),
      expiresAt: token?.expires_at ?? null,
      scopes: token?.scope.split(/\s+/).filter(Boolean) ?? [],
      syncRunning: Boolean(activeSyncRunId),
      lastRun: lastRun ? {
        id: lastRun.id,
        status: lastRun.status,
        startedAt: lastRun.started_at,
        finishedAt: lastRun.finished_at,
        counts: JSON.parse(lastRun.counts_json),
        errors: JSON.parse(lastRun.errors_json) as SyncError[]
      } : null,
      records: loyverseResources.map((resource) => {
        const summary = records.find((record) => record.resource === resource.id);
        return {
          id: resource.id,
          label: resource.label,
          count: summary?.present ?? 0,
          retained: summary?.total ?? 0,
          syncedAt: summary?.synced_at ?? null
        };
      })
    });
  });

  router.post("/sync", requireUser, requireAdmin, (req: IntegrationRequest, res) => {
    const { config, missing } = getRuntimeConfig();
    if (!config) {
      res.status(503).json({ error: "Configura las variables OAuth de Loyverse en el servidor.", missing });
      return;
    }
    const token = getTokenRow();
    if (!token) {
      res.status(409).json({ error: "Conecta una cuenta Loyverse antes de sincronizar." });
      return;
    }
    if (activeSyncRunId) {
      res.status(409).json({ error: "Ya hay una sincronización en curso.", runId: activeSyncRunId });
      return;
    }
    const runId = randomBytes(16).toString("hex");
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: "Debes iniciar sesión para continuar." });
      return;
    }
    db.prepare("INSERT INTO loyverse_sync_runs(id,merchant_id,status,started_by,started_at) VALUES(?,?,'running',?,?)")
      .run(runId, token.merchant_id, userId, new Date().toISOString());
    activeSyncRunId = runId;
    recordAudit(audit, userId, "loyverse.sync.start", runId);
    res.status(202).json({ runId });
    void runSync(runId, userId, token.merchant_id, config).catch((error: unknown) => {
      console.error("No se pudo finalizar la sincronización de Loyverse:", safeErrorMessage(error));
    });
  });

  router.get("/sync/:id", requireUser, requireAdmin, (req, res) => {
    const runId = queryString(req.params.id);
    if (!runId) {
      res.status(400).json({ error: "El identificador de sincronización no es válido." });
      return;
    }
    const token = getTokenRow();
    const run = token ? db.prepare(`
      SELECT id,status,started_at,finished_at,counts_json,errors_json
      FROM loyverse_sync_runs WHERE id=? AND merchant_id=?
    `).get(runId, token.merchant_id) as {
      id: string; status: string; started_at: string; finished_at: string | null;
      counts_json: string; errors_json: string;
    } | undefined : undefined;
    if (!run) {
      res.status(404).json({ error: "No se encontró esa sincronización." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      id: run.id,
      status: run.status,
      startedAt: run.started_at,
      finishedAt: run.finished_at,
      counts: JSON.parse(run.counts_json),
      errors: JSON.parse(run.errors_json) as SyncError[]
    });
  });

  router.post("/disconnect", requireUser, requireAdmin, (req: IntegrationRequest, res) => {
    if (activeSyncRunId) {
      res.status(409).json({ error: "Espera a que termine la sincronización antes de desconectar." });
      return;
    }
    db.prepare("DELETE FROM loyverse_tokens WHERE id=1").run();
    db.prepare("DELETE FROM loyverse_oauth_states").run();
    recordAudit(audit, req.user?.id, "loyverse.disconnect", "account");
    res.json({ ok: true, mirrorPreserved: true });
  });

  app.use("/api/loyverse", router);
}
