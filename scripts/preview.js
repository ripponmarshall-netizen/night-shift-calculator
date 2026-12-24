/* Screenshots for the welcome page (welcome.html) and the PWA manifest.

   Opens the real app in headless Chromium with made-up example data (a
   saved rotation, a few extra shifts and a leave day, three saved periods
   and a watch of four people), photographs each screen in the dark and
   light themes, and writes them as WebP to screens/dark and screens/light.

   Run from the repo root, with Playwright available:
     node scripts/screenshots.js

   The app is served straight from this folder (no server needed), React
   included (vendor/). Babel loads from unpkg as usual, when the app has to
   compile itself; where unpkg can't be reached, point NSC_LIBS at a folder
   holding babel.min.js (the same pinned version as index.html) and it's
   served from there.

   Re-run it after a visible change to a screen, then bump CACHE in sw.js. */
"use strict";

const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "screens");
const LIBS = process.env.NSC_LIBS || "";
const TYPES = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "application/javascript",
  ".jsx": "text/babel",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".json": "application/json",
  ".woff2": "font/woff2",
};
const PHONE = { width: 393, height: 852 };
const WIDE = { width: 1180, height: 820 };

/* The link-preview card (screens/og.jpg, 1200 × 630): what WhatsApp and
   the rest show when the welcome page or the app is shared. */
const OG_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>
  @font-face { font-family: Figtree; src: url(/vendor/figtree.woff2) format("woff2"); font-weight: 300 900; }
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; overflow: hidden; background: #e9e7e0; color: #1b1b1d;
    font-family: Figtree, system-ui, sans-serif; position: relative; }
  .txt { position: absolute; left: 72px; top: 68px; bottom: 68px; width: 610px;
    display: flex; flex-direction: column; justify-content: space-between; }
  .name { display: flex; align-items: center; gap: 18px; font-size: 28px; font-weight: 500; letter-spacing: -0.02em; }
  .name img { width: 60px; height: 60px; border-radius: 50%; display: block; }
  h1 { font-size: 90px; letter-spacing: -0.05em; line-height: 0.98; font-weight: 350; }
  p { font-size: 26px; color: #525157; line-height: 1.4; }
  .stage { position: absolute; right: 32px; top: 32px; bottom: 32px; width: 432px; padding: 44px 48px 0;
    border-radius: 48px; background: #dfe8cb; overflow: hidden; }
  .stage img { display: block; width: 100%; border-radius: 34px 34px 0 0; box-shadow: 0 18px 44px rgb(30 40 10 / 0.16); }
</style></head><body>
  <div class="txt">
    <div class="name"><img src="/icon-192.svg" alt="">Night Shift Calculator</div>
    <h1>Know your pay before the slip comes.</h1>
    <p>For Jamaica Fire Brigade personnel. Unofficial.</p>
  </div>
  <div class="stage"><img src="/screens/light/home.webp" alt=""></div>
</body></html>`;

/* Serve the repo at http://app.local/, and the CDN scripts from NSC_LIBS
   when it's set. The service worker is left out: it would cache this run. */
async function serve(page) {
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === "unpkg.com" && LIBS) {
      return route.fulfill({
        path: path.join(LIBS, path.basename(u.pathname)),
        contentType: "application/javascript",
      });
    }
    if (u.hostname !== "app.local") return route.continue();
    if (u.pathname === "/__og.html") {
      return route.fulfill({ body: OG_HTML, contentType: "text/html" });
    }
    const p = u.pathname === "/" ? "/index.html" : u.pathname;
    const file = path.join(ROOT, decodeURIComponent(p));
    if (p === "/sw.js" || !file.startsWith(ROOT) || !fs.existsSync(file)) {
      return route.fulfill({ status: 404, body: "" });
    }
    return route.fulfill({
      path: file,
      contentType: TYPES[path.extname(file)] || "application/octet-stream",
    });
  });
}

/* Example data, made with the app's own functions so it's always in the
   shape the app saves. Every name, number and amount is made up. */
function seedData(theme) {
  /* global periodFor, shiftPeriod, rotationEntries, rotationSlot, ymd, blankDay,
     periodDays, aggregate, periodLabel, periodKey, DEFAULT_RATES, DEFAULT_TAX,
     newMember, crewDayFrom */
  const today = periodFor(new Date());
  const anchor = ymd(today.start);
  const rotations = [{ from: "", anchor }];
  const basePay = { monthly: "185000", compulsory: "12000" };
  const entries = {};
  const periods = [-3, -2, -1, 0].map((d) => shiftPeriod(today, d));
  for (const p of periods)
    Object.assign(entries, rotationEntries(p, anchor, "S"));
  const set = (key, fn) => {
    const e = entries[key] || blankDay();
    entries[key] = fn({ ...e, dist: { ...e.dist } });
  };
  // Days of a period that the rotation puts on a given slot.
  const slotDays = (p, slot) =>
    periodDays(p)
      .map(ymd)
      .filter((k) => rotationSlot(k, anchor) === slot);
  // Extra shifts: a different number each period, so History has a trend.
  const extras = [1, 2, 1, 3];
  periods.forEach((p, i) => {
    const off = slotDays(p, "off");
    for (let j = 0; j < extras[i]; j++) {
      const key = off[1 + j * 2];
      if (key) set(key, (e) => ({ ...e, [j % 2 ? "pm10" : "pm3"]: true }));
    }
  });
  // This period: a Straight Day with overtime after it (on an off day the
  // extras above left free: it can't share a day with a 3PM), a 10PM after
  // a 3PM and a day of vacation leave.
  const cur = periods[3];
  const sdDay = slotDays(cur, "off")[4];
  if (sdDay) set(sdDay, (e) => ({ ...e, sd: true, sdOt: "2.5" }));
  const pm3Day = slotDays(cur, "pm3")[1];
  if (pm3Day) set(pm3Day, (e) => ({ ...e, pm10: true }));
  const leaveDay = slotDays(cur, "am7")[3];
  if (leaveDay) set(leaveDay, (e) => ({ ...e, duty: { am7: "vacation" } }));

  // Three earlier periods already saved, one checked against its pay slip.
  const rates = { ...DEFAULT_RATES, otUnit: "hours" };
  const counts = { pm3: "", pm10: "", am7: "" };
  const snapshots = periods.slice(0, 3).map((p, i) => {
    const t = aggregate(
      entries,
      p,
      "basic",
      "S",
      counts,
      basePay,
      rates,
      rotations,
    );
    const { dayHours, dayHolidayHours, ...kept } = t;
    void dayHours;
    void dayHolidayHours;
    const at = new Date(p.end.getTime() + 2 * 86400000).toISOString();
    const snap = {
      at,
      period: periodLabel(p),
      periodKey: periodKey(p),
      mode: "basic",
      basicDistance: "S",
      totals: { ...kept, rates: { ...t.rates } },
      counts,
      basePay,
      tax: { ...DEFAULT_TAX },
    };
    if (i === 2) {
      snap.reconcile = {
        sp1: String(t.sp1),
        sp2: String(t.sp2),
        meal: String(t.meal),
        taxi: String(t.taxi),
        at,
      };
    }
    return snap;
  });

  // A watch of four, on the same rotation, each with their own pay.
  const crewEntries = {};
  const watchFill = rotationEntries(cur, anchor, "S");
  for (const d of periodDays(cur)) {
    const day = crewDayFrom(watchFill[ymd(d)]);
    if (day) crewEntries[ymd(d)] = day;
  }
  const people = [
    ["A. Brown", "5512", "L/Cpl", "178000", "S"],
    ["C. Davis", "5530", "Cpl", "192500", "L"],
    ["K. Morgan", "5547", "Sgt", "214000", "S"],
    ["T. Campbell", "5561", "Fm", "165000", "S"],
  ];
  const members = people.map(([name, empNo, rank, monthly, dist], i) => {
    const m = { ...newMember(name, empNo), id: "m" + i, rank, dist };
    m.basePay = { monthly, compulsory: "12000" };
    return m;
  });
  const extraDay = slotDays(cur, "off")[2];
  if (extraDay) {
    members[1].days[extraDay] = { ...blankDay(), pm3: true };
  }
  const vlDay = slotDays(cur, "pm10")[2];
  if (vlDay && crewEntries[vlDay]) {
    members[2].days[vlDay] = {
      ...crewEntries[vlDay],
      duty: { pm10: "vacation" },
    };
  }

  const s = JSON.parse(localStorage.getItem("nsc:v3") || "{}");
  Object.assign(s, {
    theme,
    onboarded: true,
    entries,
    rotations,
    basePay,
    snapshots,
    crew: {
      entries: crewEntries,
      members,
      rotations,
      sortBy: "name",
      watch: "A Watch",
      station: "Port Antonio",
    },
    crewHistory: [],
  });
  localStorage.setItem("nsc:v3", JSON.stringify(s));
  // Home's calendar open, whatever the last run left.
  localStorage.setItem("nsc:ui", JSON.stringify({ calendarOpen: true }));
  return { sdDay };
}

/* Encode a PNG screenshot as WebP at `width` pixels wide, in the page. */
async function toWebp(page, png, width, file) {
  const data = await page.evaluate(
    async ({ b64, w }) => {
      const img = new Image();
      img.src = "data:image/png;base64," + b64;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = w;
      c.height = Math.round((img.height * w) / img.width);
      const ctx = c.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/webp", 0.86).split(",")[1];
    },
    { b64: png.toString("base64"), w: width },
  );
  fs.writeFileSync(file, Buffer.from(data, "base64"));
}

/* The app with its loading screen gone and entrances finished. */
async function settle(page, ms = 2600) {
  await page.waitForFunction(
    () => !document.documentElement.classList.contains("nsc-booting"),
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(ms);
}

/* Scroll so `selector` sits just under the sticky header. */
async function scrollTo(page, selector, nth = 0) {
  await page.evaluate(
    ({ sel, n }) => {
      const el = document.querySelectorAll(sel)[n];
      const header = document.querySelector(".nsc-header");
      const top = el.getBoundingClientRect().top + window.scrollY;
      window.scrollTo(0, top - (header ? header.offsetHeight : 0) - 12);
    },
    { sel: selector, n: nth },
  );
  await page.waitForTimeout(900);
}

async function tap(page, locator) {
  await locator.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(250);
  await locator.click();
}

const SHOT = path.join(ROOT, "preview");
const DAY = 86400000;
async function open(browser, o) {
  const ctx = await browser.newContext({
    viewport: { width: o.w || 393, height: o.h || 852 },
    deviceScaleFactor: o.dpr || 2,
    colorScheme: o.theme,
    timezoneId: "America/Jamaica",
    hasTouch: true,
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type()))
      console.log("console", o.name, m.text());
  });
  page.on("pageerror", (e) => console.log("PAGEERROR", o.name, e.message));
  if (o.at)
    await page.addInitScript((shift) => {
      const D = Date;
      const off = new D(shift).getTime() - D.now();
      window.Date = class extends D {
        constructor(...a) {
          if (a.length) super(...a);
          else super(D.now() + off);
        }
        static now() {
          return D.now() + off;
        }
      };
    }, o.at);
  await serve(page);
  await page.goto("http://app.local/");
  await settle(page, 300);
  if (!o.bare) {
    await page.evaluate(seedData, o.theme);
    if (o.tweak) await page.evaluate(o.tweak);
    await page.reload();
    await settle(page);
  }
  return {
    ctx,
    page,
    shot: async (n, full) => {
      await page.screenshot({
        path: path.join(SHOT, n + ".png"),
        fullPage: !!full,
      });
      console.log("shot", n);
    },
  };
}
(async () => {
  const browser = await chromium.launch();
  for (const theme of ["light", "dark"]) {
    const a = await open(browser, {
      theme,
      name: theme,
      at: "2026-12-24T16:40:00-05:00",
    });
    await a.shot("home-" + theme);
    await a.shot("home-full-" + theme, true);
    const box = await a.page.locator(".nsc-up").boundingBox();
    console.log(
      theme,
      "upcoming",
      JSON.stringify(box),
      "scrollW",
      await a.page.evaluate(() => document.documentElement.scrollWidth),
    );
    if (theme === "light") {
      const step = async (n, f) => {
        try {
          await f();
          console.log("ok  ", n);
        } catch (e) {
          console.log("FAIL", n, e.message.split("\n")[0]);
        }
      };
      const dialog = () => a.page.getByRole("dialog");
      await step("day pill moves the list", async () => {
        await a.page.locator(".nsc-up-day").nth(3).click();
        await a.page.waitForTimeout(700);
        if (
          !(
            await a.page
              .locator(".nsc-up-day")
              .nth(3)
              .getAttribute("aria-pressed")
          ).includes("true")
        )
          throw new Error("not pressed");
        await a.shot("picked");
      });
      await step("card opens the day", async () => {
        await a.page.locator(".nsc-up-card").first().click();
        await dialog().waitFor();
        await a.page.waitForTimeout(600);
        console.log("     ", await dialog().getAttribute("aria-label"));
        await a.shot("card");
        await a.page.keyboard.press("Escape");
        await a.page.waitForTimeout(500);
      });
      await step("day off opens Add a shift", async () => {
        await a.page.locator(".nsc-up-row .nsc-up-open").first().click();
        await dialog().waitFor();
        console.log("     ", await dialog().getAttribute("aria-label"));
        await a.page.waitForTimeout(500);
        await a.page.getByRole("button", { name: /Add an extra 3PM/ }).click();
        await a.page.waitForTimeout(900);
        await a.shot("extra");
      });
      await step("month button shows the calendar", async () => {
        await a.page.locator(".nsc-up-month").click();
        await a.page.waitForTimeout(1200);
        await a.shot("calendar");
      });
      await step("floating total goes to the pay card", async () => {
        await a.page.setViewportSize({ width: 393, height: 640 });
        await a.page.evaluate(() => window.scrollTo(0, 0));
        await a.page.waitForTimeout(900);
        await a.page.locator(".total-chip").click();
        await a.page.waitForTimeout(1200);
        const y = await a.page.evaluate(
          () =>
            document.getElementById("pay-section").getBoundingClientRect().top,
        );
        if (Math.abs(y - 72) > 12) throw new Error("pay card at " + y);
        await a.page.setViewportSize({ width: 393, height: 852 });
      });
    }
    await a.page.getByRole("tab", { name: /Watch/ }).click();
    await settle(a.page, 1800);
    await a.shot("watch-" + theme, true);
    await a.page.getByRole("tab", { name: /History/ }).click();
    await settle(a.page, 1800);
    await a.shot("history-" + theme, true);
    await a.ctx.close();
  }
  let b = await open(browser, {
    theme: "dark",
    name: "night",
    at: "2026-12-27T02:10:00-05:00",
  });
  await b.shot("night");
  await b.ctx.close();
  b = await open(browser, {
    theme: "light",
    name: "small",
    w: 320,
    h: 640,
    at: "2026-12-24T16:40:00-05:00",
  });
  await b.shot("small", true);
  console.log(
    "320 scrollW",
    await b.page.evaluate(() => document.documentElement.scrollWidth),
  );
  await b.ctx.close();
  b = await open(browser, {
    theme: "light",
    name: "wide",
    w: 1180,
    h: 820,
    dpr: 1,
    at: "2026-12-24T16:40:00-05:00",
  });
  await b.shot("wide");
  await b.ctx.close();
  // The end of a period, with the next one still empty; and its first day.
  b = await open(browser, {
    theme: "light",
    name: "edge",
    at: "2027-01-13T09:00:00-05:00",
  });
  await b.shot("edge");
  try {
    await b.page.locator(".nsc-up-day").nth(4).click();
    await b.page.waitForTimeout(400);
    await b.shot("edge-planned");
    await b.page.locator(".nsc-up-card").first().click();
    await b.page.waitForTimeout(1500);
    await b.shot("edge-next");
    await b.page.getByRole("button", { name: "Fill my rotation" }).click();
    await b.page.waitForTimeout(900);
    await b.page.evaluate(() => window.scrollTo(0, 0));
    await b.page.waitForTimeout(500);
    console.log(
      "ok   fill from Upcoming, planned left:",
      await b.page.getByText("Planned").count(),
    );
  } catch (e) {
    console.log("FAIL edge", e.message.split("\n")[0]);
  }
  await b.ctx.close();
  b = await open(browser, {
    theme: "light",
    name: "none",
    at: "2026-12-24T16:40:00-05:00",
    tweak: () => {
      const s = JSON.parse(localStorage.getItem("nsc:v3"));
      s.rotations = [];
      const t = new Date();
      for (const k of Object.keys(s.entries))
        if (k >= "2026-12-24") delete s.entries[k];
      localStorage.setItem("nsc:v3", JSON.stringify(s));
    },
  });
  await b.shot("none");
  await b.ctx.close();
  b = await open(browser, { theme: "light", name: "bare", bare: true });
  await b.page.waitForTimeout(1500);
  await b.shot("bare");
  await b.ctx.close();
  await browser.close();
  console.log("done");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
