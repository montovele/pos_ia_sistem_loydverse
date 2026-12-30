import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

type TerminalSessionMap = { delete(key: string): boolean };
type TerminalRevocationChallenge = {
  accountId: number;
  userId: number;
  canRevokeAccount: boolean;
  expiresAt: number;
};

type LimitedTerminal = {
  id: string;
  displayName: string;
  storeName: string | null;
  userName: string;
  lastSeenAt: string | null;
  expiresAt: string;
};

const challengeLifetimeMs = 5 * 60 * 1000;
const revocationChallenges = new Map<string, TerminalRevocationChallenge>();

export function issueTerminalRevocationChallenge(
  db: DatabaseSync,
  accountId: number,
  userId: number,
  canRevokeAccount: boolean,
  now = new Date()
) {
  for (const [token, challenge] of revocationChallenges) {
    if (challenge.expiresAt <= now.getTime()) revocationChallenges.delete(token);
  }

  const sessions = db.prepare(`
    SELECT s.id,s.display_name AS displayName,st.name AS storeName,u.name AS userName,
           s.last_seen_at AS lastSeenAt,s.expires_at AS expiresAt
    FROM sessions s
    JOIN saas_account_stores account_store ON account_store.store_id=s.store_id
    JOIN stores st ON st.id=s.store_id
    JOIN users u ON u.id=s.user_id
    WHERE account_store.account_id=? AND s.expires_at>?
      AND (?=1 OR s.user_id=?)
    ORDER BY s.last_seen_at DESC,s.created_at DESC
  `).all(accountId, now.toISOString(), canRevokeAccount ? 1 : 0, userId) as LimitedTerminal[];
  if (sessions.length === 0) return null;

  const token = randomUUID();
  revocationChallenges.set(token, {
    accountId,
    userId,
    canRevokeAccount,
    expiresAt: now.getTime() + challengeLifetimeMs
  });
  return {
    token,
    sessions: sessions.map((session) => ({
      ...session,
      displayName: session.displayName || "Dispositivo TPV",
      storeName: session.storeName || null,
      lastSeenAt: session.lastSeenAt || null
    }))
  };
}

export function revokeTenantTerminalSession(
  db: DatabaseSync,
  sessions: TerminalSessionMap,
  token: string,
  sessionId: string,
  now = new Date()
) {
  const challenge = revocationChallenges.get(token);
  if (!challenge || challenge.expiresAt <= now.getTime()) {
    revocationChallenges.delete(token);
    return null;
  }
  revocationChallenges.delete(token);

  const result = db.prepare(`
    DELETE FROM sessions
    WHERE id=? AND expires_at>?
      AND store_id IN (
        SELECT store_id FROM saas_account_stores WHERE account_id=?
      )
      AND (?=1 OR user_id=?)
  `).run(
    sessionId, now.toISOString(), challenge.accountId,
    challenge.canRevokeAccount ? 1 : 0, challenge.userId
  );
  if (result.changes === 0) return null;
  sessions.delete(sessionId);
  return { accountId: challenge.accountId, userId: challenge.userId };
}
