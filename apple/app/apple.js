/* The Apple round's moving parts, laid over the running app (v5.9): the top
   bar's title and buttons, the tab bar that tucks away, the phone's own switch.
   In the real build these go into the app's own screens. */
(function () {
  const root = document.documentElement;
  const q = (s, r) => (r || document).querySelector(s);
  const icon = (d, w) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w || 1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const CAL = icon('<rect x="4.5" y="5.5" width="15" height="14" rx="3.5"/><path d="M4.5 10h15M8.5 3.5v3.6M15.5 3.5v3.6"/>');
  const ADD = icon('<path d="M12 5v14M5 12h14"/>', 2.2);
  const TITLES = { Home: "Upcoming", Watch: "Watch", History: "History", About: "Help" };
  const realSwitch = "switch" in HTMLInputElement.prototype;
  const press = (sel) => () => q(sel)?.click();
  let hero = null, heroSeen = true;
  const io = new IntersectionObserver(([e]) => { heroSeen = e.isIntersecting; bar(); }, { threshold: 0.4 });

  function dress() {
    const row = q(".nsc-header-row");
    if (!row) return;
    if (!q(".ap-title", row)) {
      const t = document.createElement("div");
      t.className = "ap-title";
      t.innerHTML = '<span class="ap-big"></span><span class="ap-small"></span>';
      const b = document.createElement("div");
      b.className = "ap-tools";
      const gear = q('button[aria-label="Settings"] svg', row)?.outerHTML || "";
      b.innerHTML = `<div class="ap-group"><button type="button" aria-label="Show the calendar" data-cal>${CAL}</button><button type="button" aria-label="Settings" data-set>${gear}</button></div><div class="ap-group is-prime"><button type="button" aria-label="Add a shift" data-add>${ADD}</button></div>`;
      q("[data-cal]", b).onclick = press(".nsc-up-month");
      q("[data-set]", b).onclick = press('.nsc-header-row > button[aria-label="Settings"]');
      q("[data-add]", b).onclick = press(".nsc-up-add");
      row.append(t, b);
    }
    const view = q("[data-screen-label]")?.dataset.screenLabel || "Home";
    const up = !!q(".nsc-up");
    const set = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
    const big = view === "Home" && !up ? "Night shift" : TITLES[view] || view;
    set(q(".ap-big", row), big);
    set(q(".ap-small", row), q(".nsc-header-title > :nth-child(2)", row)?.textContent || big);
    q("[data-cal]", row).hidden = !up;
    q("[data-add]", row).parentNode.hidden = !up;
    for (const h of document.querySelectorAll(".nsc-title")) h.classList.toggle("ap-hide", /^Your (watch|pay)/.test(h.textContent));
    if (realSwitch) for (const s of document.querySelectorAll("input.nsc-switch:not(.is-real)")) { s.switch = true; s.classList.add("is-real"); }
    const h = q(".nsc-hero");
    if (h !== hero) { if (hero) io.unobserve(hero); hero = h; heroSeen = true; if (h) io.observe(h); bar(); }
  }

  /* The bar tucks away on the way down and comes back on the way up, and
     only while the total is there to sit beside it. */
  let last = 0, down = false;
  function bar() {
    const acc = !!hero && !heroSeen;
    root.classList.toggle("ap-acc", acc);
    root.classList.toggle("ap-min", acc && down);
  }
  addEventListener("scroll", () => {
    const y = scrollY, by = y - last;
    if (Math.abs(by) < 6) return;
    last = y;
    down = by > 0 && y > 60;
    bar();
  }, { passive: true });
  document.addEventListener("click", (e) => {
    if (root.classList.contains("ap-min") && e.target.closest(".nsc-dock")) {
      e.stopPropagation(); e.preventDefault(); down = false; bar();
    }
  }, true);

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; dress(); });
  }).observe(document.body, { childList: true, subtree: true });

  /* In a picture of a phone: room for a status bar, and one drawn in. */
  if (/[#&]phone=1/.test(location.hash)) {
    root.classList.add("in-phone");
    const t = document.createElement("div"), f = document.createElement("div");
    t.className = "fake-bar"; f.className = "fake-foot";
    t.ariaHidden = f.ariaHidden = "true";
    const d = new Date();
    t.textContent = (d.getHours() % 12 || 12) + ":" + String(d.getMinutes()).padStart(2, "0");
    document.body.append(t, f);
  }

  /* Take the app to one of the screens in the pictures. */
  const rest = (ms) => new Promise((r) => setTimeout(r, ms));
  async function go(to) {
    const shut = q(".nsc-backdrop .nsc-modal-head button");
    if (shut) { shut.click(); await rest(450); }
    const tab = { history: "History", watch: "Watch" }[to] || "Home";
    [...document.querySelectorAll('[role="tab"].nsc-tab')].find((t) => t.textContent.trim() === tab)?.click();
    await rest(350);
    const to_ = { pay: [".nsc-hero", 90], calendar: [".nsc-cal-week", 210] }[to];
    const el = to_ && q(to_[0]);
    scrollTo({ top: el ? el.getBoundingClientRect().top + scrollY - to_[1] : 0, behavior: "smooth" });
    if (to === "day") press(".nsc-up-card")();
    if (to === "settings") press('.nsc-header-row > button[aria-label="Settings"]')();
  }

  if (parent !== window) root.classList.add("is-framed");
  const say = () => parent !== window && parent.postMessage({ nsc: "ready" }, "*");
  const wait = setInterval(() => { if (q(".ap-title")) { clearInterval(wait); say(); } }, 80);
  addEventListener("message", (e) => {
    const d = e.data || {};
    if (d.look) { if (d.look === "now") root.removeAttribute("data-look"); else root.setAttribute("data-look", d.look); dress(); }
    if (d.theme) { root.setAttribute("data-theme", d.theme); document.body.setAttribute("data-theme", d.theme); }
    if (d.go) go(d.go);
    if (d.tap) press(d.tap)();
    if (d.y != null) scrollTo({ top: d.y, behavior: "instant" });
  });
})();
