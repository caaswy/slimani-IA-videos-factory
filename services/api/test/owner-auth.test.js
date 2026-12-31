import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import { createOwnerAuth } from "../src/auth/owner-auth.js";
import { AuthenticationError } from "../src/auth/supabase-auth.js";

const userId = "7c8e8d1a-0f42-4b2a-8e31-10a6a5a9f321";
const password = "correct horse battery staple";
const secret = "test-session-secret-that-is-longer-than-thirty-two-bytes";
const response = () => ({ headers: {}, setHeader(key, value) { this.headers[key] = value; } });
const cookie = res => res.headers["set-cookie"].split(";")[0].split("=")[1];
const request = (token, userAgent = "Mozilla/5.0 (Linux; Android 15)") => ({
  headers: { cookie: token ? `slimani_owner_session=${token}` : "", "user-agent": userAgent },
  socket: { remoteAddress: "127.0.0.1" }
});

function memoryStore() {
  const rows = new Map();
  return {
    rows,
    async create(session) {
      const key = Buffer.from(session.tokenHash).toString("hex");
      rows.set(key, { id: randomUUID(), owner_id: session.ownerId,
        encrypted_access_token: session.encryptedAccessToken,
        encrypted_refresh_token: session.encryptedRefreshToken,
        access_expires_at: session.accessExpiresAt, created_at: new Date(),
        last_activity_at: new Date(), idle_expires_at: session.idleExpiresAt,
        expires_at: session.expiresAt, revoked_at: null,
        device_label: session.deviceLabel, user_agent: session.userAgent });
    },
    async withLockedSession(hash, work) {
      const row = rows.get(Buffer.from(hash).toString("hex")) || null;
      const outcome = await work(row);
      if (row && outcome?.update) {
        row.encrypted_access_token = outcome.update.encryptedAccessToken;
        row.encrypted_refresh_token = outcome.update.encryptedRefreshToken;
        row.access_expires_at = outcome.update.accessExpiresAt;
        row.last_activity_at = outcome.update.lastActivityAt;
        row.idle_expires_at = outcome.update.idleExpiresAt;
      }
      return outcome?.value;
    },
    async revokeByHash(hash, reason) {
      const row = rows.get(Buffer.from(hash).toString("hex"));
      if (!row || row.revoked_at) return false;
      row.revoked_at = new Date(); row.revoke_reason = reason; return true;
    },
    async list(owner, current) {
      return [...rows.values()].filter(r => r.owner_id === owner && !r.revoked_at)
        .map(r => ({ id: r.id, device_label: r.device_label, user_agent: r.user_agent,
          is_current: r.id === current }));
    },
    async revokeOne(owner, id) {
      const row = [...rows.values()].find(r => r.owner_id === owner && r.id === id && !r.revoked_at);
      if (!row) return false; row.revoked_at = new Date(); return true;
    },
    async revokeAll(owner) {
      let count = 0;
      for (const row of rows.values()) if (row.owner_id === owner && !row.revoked_at) {
        row.revoked_at = new Date(); count++;
      }
      return count;
    }
  };
}

async function fixture() {
  const hash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const store = memoryStore();
  const calls = { login: 0, refresh: 0 };
  let time = 1800000000000;
  let sequence = 0;
  const supabaseAuth = {
    async signIn({ email, password: supplied }) {
      calls.login++;
      assert.equal(email, "owner@example.com"); assert.equal(supplied, password);
      sequence++;
      return { accessToken: `access-${sequence}`, refreshToken: `refresh-${sequence}`,
        expiresIn: 3600, user: { id: userId, email } };
    },
    async refreshSession(refreshToken) {
      calls.refresh++;
      const n = Number(refreshToken.split("-")[1]);
      return { accessToken: `access-refreshed-${n}`, refreshToken: `refresh-refreshed-${n}`, expiresIn: 3600 };
    },
    async authenticate(req) {
      const token = req.headers.authorization.slice(7);
      if (!token.startsWith("access-")) throw new AuthenticationError(401, "INVALID");
      return { id: userId, accessToken: token };
    }
  };
  const auth = createOwnerAuth({ supabaseAuth, sessionStore: store, ownerEmail: "owner@example.com",
    passwordHash: hash, sessionSecret: secret, now: () => time });
  return { auth, store, calls, setTime: value => { time = value; } };
}

test("owner login creates an independent opaque HttpOnly device session", async () => {
  const f = await fixture(), res = response();
  const user = await f.auth.login({ password }, request(null), res);
  assert.equal(user.id, userId);
  assert.equal(f.store.rows.size, 1);
  assert.match(res.headers["set-cookie"], /HttpOnly/);
  assert.match(res.headers["set-cookie"], /SameSite=Strict/);
  assert.equal(res.headers["set-cookie"].includes("access-1"), false);
  assert.equal(res.headers["set-cookie"].includes("refresh-1"), false);
  assert.equal([...f.store.rows.values()][0].device_label, "Android phone or tablet");
});

test("multiple devices receive independent sessions", async () => {
  const f = await fixture(), a = response(), b = response();
  await f.auth.login({ password }, request(null, "Android"), a);
  await f.auth.login({ password }, request(null, "Windows"), b);
  assert.equal(f.store.rows.size, 2);
  assert.notEqual(cookie(a), cookie(b));
  assert.equal((await f.auth.listSessions({ id: userId, sessionId: "none" })).length, 2);
});

test("a revoked device session is rejected immediately while another stays active", async () => {
  const f = await fixture(), a = response(), b = response();
  await f.auth.login({ password }, request(null, "Android"), a);
  await f.auth.login({ password }, request(null, "Windows"), b);
  const first = await f.auth.authenticate(request(cookie(a)), response());
  assert.equal(first.id, userId);
  assert.equal(await f.auth.revokeSession(first, first.sessionId), true);
  await assert.rejects(f.auth.authenticate(request(cookie(a)), response()), e => e.statusCode === 401);
  assert.equal((await f.auth.authenticate(request(cookie(b)), response())).id, userId);
});

test("logout revokes only the current session", async () => {
  const f = await fixture(), a = response(), b = response();
  await f.auth.login({ password }, request(null), a);
  await f.auth.login({ password }, request(null), b);
  await f.auth.logout(request(cookie(a)), response());
  await assert.rejects(f.auth.authenticate(request(cookie(a)), response()), e => e.statusCode === 401);
  assert.equal((await f.auth.authenticate(request(cookie(b)), response())).id, userId);
});

test("revoke all invalidates every device session", async () => {
  const f = await fixture(), a = response(), b = response();
  await f.auth.login({ password }, request(null), a);
  await f.auth.login({ password }, request(null), b);
  assert.equal(await f.auth.revokeAll({ id: userId }, response()), 2);
  await assert.rejects(f.auth.authenticate(request(cookie(a)), response()), e => e.statusCode === 401);
  await assert.rejects(f.auth.authenticate(request(cookie(b)), response()), e => e.statusCode === 401);
});

test("expired idle sessions are rejected", async () => {
  const f = await fixture(), res = response();
  await f.auth.login({ password }, request(null), res);
  f.setTime(1800000000000 + 8 * 60 * 60 * 1000 + 1);
  await assert.rejects(f.auth.authenticate(request(cookie(res)), response()), e => e.statusCode === 401);
});

test("expired Supabase access token is refreshed under the session lock", async () => {
  const f = await fixture(), res = response();
  await f.auth.login({ password }, request(null), res);
  f.setTime(1800003600000);
  const identity = await f.auth.authenticate(request(cookie(res)), response());
  assert.equal(identity.accessToken, "access-refreshed-1");
  assert.equal(f.calls.refresh, 1);
});

test("wrong owner password is rejected before Supabase sign-in", async () => {
  const f = await fixture();
  await assert.rejects(f.auth.login({ password: "wrong password" }, request(null), response()),
    e => e.code === "INVALID_CREDENTIALS");
  assert.equal(f.calls.login, 0);
});

test("weak session secrets and non-Argon2id hashes are rejected", () => {
  const adapter = { signIn: async () => ({}) }, store = memoryStore();
  assert.throws(() => createOwnerAuth({ supabaseAuth: adapter, sessionStore: store,
    ownerEmail: "owner@example.com", passwordHash: "$2b$bcrypt", sessionSecret: secret }), /ARGON2ID/);
  assert.throws(() => createOwnerAuth({ supabaseAuth: adapter, sessionStore: store,
    ownerEmail: "owner@example.com", passwordHash: "$argon2id$hash", sessionSecret: "short" }), /32_BYTES/);
});
