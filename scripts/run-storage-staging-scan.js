import { createSupabaseStorageIntegrityReport } from "../services/api/src/storage-integrity-supabase.js";

const required = [
  "SUPABASE_STAGING_URL",
  "SUPABASE_STAGING_ANON_KEY",
  "SUPABASE_STAGING_OWNER_EMAIL",
  "SUPABASE_STAGING_OWNER_PASSWORD",
  "SUPABASE_STAGING_OWNER_ID"
];
for (const name of required) {
  if (!process.env[name]) {
    console.error(`Missing required staging secret/environment variable: ${name}`);
    process.exit(2);
  }
}

const base = new URL(process.env.SUPABASE_STAGING_URL);
if (base.protocol !== "https:" || !base.hostname.endsWith(".supabase.co")) {
  throw new Error("STAGING_URL_MUST_BE_A_SUPABASE_HTTPS_PROJECT");
}

const allowedBuckets = new Set(["source-videos", "production-outputs"]);
const allowedTables = new Set(["source_videos", "production_jobs"]);
const audit = [];

async function guardedFetch(input, options = {}) {
  const url = new URL(input);
  const method = (options.method || "GET").toUpperCase();
  const isAuth = url.origin === base.origin &&
    url.pathname === "/auth/v1/token" && method === "POST";
  const tableMatch = /^\\/rest\\/v1\\/(source_videos|production_jobs)$/.exec(url.pathname);
  const isTableRead = url.origin === base.origin && tableMatch &&
    allowedTables.has(tableMatch[1]) && method === "GET";
  const storageMatch = /^\\/storage\\/v1\\/object\\/list\\/([^/]+)$/.exec(url.pathname);
  const isStorageList = url.origin === base.origin && storageMatch &&
    allowedBuckets.has(storageMatch[1]) && method === "POST";
  if (!isAuth && !isTableRead && !isStorageList) {
    throw new Error("STAGING_GUARD_BLOCKED_UNAPPROVED_REQUEST");
  }
  audit.push({ area: isAuth ? "auth" : isTableRead ? "database_read" : "storage_list", method });
  return fetch(input, options);
}

const authResponse = await guardedFetch(
  new URL("/auth/v1/token?grant_type=password", base),
  {
    method: "POST",
    headers: {
      apikey: process.env.SUPABASE_STAGING_ANON_KEY,
      "content-type": "application/json",
      accept: "application/json"
    },
    body: JSON.stringify({
      email: process.env.SUPABASE_STAGING_OWNER_EMAIL,
      password: process.env.SUPABASE_STAGING_OWNER_PASSWORD
    }),
    signal: AbortSignal.timeout(15000)
  }
);
if (!authResponse.ok) throw new Error("STAGING_OWNER_AUTHENTICATION_FAILED");
const auth = await authResponse.json();
if (!auth.access_token || auth.user?.id !== process.env.SUPABASE_STAGING_OWNER_ID) {
  throw new Error("STAGING_OWNER_ID_MISMATCH");
}

const scanner = createSupabaseStorageIntegrityReport({
  supabaseUrl: base.origin,
  anonKey: process.env.SUPABASE_STAGING_ANON_KEY,
  userId: auth.user.id,
  accessToken: auth.access_token,
  fetchImpl: guardedFetch
});
const report = await scanner.scan();

const summary = {
  environment: "isolated-staging",
  complete: report.complete,
  scannedAt: report.scannedAt,
  counts: report.counts,
  issueTypes: Object.fromEntries(
    [...new Set(report.issues.map(issue => issue.type))].map(type => [
      type, report.issues.filter(issue => issue.type === type).length
    ])
  ),
  requestAudit: {
    total: audit.length,
    databaseReads: audit.filter(item => item.area === "database_read").length,
    storageListings: audit.filter(item => item.area === "storage_list").length,
    authRequests: audit.filter(item => item.area === "auth").length,
    onlyApprovedReadOperations: true
  }
};
console.log(JSON.stringify(summary, null, 2));
if (!report.complete) {
  console.error("Staging scan is incomplete; do not interpret absence/orphan findings.");
  process.exit(1);
}
if (process.env.STAGING_REQUIRE_CLEAN === "true" && report.issues.length > 0) {
  console.error("Staging scan completed but found integrity issues.");
  process.exit(1);
}
