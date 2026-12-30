import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  issueTerminalRevocationChallenge,
  revokeTenantTerminalSession
} from "./terminal-session-utils";

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE stores (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE saas_account_stores (
      account_id INTEGER NOT NULL,
      store_id INTEGER NOT NULL,
      PRIMARY KEY(account_id,store_id)
    );
    CREATE TABLE sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      store_id INTEGER NOT NULL,
      display_name TEXT NOT NULL,
      last_seen_at TEXT,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    INSERT INTO users VALUES (1,'Admin'),(2,'Member'),(3,'Other account');
    INSERT INTO stores VALUES (11,'North'),(12,'South'),(21,'Other');
    INSERT INTO saas_account_stores VALUES (7,11),(7,12),(8,21);
  `);
  return db;
}

function addSession(db: DatabaseSync, id: string, userId: number, storeId: number, expiresAt: string) {
  db.prepare(`
    INSERT INTO sessions(id,user_id,store_id,display_name,last_seen_at,created_at,expires_at)
    VALUES(?,?,?,'Web','2026-12-28T10:00:00.000Z','2026-12-28T09:00:00.000Z',?)
  `).run(id, userId, storeId, expiresAt);
}

test("revocation challenge returns tenant sessions to admins and only owned sessions to members", () => {
  const db = createDatabase();
  const now = new Date("2026-12-28T12:00:00.000Z");
  try {
    addSession(db, "admin-terminal", 1, 11, "2026-12-28T20:00:00.000Z");
    addSession(db, "member-terminal", 2, 12, "2026-12-28T20:00:00.000Z");
    addSession(db, "other-account-terminal", 3, 21, "2026-12-28T20:00:00.000Z");

    const adminChallenge = issueTerminalRevocationChallenge(db, 7, 1, true, now);
    assert.deepEqual(adminChallenge?.sessions.map((session) => session.id), ["admin-terminal", "member-terminal"]);
    const memberChallenge = issueTerminalRevocationChallenge(db, 7, 2, false, now);
    assert.deepEqual(memberChallenge?.sessions.map((session) => session.id), ["member-terminal"]);
  } finally {
    db.close();
  }
});

test("revocation is one-use and cannot close a different tenant's session", () => {
  const db = createDatabase();
  const sessions = new Map<string, unknown>();
  const now = new Date("2026-12-28T12:00:00.000Z");
  try {
    addSession(db, "tenant-terminal", 1, 11, "2026-12-28T20:00:00.000Z");
    addSession(db, "other-terminal", 3, 21, "2026-12-28T20:00:00.000Z");
    const challenge = issueTerminalRevocationChallenge(db, 7, 1, true, now);
    assert.ok(challenge);

    assert.equal(revokeTenantTerminalSession(db, sessions, challenge.token, "other-terminal", now), null);
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM sessions WHERE id='other-terminal'").get() as { count: number }).count, 1);
    assert.equal(revokeTenantTerminalSession(db, sessions, challenge.token, "tenant-terminal", now), null);

    const retryChallenge = issueTerminalRevocationChallenge(db, 7, 1, true, now);
    assert.ok(retryChallenge);
    assert.deepEqual(
      revokeTenantTerminalSession(db, sessions, retryChallenge.token, "tenant-terminal", now),
      { accountId: 7, userId: 1 }
    );
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM sessions WHERE id='tenant-terminal'").get() as { count: number }).count, 0);
  } finally {
    db.close();
  }
});

test("expired revocation challenges cannot terminate a session", () => {
  const db = createDatabase();
  try {
    addSession(db, "tenant-terminal", 1, 11, "2026-12-28T20:00:00.000Z");
    const createdAt = new Date("2026-12-28T12:00:00.000Z");
    const challenge = issueTerminalRevocationChallenge(db, 7, 1, true, createdAt);
    assert.ok(challenge);
    assert.equal(
      revokeTenantTerminalSession(db, new Map(), challenge.token, "tenant-terminal", new Date("2026-12-28T12:06:00.000Z")),
      null
    );
    assert.equal((db.prepare("SELECT COUNT(*) AS count FROM sessions WHERE id='tenant-terminal'").get() as { count: number }).count, 1);
  } finally {
    db.close();
  }
});
