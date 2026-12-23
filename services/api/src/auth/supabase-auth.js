const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class AuthenticationError extends Error {
  constructor(statusCode, code) {
    super(code);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function createSupabaseAuth({ supabaseUrl, anonKey, fetchImpl = fetch }) {
  if (!supabaseUrl || !anonKey) throw new Error("SUPABASE_AUTH_CONFIGURATION_REQUIRED");
  const baseUrl = new URL(supabaseUrl);
  if (baseUrl.protocol !== "https:" &&
      !(baseUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(baseUrl.hostname))) {
    throw new Error("SUPABASE_URL_MUST_USE_HTTPS");
  }
  const endpoint = baseUrl.origin;

  return Object.freeze({
    async authenticate(request) {
      const header = request.headers.authorization;
      const match = typeof header === "string" && /^Bearer ([^\s]+)$/i.exec(header);
      if (!match || match[1].length > 8192) {
        throw new AuthenticationError(401, "AUTHENTICATION_REQUIRED");
      }

      let response;
      try {
        response = await fetchImpl(`${endpoint}/auth/v1/user`, {
          method: "GET",
          headers: {
            apikey: anonKey,
            authorization: `Bearer ${match[1]}`,
            accept: "application/json"
          },
          signal: AbortSignal.timeout(5000)
        });
      } catch {
        throw new AuthenticationError(503, "AUTHENTICATION_SERVICE_UNAVAILABLE");
      }

      if (response.status === 401 || response.status === 403) {
        throw new AuthenticationError(401, "INVALID_OR_EXPIRED_TOKEN");
      }
      if (!response.ok) {
        throw new AuthenticationError(503, "AUTHENTICATION_SERVICE_UNAVAILABLE");
      }

      let user;
      try {
        user = await response.json();
      } catch {
        throw new AuthenticationError(503, "AUTHENTICATION_SERVICE_INVALID_RESPONSE");
      }
      if (!user || typeof user.id !== "string" || !UUID.test(user.id)) {
        throw new AuthenticationError(503, "AUTHENTICATION_SERVICE_INVALID_RESPONSE");
      }
      return Object.freeze({ id: user.id, accessToken: match[1] });
    }
  });
}
