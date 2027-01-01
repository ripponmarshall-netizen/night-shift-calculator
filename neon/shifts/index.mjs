/* shifts — a read-only link to your own shifts, a Neon Function on the
   production branch (see README, "Read-only link for the Claude widget").

   The Shift Rota widget in the Claude app reads the copy that Save online
   keeps. Claude runs a tool by itself only if it's marked read-only, so this
   is a small MCP server with one such tool, get_shifts. It takes no input:
   it gives the signed-in person's rotation and the days around now, and
   nothing else from their saved data (no pay, totals, watch or history).

   Who is asking comes only from the access token. Neon Auth issues it
   (its OAuth provider), after the person signs in and allows it on
   connect.html and connect-allow.html. Each token is checked here for its
   signature, its issuer (this branch's Auth URL), its audience (this
   link's own address, so the app's everyday sign-in token doesn't work
   here) and its expiry.

   Three things each keep one person from another's shifts: the query asks
   for the token's own user ID, it runs as the "authenticated" role so the
   table's row-level security applies too, and its transaction is
   read-only, so nothing can be changed from here.

   No dependencies, so the whole function is this file, like
   neon/reminders. Neon injects DATABASE_URL, NEON_AUTH_JWKS_URL and
   NEON_AUTH_BASE_URL; there are no secrets to set. */

import { createPublicKey, verify } from "node:crypto";

// This link's own address: what a token must be for. Also set as the OAuth
// provider's MCP server URL, in connect.js and in the Claude connector.
export const RESOURCE =
  "https://br-still-unit-beng8vy4-shifts.compute.c-9.us-east-2.aws.neon.tech/mcp";
const METADATA_PATH = "/.well-known/oauth-protected-resource";
const METADATA_URL = new URL(METADATA_PATH + "/mcp", RESOURCE).href;
// Keeps the sign-in going for up to 30 days between uses; no name or email.
const SCOPE = "offline_access";
// Browsers don't call this link; Claude's servers do.
const ORIGINS = new Set([
  "https://claude.ai",
  "https://claude.com",
  new URL(RESOURCE).origin,
]);
// MCP versions that open with "initialize", newest first. A client on a
// later one is answered so that it falls back to these.
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const MAX_BODY = 64 * 1024;

const TOOL = {
  name: "get_shifts",
  title: "Your shifts",
  description:
    "The signed-in person's own shift rota from the Night Shift Calculator: their rotation, and the shifts and leave logged from the start of this month to about 11 weeks ahead. Reads only.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  annotations: {
    title: "Your shifts",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
};

/* ----- who is asking ----- */

const unb64u = (s) => Buffer.from(s, "base64url");

/* Neon Auth's public signing keys, kept for an hour. fresh: a token names
   a key not among them (keys get rotated), so fetch them again, at most
   once a minute. */
let authKeys = null;
let authKeysAt = 0;
async function neonAuthKeys(fresh = false) {
  const age = Date.now() - authKeysAt;
  if (authKeys && age < (fresh ? 60000 : 3600000)) return authKeys;
  const url = process.env.NEON_AUTH_JWKS_URL;
  if (!url) throw new Error("NEON_AUTH_JWKS_URL is not set");
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`signing keys: ${res.status}`);
  authKeys = ((await res.json()) || {}).keys || [];
  authKeysAt = Date.now();
  return authKeys;
}

/* The user ID an access token names, as { sub }, or { why } it's refused.
   It must be signed with one of Neon Auth's Ed25519 keys (EdDSA, the only
   kind accepted), issued by exactly this branch's Auth URL (every branch
   shares the keys), for this link, and in date.

   A token with a database role in it is refused too: the Data API would
   take it as a full sign-in, which can change data, and this link is only
   for tokens that can't. */
export async function checkToken(
  token,
  getKeys = neonAuthKeys,
  now = Date.now(),
  issuer = process.env.NEON_AUTH_BASE_URL,
) {
  const parts = String(token || "").split(".");
  if (!issuer) throw new Error("NEON_AUTH_BASE_URL is not set");
  if (parts.length !== 3) return { why: "not a signed token" };
  let head, claims;
  try {
    head = JSON.parse(unb64u(parts[0]));
    claims = JSON.parse(unb64u(parts[1]));
  } catch {
    return { why: "unreadable" };
  }
  if (!head || head.alg !== "EdDSA") return { why: "algorithm" };
  if (!claims || typeof claims !== "object") return { why: "unreadable" };
  const signed = Buffer.from(parts[0] + "." + parts[1]);
  const sig = unb64u(parts[2]);
  const matches = (keys) =>
    (Array.isArray(keys) ? keys : []).filter(
      (k) =>
        k &&
        k.kty === "OKP" &&
        k.crv === "Ed25519" &&
        typeof k.x === "string" &&
        (!head.kid || k.kid === head.kid),
    );
  let keys = matches(await getKeys(false));
  if (!keys.length) keys = matches(await getKeys(true));
  const good = keys.some((k) => {
    try {
      const key = createPublicKey({
        key: { kty: "OKP", crv: "Ed25519", x: k.x },
        format: "jwk",
      });
      return verify(null, signed, key, sig);
    } catch {
      return false;
    }
  });
  if (!good) return { why: "signature" };
  const t = now / 1000;
  if (typeof claims.exp !== "number" || claims.exp <= t)
    return { why: "expired" };
  if (typeof claims.nbf === "number" && claims.nbf > t + 60)
    return { why: "not valid yet" };
  if (claims.iss !== issuer.replace(/\/+$/, "")) return { why: "issuer" };
  if (![].concat(claims.aud).includes(RESOURCE)) return { why: "audience" };
  if (claims.role !== undefined) return { why: "carries a database role" };
  if (typeof claims.sub !== "string" || !claims.sub) return { why: "no user" };
  return { sub: claims.sub };
}

/* ----- what they get ----- */

const DAY = 86400000;
const isDay = (k) => typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k);
const SHIFTS = ["am7", "sd", "pm3", "pm10"];
const DUTIES = new Set([
  "vacation",
  "departmental",
  "sick",
  "timeoff",
  "exchangeLeave",
  "orderly",
  "exchangeFor",
]);

/* The days to give: from a week before this month (its calendar starts on a
   Sunday) to 80 days on. Jamaica keeps UTC-5 all year. */
export function windowAt(now = Date.now()) {
  const today = Math.floor((now - 5 * 3600000) / DAY);
  const first = today - (new Date(today * DAY).getUTCDate() - 1);
  const ymd = (d) => new Date(d * DAY).toISOString().slice(0, 10);
  return { from: ymd(first - 7), to: ymd(today + 80) };
}

/* The saved rotation and days, cut down to what a calendar needs: each
   rotation's first day and anchor, and for each day which shifts are on
   it, their leave or duty, their hours (they set when a shift ends) and a
   holiday setting. Anything else, or of another shape, is left out. */
export function trim(rotations, entries) {
  const plan = isDay(rotations) ? [{ from: "", anchor: rotations }] : rotations;
  const out = { rotations: [], days: {} };
  for (const r of Array.isArray(plan) ? plan : []) {
    if (!r || typeof r !== "object") continue;
    if (r.from && !isDay(r.from)) continue;
    if (r.anchor && !isDay(r.anchor)) continue;
    out.rotations.push({ from: r.from || "", anchor: r.anchor || null });
  }
  const hoursOf = (v) =>
    v != null && v !== "" && Number(v) >= 0 && Number(v) <= 24
      ? Number(v)
      : null;
  for (const [day, e] of Object.entries(entries || {})) {
    if (!isDay(day) || !e || typeof e !== "object") continue;
    const d = {};
    for (const s of SHIFTS) {
      if (e[s] !== true) continue;
      d[s] = true;
      const duty = e.duty && e.duty[s];
      if (DUTIES.has(duty)) (d.duty ||= {})[s] = duty;
      const hours = hoursOf(e.hours && e.hours[s]);
      if (hours !== null) (d.hours ||= {})[s] = hours;
      if (s === "sd" && hoursOf(e.sdOt)) d.sdOt = hoursOf(e.sdOt);
    }
    if (typeof e.holiday === "boolean") d.holiday = e.holiday;
    if (Object.keys(d).length) out.days[day] = d;
  }
  return out;
}

/* Several queries in one read-only transaction, over Neon's HTTP endpoint
   (the one @neondatabase/serverless uses). Rows come back as arrays of
   text. */
async function readOnly(queries) {
  const conn = process.env.DATABASE_URL;
  const host = new URL(conn).hostname.replace(/^[^.]+\./, "api.");
  const res = await fetch(`https://${host}/sql`, {
    method: "POST",
    headers: {
      "Neon-Connection-String": conn,
      "Neon-Raw-Text-Output": "true",
      "Neon-Array-Mode": "true",
      "Neon-Batch-Read-Only": "true",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ queries }),
    signal: AbortSignal.timeout(10000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || !Array.isArray(json.results))
    throw new Error(`database ${res.status}: ${(json && json.message) || ""}`);
  return json.results.map((r) => r.rows);
}

// From here to the end of the transaction: read-only, and the signed-in
// person as the table's policies see them (app_state_select_own).
const AS_PERSON = `SELECT set_config('transaction_read_only', 'on', true),
  set_config('request.jwt.claims', $1, true),
  set_config('role', 'authenticated', true)`;
const SHIFTS_SQL = `SELECT
    coalesce(data->'rotations', data->'rotationAnchor')::text,
    (SELECT jsonb_object_agg(k, v - 'dist' - 'ot')
     FROM jsonb_each(CASE WHEN jsonb_typeof(data->'entries') = 'object' THEN data->'entries' ELSE '{}' END) AS e(k, v)
     WHERE k >= $2 AND k <= $3 AND jsonb_typeof(v) = 'object')::text,
    to_json(updated_at)#>>'{}'
  FROM public.app_state WHERE user_id = $1`;

/* One person's shifts. sub comes from their checked token, never from the
   request. */
export async function shiftsFor(sub, db = readOnly, now = Date.now()) {
  const { from, to } = windowAt(now);
  const claims = JSON.stringify({ sub, role: "authenticated" });
  const [, rows] = await db([
    { query: AS_PERSON, params: [claims] },
    { query: SHIFTS_SQL, params: [sub, from, to] },
  ]);
  if (!rows.length) return { found: false };
  if (rows.length > 1) throw new Error("more than one row");
  const [rotations, entries, savedAt] = rows[0];
  const parse = (s) => (s ? JSON.parse(s) : null);
  return {
    found: true,
    savedAt: new Date(savedAt).toISOString(),
    from,
    to,
    ...trim(parse(rotations), parse(entries)),
  };
}

/* ----- the MCP server: one request, one JSON answer, nothing kept ----- */

const json = (body, status = 200, headers = {}) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
const rpcError = (id, code, message, status = 200) =>
  json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);

/* 401 tells Claude where to sign in; error only when a token was sent. */
function signIn(bad) {
  const more = bad ? `error="invalid_token", ` : "";
  return json({ error: bad ? "invalid_token" : "unauthorized" }, 401, {
    "WWW-Authenticate": `Bearer ${more}resource_metadata="${METADATA_URL}", scope="${SCOPE}"`,
  });
}

async function answer(msg, sub, deps) {
  const ok = (result) => json({ jsonrpc: "2.0", id: msg.id, result });
  const params = msg.params || {};
  if (msg.method === "initialize")
    return ok({
      protocolVersion: VERSIONS.includes(params.protocolVersion)
        ? params.protocolVersion
        : VERSIONS[0],
      capabilities: { tools: {} },
      serverInfo: {
        name: "Night Shift Calculator",
        title: "Night Shift Calculator",
        version: "1.0.0",
      },
    });
  if (msg.method === "ping") return ok({});
  if (msg.method === "tools/list") return ok({ tools: [TOOL] });
  if (msg.method === "tools/call") {
    if (params.name !== TOOL.name)
      return rpcError(msg.id, -32602, "Unknown tool");
    try {
      const shifts = await shiftsFor(sub, deps.db);
      console.log(
        `get_shifts: ${shifts.found ? Object.keys(shifts.days).length + " days" : "nothing saved"}`,
      );
      return ok({
        content: [{ type: "text", text: JSON.stringify(shifts) }],
        structuredContent: shifts,
      });
    } catch (e) {
      console.log(`get_shifts failed: ${(e && e.message) || e}`);
      return ok({
        isError: true,
        content: [
          { type: "text", text: "Your shifts can't be read just now." },
        ],
      });
    }
  }
  return rpcError(msg.id, -32601, "Method not found");
}

export async function handle(request, deps = {}) {
  deps = { db: readOnly, checkToken, ...deps };
  const { pathname } = new URL(request.url);
  if (pathname === METADATA_PATH || pathname === METADATA_PATH + "/mcp") {
    if (request.method !== "GET")
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    return json({
      resource: RESOURCE,
      authorization_servers: [
        (process.env.NEON_AUTH_BASE_URL || "").replace(/\/+$/, ""),
      ],
      scopes_supported: [SCOPE],
      bearer_methods_supported: ["header"],
      resource_name: "Night Shift Calculator",
    });
  }
  if (pathname !== "/mcp") return new Response("Not found", { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && !ORIGINS.has(origin)) return json({ error: "forbidden" }, 403);

  const auth = request.headers.get("authorization") || "";
  if (!/^bearer /i.test(auth)) return signIn(false);
  let who;
  try {
    who = await deps.checkToken(auth.slice(7).trim());
  } catch (e) {
    console.log(`token check failed: ${(e && e.message) || e}`);
    return json({ error: "unavailable" }, 503);
  }
  if (!who.sub) {
    console.log(`token refused: ${who.why}`);
    return signIn(true);
  }

  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const version = request.headers.get("mcp-protocol-version");
  if (version && !VERSIONS.includes(version))
    return rpcError(null, -32600, "Start with initialize", 400);
  const text = await request.text();
  if (text.length > MAX_BODY)
    return rpcError(null, -32600, "Request too large", 413);
  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    return rpcError(null, -32700, "Parse error", 400);
  }
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string")
    return rpcError(null, -32600, "Invalid request", 400);
  // A notification ("initialized") needs no answer.
  if (msg.id === undefined || msg.id === null)
    return new Response(null, { status: 202 });
  return answer(msg, who.sub, deps);
}

export default { fetch: (request) => handle(request) };
