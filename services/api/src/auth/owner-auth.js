import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import argon2 from "argon2";
import { AuthenticationError } from "./supabase-auth.js";

const COOKIE_NAME = "slimani_owner_session";
const IDLE_TIMEOUT_MS = 8 * 60 * 60 * 1000;
const ABSOLUTE_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000;
const bearer = token => ({ headers: { authorization: `Bearer ${token}` } });

function readCookie(req) {
  const header = req.headers.cookie;
  if (typeof header !== "string") return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index >= 0 && part.slice(0, index).trim() === COOKIE_NAME) {
      return part.slice(index + 1).trim();
    }
  }
  return null;
}

function encrypt(value, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

function decrypt(value, key) {
  try {
    if (typeof value !== "string" || value.length > 16384) return null;
    const raw = Buffer.from(value, "base64url");
    if (raw.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

function deviceLabel(userAgent) {
  if (/android/i.test(userAgent)) return "Android phone or tablet";
  if (/iphone|ipad/i.test(userAgent)) return "Apple mobile device";
  if (/windows/i.test(userAgent)) return "Windows computer";
  if (/macintosh|mac os/i.test(userAgent)) return "Mac computer";
  if (/linux/i.test(userAgent)) return "Linux computer";
  return "Unknown device";
}

export function createOwnerAuth({
  supabaseAuth, sessionStore, ownerEmail, passwordHash, sessionSecret,
  secureCookies = process.env.NODE_ENV === "production", now = () => Date.now()
}) {
  if (!supabaseAuth || typeof supabaseAuth.signIn !== "function") {
    throw new Error("OWNER_AUTH_SUPABASE_ADAPTER_REQUIRED");
  }
  if (!sessionStore || typeof sessionStore.withLockedSession !== "function") {
    throw new Error("OWNER_SESSION_STORE_REQUIRED");
  }
  if (typeof ownerEmail !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
    throw new Error("OWNER_EMAIL_CONFIGURATION_REQUIRED");
  }
  if (typeof passwordHash !== "string" || !passwordHash.startsWith("$argon2id$")) {
    throw new Error("OWNER_PASSWORD_HASH_MUST_BE_ARGON2ID");
  }
  if (typeof sessionSecret !== "string" || Buffer.byteLength(sessionSecret) < 32) {
    throw new Error("OWNER_SESSION_SECRET_MUST_BE_AT_LEAST_32_BYTES");
  }

  const key = createHash("sha256").update(sessionSecret).digest();
  const setCookie = (res, token) => res.setHeader("set-cookie",
    `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800${secureCookies ? "; Secure" : ""}`);
  const clearCookie = res => res.setHeader("set-cookie",
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureCookies ? "; Secure" : ""}`);

  async function verify(accessToken, userId) {
    const identity = await supabaseAuth.authenticate(bearer(accessToken));
    if (identity.id !== userId) throw new AuthenticationError(401, "INVALID_OR_EXPIRED_SESSION");
    return identity;
  }

  return Object.freeze({
    async login({ password }, req, res) {
      if (typeof password !== "string" || password.length < 1 || password.length > 128) {
        throw new AuthenticationError(401, "INVALID_CREDENTIALS");
      }
      let valid = false;
      try { valid = await argon2.verify(passwordHash, password, { type: argon2.argon2id }); }
      catch { throw new AuthenticationError(503, "OWNER_AUTH_CONFIGURATION_INVALID"); }
      if (!valid) throw new AuthenticationError(401, "INVALID_CREDENTIALS");

      let result;
      try { result = await supabaseAuth.signIn({ email: ownerEmail, password }); }
      catch (error) {
        if (error?.statusCode === 400 || error?.statusCode === 401) {
          throw new AuthenticationError(401, "INVALID_CREDENTIALS");
        }
        throw error;
      }
      if (!result?.accessToken || !result?.refreshToken || !result?.user?.id ||
          (result.user.email && result.user.email.toLowerCase() !== ownerEmail.toLowerCase())) {
        throw new AuthenticationError(503, "OWNER_AUTH_UPSTREAM_SESSION_INCOMPLETE");
      }

      const timestamp = now();
      const token = randomBytes(32).toString("base64url");
      const userAgent = typeof req?.headers?.["user-agent"] === "string"
        ? req.headers["user-agent"].slice(0, 512) : "";
      const remoteAddress = typeof req?.socket?.remoteAddress === "string"
        ? req.socket.remoteAddress : "";
      try {
        await sessionStore.create({
          ownerId: result.user.id,
          tokenHash: createHash("sha256").update(token).digest(),
          encryptedAccessToken: encrypt(result.accessToken, key),
          encryptedRefreshToken: encrypt(result.refreshToken, key),
          accessExpiresAt: new Date(result.expiresAt || timestamp + (result.expiresIn || 3600) * 1000),
          deviceLabel: deviceLabel(userAgent),
          userAgent,
          ipFingerprint: remoteAddress ? createHmac("sha256", key).update(remoteAddress).digest("hex") : null,
          idleExpiresAt: new Date(timestamp + IDLE_TIMEOUT_MS),
          expiresAt: new Date(timestamp + ABSOLUTE_TIMEOUT_MS)
        });
      } catch {
        throw new AuthenticationError(503, "OWNER_SESSION_DATABASE_UNAVAILABLE");
      }
      setCookie(res, token);
      return Object.freeze({ id: result.user.id, email: result.user.email || ownerEmail });
    },

    async authenticate(req, res) {
      const token = readCookie(req);
      if (!token || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) {
        clearCookie(res);
        throw new AuthenticationError(401, "AUTHENTICATION_REQUIRED");
      }
      const tokenHash = createHash("sha256").update(token).digest();
      try {
        const identity = await sessionStore.withLockedSession(tokenHash, async row => {
          const timestamp = now();
          if (!row || row.revoked_at ||
              new Date(row.idle_expires_at).getTime() <= timestamp ||
              new Date(row.expires_at).getTime() <= timestamp) {
            return { value: null };
          }

          let accessToken = decrypt(row.encrypted_access_token, key);
          let refreshToken = decrypt(row.encrypted_refresh_token, key);
          if (!accessToken || !refreshToken) return { value: null };

          let accessExpiresAt = new Date(row.access_expires_at).getTime();
          if (!Number.isFinite(accessExpiresAt) || accessExpiresAt <= timestamp + 60000) {
            let refreshed;
            try { refreshed = await supabaseAuth.refreshSession(refreshToken); }
            catch (error) {
              if (error?.statusCode === 401) return { value: null };
              throw error;
            }
            if (!refreshed?.accessToken || !refreshed?.refreshToken) return { value: null };
            accessToken = refreshed.accessToken;
            refreshToken = refreshed.refreshToken;
            accessExpiresAt = refreshed.expiresAt || timestamp + (refreshed.expiresIn || 3600) * 1000;
          }

          let verified;
          try { verified = await verify(accessToken, row.owner_id); }
          catch (error) {
            if (error?.statusCode === 401) return { value: null };
            throw error;
          }

          return {
            value: Object.freeze({ id: verified.id, email: ownerEmail, accessToken, sessionId: row.id }),
            update: {
              encryptedAccessToken: encrypt(accessToken, key),
              encryptedRefreshToken: encrypt(refreshToken, key),
              accessExpiresAt: new Date(accessExpiresAt),
              lastActivityAt: new Date(timestamp),
              idleExpiresAt: new Date(Math.min(timestamp + IDLE_TIMEOUT_MS, new Date(row.expires_at).getTime()))
            }
          };
        });
        if (!identity) {
          clearCookie(res);
          throw new AuthenticationError(401, "AUTHENTICATION_REQUIRED");
        }
        setCookie(res, token);
        return identity;
      } catch (error) {
        if (error instanceof AuthenticationError) throw error;
        throw new AuthenticationError(503, "OWNER_SESSION_DATABASE_UNAVAILABLE");
      }
    },

    async logout(req, res) {
      const token = readCookie(req);
      clearCookie(res);
      if (token && /^[A-Za-z0-9_-]{40,64}$/.test(token)) {
        try {
          await sessionStore.revokeByHash(createHash("sha256").update(token).digest(), "logout");
        } catch {
          throw new AuthenticationError(503, "OWNER_SESSION_DATABASE_UNAVAILABLE");
        }
      }
      return Object.freeze({ signedOut: true });
    },

    async listSessions(identity) {
      try { return await sessionStore.list(identity.id, identity.sessionId); }
      catch { throw new AuthenticationError(503, "OWNER_SESSION_DATABASE_UNAVAILABLE"); }
    },

    async revokeSession(identity, sessionId) {
      try { return await sessionStore.revokeOne(identity.id, sessionId); }
      catch { throw new AuthenticationError(503, "OWNER_SESSION_DATABASE_UNAVAILABLE"); }
    },

    async revokeAll(identity, res) {
      try {
        const count = await sessionStore.revokeAll(identity.id);
        clearCookie(res);
        return count;
      } catch {
        throw new AuthenticationError(503, "OWNER_SESSION_DATABASE_UNAVAILABLE");
      }
    }
  });
}
