/* connect.js — the two pages that connect Claude to your shifts.

   Claude's widget reads your shifts through a read-only link
   (neon/shifts). When you add that link in Claude, Neon Auth sends you to
   connect.html to sign in, then to connect-allow.html to say yes or no.
   This file runs both (README, "Read-only link for the Claude widget").

   These pages are apart from the app: they don't load its code, and never
   read or write what it keeps on the phone or saves online.

   Neon Auth signs the request it puts in the address (who's asking, for
   what, and where the answer goes), and takes it back exactly as it came,
   as oauth_query. The checks here are on top of its own: this link is for
   Claude only, so a request for anything else, or one that would send the
   answer anywhere but Claude, can't be allowed. */
"use strict";

(function () {
  const AUTH_URL =
    "https://ep-long-dust-be2qqxtg.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth";
  const LINK_URL =
    "https://br-still-unit-beng8vy4-shifts.compute.c-9.us-east-2.aws.neon.tech/mcp";
  // Where Claude takes the answer, on every device.
  const CALLBACKS = [
    "https://claude.ai/api/mcp/auth_callback",
    "https://claude.com/api/mcp/auth_callback",
  ];
  const AGAIN = "Go back to Claude and connect again.";
  const MESSAGES = {
    offline: "No connection. Try again when you're online.",
    blocked:
      "This browser didn't keep your sign-in. On an iPhone, update to iOS 26.2 or later, then go back to Claude and connect again.",
    notOurs: `This isn't a request from Claude to read your shifts, so there's nothing to allow here. ${AGAIN}`,
    ended: `This request has ended. ${AGAIN}`,
    INVALID_EMAIL_OR_PASSWORD:
      "That email and password don't match. Check them and try again.",
    INVALID_EMAIL: "That doesn't look like an email address.",
    tooMany: "Too many tries. Wait a minute and try again.",
  };

  const query = window.location.search.slice(1);
  const params = new URLSearchParams(query);
  const $ = (id) => document.getElementById(id);

  const theme = () => {
    const light =
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: light)").matches;
    document.documentElement.setAttribute(
      "data-theme",
      light ? "light" : "dark",
    );
    $("theme-color-meta").setAttribute(
      "content",
      light ? "#f2f2f7" : "#000000",
    );
  };

  /* Show a message. end: nothing more can be done here, so what was on
     the page goes. */
  const say = (text, end) => {
    $("loading").hidden = true;
    if (end)
      for (const id of ["signin", "request"]) if ($(id)) $(id).hidden = true;
    $("message").textContent = text;
    $("message").hidden = !text;
  };

  /* One call to Neon Auth, with its sign-in cookie. */
  async function auth(path, body) {
    let res;
    try {
      res = await fetch(AUTH_URL + path, {
        method: body ? "POST" : "GET",
        credentials: "include",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Error(MESSAGES.offline);
    }
    const json = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, json };
  }

  /* Is this Claude asking to read shifts, with the answer going back to
     Claude? Every value has to be there once, and exactly right. */
  const isOurs = () => {
    const only = (k) => {
      const all = params.getAll(k);
      return all.length === 1 ? all[0] : null;
    };
    return (
      !!only("client_id") &&
      only("response_type") === "code" &&
      only("resource") === LINK_URL &&
      CALLBACKS.includes(only("redirect_uri"))
    );
  };

  /* Go where Neon Auth says next, if that's one of the three places this
     can lead: the allow page, Neon Auth itself, or back to Claude. */
  const go = (url) => {
    let u = null;
    try {
      u = new URL(url, AUTH_URL);
    } catch {}
    const allowPage = new URL("connect-allow.html", window.location.href);
    const fine =
      u &&
      (u.origin + u.pathname === allowPage.origin + allowPage.pathname ||
        u.origin === new URL(AUTH_URL).origin ||
        CALLBACKS.includes(u.origin + u.pathname));
    if (!fine) return say(MESSAGES.ended, true);
    window.location.assign(u.href);
  };

  async function signedIn() {
    const { json } = await auth("/get-session");
    return json && json.user && json.user.id ? json.user : null;
  }

  async function resume() {
    const { ok, json } = await auth("/oauth2/continue", {
      selected: true,
      oauth_query: query,
    });
    if (!ok || !json || !json.url) return say(MESSAGES.ended, true);
    go(json.url);
  }

  async function signInPage() {
    if (await signedIn()) return resume();
    $("loading").hidden = true;
    $("signin").hidden = false;
    $("signin").addEventListener("submit", async (e) => {
      e.preventDefault();
      say("");
      $("go").disabled = true;
      try {
        const { ok, status, json } = await auth("/sign-in/email", {
          email: $("email").value.trim(),
          password: $("password").value,
          rememberMe: false,
          oauth_query: query,
        });
        if (ok) {
          $("password").value = "";
          if (json && json.url) return go(json.url);
          if (await signedIn()) return await resume();
          return say(MESSAGES.blocked, true);
        }
        say(
          (json && MESSAGES[json.code]) ||
            (status === 429
              ? MESSAGES.tooMany
              : `Sign-in didn't work (${status}). Try again.`),
        );
      } catch (err) {
        say(err.message);
      } finally {
        $("go").disabled = false;
      }
    });
  }

  async function allowPage() {
    const user = await signedIn();
    if (!user) return say(MESSAGES.blocked, true);
    const id = params.get("client_id");
    const { ok, json } = await auth(
      "/oauth2/public-client?client_id=" + encodeURIComponent(id),
    );
    if (!ok || !json || json.client_id !== id) return say(MESSAGES.ended, true);
    $("client").textContent = json.client_name || "An app with no name";
    $("host").textContent = new URL(params.get("redirect_uri")).host;
    $("account").textContent = user.email || "Signed in";
    const scopes = (params.get("scope") || "").split(" ");
    $("identity").hidden = !["profile", "email"].some((s) =>
      scopes.includes(s),
    );
    $("loading").hidden = true;
    $("request").hidden = false;

    const buttons = [$("allow"), $("deny"), $("signout")];
    const once = (fn) => async () => {
      say("");
      for (const b of buttons) b.disabled = true;
      try {
        await fn();
      } catch (err) {
        say(err.message);
        for (const b of buttons) b.disabled = false;
      }
    };
    const answer = (accept) =>
      once(async () => {
        const r = await auth("/oauth2/consent", { accept, oauth_query: query });
        if (!r.ok || !r.json || !r.json.url) return say(MESSAGES.ended, true);
        go(r.json.url);
      });
    $("allow").addEventListener("click", answer(true));
    $("deny").addEventListener("click", answer(false));
    $("signout").addEventListener(
      "click",
      once(async () => {
        await auth("/sign-out", {});
        say(`You're signed out. ${AGAIN}`, true);
      }),
    );
  }

  async function start() {
    theme();
    // Never inside another site's page, where its own content could sit
    // over the buttons. (GitHub Pages can't send the header that stops it.)
    if (window.top !== window.self)
      return say("Open this page by itself.", true);
    if (!isOurs()) return say(MESSAGES.notOurs, true);
    try {
      await (document.body.dataset.page === "allow"
        ? allowPage()
        : signInPage());
    } catch (err) {
      say(err.message, true);
    }
  }
  start();
})();
