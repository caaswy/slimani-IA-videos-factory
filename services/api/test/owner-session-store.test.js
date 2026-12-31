import test from "node:test";
import assert from "node:assert/strict";
import { createOwnerSessionStore } from "../src/auth/owner-session-store.js";

function fakePool() {
  const calls = [];
  const clientCalls = [];
  const row = {
    id: "9e8a2f8a-4f12-4f14-9b2f-8a7c5d9e3f11",
    owner_id: "7c8e8d1a-0f42-4b2a-8e31-10a6a5a9f321",
    encrypted_access_token: "encrypted-access",
    encrypted_refresh_token: "encrypted-refresh",
    access_expires_at: new Date(Date.now() + 3600000),
    idle_expires_at: new Date(Date.now() + 3600000),
    expires_at: new Date(Date.now() + 86400000),
    revoked_at: null
  };
  const client = {
    async query(sql, params = []) {
      clientCalls.push({ sql, params });
      if (sql.includes("select id, owner_id")) return { rows: [row], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release() { clientCalls.push({ sql: "release", params: [] }); }
  };
  return {
    calls, clientCalls, row,
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("select id, device_label")) return { rows: [{ id: row.id, is_current: true }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    async connect() { return client; }
  };
}

test("session store requires a PostgreSQL pool", () => {
  assert.throws(() => createOwnerSessionStore(null), /DATABASE_POOL_REQUIRED/);
});

test("create stores only supplied token hash and encrypted token values", async () => {
  const pool = fakePool(), store = createOwnerSessionStore(pool);
  const tokenHash = Buffer.alloc(32, 7);
  await store.create({
    ownerId: pool.row.owner_id, tokenHash, encryptedAccessToken: "cipher-access",
    encryptedRefreshToken: "cipher-refresh", accessExpiresAt: new Date(),
    deviceLabel: "Android phone or tablet", userAgent: "Android", ipFingerprint: "fingerprint",
    idleExpiresAt: new Date(Date.now() + 3600000), expiresAt: new Date(Date.now() + 86400000)
  });
  assert.match(pool.calls[0].sql, /insert into public\.owner_sessions/);
  assert.equal(pool.calls[0].params[1], tokenHash);
  assert.equal(pool.calls[0].params.includes("raw-session-token"), false);
  assert.equal(pool.calls[0].params.includes("cipher-access"), true);
});

test("session validation holds a row lock and commits token rotation atomically", async () => {
  const pool = fakePool(), store = createOwnerSessionStore(pool);
  const result = await store.withLockedSession(Buffer.alloc(32, 1), async row => ({
    value: row.id,
    update: {
      encryptedAccessToken: "new-access", encryptedRefreshToken: "new-refresh",
      accessExpiresAt: new Date(), lastActivityAt: new Date(), idleExpiresAt: new Date()
    }
  }));
  assert.equal(result, pool.row.id);
  assert.match(pool.clientCalls[1].sql, /for update/i);
  assert.match(pool.clientCalls[2].sql, /update public\.owner_sessions/i);
  assert.equal(pool.clientCalls.at(-2).sql, "commit");
  assert.equal(pool.clientCalls.at(-1).sql, "release");
});

test("session listing and individual revocation are scoped to the owner", async () => {
  const pool = fakePool(), store = createOwnerSessionStore(pool);
  const ownerId = pool.row.owner_id;
  const listed = await store.list(ownerId, pool.row.id);
  assert.equal(listed.length, 1);
  assert.equal(pool.calls[0].params[0], ownerId);
  await store.revokeOne(ownerId, pool.row.id);
  assert.match(pool.calls[1].sql, /owner_id = \$1 and id = \$2/);
  assert.deepEqual(pool.calls[1].params, [ownerId, pool.row.id]);
});

test("revoke all updates only the selected owner sessions", async () => {
  const pool = fakePool(), store = createOwnerSessionStore(pool);
  await store.revokeAll(pool.row.owner_id);
  assert.match(pool.calls[0].sql, /owner_id = \$1 and revoked_at is null/);
  assert.deepEqual(pool.calls[0].params, [pool.row.owner_id]);
});
