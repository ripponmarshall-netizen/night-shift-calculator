/* Tests for the read-only link (run by check.sh): node neon/shifts/test.mjs
   Two made-up people, made-up keys and a stand-in database. */
import assert from "node:assert";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  checkToken,
  handle,
  RESOURCE,
  shiftsFor,
  trim,
  windowAt,
} from "./index.mjs";

const ISSUER = "https://made-up.neonauth.example/neondb/auth";
process.env.NEON_AUTH_BASE_URL = ISSUER;
const NOW = Date.parse("2027-01-15T12:00:00Z");
const ana = "person-ana";
const ben = "person-ben";

const keyOf = (kid) => {
  const k = generateKeyPairSync("ed25519");
  return {
    kid,
    priv: k.privateKey,
    jwk: { ...k.publicKey.export({ format: "jwk" }), kid },
  };
};
const real = keyOf("k1");
const other = keyOf("k1");
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = (claims, key = real, head = {}) => {
  const body = [
    b64({ alg: "EdDSA", kid: key.kid, ...head }),
    b64({
      iss: ISSUER,
      aud: RESOURCE,
      sub: ana,
      exp: Math.floor(Date.now() / 1000) + 3600,
      client_id: "https://claude.ai/made-up",
      scope: "offline_access",
      ...claims,
    }),
  ].join(".");
  return (
    body + "." + sign(null, Buffer.from(body), key.priv).toString("base64url")
  );
};
const keys = async () => [real.jwk];
const check = (t) => checkToken(t, keys);

// Only a token for this link, from this branch, in date, gets in.
assert.deepStrictEqual(await check(token()), { sub: ana });
assert.deepStrictEqual(
  await check(token({ aud: [ISSUER + "/oauth2/userinfo", RESOURCE] })),
  { sub: ana },
  "an audience list that includes this link",
);
const refused = {
  "another key": token({}, other),
  "the app's everyday sign-in token": token({
    iss: new URL(ISSUER).origin,
    aud: new URL(ISSUER).origin,
    role: "authenticated",
  }),
  "another branch": token({ iss: ISSUER.replace("made-up", "branch") }),
  "another service": token({ aud: "https://api.example/mcp" }),
  "almost this link": token({ aud: RESOURCE + "/" }),
  "no audience": token({ aud: undefined }),
  expired: token({ exp: Math.floor(Date.now() / 1000) - 1 }),
  "no expiry": token({ exp: undefined }),
  "not valid yet": token({ nbf: Math.floor(Date.now() / 1000) + 600 }),
  "a database role": token({ role: "authenticated" }),
  "no user": token({ sub: "" }),
  "a user that isn't text": token({ sub: [ana] }),
  "alg none": token({}, real, { alg: "none" }),
  "alg HS256": token({}, real, { alg: "HS256" }),
  "an unknown key": token({}, real, { kid: "k9" }),
  empty: "",
  nonsense: "a.b.c",
};
for (const [name, t] of Object.entries(refused)) {
  const r = await check(t);
  assert.ok(!r.sub && r.why, `${name} should be refused`);
}
// A token changed after signing: Ana's, rewritten to name Ben.
{
  const [h, c, s] = token().split(".");
  const claims = JSON.parse(Buffer.from(c, "base64url"));
  const forged = [h, b64({ ...claims, sub: ben }), s].join(".");
  assert.strictEqual((await check(forged)).why, "signature");
}

// The days: a week before the month to 80 days on, by Jamaica's date.
assert.deepStrictEqual(windowAt(NOW), { from: "2026-12-25", to: "2027-04-05" });
assert.strictEqual(
  windowAt(Date.parse("2027-02-01T04:59:00Z")).from,
  "2026-12-25",
);
assert.strictEqual(
  windowAt(Date.parse("2027-02-01T05:00:00Z")).from,
  "2027-01-25",
);

// Only what a calendar needs comes out.
assert.deepStrictEqual(
  trim(
    [
      { from: "", anchor: "2026-11-17", note: "x" },
      { from: "2026-12-30", anchor: null },
      { from: "soon", anchor: "2026-11-17" },
      null,
    ],
    {
      "2027-01-02": {
        am7: true,
        pm3: false,
        sd: true,
        sdOt: "2",
        hours: { am7: "8", sd: "", pm3: "7" },
        duty: { am7: "sick", sd: "anything else" },
        ot: { am7: true },
        dist: { am7: "long" },
        note: "private",
      },
      "2027-01-03": { holiday: false },
      "2027-01-04": { ot: { am7: true }, pay: 5 },
      pay: { am7: true },
    },
  ),
  {
    rotations: [
      { from: "", anchor: "2026-11-17" },
      { from: "2026-12-30", anchor: null },
    ],
    days: {
      "2027-01-02": {
        am7: true,
        sd: true,
        sdOt: 2,
        hours: { am7: 8 },
        duty: { am7: "sick" },
      },
      "2027-01-03": { holiday: false },
    },
  },
);
assert.deepStrictEqual(trim("2026-11-17", null), {
  rotations: [{ from: "", anchor: "2026-11-17" }],
  days: {},
});
assert.deepStrictEqual(trim(null, null), { rotations: [], days: {} });

/* A stand-in for the table: gives a row only if the query asks for the
   same person the row-level security was told about. */
const saved = {
  [ana]: ['[{"from":"","anchor":"2027-01-01"}]', '{"2027-01-02":{"am7":true}}'],
  [ben]: [
    '[{"from":"","anchor":"2027-01-03"}]',
    '{"2027-01-09":{"pm10":true}}',
  ],
};
let asked = [];
const db = async ([as, q]) => {
  asked.push(q.params[0]);
  assert.match(as.query, /transaction_read_only', 'on'/);
  assert.match(as.query, /'role', 'authenticated'/);
  assert.match(q.query, /WHERE user_id = \$1$/);
  const person = JSON.parse(as.params[0]).sub;
  const row = q.params[0] === person ? saved[person] : null;
  return [[["on"]], row ? [[...row, "2026-12-31T02:11:35.5+00:00"]] : []];
};
assert.deepStrictEqual(await shiftsFor("nobody", db), { found: false });

const call = (t, body, headers = {}, method = "POST") =>
  handle(
    new Request(RESOURCE, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(t ? { Authorization: "Bearer " + t } : {}),
        ...headers,
      },
      body:
        method === "GET"
          ? undefined
          : typeof body === "string"
            ? body
            : JSON.stringify(body),
    }),
    { db, checkToken: check },
  );
const rpc = (method, params, id = 1) => ({
  jsonrpc: "2.0",
  id,
  method,
  params,
});

const quiet = console.log;
console.log = () => {};
try {
  // Signed out: 401 that says where to sign in, for every method.
  for (const [t, method] of [
    ["", "POST"],
    ["", "GET"],
    [refused["another service"], "POST"],
  ]) {
    asked = [];
    const res = await call(
      t,
      rpc("tools/call", { name: "get_shifts" }),
      {},
      method,
    );
    assert.strictEqual(res.status, 401);
    const www = res.headers.get("www-authenticate");
    assert.ok(www.startsWith("Bearer "));
    assert.ok(
      www.includes(
        `resource_metadata="${new URL("/.well-known/oauth-protected-resource/mcp", RESOURCE)}"`,
      ),
    );
    assert.strictEqual(www.includes("invalid_token"), !!t);
    assert.deepStrictEqual(asked, [], "the database isn't asked");
  }
  for (const path of ["", "/mcp"]) {
    const res = await handle(
      new Request(
        new URL("/.well-known/oauth-protected-resource" + path, RESOURCE),
      ),
    );
    const meta = await res.json();
    assert.strictEqual(meta.resource, RESOURCE);
    assert.deepStrictEqual(meta.authorization_servers, [ISSUER]);
  }

  // Claude's opening: initialize, initialized, tools/list.
  const hello = await (
    await call(token(), rpc("initialize", { protocolVersion: "2025-06-18" }))
  ).json();
  assert.strictEqual(hello.result.protocolVersion, "2025-06-18");
  const later = await (
    await call(token(), rpc("initialize", { protocolVersion: "2099-01-01" }))
  ).json();
  assert.strictEqual(later.result.protocolVersion, "2025-11-25");
  const noted = await call(token(), {
    jsonrpc: "2.0",
    method: "notifications/initialized",
  });
  assert.strictEqual(noted.status, 202);
  const { tools } = (await (await call(token(), rpc("tools/list"))).json())
    .result;
  assert.strictEqual(tools.length, 1, "one tool, and it only reads");
  assert.strictEqual(tools[0].name, "get_shifts");
  assert.strictEqual(tools[0].annotations.readOnlyHint, true);
  assert.strictEqual(tools[0].annotations.destructiveHint, false);

  // Each person gets their own shifts, whatever the request asks for.
  const shifts = async (t, args) =>
    (
      await (
        await call(
          t,
          rpc("tools/call", { name: "get_shifts", arguments: args }),
        )
      ).json()
    ).result.structuredContent;
  asked = [];
  const a = await shifts(token(), {});
  assert.deepStrictEqual(a.rotations, [{ from: "", anchor: "2027-01-01" }]);
  assert.deepStrictEqual(a.days, { "2027-01-02": { am7: true } });
  assert.strictEqual(a.savedAt, "2026-12-31T02:11:35.500Z");
  const b = await shifts(token({ sub: ben }), {});
  assert.deepStrictEqual(b.days, { "2027-01-09": { pm10: true } });
  for (const args of [
    { user_id: ben },
    { sub: ben, user: ben },
    { from: "' OR 1=1 --" },
  ])
    assert.deepStrictEqual(await shifts(token(), args), a);
  assert.deepStrictEqual(asked, [ana, ben, ana, ana, ana]);

  // Everything else is turned away.
  assert.strictEqual((await call(token(), "", {}, "GET")).status, 405);
  assert.strictEqual((await call(token(), "{")).status, 400);
  assert.strictEqual((await call(token(), [rpc("ping")])).status, 400);
  assert.strictEqual((await call(token(), " ".repeat(70000))).status, 413);
  assert.strictEqual(
    (await call(token(), rpc("ping"), { Origin: "https://evil.example" }))
      .status,
    403,
  );
  assert.strictEqual(
    (await call(token(), rpc("ping"), { "MCP-Protocol-Version": "2026-07-28" }))
      .status,
    400,
    "a later MCP version falls back to initialize",
  );
  for (const m of ["tools/delete", "resources/list", "run_sql"])
    assert.strictEqual(
      (await (await call(token(), rpc(m))).json()).error.code,
      -32601,
    );
  assert.strictEqual(
    (await (await call(token(), rpc("tools/call", { name: "run_sql" }))).json())
      .error.code,
    -32602,
  );

  // A database error says nothing about the database.
  const broken = await (
    await handle(
      new Request(RESOURCE, {
        method: "POST",
        headers: { Authorization: "Bearer " + token() },
        body: JSON.stringify(rpc("tools/call", { name: "get_shifts" })),
      }),
      {
        checkToken: check,
        db: async () => {
          throw new Error("secret detail");
        },
      },
    )
  ).json();
  assert.strictEqual(broken.result.isError, true);
  assert.ok(!JSON.stringify(broken).includes("secret detail"));
} finally {
  console.log = quiet;
}

// The sign-in pages are for this link, at the app's own sign-in service.
{
  const page = readFileSync(
    new URL("../../connect.js", import.meta.url),
    "utf8",
  );
  const cloud = readFileSync(
    new URL("../../cloud.jsx", import.meta.url),
    "utf8",
  );
  const auth = /CLOUD_AUTH_URL = "([^"]+)"/.exec(cloud)[1];
  assert.ok(page.includes(`"${RESOURCE}"`), "connect.js names this link");
  assert.ok(page.includes(`"${auth}"`), "connect.js uses the app's sign-in");
  for (const f of ["connect.html", "connect-allow.html"]) {
    const html = readFileSync(new URL("../../" + f, import.meta.url), "utf8");
    assert.ok(
      html.includes(`connect-src ${new URL(auth).origin};`),
      `${f} may only call the sign-in service`,
    );
  }
}

console.log("Read-only link checks passed");
