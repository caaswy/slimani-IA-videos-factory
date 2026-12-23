import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseAuth, AuthenticationError } from "../src/auth/supabase-auth.js";

const userId = "7c8e8d1a-0f42-4b2a-8e31-10a6a5a9f321";

test("auth rejects missing bearer tokens without contacting Supabase", async () => {
  const auth = createSupabaseAuth({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => { throw new Error("must not be called"); }
  });
  await assert.rejects(
    auth.authenticate({ headers: {} }),
    (error) => error instanceof AuthenticationError && error.statusCode === 401
  );
});

test("auth validates bearer token against Supabase Auth and returns verified subject", async () => {
  let call;
  const auth = createSupabaseAuth({
    supabaseUrl: "https://example.supabase.co/",
    anonKey: "public-test-key",
    fetchImpl: async (url, options) => {
      call = { url, options };
      return new Response(JSON.stringify({ id: userId, email: "test@example.com" }), { status: 200 });
    }
  });
  const user = await auth.authenticate({ headers: { authorization: "Bearer valid-access-token" } });
  assert.equal(user.id, userId);
  assert.equal(user.accessToken, "valid-access-token");
  assert.equal(call.url, "https://example.supabase.co/auth/v1/user");
  assert.equal(call.options.headers.apikey, "public-test-key");
  assert.equal(call.options.headers.authorization, "Bearer valid-access-token");
});

test("auth rejects expired tokens and fails closed on auth service errors", async () => {
  const invalid = createSupabaseAuth({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => new Response("{}", { status: 401 })
  });
  await assert.rejects(invalid.authenticate({ headers: { authorization: "Bearer expired" } }),
    (error) => error.statusCode === 401);

  const unavailable = createSupabaseAuth({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => new Response("{}", { status: 503 })
  });
  await assert.rejects(unavailable.authenticate({ headers: { authorization: "Bearer token" } }),
    (error) => error.statusCode === 503);
});

test("auth refuses non-HTTPS remote Supabase URLs", () => {
  assert.throws(() => createSupabaseAuth({
    supabaseUrl: "http://example.supabase.co",
    anonKey: "public-test-key"
  }), /HTTPS/);
});

test("sign-up handles email-confirmation mode without inventing a session", async () => {
  const auth = createSupabaseAuth({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => new Response(JSON.stringify({ user: { id: userId, email: "test@example.com" } }), { status: 200 })
  });
  const result = await auth.signUp({ email: "test@example.com", password: "safe-test-password" });
  assert.equal(result.accessToken, null);
  assert.equal(result.requiresEmailConfirmation, true);
  assert.equal(result.user.id, userId);
});

test("password sign-in returns a validated access token and user identity", async () => {
  const auth = createSupabaseAuth({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async (url, options) => {
      assert.match(url, /token\\?grant_type=password$/);
      assert.equal(JSON.parse(options.body).password, "safe-test-password");
      return new Response(JSON.stringify({
        access_token: "supabase-access-token",
        user: { id: userId, email: "test@example.com" }
      }), { status: 200 });
    }
  });
  const result = await auth.signIn({ email: "test@example.com", password: "safe-test-password" });
  assert.equal(result.accessToken, "supabase-access-token");
  assert.equal(result.user.id, userId);
});
