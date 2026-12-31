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

  async function authRequest(path, body, failureCode) {
    let response;
    try {
      response = await fetchImpl(`${endpoint}/auth/v1/${path}`, {
        method: "POST",
        headers: { apikey: anonKey, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000)
      });
    } catch {
      throw new AuthenticationError(503, "AUTHENTICATION_SERVICE_UNAVAILABLE");
    }
    if (!response.ok) {
      if (response.status >= 500) throw new AuthenticationError(503, "AUTHENTICATION_SERVICE_UNAVAILABLE");
      throw new AuthenticationError(400, failureCode);
    }
    try {
      return await response.json();
    } catch {
      throw new AuthenticationError(503, "AUTHENTICATION_SERVICE_INVALID_RESPONSE");
    }
  }

  return Object.freeze({
    async signUp({ email, password }) {
      const result = await authRequest("signup", { email, password }, "SIGN_UP_REJECTED");
      const accessToken = result.access_token || result.session?.access_token || null;
      const user = result.user || null;
      if (user && user.id && !UUID.test(user.id)) {
        throw new AuthenticationError(503, "AUTHENTICATION_SERVICE_INVALID_RESPONSE");
      }
      return {
        accessToken,
        user: user ? { id: user.id, email: user.email || email } : null,
        requiresEmailConfirmation: !accessToken
      };
    },

    async signIn({ email, password }) {
      const result = await authRequest("token?grant_type=password", { email, password }, "SIGN_IN_REJECTED");
      if (typeof result.access_token !== "string" || !result.user ||
          typeof result.user.id !== "string" || !UUID.test(result.user.id)) {
        throw new AuthenticationError(503, "AUTHENTICATION_SERVICE_INVALID_RESPONSE");
      }
      return {
        accessToken: result.access_token, refreshToken: result.refresh_token,
        expiresIn: Number.isFinite(result.expires_in) ? result.expires_in : 3600,
        expiresAt: Number.isFinite(result.expires_at) ? result.expires_at * 1000 : null,
        user: { id: result.user.id, email: result.user.email || email }
      };
    },

    async refreshSession(refreshToken) {
      if(typeof refreshToken!=="string"||!refreshToken||refreshToken.length>8192)throw new AuthenticationError(401,"INVALID_OR_EXPIRED_SESSION");
      let response;try{response=await fetchImpl(`${endpoint}/auth/v1/token?grant_type=refresh_token`,{method:"POST",headers:{apikey:anonKey,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({refresh_token:refreshToken}),signal:AbortSignal.timeout(8000)});}catch{throw new AuthenticationError(503,"AUTHENTICATION_SERVICE_UNAVAILABLE");}
      if(response.status===400||response.status===401)throw new AuthenticationError(401,"INVALID_OR_EXPIRED_SESSION");
      if(!response.ok)throw new AuthenticationError(503,"AUTHENTICATION_SERVICE_UNAVAILABLE");
      let r;try{r=await response.json();}catch{throw new AuthenticationError(503,"AUTHENTICATION_SERVICE_INVALID_RESPONSE");}
      if(typeof r.access_token!=="string"||typeof r.refresh_token!=="string")throw new AuthenticationError(503,"AUTHENTICATION_SERVICE_INVALID_RESPONSE");
      return {accessToken:r.access_token,refreshToken:r.refresh_token,expiresIn:Number.isFinite(r.expires_in)?r.expires_in:3600,expiresAt:Number.isFinite(r.expires_at)?r.expires_at*1000:null};
    },

    async signOut(accessToken) {
      let response;try{response=await fetchImpl(`${endpoint}/auth/v1/logout?scope=global`,{method:"POST",headers:{apikey:anonKey,authorization:`Bearer ${accessToken}`,accept:"application/json"},signal:AbortSignal.timeout(8000)});}catch{throw new AuthenticationError(503,"AUTHENTICATION_SERVICE_UNAVAILABLE");}
      if(!response.ok&&response.status!==401)throw new AuthenticationError(503,"AUTHENTICATION_SERVICE_UNAVAILABLE");
      return true;
    },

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
