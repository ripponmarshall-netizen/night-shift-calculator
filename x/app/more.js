/* Only for the page this sample is shown on: changing its look, light or dark,
   and going to a screen. */
(function () {
  const root = document.documentElement, q = (s) => document.querySelector(s);
  const rest = (ms) => new Promise((r) => setTimeout(r, ms));
  if (/[#&]phone=1/.test(location.hash)) {
    root.classList.add("in-phone");
    const t = document.createElement("div"), f = document.createElement("div");
    t.className = "fake-bar"; f.className = "fake-foot";
    t.ariaHidden = f.ariaHidden = "true";
    const d = new Date(); t.textContent = (d.getHours() % 12 || 12) + ":" + String(d.getMinutes()).padStart(2, "0");
    document.body.append(t, f);
  }
  async function go(to) {
    const shut = q(".nsc-backdrop button[aria-label='Close']");
    if (shut) { shut.click(); await rest(450); }
    const tab = { history: "History", watch: "Watch" }[to] || "Home";
    [...document.querySelectorAll('[role="tab"].nsc-tab')].find((t) => t.textContent.trim() === tab)?.click();
    await rest(350);
    const el = { pay: q("#pay-section"), calendar: q("#calendar-section") }[to];
    const top = el ? el.getBoundingClientRect().top + scrollY - q(".nsc-header").offsetHeight + (to === "pay" ? -8 : 1) : 0;
    scrollTo({ top, behavior: "smooth" });
    if (to === "day") q(".nsc-up-card")?.click();
  }
  if (parent !== window) root.classList.add("is-framed");
  const wait = setInterval(() => { if (q(".nsc-header")) { clearInterval(wait); if (parent !== window) parent.postMessage({ nsc: "ready" }, "*"); } }, 80);
  addEventListener("message", (e) => {
    if (e.source !== parent) return;
    const d = e.data || {};
    if (d.look) { if (d.look === "now") root.removeAttribute("data-look"); else root.setAttribute("data-look", d.look); }
    if (d.theme) { root.setAttribute("data-theme", d.theme); document.body.setAttribute("data-theme", d.theme); }
    if (d.go) go(String(d.go));
  });
})();
