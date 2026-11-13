/**
 * A deliberately partial Auth.js adapter over this app's SQLite database.
 *
 * Adapted from indie-degree (magic-link tokens, users) and 1-percent-more-fluent
 * (passkeys). With JWT sessions Auth.js never calls the session methods, so
 * they are absent rather than stubbed: a stub that silently does nothing looks
 * like a session store and is not one.
 */
import { randomUUID } from "node:crypto";
import type { Adapter, AdapterAuthenticator, AdapterUser, VerificationToken } from "next-auth/adapters";
import { rawDb } from "@/lib/db";

interface UserRow {
  id: string;
  email: string | null;
  name: string | null;
  image: string | null;
  email_verified: string | null;
}

const SELECT = "SELECT id, email, name, image, email_verified FROM users";

function toUser(row: UserRow | undefined): AdapterUser | null {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email ?? "",
    name: row.name,
    image: row.image,
    emailVerified: row.email_verified ? new Date(row.email_verified) : null,
  };
}

interface AuthenticatorRow {
  credential_id: string;
  user_id: string;
  provider_account_id: string;
  credential_public_key: string;
  counter: number;
  credential_device_type: string;
  credential_backed_up: number;
  transports: string | null;
}

function toAuthenticator(row: unknown): AdapterAuthenticator | null {
  const r = row as AuthenticatorRow | undefined;
  if (!r) return null;
  return {
    credentialID: r.credential_id,
    userId: r.user_id,
    providerAccountId: r.provider_account_id,
    credentialPublicKey: r.credential_public_key,
    counter: r.counter,
    credentialDeviceType: r.credential_device_type,
    credentialBackedUp: Boolean(r.credential_backed_up),
    transports: r.transports ?? undefined,
  } as AdapterAuthenticator;
}

export function SqliteAdapter(): Adapter {
  return {
    async createUser(user) {
      const id = randomUUID();
      rawDb()
        .prepare("INSERT INTO users (id, email, name, image, email_verified, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(id, user.email ?? null, user.name ?? null, user.image ?? null,
          user.emailVerified ? user.emailVerified.toISOString() : null, new Date().toISOString());
      return { ...user, id } as AdapterUser;
    },

    async getUser(id) {
      return toUser(rawDb().prepare(`${SELECT} WHERE id = ?`).get(id) as UserRow);
    },

    async getUserByEmail(email) {
      return toUser(rawDb().prepare(`${SELECT} WHERE email = ?`).get(email) as UserRow);
    },

    async getUserByAccount({ provider, providerAccountId }) {
      return toUser(
        rawDb()
          .prepare(`SELECT u.id, u.email, u.name, u.image, u.email_verified FROM users u
                    JOIN accounts a ON a.user_id = u.id WHERE a.provider = ? AND a.provider_account_id = ?`)
          .get(provider, providerAccountId) as UserRow,
      );
    },

    async updateUser(user) {
      const db = rawDb();
      const cur = db.prepare(`${SELECT} WHERE id = ?`).get(user.id) as UserRow;
      db.prepare("UPDATE users SET email = ?, name = ?, image = ?, email_verified = ? WHERE id = ?").run(
        user.email ?? cur?.email ?? null,
        user.name ?? cur?.name ?? null,
        user.image ?? cur?.image ?? null,
        user.emailVerified ? user.emailVerified.toISOString() : (cur?.email_verified ?? null),
        user.id,
      );
      return toUser(db.prepare(`${SELECT} WHERE id = ?`).get(user.id) as UserRow) as AdapterUser;
    },

    async linkAccount(account) {
      rawDb()
        .prepare("INSERT OR IGNORE INTO accounts (user_id, provider, provider_account_id, type) VALUES (?, ?, ?, ?)")
        .run(account.userId, account.provider, account.providerAccountId, account.type);
    },

    async getAccount(providerAccountId, provider) {
      const row = rawDb()
        .prepare("SELECT user_id, provider, provider_account_id, type FROM accounts WHERE provider_account_id = ? AND provider = ?")
        .get(providerAccountId, provider) as { user_id: string; provider: string; provider_account_id: string; type: string } | undefined;
      return row ? { userId: row.user_id, provider: row.provider, providerAccountId: row.provider_account_id, type: row.type as "webauthn" } : null;
    },

    async createVerificationToken(token) {
      rawDb()
        .prepare("INSERT INTO verification_tokens (identifier, token, expires) VALUES (?, ?, ?)")
        .run(token.identifier, token.token, token.expires.toISOString());
      return token;
    },

    /**
     * Single use: deleted as it is read, inside a transaction, so a link
     * cannot be replayed even if the email is forwarded. Auth.js checks the
     * expiry; the row is consumed either way, so a stale link cannot retry.
     */
    async useVerificationToken({ identifier, token }) {
      const db = rawDb();
      return db.transaction(() => {
        const row = db
          .prepare("SELECT identifier, token, expires FROM verification_tokens WHERE identifier = ? AND token = ?")
          .get(identifier, token) as { identifier: string; token: string; expires: string } | undefined;
        if (!row) return null;
        db.prepare("DELETE FROM verification_tokens WHERE identifier = ? AND token = ?").run(identifier, token);
        return { identifier: row.identifier, token: row.token, expires: new Date(row.expires) } satisfies VerificationToken;
      })();
    },

    async getAuthenticator(credentialID) {
      return toAuthenticator(rawDb().prepare("SELECT * FROM authenticators WHERE credential_id = ?").get(credentialID));
    },

    async createAuthenticator(a) {
      rawDb()
        .prepare(`INSERT INTO authenticators (credential_id, user_id, provider_account_id, credential_public_key,
                   counter, credential_device_type, credential_backed_up, transports, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(a.credentialID, a.userId, a.providerAccountId, a.credentialPublicKey, a.counter,
          a.credentialDeviceType, a.credentialBackedUp ? 1 : 0, a.transports ?? null, new Date().toISOString());
      return a;
    },

    async listAuthenticatorsByUserId(userId) {
      return rawDb()
        .prepare("SELECT * FROM authenticators WHERE user_id = ? ORDER BY created_at")
        .all(userId)
        .map((r) => toAuthenticator(r)!)
        .filter(Boolean);
    },

    async updateAuthenticatorCounter(credentialID, counter) {
      rawDb().prepare("UPDATE authenticators SET counter = ? WHERE credential_id = ?").run(counter, credentialID);
      const updated = toAuthenticator(rawDb().prepare("SELECT * FROM authenticators WHERE credential_id = ?").get(credentialID));
      if (!updated) throw new Error(`no authenticator ${credentialID}`);
      return updated;
    },
  };
}

/** The owner's passkeys, for listing and revoking: never the key material. */
export function listPasskeys(userId: string) {
  return (
    rawDb()
      .prepare("SELECT credential_id, credential_device_type, credential_backed_up, created_at FROM authenticators WHERE user_id = ? ORDER BY created_at")
      .all(userId) as { credential_id: string; credential_device_type: string; credential_backed_up: number; created_at: string }[]
  ).map((r) => ({ credentialId: r.credential_id, synced: Boolean(r.credential_backed_up), addedOn: r.created_at.slice(0, 10) }));
}

/** Revoke one, scoped by user so another account's credential id matches nothing. */
export function removePasskey(userId: string, credentialId: string): boolean {
  return rawDb().prepare("DELETE FROM authenticators WHERE user_id = ? AND credential_id = ?").run(userId, credentialId).changes > 0;
}
