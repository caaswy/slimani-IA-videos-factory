export function createOwnerSessionStore(pool) {
  if (!pool || typeof pool.connect !== "function") {
    throw new Error("OWNER_SESSION_DATABASE_POOL_REQUIRED");
  }

  return Object.freeze({
    async create(session) {
      await pool.query(
        `insert into public.owner_sessions
          (owner_id, session_token_hash, encrypted_access_token, encrypted_refresh_token,
           access_expires_at, device_label, user_agent, ip_fingerprint,
           idle_expires_at, expires_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [session.ownerId, session.tokenHash, session.encryptedAccessToken,
         session.encryptedRefreshToken, session.accessExpiresAt, session.deviceLabel,
         session.userAgent, session.ipFingerprint, session.idleExpiresAt, session.expiresAt]
      );
    },

    async withLockedSession(tokenHash, work) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const found = await client.query(
          `select id, owner_id, encrypted_access_token, encrypted_refresh_token,
                  access_expires_at, created_at, last_activity_at, idle_expires_at,
                  expires_at, revoked_at
             from public.owner_sessions
            where session_token_hash = $1
            for update`,
          [tokenHash]
        );
        const row = found.rows[0] || null;
        const outcome = await work(row);
        if (outcome?.update && row) {
          await client.query(
            `update public.owner_sessions
                set encrypted_access_token = $2,
                    encrypted_refresh_token = $3,
                    access_expires_at = $4,
                    last_activity_at = $5,
                    idle_expires_at = $6
              where id = $1 and revoked_at is null`,
            [row.id, outcome.update.encryptedAccessToken,
             outcome.update.encryptedRefreshToken, outcome.update.accessExpiresAt,
             outcome.update.lastActivityAt, outcome.update.idleExpiresAt]
          );
        }
        await client.query("commit");
        return outcome?.value;
      } catch (error) {
        try { await client.query("rollback"); } catch {}
        throw error;
      } finally {
        client.release();
      }
    },

    async revokeByHash(tokenHash, reason = "logout") {
      const result = await pool.query(
        `update public.owner_sessions set revoked_at = now(), revoke_reason = $2
          where session_token_hash = $1 and revoked_at is null`,
        [tokenHash, reason]
      );
      return result.rowCount > 0;
    },

    async list(ownerId, currentSessionId) {
      const result = await pool.query(
        `select id, device_label, user_agent, created_at, last_activity_at,
                idle_expires_at, expires_at, (id = $2) as is_current
           from public.owner_sessions
          where owner_id = $1 and revoked_at is null
            and idle_expires_at > now() and expires_at > now()
          order by last_activity_at desc
          limit 100`,
        [ownerId, currentSessionId]
      );
      return result.rows;
    },

    async revokeOne(ownerId, sessionId) {
      const result = await pool.query(
        `update public.owner_sessions set revoked_at = now(), revoke_reason = 'owner_revoked'
          where owner_id = $1 and id = $2 and revoked_at is null`,
        [ownerId, sessionId]
      );
      return result.rowCount > 0;
    },

    async revokeAll(ownerId) {
      const result = await pool.query(
        `update public.owner_sessions set revoked_at = now(), revoke_reason = 'owner_revoked_all'
          where owner_id = $1 and revoked_at is null`,
        [ownerId]
      );
      return result.rowCount;
    }
  });
}
