/* components.jsx — shared primitives, buttons, icons */
const { useState: useStateC, useEffect: useEffectC, useRef: useRefC } = React;

/* tone: a pastel surface instead of the plain card (sage, sky, lav, cream).
   styles.css changes the tokens inside it to match. */
function Card({ children, style, id, tone, className }) {
  return (
    <section id={id} className={"nsc-card" + (tone ? ` is-tone is-${tone}` : "") + (className ? ` ${className}` : "")} style={style}>{children}</section>
  );
}

/* screenHead — what the open screen puts in the header (Header in app.jsx):
   its name, its buttons or its way back. Whatever shows a part of it (useHead:
   the header, and the tab bar for +) keeps it in its own state, so a change
   here doesn't draw the whole app again.
   useScreenHead({ title, small, back: { to, go }, calendar: { label, go },
   add: { label, go } }): all optional, and gone when the screen goes. */
const screenHead = {
  now: null,
  on: new Set(),
  show(head) {
    this.now = head;
    for (const set of this.on) set(head);
  },
};
function useHead() {
  const [head, setHead] = useStateC(screenHead.now);
  React.useLayoutEffect(() => {
    screenHead.on.add(setHead);
    setHead(screenHead.now);
    return () => { screenHead.on.delete(setHead); };
  }, []);
  return head;
}
function useScreenHead(head) {
  const latest = useRefC(head);
  latest.current = head;
  const words = JSON.stringify(head);
  React.useLayoutEffect(() => {
    const now = { ...latest.current };
    for (const k of ["back", "calendar", "add"]) if (now[k]) now[k] = { ...now[k], go: () => latest.current[k].go() };
    screenHead.show(now);
    return () => screenHead.show(null);
  }, [words]);
}

/* ScreenTitle — the large heading of a page whose name isn't in the header. */
function ScreenTitle({ children, style }) {
  return <h2 className="nsc-title" style={style}>{children}</h2>;
}

function SectionHead({ title, subtitle, right }) {
  return (
    <div style={{ marginBottom: 16, display: "flex", alignItems: subtitle ? "flex-start" : "center", justifyContent: "space-between", gap: 10 }}>
      <div style={{ minWidth: 0 }}>
        <h3 className="nsc-h">{title}</h3>
        {subtitle && <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 3 }}>{subtitle}</div>}
      </div>
      {right}
    </div>
  );
}

/* Counts — a few figures in a row, each in bold with its word in grey after
   it: [[28, "shifts"], [5, "extra", "var(--extra)"]]. One that's 0 is left out. */
function Counts({ of }) {
  return (
    <span className="nsc-counts">
      {of.filter(([n]) => n).map(([n, word, color]) => (
        <span key={word}><b className="mono" style={color ? { color } : undefined}>{n}</b> {word}</span>
      ))}
    </span>
  );
}

/* Cents — money with its cents set smaller, for a figure standing alone. */
function Cents({ value }) {
  const t = fmt(value);
  return <>{t.slice(0, -3)}<span className="is-cents">{t.slice(-3)}</span></>;
}

function Row({ label, value, muted, faint, top, onClick, formula }) {
  if (muted) return <div className="label" style={{ marginTop: top ? 14 : 6, marginBottom: 4 }}>{label}</div>;
  // A row with math behind it is a real button, so it works by keyboard too.
  const interactive = !!formula;
  const Tag = interactive ? "button" : "div";
  return (
    <Tag
      type={interactive ? "button" : undefined}
      onClick={interactive ? onClick : undefined}
      title={interactive ? "Tap to see calculation" : undefined}
      style={{
        display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8,
        width: "100%", padding: "7px 0", margin: 0,
        background: "transparent", border: "none",
        color: "inherit", font: "inherit", textAlign: "left",
        cursor: interactive ? "pointer" : "default",
      }}
    >
      <span style={{ fontSize: 14, color: faint ? "var(--ink-faint)" : "var(--ink-dim)", display: "flex", alignItems: "center", gap: 6 }}>
        {label}
        {interactive && <span style={{ fontSize: 11.5, fontStyle: "italic", color: "var(--ink-faint)" }}>ƒ</span>}
      </span>
      <span className="mono" style={{ fontSize: 14, color: faint ? "var(--ink-faint)" : "var(--ink)" }}>{value}</span>
    </Tag>
  );
}

function Sub({ label, value }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "10px 0 4px", marginTop: 4, borderTop: "1px solid var(--line-soft)" }}>
      <span style={{ fontSize: 14, fontWeight: 500 }}>{label}</span>
      <span className="mono" style={{ fontSize: 15, fontWeight: 600 }}>{value}</span>
    </div>
  );
}

/* wrap: lay options out as a wrapping row, so a long set never hides
   options off-screen on a narrow phone. fit: one row whose options size to
   their labels, wrapping into even rows when they don't fit (Settings tabs).
   The active pill slides between options. */
function SegToggle({ options, value, onChange, small, full, wrap, fit }) {
  const rootRef = useRefC(null);
  const [pill, setPill] = useStateC(null);
  const pillRef = useRefC(null);
  useSlide(pillRef, pill ? `${pill.x} ${pill.y}` : null, () => pill);
  const activeIndex = options.findIndex((o) => o.v === value);
  React.useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelectorAll("[data-seg]")[activeIndex];
      setPill(el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [activeIndex, options.length]);
  return (
    <div ref={rootRef} role="radiogroup" style={{
      ...(wrap
        ? { display: "inline-flex", flexWrap: "wrap", maxWidth: "100%" }
        : fit
          ? { display: "flex", flexWrap: "wrap" }
          : { display: full ? "grid" : "inline-grid", gridAutoFlow: "column", gridAutoColumns: full ? "1fr" : undefined }),
      position: "relative", isolation: "isolate",
      // A pale lavender track and a raised pill. The track's corner still
      // suits two rows when the options wrap.
      background: "var(--seg)", border: "none",
      borderRadius: 22, padding: 4, gap: 2,
    }}>
      {pill && (
        <span ref={pillRef} aria-hidden className="nsc-seg-pill" style={{
          position: "absolute", left: 0, top: 0, zIndex: -1,
          width: pill.w, height: pill.h, borderRadius: 18, background: "var(--seg-pill)",
          boxShadow: "0 1px 4px rgba(0,0,0,0.1)",
          transform: `translate(${pill.x}px, ${pill.y}px)`,
        }} />
      )}
      {options.map((o) => {
        const active = o.v === value;
        return (
          <button key={String(o.v)} data-seg role="radio" aria-checked={active} onClick={() => onChange(o.v)} style={{
            // Narrow enough for Settings' five tabs to share a 320px screen.
            padding: fit ? "9px min(10px, 2.5vw - 3px)" : small ? "8px 13px" : "10px 15px",
            minHeight: 40,
            // fit: options share each row; on a narrow phone they wrap into
            // even rows instead of running off the edge.
            flex: fit ? "1 1 auto" : undefined,
            borderRadius: 18, border: "none",
            // Until the pill is measured, paint the active option directly.
            background: active && !pill ? "var(--seg-pill)" : "transparent",
            color: active ? "var(--ink)" : "var(--ink-dim)",
            fontSize: small ? 13 : 14, fontWeight: 500,
            cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit",
            transition: "color 0.2s ease, var(--press)",
          }}>{o.l}</button>
        );
      })}
    </div>
  );
}

/* A round button, 44px: Apple's minimum comfortable tap target. White on the
   page, and whatever suits the card it's on (--disc). bareBtn is the same
   without the disc, for one that repeats down a list. */
function iconBtn() {
  return {
    width: 44, height: 44, borderRadius: 999,
    background: "var(--disc)", border: "none", padding: 0,
    color: "var(--ink)", cursor: "pointer", flexShrink: 0,
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    fontSize: 16, fontFamily: "inherit",
  };
}
function bareBtn() {
  return { ...iconBtn(), background: "transparent", color: "var(--ink-dim)" };
}
function primaryBtn() {
  return {
    padding: "14px 22px", borderRadius: 999, border: "none",
    background: "var(--accent)", color: "var(--accent-ink)",
    fontWeight: 500, fontSize: 15, cursor: "pointer", fontFamily: "inherit",
  };
}
function ghostBtn() {
  return {
    padding: "14px 20px", borderRadius: 999,
    border: "none", background: "var(--fill)",
    color: "var(--ink)", fontSize: 15, cursor: "pointer", fontWeight: 500, fontFamily: "inherit",
  };
}
/* Underlined text button (inline links, Change / Hide toggles). The padding
   makes the area under the finger about 44px tall, and the margin takes the
   same back, so the text sits where it would without it. */
function linkBtn(fontSize = "inherit") {
  return {
    background: "transparent", border: "none", padding: "13px 6px", margin: "-13px -6px", color: "var(--ink-dim)",
    fontSize, cursor: "pointer", fontFamily: "inherit",
    textDecoration: "underline", textDecorationColor: "var(--line)", textUnderlineOffset: 3,
  };
}
function accentBtn() {
  return primaryBtn();
}

/* prefersReducedMotion — respect the OS "reduce motion" accessibility setting */
function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/* withTransition(kind, update, after) — runs a change of screen or period
   as a View Transition (Safari 18+, Chrome 111+): the browser keeps a
   picture of the old page, React commits the new one at once (flushSync),
   and the two are animated across on the GPU, the old one leaving as the
   new one arrives. The header and tab bar stay put (styles.css). `kind`
   sets html[data-vt] for the direction: tab-forward / tab-back (in tab
   order), period-next / period-prev. after() runs once the new page is in
   (App settles entrance animations there). Elsewhere, with reduced motion,
   or while the app is still opening, it's a plain state change. */
function withTransition(kind, update, after) {
  const doc = document;
  const root = doc.documentElement;
  if (!doc.startViewTransition || prefersReducedMotion() || root.classList.contains("nsc-booting")) {
    update();
    return;
  }
  root.dataset.vt = kind;
  let vt;
  try {
    vt = doc.startViewTransition(() => {
      ReactDOM.flushSync(update);
      if (after) after();
    });
  } catch (e) {
    delete root.dataset.vt;
    update();
    return;
  }
  // Skipped (the app was put away meanwhile): the change itself still went in.
  vt.ready?.catch(() => {});
  vt.finished.finally(() => {
    if (root.dataset.vt === kind) delete root.dataset.vt;
  });
}

/* Haptic ticks for a few deliberate actions (a shift ticked, a result
   saved, a period swiped). Android has navigator.vibrate: tick(). Safari on
   iPhone has no vibrate, but its native switch (<input type=checkbox
   switch>, Safari 17.4+) clicks when it's toggled by a real tap. <Haptic />
   goes inside a button and lays an invisible label over it that hands the
   tap to a hidden switch, so the button's own tap gives the click. A click
   from script doesn't count on current iOS, so a swipe has no tick there.
   The technique is the ios-haptics library's (MIT). The button needs
   position: relative. Verify on a device: Apple doesn't document it. */
const IOS_TOUCH = typeof navigator !== "undefined"
  && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
function tick(ms = 8) {
  try { if (!IOS_TOUCH && navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* not allowed yet */ }
}
function Haptic() {
  if (!IOS_TOUCH) return null;
  return (
    <label aria-hidden="true" className="nsc-haptic">
      <input type="checkbox" switch="" tabIndex={-1} onClick={(e) => e.stopPropagation()} />
    </label>
  );
}

/* useSwipePeriod — a sideways swipe on the element steps the pay period:
   left for the next one, right for the one before, like turning a page.
   The element follows the finger (damped) and, past a threshold or on a
   quick flick, hands over to the period's view transition with the element
   still where the finger left it (onShift(dir, reset) puts it back as the
   new period goes in). Otherwise it springs back. Touch and pen only; a
   drag that starts mostly up or down is the page's scroll (the element has
   touch-action: pan-y), and one from the screen's edges is the phone's own
   back gesture. A tap that ends a swipe doesn't also press a button. */
function useSwipePeriod(onShift) {
  const ref = useRefC(null);
  const cb = useRefC(onShift);
  cb.current = onShift;
  useEffectC(() => {
    const el = ref.current;
    if (!el) return;
    let s = null;
    let swallow = false;
    // The card clips its contents while they're off centre, so the period
    // slides under its edge instead of over it.
    const box = el.parentElement;
    let unclip = 0;
    const place = (dx, spring) => {
      clearTimeout(unclip);
      el.style.transition = spring ? "transform var(--calm), opacity var(--calm)" : "none";
      el.style.transform = dx ? `translate3d(${dx}px, 0, 0)` : "";
      el.style.opacity = dx ? String(1 - Math.min(Math.abs(dx) / 260, 0.3)) : "";
      if (dx) box.style.overflow = "hidden";
      else if (spring) unclip = setTimeout(() => { box.style.overflow = ""; }, 360);
      else box.style.overflow = "";
    };
    const down = (e) => {
      swallow = false;
      if (s || e.pointerType === "mouse" || !e.isPrimary) return;
      if (e.clientX < 24 || e.clientX > window.innerWidth - 24) return;
      if (e.target.closest?.("input, textarea, select, [data-noswipe]")) return;
      s = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, vx: 0, t: e.timeStamp, axis: null };
    };
    const move = (e) => {
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (!s.axis) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        s.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
        if (s.axis === "y") { s = null; return; }
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* already released */ }
      }
      const dt = Math.max(1, e.timeStamp - s.t);
      s.vx = s.vx * 0.5 + ((dx - s.dx) / dt) * 0.5;
      s.dx = dx;
      s.t = e.timeStamp;
      // Damped, so it reads as "this pulls the page", not "this moves the card".
      place(dx * 0.42 / (1 + Math.abs(dx) / 600));
    };
    const up = (e) => {
      if (!s || e.pointerId !== s.id) return;
      const st = s;
      s = null;
      if (st.axis !== "x") return;
      swallow = true;
      const far = Math.abs(st.dx) > 72;
      const flick = Math.abs(st.dx) > 28 && Math.abs(st.vx) > 0.45 && Math.sign(st.vx) === Math.sign(st.dx);
      if (e.type === "pointerup" && (far || flick)) {
        tick(10);
        cb.current(st.dx < 0 ? 1 : -1, () => place(0, false));
      } else {
        place(0, true);
      }
    };
    const click = (e) => {
      if (!swallow) return;
      swallow = false;
      e.stopPropagation();
      e.preventDefault();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("click", click, true);
    return () => {
      clearTimeout(unclip);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("click", click, true);
    };
  }, []);
  return ref;
}

/* PeriodPager — the pay period as a page you can drag (iPhone). Its contents
   follow the finger exactly, with the next or last period coming in beside
   them, and on release go where the finger was heading: a flick turns the
   page, a slow drag turns it past half way. It can be caught again while it
   slides. The period only changes once the page has landed, so nothing is
   worked out twice mid-drag and no total changes under the finger.
   near(dir): what to draw for the period either side (drawn only once a drag
   starts). onLand(dir): the page landed there. pad: the card's padding, which
   the pages slide through, edge to edge.
   Elsewhere it's the damped swipe (useSwipePeriod) where swipe is set, and
   nothing otherwise: the pager is only as good as the phone is smooth, and
   it has only been judged on an iPhone. */
function PeriodPager({ near, onLand, onShift, swipe, pad = 20, children }) {
  const pages = IOS_TOUCH;
  const rootRef = useRefC(null);
  const trackRef = useRefC(null);
  const [on, setOn] = useStateC(false);
  const land = useRefC(onLand);
  land.current = onLand;
  const swipeRef = useSwipePeriod(onShift);
  useEffectC(() => {
    const root = rootRef.current, track = trackRef.current;
    if (!pages || !root) return;
    // x: how far the page is from its place. run: the animations moving it.
    let x = 0, run = null, s = null, open = false, swallow = false;
    const put = (v) => {
      x = v;
      track.style.transform = v ? `translate3d(${v}px, 0, 0)` : "";
    };
    const show = (v) => {
      if (open === v) return;
      open = v;
      ReactDOM.flushSync(() => setOn(v));
    };
    const stop = () => {
      if (!run) return;
      const now = new DOMMatrix(getComputedStyle(track).transform).m41;
      run.forEach((a) => { a.onfinish = null; a.cancel(); });
      run = null;
      put(now);
    };
    const arrive = (dir) => {
      run = null;
      if (!dir) { put(0); show(false); return; }
      const was = root.getBoundingClientRect().top;
      const doc = document.documentElement;
      // The page that slid in already shows the new figures.
      doc.dataset.vt = "pager";
      open = false;
      ReactDOM.flushSync(() => { setOn(false); land.current(dir); });
      delete doc.dataset.vt;
      put(0);
      root.getAnimations({ subtree: true }).forEach((a) => { try { a.finish(); } catch { /* endless */ } });
      // A card coming or going above it (an empty period's offer to fill it)
      // doesn't move it on the screen.
      const moved = root.getBoundingClientRect().top - was;
      if (Math.abs(moved) > 1) window.scrollBy(0, moved);
    };
    const go = (dir, velocity) => {
      const to = -dir * root.offsetWidth;
      if (prefersReducedMotion() || !track.animate || Math.abs(to - x) < 1) { arrive(dir); return; }
      let path = springPath({ from: x, to, velocity, spring: SPRING.calm });
      const end = path.findIndex((p) => Math.abs(p - to) < 1);
      if (end > 0) path = [...path.slice(0, end), to];
      const timing = { duration: ((path.length - 1) * 1000) / 60, easing: "linear" };
      put(to);
      run = [track.animate(path.map((p) => ({ transform: `translate3d(${p.toFixed(2)}px, 0, 0)` })), timing)];
      // A period with more or fewer lines: the card grows or shrinks as it
      // comes in.
      const page = dir && track.querySelector(dir > 0 ? ".is-next" : ".is-prev");
      if (page && page.offsetHeight !== track.offsetHeight) {
        run.push(root.animate([{ height: `${track.offsetHeight}px` }, { height: `${page.offsetHeight}px` }], { ...timing, easing: "ease-out", fill: "forwards" }));
      }
      const all = run;
      run[0].onfinish = () => {
        arrive(dir);
        all.forEach((a) => a.cancel());
      };
    };
    const down = (e) => {
      swallow = false;
      if (s || e.pointerType === "mouse" || !e.isPrimary) return;
      if (run) {
        // Caught mid-slide.
        stop();
        s = { id: e.pointerId, x: e.clientX, y: e.clientY, base: x, axis: "x", trail: [{ x: e.clientX, t: e.timeStamp }] };
        return;
      }
      // The first few points at each side are the phone's own back gesture.
      if (e.clientX < 24 || e.clientX > window.innerWidth - 24) return;
      if (e.target.closest?.("input, textarea, select, [data-noswipe]")) return;
      s = { id: e.pointerId, x: e.clientX, y: e.clientY, base: 0, axis: null, trail: [] };
    };
    const move = (e) => {
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (!s.axis) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dx) <= Math.abs(dy) * 1.2) { s = null; return; }
        s.axis = "x";
        s.x = e.clientX; // no jump by the slop distance
        try { root.setPointerCapture(e.pointerId); } catch { /* already released */ }
        show(true);
        return;
      }
      const w = root.offsetWidth;
      put(Math.max(-w, Math.min(w, s.base + e.clientX - s.x)));
      s.trail.push({ x: e.clientX, t: e.timeStamp });
      while (s.trail.length > 2 && e.timeStamp - s.trail[0].t > 90) s.trail.shift();
    };
    const up = (e) => {
      if (!s || e.pointerId !== s.id) return;
      const { axis, trail } = s;
      s = null;
      if (axis !== "x") return;
      swallow = true;
      const a = trail[0], b = trail[trail.length - 1];
      const v = !a || a === b || e.timeStamp - b.t > 80 ? 0 : (b.x - a.x) / Math.max(1, b.t - a.t);
      // Which way it was pulled, and whether the finger was still going there.
      const side = x < 0 ? 1 : -1, on = -v * side;
      const turn = e.type === "pointerup" && x !== 0 && (on > 0.3 || (on > -0.3 && Math.abs(x) > root.offsetWidth / 2));
      go(turn ? side : 0, v * 1000);
    };
    // The tap that ends a drag doesn't also press a button.
    const click = (e) => {
      if (!swallow) return;
      swallow = false;
      e.stopPropagation();
      e.preventDefault();
    };
    root.addEventListener("pointerdown", down);
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerup", up);
    root.addEventListener("pointercancel", up);
    root.addEventListener("click", click, true);
    return () => {
      run?.forEach((a) => { a.onfinish = null; a.cancel(); });
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerup", up);
      root.removeEventListener("pointercancel", up);
      root.removeEventListener("click", click, true);
    };
  }, []);
  if (!pages) return <div ref={swipe ? swipeRef : undefined} className={swipe ? "nsc-swipe" : undefined}>{children}</div>;
  return (
    <div ref={rootRef} className={"nsc-swipe nsc-pager" + (on ? " is-on" : "")} style={{ "--pad": `${pad}px` }}>
      <div ref={trackRef} className="nsc-pager-track">
        {on && <div className="nsc-pager-near is-prev" aria-hidden="true" inert="">{near(-1)}</div>}
        {children}
        {on && <div className="nsc-pager-near is-next" aria-hidden="true" inert="">{near(1)}</div>}
      </div>
    </div>
  );
}

/* usePauseCommit — for fields whose value feeds every total in the app:
   the field shows each keystroke at once, but the change reaches the app
   (and every total is worked out again) only once typing pauses, when the
   field's screen closes, or on flush(). later(key, fn) queues fn as the
   commit for that field, replacing one already waiting. */
function usePauseCommit(ms = 250) {
  const api = useRefC(null);
  if (!api.current) {
    let queue = new Map();
    let timer = 0;
    const flush = () => {
      clearTimeout(timer);
      const q = queue;
      queue = new Map();
      q.forEach((fn) => fn());
    };
    api.current = {
      later: (key, fn) => {
        queue.set(key, fn);
        clearTimeout(timer);
        timer = setTimeout(flush, ms);
      },
      // Drop what's waiting (a reset replaces it).
      cancel: () => { clearTimeout(timer); queue = new Map(); },
      pending: () => queue.size > 0,
      flush,
    };
  }
  // Closing never drops an edit: what's waiting is committed on the way out.
  useEffectC(() => api.current.flush, []);
  return api.current;
}

/* AnimatedNumber — a figure that changes in place. It always shows the real
   amount: on arrival it's simply there, and when it changes only the digits
   that differ move across (styles.css, .nsc-digit), so there's never a
   wrong amount of money on screen on the way to the right one.
   cents: money whose ".64" is set smaller, in a span of its own.
   still: no movement (a figure following a finger along a chart).
   While a page or period slides in (withTransition) the whole page is
   already moving, so the new figure comes with it as it is. */
const ROLL_MS = 480;
function AnimatedNumber({ value, format, cents, still }) {
  const text = format(value);
  const [st, setSt] = useStateC({ text, value, n: 0, roll: null });
  if (st.text !== text) {
    const quiet = still || prefersReducedMotion() || document.documentElement.dataset.vt;
    setSt({ text, value, n: st.n + 1, roll: quiet ? null : rollDigits(st.text, text), up: value >= st.value });
  }
  // Once the digits have landed, the figure is plain text again.
  useEffectC(() => {
    if (!st.roll) return;
    const t = setTimeout(() => setSt((s) => (s.n === st.n ? { ...s, roll: null } : s)), ROLL_MS);
    return () => clearTimeout(t);
  }, [st.n]);
  const cut = cents ? text.length - 3 : text.length;
  if (!st.roll || st.text !== text) {
    return <span className="mono"><span>{text.slice(0, cut)}</span>{cents && <span className="is-cents">{text.slice(cut)}</span>}</span>;
  }
  const show = (part) => part.map((d, i) => d.was == null && !d.isNew
    ? <React.Fragment key={i}>{d.ch}</React.Fragment>
    : <span key={`${i}-${st.n}`} className="nsc-digit">{d.was != null && <span className="was">{d.was}</span>}<span>{d.ch}</span></span>);
  return (
    <span className="mono">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" style={{ "--dir": st.up ? 1 : -1 }}>
        <span>{show(st.roll.slice(0, cut))}</span>{cents && <span className="is-cents">{show(st.roll.slice(cut))}</span>}
      </span>
    </span>
  );
}

/* ChartTip — the one hover/focus readout for History's charts. Value first
   (strong), label after; pinned above the mark at `xPct` and kept inside the
   chart near either edge. */
function ChartTip({ xPct, value, label, note }) {
  const shift = xPct < 18 ? "0%" : xPct > 82 ? "-100%" : "-50%";
  return (
    <div role="status" className="nsc-tip" style={{
      position: "absolute", left: `${xPct}%`, bottom: "calc(100% + 6px)", transform: `translateX(${shift})`,
      padding: "8px 12px", borderRadius: 14, whiteSpace: "nowrap", pointerEvents: "none", zIndex: 2,
      background: "var(--float)", boxShadow: "var(--shadow-float)",
    }}>
      <div className="mono" style={{ fontSize: 14, fontWeight: 600, color: "var(--ink)" }}>{value}</div>
      <div style={{ fontSize: 13, color: "var(--ink-dim)", marginTop: 1 }}>{label}</div>
      {note && <div style={{ marginTop: 2 }}>{note}</div>}
    </div>
  );
}

/* useChartCursor — which point/column a chart is reading out. Pointer sets it
   directly; the chart is one tab stop, and arrows step through the indexes
   `valid` allows. Mouse-out or blur clears it; a touch readout stays up
   until the next tap elsewhere (which blurs the chart). */
function useChartCursor(count, valid = () => true) {
  const [cur, setCur] = useStateC(null);
  const step = (dir) => setCur((c) => {
    let k = c ?? (dir > 0 ? -1 : count);
    do { k += dir; } while (k >= 0 && k < count && !valid(k));
    return k >= 0 && k < count ? k : c;
  });
  const props = {
    tabIndex: 0,
    onKeyDown: (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); step(e.key === "ArrowRight" ? 1 : -1); }
      else if (e.key === "Escape") setCur(null);
    },
    onFocus: () => setCur((c) => {
      if (c != null) return c;
      for (let k = count - 1; k >= 0; k--) if (valid(k)) return k;
      return null;
    }),
    onBlur: () => setCur(null),
    onPointerLeave: (e) => { if (e.pointerType === "mouse") setCur(null); },
  };
  return [cur, setCur, props];
}

/* PAY_PARTS — the three parts every total splits into, in the same order
   and colours on Home and History. Their own colours, not the shifts'. */
const PAY_PARTS = [
  { key: "allow", label: "Allowance", field: "allowanceSubtotal", color: "var(--part-allow)" },
  { key: "base", label: "Base", field: "baseSubtotal", color: "var(--part-base)" },
  { key: "extra", label: "Extra", field: "extraSubtotal", color: "var(--part-extra)" },
];

/* SplitBar — a total as one stacked bar of its parts. Parts are split by a
   2px surface gap (no strokes), the bar reveals left to right on mount and
   each part slides to its new share when the numbers change. `focus` dims
   every part but that one; onFocusPart reports the part under the pointer. */
function SplitBar({ totals, focus, onFocusPart, height = 10, delay = 0.3 }) {
  const parts = PAY_PARTS.map((p) => ({ ...p, value: Math.max(0, Number(totals?.[p.field]) || 0) }));
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div className="nsc-reveal-x" aria-hidden onPointerLeave={onFocusPart && (() => onFocusPart(null))} style={{
      display: "flex", gap: shown.length > 1 ? 2 : 0, height, borderRadius: height / 2, overflow: "hidden",
      background: shown.length ? "transparent" : "var(--bg-2)", animationDelay: `${delay}s`,
    }}>
      {shown.map((p) => (
        <div key={p.key} title={`${p.label} ${fmt(p.value)}`}
          onPointerEnter={onFocusPart && ((e) => { if (e.pointerType === "mouse") onFocusPart(p.key); })}
          onPointerDown={onFocusPart && (() => onFocusPart(p.key))}
          style={{
            flex: `${p.value} 1 0`, minWidth: 3, background: p.color,
            opacity: focus && focus !== p.key ? 0.3 : 1,
            transition: "flex-grow 0.7s var(--ease-snappy), opacity 0.15s ease",
          }} />
      ))}
    </div>
  );
}

/* useFoldAway — remove a list row after it folds shut, so the rows below
   slide up instead of jumping. Returns [isLeaving(id), remove(id)]; a second
   tap while a row is folding is ignored. */
function useFoldAway(onRemove, ms = 220) {
  const [leaving, setLeaving] = useStateC([]);
  const busy = useRefC(new Set());
  const remove = (id) => {
    if (busy.current.has(id)) return;
    if (prefersReducedMotion()) { onRemove(id); return; }
    busy.current.add(id);
    setLeaving((l) => [...l, id]);
    setTimeout(() => {
      onRemove(id);
      busy.current.delete(id);
      setLeaving((l) => l.filter((x) => x !== id));
    }, ms);
  };
  return [(id) => leaving.includes(id), remove];
}

/* AnimatedRow — one row of a list: rises in a beat after the row above it and
   folds away when `leaving`. The gap below it lives inside the fold, so it
   closes too. */
function AnimatedRow({ index = 0, leaving, gap = 0, children }) {
  return (
    <div className={"nsc-row" + (leaving ? " is-leaving" : "")}>
      <div>
        <div className="nsc-row-in" style={{ paddingBottom: gap, animationDelay: `${Math.min(index, 8) * 40 + 80}ms` }}>
          {children}
        </div>
      </div>
    </div>
  );
}

/* Collapse — animate height open/closed via grid-template-rows. How long it
   takes follows how far it has to go: a line folds in a blink, a whole
   calendar gets longer, and both move at about the same speed.
   Closed content is inert, so Tab and screen readers skip what can't be seen;
   once fully open, overflow is released so focus rings aren't clipped. */
function Collapse({ open, children }) {
  const [settled, setSettled] = useStateC(open);
  const ref = useRefC(null);
  const msRef = useRefC(340);
  React.useLayoutEffect(() => {
    const el = ref.current;
    msRef.current = Math.round(Math.min(460, 240 + el.firstChild.scrollHeight * 0.35));
    el.style.setProperty("--fold", `${msRef.current}ms`);
  }, [open]);
  useEffectC(() => {
    if (!open) { setSettled(false); return; }
    if (prefersReducedMotion()) { setSettled(true); return; }
    const t = setTimeout(() => setSettled(true), msRef.current + 60);
    return () => clearTimeout(t);
  }, [open]);
  return (
    <div ref={ref} className={"nsc-collapse" + (open ? " is-open" : "")} style={{
      display: "grid",
      gridTemplateRows: open ? "1fr" : "0fr",
    }}>
      <div inert={open ? undefined : ""} aria-hidden={open ? undefined : "true"} style={{ overflow: open && settled ? "visible" : "hidden", minHeight: 0 }}>{children}</div>
    </div>
  );
}

/* Toast — decoupled: any module calls showToast(); ToastHost (mounted once)
   renders an animated, auto-dismissing toast above the taskbar. Pass
   { action: { label, onClick } } for an Undo-style button; those toasts stay
   up longer so there's time to reach them, and can be swiped away (down or to
   either side). A newer toast rises over the one before, which fades. */
function showToast(message, opts) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("nsc-toast", { detail: { message, action: opts?.action || null } }));
  }
}
const TOAST_EXIT_MS = 200;
function ToastHost() {
  const [toasts, setToasts] = useStateC([]);
  const ids = useRefC(0);
  const drop = (id) => setToasts((l) => l.filter((t) => t.id !== id));
  const leave = (id) => {
    if (prefersReducedMotion()) { drop(id); return; }
    setToasts((l) => l.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => drop(id), TOAST_EXIT_MS);
  };
  useEffectC(() => {
    const onToast = (e) => {
      const d = e.detail || {};
      const id = ++ids.current;
      setToasts((l) => {
        l.forEach((t) => { if (!t.leaving) setTimeout(() => drop(t.id), TOAST_EXIT_MS); });
        return [...l.map((t) => ({ ...t, leaving: true })), { id, message: String(d.message || ""), action: d.action }];
      });
    };
    window.addEventListener("nsc-toast", onToast);
    return () => window.removeEventListener("nsc-toast", onToast);
  }, []);
  return (
    <div aria-live="polite" className="nsc-toast-wrap" style={{
      position: "fixed", left: 0, right: 0,
      display: "grid", justifyItems: "center", alignItems: "end", zIndex: 90, pointerEvents: "none", padding: "0 16px",
    }}>
      {toasts.map((t) => <Toast key={t.id} toast={t} onLeave={() => leave(t.id)} onGone={() => drop(t.id)} />)}
    </div>
  );
}
function Toast({ toast, onLeave, onGone }) {
  const ref = useRefC(null);
  const timer = useRefC(0);
  const drag = useRefC(null);
  const wait = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(onLeave, toast.action ? 6000 : 2200);
  };
  useEffectC(() => { wait(); return () => clearTimeout(timer.current); }, []);
  const act = () => {
    if (toast.leaving) return;
    toast.action?.onClick?.();
    clearTimeout(timer.current);
    onLeave();
  };
  // Under the finger it waits; flicked or pulled far enough, it goes on the
  // way it was going.
  const down = (e) => {
    if (toast.leaving || !e.isPrimary) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, dy: 0 };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    d.dx = e.clientX - d.x;
    d.dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.hypot(d.dx, d.dy) < 8) return;
      d.on = true;
      clearTimeout(timer.current);
      ref.current.setPointerCapture?.(e.pointerId);
    }
    const y = d.dy > 0 ? d.dy : d.dy * 0.25;
    ref.current.style.transform = `translate(${d.dx}px, ${y}px)`;
    ref.current.style.opacity = String(1 - Math.min(0.6, Math.max(Math.abs(d.dx) / 300, y / 120)));
  };
  const up = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    const el = ref.current, ms = Math.max(1, e.timeStamp - d.t);
    const side = Math.abs(d.dx) > Math.abs(d.dy);
    const far = side ? Math.abs(d.dx) : d.dy;
    if (e.type === "pointerup" && (far > 70 || (far > 16 && far / ms > 0.35))) {
      const to = side ? `translate(${Math.sign(d.dx) * window.innerWidth}px, 0)` : "translate(0, 140px)";
      if (!el.animate || prefersReducedMotion()) { onGone(); return; }
      el.animate([{ transform: el.style.transform, opacity: el.style.opacity }, { transform: to, opacity: 0 }], { duration: 180, easing: "cubic-bezier(0.3, 0.7, 0.6, 1)", fill: "forwards" }).onfinish = onGone;
      return;
    }
    el.style.transition = "transform var(--touch), opacity 0.2s ease";
    el.style.transform = el.style.opacity = "";
    setTimeout(() => { el.style.transition = ""; }, 500);
    wait();
  };
  return (
    <div ref={ref} className={"nsc-toast" + (toast.leaving ? " is-leaving" : "")}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{
      gridArea: "1 / 1", touchAction: "none",
      background: "var(--accent)", color: "var(--accent-ink)",
      borderRadius: 24, padding: toast.action ? "6px 6px 6px 20px" : "14px 20px", fontSize: 14, lineHeight: 1.35,
      boxShadow: "var(--shadow-float)", maxWidth: 420,
      display: "flex", alignItems: "center", gap: 12,
      pointerEvents: toast.action && !toast.leaving ? "auto" : "none",
    }}>
      <span>{toast.message}</span>
      {toast.action && (
        <button onClick={act} style={{
          border: "none", borderRadius: 999, padding: "8px 18px", minHeight: 44, flexShrink: 0,
          background: "color-mix(in srgb, currentColor 16%, transparent)", color: "inherit",
          fontWeight: 500, fontSize: 14, cursor: "pointer", fontFamily: "inherit",
        }}>{toast.action.label}</button>
      )}
    </div>
  );
}

/* SwipeRow — a row that pulls left to show Delete, and deletes when pulled
   past half way. It follows the finger exactly and can be caught as it
   settles. The swipe is a shortcut: what the row opens must have a Delete of
   its own, for a keyboard, a mouse or a screen reader. */
const SWIPE_OPEN = 92;
function SwipeRow({ onDelete, label, children }) {
  const rootRef = useRefC(null);
  const rowRef = useRefC(null);
  const backRef = useRefC(null);
  const cb = useRefC(onDelete);
  cb.current = onDelete;
  useEffectC(() => {
    const root = rootRef.current, row = rowRef.current, back = backRef.current;
    let x = 0, run = null, s = null, swallow = false, gone = false;
    const wide = (v) => `${Math.max(SWIPE_OPEN, -v) - 8}px`;
    const put = (v) => {
      x = v;
      row.style.transform = v ? `translateX(${v}px)` : "";
      back.style.visibility = v < 0 ? "visible" : "";
      back.style.width = wide(v);
      back.classList.toggle("is-far", v < -root.offsetWidth / 2);
    };
    const stop = () => {
      if (!run) return;
      const now = new DOMMatrix(getComputedStyle(row).transform).m41;
      run.forEach((a) => { a.onfinish = null; a.cancel(); });
      run = null;
      put(now);
    };
    const go = (to, velocity, done) => {
      if (prefersReducedMotion() || !row.animate) { put(to); done?.(); return; }
      const path = springPath({ from: x, to, velocity, spring: SPRING.calm });
      const timing = { duration: ((path.length - 1) * 1000) / 60, easing: "linear" };
      put(to);
      back.style.visibility = "visible";
      run = [
        row.animate(path.map((v) => ({ transform: `translateX(${v.toFixed(2)}px)` })), timing),
        back.animate(path.map((v) => ({ width: wide(v) })), timing),
      ];
      run[0].onfinish = () => { run = null; put(to); done?.(); };
    };
    const remove = (velocity = 0) => {
      if (gone) return;
      gone = true;
      tick(12);
      go(-root.offsetWidth, velocity, () => cb.current());
    };
    const down = (e) => {
      swallow = false;
      if (gone || s || e.pointerType === "mouse" || !e.isPrimary) return;
      if (e.clientX < 24 || e.clientX > window.innerWidth - 8) return;
      if (back.contains(e.target)) return;
      stop();
      s = { id: e.pointerId, x: e.clientX, y: e.clientY, base: x, on: false, trail: [{ x: e.clientX, t: e.timeStamp }] };
    };
    const move = (e) => {
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (!s.on) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dx) <= Math.abs(dy) * 1.2) { const open = s.base; s = null; if (open) go(0, 0); return; }
        s.on = true;
        s.x = e.clientX;
        try { root.setPointerCapture(e.pointerId); } catch { /* already released */ }
        return;
      }
      const to = s.base + e.clientX - s.x;
      put(to > 0 ? to * 0.2 : to);
      s.trail.push({ x: e.clientX, t: e.timeStamp });
      while (s.trail.length > 2 && e.timeStamp - s.trail[0].t > 90) s.trail.shift();
    };
    const up = (e) => {
      if (!s || e.pointerId !== s.id) return;
      const { on, trail, base } = s;
      s = null;
      // A tap on an open row shuts it rather than opening what's in it.
      if (!on) { if (base) { swallow = true; go(0, 0); } return; }
      swallow = true;
      const a = trail[0], b = trail[trail.length - 1];
      const v = e.timeStamp - b.t > 80 ? 0 : (b.x - a.x) / Math.max(1, b.t - a.t);
      if (e.type === "pointerup" && x < -root.offsetWidth / 2 && v < 0.3) remove(v * 1000);
      else go(x < 0 && (v < -0.3 || (v < 0.3 && x < -SWIPE_OPEN / 3)) ? -SWIPE_OPEN : 0, v * 1000);
    };
    const click = (e) => {
      if (back.contains(e.target)) { remove(); return; }
      if (!swallow) return;
      swallow = false;
      e.stopPropagation();
      e.preventDefault();
    };
    // A touch anywhere else shuts it.
    const away = (e) => { if (x < 0 && !gone && !root.contains(e.target)) { stop(); go(0, 0); } };
    root.addEventListener("pointerdown", down);
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerup", up);
    root.addEventListener("pointercancel", up);
    root.addEventListener("click", click, true);
    document.addEventListener("pointerdown", away);
    return () => {
      run?.forEach((a) => { a.onfinish = null; a.cancel(); });
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerup", up);
      root.removeEventListener("pointercancel", up);
      root.removeEventListener("click", click, true);
      document.removeEventListener("pointerdown", away);
    };
  }, []);
  return (
    <div ref={rootRef} className="nsc-swipe-row">
      <button ref={backRef} type="button" tabIndex={-1} aria-hidden="true" className="nsc-swipe-del" title={label}>Delete</button>
      <div ref={rowRef} className="nsc-swipe-face">{children}</div>
    </div>
  );
}

/* A small ring that turns while a button's work is under way. */
function Waiting({ children }) {
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><span aria-hidden className="nsc-wait" />{children}</span>;
}

/* askConfirm — in-app replacement for window.confirm(). Resolves true when the
   person confirms, false on cancel / Escape / backdrop. ConfirmHost (mounted
   once) renders the dialog above any open modal. */
function askConfirm(opts) {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent("nsc-confirm", { detail: { opts: opts || {}, resolve } }));
  });
}
function ConfirmHost() {
  const [req, setReq] = useStateC(null);
  useEffectC(() => {
    // A second request while one is open replaces it; the first is answered
    // "no", so whatever was awaiting it doesn't hang forever.
    const onReq = (e) => setReq((cur) => {
      cur?.resolve(false);
      return { id: Date.now(), ...e.detail };
    });
    window.addEventListener("nsc-confirm", onReq);
    return () => window.removeEventListener("nsc-confirm", onReq);
  }, []);
  if (!req) return null;
  return <ConfirmDialog key={req.id} {...req.opts} onDone={(ok) => { req.resolve(ok); setReq(null); }} />;
}
function ConfirmDialog({ title, body, confirmLabel, danger, onDone }) {
  const resultRef = useRefC(false);
  const { ref: dialogRef, closing, close } = useModalDismiss(() => onDone(resultRef.current));
  const answer = (ok) => { resultRef.current = ok; close(); };
  return (
    <ModalFrame dismiss={{ ref: dialogRef, closing, close: () => answer(false) }} zIndex={95} maxWidth={380} role="alertdialog" label={title}>
        <div className="nsc-h" style={{ fontSize: 20 }}>{title}</div>
        {body && <div style={{ fontSize: 14, color: "var(--ink-dim)", lineHeight: 1.5, marginTop: 8 }}>{body}</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 22 }}>
          <button onClick={() => answer(false)} style={{ ...ghostBtn(), flex: 1 }}>Cancel</button>
          <button onClick={() => answer(true)} style={danger
            ? { ...primaryBtn(), flex: "1 1 auto", background: "var(--danger)", color: "var(--danger-ink)" }
            : { ...primaryBtn(), flex: "1 1 auto" }}>{confirmLabel || "OK"}</button>
        </div>
    </ModalFrame>
  );
}

/* ModalFrame — the frame every window uses, and there are two kinds. A sheet
   (sheet) rises from the bottom of the screen, over the tab bar, and can be
   pulled down to close: anything to fill in, pick from or read. An alert is
   a small card in the middle that asks one thing. tall: a sheet that keeps
   one height while its content changes (Settings' tabs), so nothing jumps
   from under the finger. Both scroll inside when their content is tall. */
/* day: the calendar day (yyyy-mm-dd) a sheet is about, which it opens out of
   and goes back into. */
function ModalFrame({ dismiss, sheet, day, tall, zIndex = 70, maxWidth = 520, role = "dialog", label, style, children }) {
  const { ref, closing, close } = dismiss;
  const scrimRef = useRefC(null);
  useSheet(sheet ? ref : null, scrimRef, dismiss, day);
  const c = closing ? " is-closing" : "";
  // Only a press that starts on the backdrop closes the modal. A text
  // selection dragged out of a field ends with a click on the backdrop too.
  const downOnBackdrop = useRefC(false);
  // Rendered on <body>, not inside the screen that opened it: a card still
  // rising in (opacity and transform mid-animation) would otherwise show
  // through the dialog and become the box its fixed backdrop sits in.
  return ReactDOM.createPortal(
    <div
      onPointerDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnBackdrop.current) close(); }}
      className={"nsc-backdrop" + (sheet ? " is-bottom" : "") + (sheet && tall ? " is-full" : "") + c} style={{ zIndex }}>
      {sheet && <span ref={scrimRef} className="nsc-scrim" aria-hidden />}
      <div ref={ref} tabIndex={-1} onClick={(e) => e.stopPropagation()} role={role} aria-modal="true" aria-label={label}
        className={"nsc-modal " + (sheet ? "nsc-sheet" : "nsc-center") + (tall ? " is-tall" : "") + c} style={{ maxWidth, ...style }}>
        {sheet && <span className="nsc-grabber" aria-hidden />}
        {children}
      </div>
    </div>,
    document.body,
  );
}

/* The app's springs as [stiffness, damping], mass 1: the same ones styles.css
   has as --glide, --touch, --lift and --calm. Change one here and there
   together. leave is a sheet on its way out. */
const SPRING = { glide: [300, 25], touch: [420, 26], lift: [520, 20], calm: [420, 36], leave: [220, 30] };

/* springPath — where a mass on a spring is, 60 times a second, from `from`
   to `to` starting at `velocity` (units per second), until it's at rest or
   past `until`. Played as one Web Animation, the browser can run it on its
   own, so it stays smooth while React is busy. */
function springPath({ from, to, velocity = 0, spring = SPRING.glide, until }) {
  const [stiffness, damping] = spring;
  const path = [from];
  let x = from, v = velocity;
  for (let i = 0; i < 90; i++) {
    // Small steps (semi-implicit Euler) keep it accurate.
    for (let j = 0; j < 8; j++) {
      v += (-stiffness * (x - to) - damping * v) / 480;
      x += v / 480;
    }
    if (until != null && x >= until) { path.push(x); return path; }
    if (Math.abs(x - to) < 0.3 && Math.abs(v) < 12) break;
    path.push(x);
  }
  path.push(to);
  return path;
}

/* useSlide — a marker that slides to the thing picked (the day strip, the tab
   bar, segmented controls), on --touch's spring, from wherever it is: a new
   pick while it's still moving turns it round on the spot. Its small bounce
   is held to `give` px however far it came, so it never leaves its track.
   measure(el) says where it belongs; key changes when that does. */
function useSlide(ref, key, measure, give = 4) {
  const last = useRefC(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    const to = el && measure(el);
    const was = last.current;
    if (!to) { last.current = null; return; }
    last.current = { ...to, run: was?.run };
    if (!was || (was.x === to.x && was.y === to.y)) return;
    let from = was;
    if (was.run?.playState === "running") {
      const m = new DOMMatrix(getComputedStyle(el).transform);
      from = { x: m.m41, y: m.m42 };
      was.run.cancel();
    }
    const dx = to.x - from.x, dy = to.y - from.y, far = Math.hypot(dx, dy);
    if (far < 1 || prefersReducedMotion() || !el.animate) return;
    const path = springPath({ from: -far, to: 0, spring: SPRING.touch }).map((p) => (p <= 0 ? p : (give * p) / (give + p)) / far);
    last.current.run = el.animate(
      path.map((p) => ({ transform: `translate(${(to.x + dx * p).toFixed(2)}px, ${(to.y + dy * p).toFixed(2)}px)` })),
      { duration: ((path.length - 1) * 1000) / 60, easing: "linear" },
    );
  }, [key]);
}

/* useReorder — when a short list changes (rows is its keys, in order), the
   lines that stay slide to their new places and the list grows or shrinks to
   fit, with what's under it, instead of everything jumping. New lines rise in by
   themselves. The list's children carry data-row. */
function useReorder(ref, rows) {
  const last = useRefC(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) { last.current = null; return; }
    const was = last.current;
    const tops = {};
    for (const row of el.children) tops[row.dataset.row] = row.offsetTop;
    const height = el.offsetHeight;
    last.current = { tops, height };
    if (!was || prefersReducedMotion() || !el.animate) return;
    const settle = (node, far, frame) => {
      const path = springPath({ from: far, to: 0, spring: SPRING.calm });
      node.animate(path.map(frame), { duration: ((path.length - 1) * 1000) / 60, easing: "linear" });
    };
    for (const row of el.children) {
      const far = was.tops[row.dataset.row] - row.offsetTop;
      if (far) settle(row, far, (y) => ({ transform: `translateY(${y.toFixed(2)}px)` }));
    }
    if (was.height !== height) settle(el, was.height - height, (y) => ({ height: `${(height + y).toFixed(2)}px` }));
  }, [rows]);
}

/* Past its resting place a sheet resists, more the further it goes: under a
   finger pulling it up, and on its own small bounce as it arrives. */
const stretch = (y) => (y >= 0 ? y : -(1 - 1 / (1 + (-y * 0.55) / 120)) * 120);

/* dayCell — the day's box on the calendar, when it's in plain sight (not
   under the header or the tab bar); otherwise null. */
function dayCell(day) {
  for (const el of day ? document.querySelectorAll(`[data-day="${day}"]`) : []) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (r.width && x > 0 && x < window.innerWidth && y > 64 && y < window.innerHeight - 96) return r;
  }
  return null;
}
/* The last thing pressed, so a day's sheet knows it was opened from the
   calendar and not from a row elsewhere on the page. */
let lastPress = null;
document.addEventListener("click", (e) => { lastPress = { el: e.target, t: e.timeStamp }; }, true);

/* useSheet — how a bottom sheet moves, all of it on springs. It rises in
   (--glide's spring), follows a finger that pulls it down by its top, and on
   release reads the finger's speed: a quick flick or a pull past a third of
   its height sends it off at that speed, anything less springs it back. It
   leaves the way it came, and can be caught at any moment while it moves.
   The dimmed page behind (scrim) follows its height exactly.
   Touch events, not pointer events: only a non-passive touchmove can stop
   the page scrolling once the sheet has taken the gesture.
   With the on-screen keyboard up, the sheet stands on top of it. */
function useSheet(sheetRef, scrimRef, dismiss, day) {
  const live = useRefC(dismiss);
  live.current = dismiss;
  const dayRef = useRefC(day);
  dayRef.current = day;
  // Before paint, so the sheet is never seen in place first.
  React.useLayoutEffect(() => {
    const el = sheetRef?.current;
    if (!el) return;
    const scrim = scrimRef.current;
    const still = prefersReducedMotion() || !el.animate;
    // y: how far below its place the sheet is. running: the animation moving it.
    let y = 0, running = null, leaving = false;
    const height = () => el.offsetHeight + 24;
    const dim = (at) => Math.max(0, Math.min(1, 1 - at / height()));
    const put = (at) => {
      y = at;
      el.style.transform = at ? `translateY(${stretch(at)}px)` : "";
      scrim.style.opacity = at ? String(dim(at)) : "";
    };
    // Stop wherever it is right now, and hold it there.
    const hold = () => {
      if (!running) return;
      const m = getComputedStyle(el).transform.match(/matrix.*\((.+)\)/);
      const now = m ? parseFloat(m[1].split(",")[5]) || 0 : 0;
      running.forEach((a) => { a.onfinish = null; a.cancel(); });
      running = null;
      // put() stretches what's above its place, so undo that first.
      put(now >= 0 ? now : (120 * now) / (120 + now) / 0.55);
    };
    const play = (opts, done) => {
      const path = springPath({ from: y, ...opts });
      const timing = { duration: ((path.length - 1) * 1000) / 60, easing: "linear" };
      // Its resting style first: what shows once the animation is over.
      put(path[path.length - 1]);
      running = [
        el.animate(path.map((at) => ({ transform: `translateY(${stretch(at).toFixed(2)}px)` })), timing),
        scrim.animate(path.map((at) => ({ opacity: dim(at) })), timing),
      ];
      running[0].onfinish = () => { running = null; done?.(); };
      return timing.duration;
    };

    // Out of a day on the calendar, and back into it: the whole sheet, scaled
    // to the day's box (nearly its shape), so nothing inside is laid out
    // again on the way. at: 0 open, 1 the day's box.
    let grown = false, growing = null;
    const grow = (from, to, cell, opts, done) => {
      el.style.transform = "";
      el.style.transformOrigin = "0 0";
      const box = el.getBoundingClientRect();
      const small = cell.width / box.width, dx = cell.left - box.left, dy = cell.top - box.top;
      const path = springPath({ from: from * 1000, to: to * 1000, ...opts }).map((v) => v / 1000);
      const timing = { duration: ((path.length - 1) * 1000) / 60, easing: "linear", fill: "forwards" };
      running = [
        el.animate(path.map((at) => {
          const in01 = Math.max(0, Math.min(1, at));
          return {
            // Its bounce is in where it is, never in its size: wider than the
            // screen would show as a jump at the sides.
            transform: `translate(${(dx * in01).toFixed(2)}px, ${(dy * (at < 0 ? at / 2 : in01)).toFixed(2)}px) scale(${(1 - (1 - small) * in01).toFixed(4)})`,
            opacity: Math.min(1, (1 - in01) * 5),
          };
        }), timing),
        scrim.animate(path.map((at) => ({ opacity: Math.max(0, Math.min(1, 1 - at)) })), timing),
      ];
      growing = small;
      running[0].onfinish = () => { done?.(); };
      return timing.duration;
    };
    const landed = () => {
      running?.forEach((a) => a.cancel());
      running = growing = null;
    };

    // Called by close(): returns how long the sheet takes to leave, so the
    // window is taken away as it goes out of sight.
    let fling = 0;
    dismiss.exit.current = () => {
      leaving = true;
      if (still) return 0;
      // Back into its day, unless it was pulled down or the day can't be seen.
      const cell = grown && !fling && (growing || (!running && !y)) ? dayCell(dayRef.current) : null;
      if (cell) {
        const at = growing ? (1 - new DOMMatrix(getComputedStyle(el).transform).a) / (1 - growing) : 0;
        landed();
        return grow(at, 1, cell, { spring: SPRING.calm, until: 975 });
      }
      if (growing) landed();
      hold();
      const h = height();
      return play({ to: h * 1.12, velocity: Math.max(fling, 0), spring: SPRING.leave, until: h });
    };

    if (!still) {
      const fresh = lastPress && performance.now() - lastPress.t < 1500 && lastPress.el.closest?.("[data-day], .nsc-sheet");
      const cell = fresh ? dayCell(day) : null;
      if (cell) {
        grown = true;
        grow(1, 0, cell, {}, landed);
      } else {
        put(height());
        play({ to: 0 });
      }
    }

    let start = null, dragging = false, samples = [];
    const onStart = (e) => {
      if (leaving || growing || e.touches.length !== 1) { start = null; return; }
      const t = e.touches[0];
      // Caught mid-flight: it stops under the finger and goes with it.
      const caught = !!running;
      hold();
      start = { x: t.clientX, y: t.clientY, base: y, caught, top: !!e.target.closest?.(".nsc-modal-head, .nsc-grabber") };
      dragging = false;
      samples = [{ y: t.clientY, t: e.timeStamp }];
    };
    const onMove = (e) => {
      if (!start || leaving) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x, dy = t.clientY - start.y;
      if (!dragging) {
        const scrolled = el.scrollTop > 0 && !start.top && !start.caught;
        // At the top, a downward move would only rubber-band the sheet's
        // own scroll. Claim it from the first move: iOS won't let a scroll
        // that has already started be cancelled.
        if ((start.caught || (!scrolled && dy > 0)) && e.cancelable) e.preventDefault();
        // Take the gesture only from the top of the content, moving down;
        // a sideways drag (a slider, a long label) is left alone.
        if (!start.caught && (scrolled || dy < 8 || Math.abs(dy) < Math.abs(dx) * 1.2)) {
          if (Math.abs(dx) > 10 || dy < -8 || scrolled) start = null;
          return;
        }
        dragging = true;
        start.y = t.clientY; // no jump by the slop distance
        const typing = document.activeElement;
        if (typing && el.contains(typing) && typing.matches("input, textarea")) typing.blur();
      }
      e.preventDefault();
      put(start.base + (t.clientY - start.y));
      samples.push({ y: t.clientY, t: e.timeStamp });
      while (samples.length > 2 && e.timeStamp - samples[0].t > 90) samples.shift();
    };
    const onEnd = (e) => {
      if (!start) return;
      const was = start;
      start = null;
      if (!dragging) {
        // Only a tap as it came in: carry on.
        if (was.caught) play({ to: 0 });
        return;
      }
      dragging = false;
      const a = samples[0], b = samples[samples.length - 1];
      // Lifted after holding still: no fling left in it.
      const held = e.timeStamp - b.t > 80;
      const v = held ? 0 : ((b.y - a.y) / Math.max(1, b.t - a.t)) * 1000;
      if (e.type === "touchend" && y > 0 && (v > 500 || (y > height() / 3 && v > -200))) {
        fling = v;
        live.current.close();
        return;
      }
      if (still) { put(0); return; }
      play({ to: 0, velocity: v });
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);

    // The keyboard covers the page rather than resizing it, and a phone may
    // slide the page up under it too: what's left below the visible part is
    // what the sheet has to clear.
    const vv = window.visualViewport;
    const onKeyboard = () => {
      if (vv.scale > 1.05) return;
      const covered = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const up = covered > 80;
      el.style.setProperty("--keyboard", up ? `${covered}px` : "0px");
      el.classList.toggle("has-keyboard", up);
      const field = document.activeElement;
      if (up && field && el.contains(field)) field.scrollIntoView({ block: "nearest" });
    };
    vv?.addEventListener("resize", onKeyboard);
    vv?.addEventListener("scroll", onKeyboard);
    return () => {
      dismiss.exit.current = null;
      running?.forEach((an) => { an.onfinish = null; an.cancel(); });
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
      vv?.removeEventListener("resize", onKeyboard);
      vv?.removeEventListener("scroll", onKeyboard);
    };
  }, []);
}

/* ModalHead — how every sheet opens: close on the left, its name in the
   middle, and optional lines under that. */
function ModalHead({ title, onClose, children }) {
  const more = React.Children.toArray(children).length > 0;
  return (
    <div className="nsc-modal-head">
      <button onClick={onClose} style={iconBtn()} aria-label="Close"><XIcon /></button>
      <div style={{ minWidth: 0 }}>
        <div className={"nsc-sheet-title" + (more ? " has-more" : "")}>{title}</div>
        {children}
      </div>
    </div>
  );
}

/* Switch — an on/off setting. Safari draws the iPhone's own switch for a
   checkbox that asks for it (17.4 on), which also ticks the phone; anywhere
   else styles.css draws one. Takes what a checkbox takes. */
const REAL_SWITCH = "switch" in HTMLInputElement.prototype;
function Switch(props) {
  return <input type="checkbox" {...(REAL_SWITCH ? { switch: "" } : null)} className={"nsc-switch" + (REAL_SWITCH ? " is-real" : "")} {...props} />;
}

/* The close mark (SF Symbols' xmark), drawn so it's crisp at any size. */
function XIcon({ size = 13 }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M2 2l10 10M12 2L2 12" />
    </svg>
  );
}
function ChevronIcon({ dir = "right", size = 14 }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={dir === "left" ? "M9 2L4 7l5 5" : dir === "down" ? "M2 5l5 5 5-5" : "M5 2l5 5-5 5"} />
    </svg>
  );
}

/* Share icons (download, image, copy), drawn like the app's other line
   icons so they match on every phone (a text glyph depends on the font). */
function DownloadIcon({ size = 17 }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v11" /><path d="M7 10.5l5 5 5-5" /><path d="M5 20h14" />
    </svg>
  );
}
function ImageIcon({ size = 17 }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="M20.5 16l-5-5-8.5 8.5" />
    </svg>
  );
}
function CopyIcon({ size = 17 }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="8.5" y="8.5" width="12" height="12" rx="2.5" /><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5" />
    </svg>
  );
}

/* Marks that sit in a line of text. Drawn, because type draws them
   differently from phone to phone (Figtree has none at all).
   Sized in em, so each follows the text it's in. */
function TickMark({ style }) {
  return (
    <svg aria-hidden width="0.8em" height="0.8em" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: "0.35em", verticalAlign: "-0.03em", ...style }}>
      <path d="M1.6 6.6l2.9 2.8 5.9-6.6" />
    </svg>
  );
}
function TrendMark({ up }) {
  return (
    <svg role="img" aria-label={up ? "Up" : "Down"} width="0.62em" height="0.62em" viewBox="0 0 10 10" fill="currentColor" style={{ marginRight: "0.38em", verticalAlign: "0.04em", transform: up ? undefined : "scaleY(-1)" }}>
      <path d="M4.1 1.5a1.05 1.05 0 0 1 1.8 0l3.3 5.7a1.05 1.05 0 0 1-.9 1.6H1.7a1.05 1.05 0 0 1-.9-1.6z" />
    </svg>
  );
}
/* "7AM to 3PM to 10PM", "Settings to Backup". */
function To() {
  return (
    <svg role="img" aria-label="to" width="0.85em" height="0.7em" viewBox="0 0 12 10" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" style={{ margin: "0 0.4em", verticalAlign: "0", opacity: 0.8 }}>
      <path d="M1 5h9.6M7.2 1.6L10.8 5 7.2 8.4" />
    </svg>
  );
}
function HolidayDot() {
  return <span aria-hidden style={{ display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: "currentColor", marginRight: 7, verticalAlign: "0.08em" }} />;
}

/* LineIcon — the app's small drawings, by name: one weight of line, for the
   tiles and rows that lead with one. */
const LINE_ICONS = {
  moon: <path d="M19.5 14.2A7.8 7.8 0 0 1 9.8 4.5a7.8 7.8 0 1 0 9.7 9.7z" />,
  wallet: <><path d="M4 8.2V17a2.5 2.5 0 0 0 2.5 2.5h11A2.5 2.5 0 0 0 20 17v-6.3a2.5 2.5 0 0 0-2.5-2.5z" /><path d="M4 8.2A2.7 2.7 0 0 1 6.7 5.5H16" /><path d="M16.2 13.8h.01" strokeWidth="2.6" /></>,
  sun: <><circle cx="12" cy="12" r="3.7" /><path d="M12 4v1.8M12 18.2V20M4 12h1.8M18.2 12H20M6.3 6.3l1.3 1.3M16.4 16.4l1.3 1.3M17.7 6.3l-1.3 1.3M7.6 16.4l-1.3 1.3" /></>,
  dusk: <><path d="M7.8 15.5a4.2 4.2 0 0 1 8.4 0" /><path d="M4 15.5h16M7.5 19h9M12 6v2M5.4 9.1l1.4 1.4M18.6 9.1l-1.4 1.4" /></>,
  day: <><rect x="4.5" y="8" width="15" height="11" rx="2.5" /><path d="M9 8V6.5A1.5 1.5 0 0 1 10.5 5h3A1.5 1.5 0 0 1 15 6.5V8M4.5 12.8h15" /></>,
  calendarAdd: <><path d="M19.5 11.5V8.5a3 3 0 0 0-3-3h-9a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h4" /><path d="M4.5 10h15M8.5 3.5v3.6M15.5 3.5v3.6M17 14.5v6M14 17.5h6" /></>,
  plus: <path d="M12 6v12M6 12h12" />,
  clock: <><circle cx="12" cy="12" r="7.8" /><path d="M12 7.8V12l2.8 1.8" /></>,
  calendar: <><rect x="4.5" y="5.5" width="15" height="14" rx="3" /><path d="M4.5 10h15M8.5 3.5v3.6M15.5 3.5v3.6" /></>,
  car: <><path d="M4.5 16.5v-3.7l1.8-4.9a2 2 0 0 1 1.9-1.4h7.6a2 2 0 0 1 1.9 1.4l1.8 4.9v3.7z" /><path d="M4.8 12h14.4M6.5 16.5v2M17.5 16.5v2" /></>,
  check: <><path d="M10.5 6.5h9M10.5 12h9M10.5 17.5h9" /><path d="M4 6.5l1.2 1.2L7.5 5.3M4 12l1.2 1.2 2.3-2.4M4 17.5l1.2 1.2 2.3-2.4" /></>,
  people: <><circle cx="9" cy="8.4" r="3" /><path d="M3.5 18.8c0-3 2.4-5 5.5-5s5.5 2 5.5 5" /><path d="M15.4 5.6a3 3 0 0 1 0 5.7M17.2 14.2c2 .6 3.3 2.3 3.3 4.6" /></>,
  sigma: <path d="M17 6V4.8H7l5.4 7.2L7 19.2h10V18" />,
  doc: <><path d="M7 4h7l4 4v10.5A1.5 1.5 0 0 1 16.5 20h-9.5A1.5 1.5 0 0 1 5.5 18.5v-13A1.5 1.5 0 0 1 7 4z" /><path d="M13.5 4.3V8.5H17.7M8.8 12.5h6M8.8 15.8h4" /></>,
  save: <><path d="M12 4.5v10M8 10.8l4 4 4-4" /><path d="M5 16.5v1a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-1" /></>,
  restore: <><path d="M12 14.8V4.8M8 8.6l4-4 4 4" /><path d="M5 16.5v1a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-1" /></>,
  undo: <><path d="M5 12a7.2 7.2 0 1 0 2.2-5.2L5 9" /><path d="M5 4.8V9h4.2" /></>,
  trash: <><path d="M5 7.5h14M9.5 7.3V5.8A1.3 1.3 0 0 1 10.8 4.5h2.4a1.3 1.3 0 0 1 1.3 1.3v1.5" /><path d="M6.8 7.5l.7 10.2a1.9 1.9 0 0 0 1.9 1.8h5.2a1.9 1.9 0 0 0 1.9-1.8l.7-10.2M10.3 11v5M13.7 11v5" /></>,
  trend: <><path d="M4.5 16l4.7-4.7 3.3 3.3 7-7" /><path d="M14.8 7.6h4.7v4.7" /></>,
};
function LineIcon({ name, size = 20 }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      {LINE_ICONS[name]}
    </svg>
  );
}

/* The arrow on a row that folds open: points down, flips up on a spring
   when the row is open. */
function FoldChevron({ open, size = 12 }) {
  return (
    <span aria-hidden className={"nsc-chev" + (open ? " is-open" : "")} style={{ display: "inline-flex", color: "var(--ink-faint)", flexShrink: 0 }}>
      <ChevronIcon dir="down" size={size} />
    </span>
  );
}

/* The day editor's previous / next day: a handler that opens the day
   `delta` away, or null when that day is outside `period`. */
function stepDay(key, delta, period, open) {
  const k = ymd(addDays(fromYmd(key), delta));
  const inPeriod = periodDays(period).some((d) => ymd(d) === k);
  return inPeriod ? () => open(k) : null;
}

/* StepPair — back and forward through periods, years or days, as one control.
   A way that's closed has no handler. */
function StepPair({ back, onBack, next, onNext }) {
  return (
    <div className="nsc-pair">
      <button type="button" onClick={onBack || undefined} disabled={!onBack} aria-label={back} title={back}><ChevronIcon dir="left" /></button>
      <button type="button" onClick={onNext || undefined} disabled={!onNext} aria-label={next} title={next}><ChevronIcon /></button>
    </div>
  );
}

/* PeriodNav — the pay period with previous / next buttons (Home and Watch). */
function PeriodNav({ period, onShift, style }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, ...style }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="label nsc-dot">Pay period</div>
        <div className="nsc-h" style={{ marginTop: 3 }}>{periodLabel(period)}</div>
      </div>
      <StepPair back="Previous period" onBack={() => onShift(-1)} next="Next period" onNext={() => onShift(1)} />
    </div>
  );
}

/* ChoiceCard — one of a few big tappable options (Auto-fill, which copy to keep).
   color: an optional shift colour swatch beside the title. */
function ChoiceCard({ active, onClick, title, detail, color }) {
  return (
    <button onClick={onClick} aria-pressed={active} style={{
      padding: "15px 16px", borderRadius: "var(--r-tile)", textAlign: "left", cursor: "pointer", fontFamily: "inherit",
      background: active ? "var(--mint)" : "var(--fill)",
      border: `1.5px solid ${active ? "var(--accent)" : "transparent"}`,
      color: "var(--ink)", display: "flex", flexDirection: "column", gap: 4,
      transition: "background 0.15s, border-color 0.15s, var(--press)",
    }}>
      <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 500 }}>
        {color && <span style={{ width: 9, height: 9, borderRadius: 999, background: color, flexShrink: 0 }} />}
        {title}
      </span>
      <span style={{ fontSize: 13, color: "var(--ink-dim)" }}>{detail}</span>
    </button>
  );
}

/* DutySummary — leave, orderly and exchange shifts for a period's totals, as
   a line for each kind plus what it did to pay. Nothing when
   there are none (or for a legacy snapshot). bare: no box or heading, for
   inside a fold-out row that already names it (Home). */
function DutySummary({ totals, style, bare }) {
  const d = totals?.duties || {};
  const kinds = DUTY_KEYS.filter((k) => Number(d[k]) > 0);
  if (!kinds.length) return null;
  const leaveH = Number(totals.leaveHours) || 0;
  const exchH = Number(totals.exchangedHours) || 0;
  // In the unit the result was counted in (16.5h, or 16h 30m by the minute).
  const hoursNote = [
    leaveH > 0 && <span key="l"><span className="mono">{fmtDur(leaveH, totals.rates)}</span> on leave</span>,
    exchH > 0 && <span key="x"><span className="mono">{fmtDur(exchH, totals.rates)}</span> swapped out</span>,
  ].filter(Boolean);
  const notes = [
    Number(totals.leaveShifts) > 0 && "Leave hours count as ordinary hours toward your total and overtime, never holiday ×2. No SP1, SP2, meal or taxi on those shifts.",
    Number(d.exchangeLeave) > 0 && "Exchange leave shifts were covered by someone else: no hours and no allowances.",
    Number(d.exchangeFor) > 0 && "Exchange for shifts (covering someone else) are paid in full.",
  ].filter(Boolean);
  return (
    <div style={bare ? { padding: "4px 0 2px", ...style } : { paddingTop: 14, borderTop: "1px solid var(--line-soft)", ...style }}>
      {(!bare || hoursNote.length > 0) && (
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          {!bare && <span className="label">Leave & duties</span>}
          {hoursNote.length > 0 && (
            <span style={{ fontSize: 13, color: bare ? "var(--ink-dim)" : "var(--ink-faint)" }}>
              {hoursNote.map((n, i) => <React.Fragment key={i}>{i > 0 && " · "}{n}</React.Fragment>)}
            </span>
          )}
        </div>
      )}
      {kinds.map((k) => (
        <Row key={k} label={DUTY_TYPES[k].label} value={`× ${d[k]}`} />
      ))}
      {notes.map((n) => (
        <div key={n} style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 8, lineHeight: 1.45 }}>{n}</div>
      ))}
    </div>
  );
}

/* totalLabel — what the big number actually is. Without a monthly basic
   there's no base pay or overtime, so calling it "gross pay" would mislead.
   short: the floating total's few-word version. */
function totalLabel(t, short) {
  if (Number(t?.monthlyBasic) > 0) return short ? "Est. gross" : "Estimated gross pay";
  if (Number(t?.compulsory) > 0) return short ? "Est. pay" : "Estimated pay (basic not set)";
  return short ? "Allowances" : "Estimated allowances";
}

/* netApplies — whether an "after tax" figure means anything. Deductions
   depend on the whole month's pay, so taxing allowances alone (no monthly
   basic) would understate them and show a net that's too high. */
function netApplies(t, tx) {
  return !!tx?.enabled && Number(t?.monthlyBasic) > 0;
}

/* SaveRow — Save to History + Copy summary, with whether this period is
   already saved. status: { state: "none" | "saved" | "changed", at } */
function SaveRow({ status, onSave, onCopy }) {
  const state = status?.state || "none";
  const when = status?.at ? fmtDate(new Date(status.at), { month: "short", day: "numeric" }) : "";
  const save = () => {
    // Re-saving an unchanged result would only move its "saved on" date.
    if (state === "saved") { showToast("Already saved to History"); return; }
    onSave();
    showToast(state === "none" ? "Saved to History" : "Saved result updated");
  };
  const label = state === "saved" ? <>Saved <TickMark style={{ margin: "0 0 0 0.2em" }} /></> : state === "changed" ? "Save changes" : "Save to History";
  return (
    <div style={{ marginTop: 14 }}>
      {/* Side by side when both labels fit on one line; stacked on a
          narrow phone instead of wrapping each label onto two lines. */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
        <button onClick={() => { tick(); save(); }} style={{ ...(state === "saved" ? { ...ghostBtn(), color: "var(--ok)" } : accentBtn()), position: "relative" }}>{label}<Haptic /></button>
        <button onClick={onCopy} style={ghostBtn()}>Copy summary</button>
      </div>
      {state !== "none" && (
        <div style={{ fontSize: 13, marginTop: 10, textAlign: "center", color: state === "changed" && status.reason !== "breakdown" ? "var(--warn)" : "var(--ink-faint)" }}>
          {status.reason === "breakdown" ? `Saved on ${when}, before shift breakdowns. Save again to add one to History.`
            : state === "changed" ? `Changed since you saved it on ${when}.` : `Saved to History on ${when}.`}
        </div>
      )}
    </div>
  );
}

/* The Jamaica Fire Brigade logo (JFB_LOGO). It shows only once the image
   has loaded, so until the file is added to the app (or if it can't load)
   the screens simply go without it. Checked once per launch. It always sits
   beside words saying the app is unofficial, so it never reads as an
   endorsement on its own. */
let jfbLogoOk = null;
const jfbLogoCheck = new Promise((resolve) => {
  const img = new Image();
  img.onload = () => resolve((jfbLogoOk = true));
  img.onerror = () => resolve((jfbLogoOk = false));
  img.src = JFB_LOGO;
});
function useJfbLogo() {
  const [ok, setOk] = useStateC(jfbLogoOk === true);
  useEffectC(() => {
    let live = true;
    jfbLogoCheck.then((v) => { if (live) setOk(v); });
    return () => { live = false; };
  }, []);
  return ok;
}
/* Decorative (alt ""): the words beside it name the JFB. */
function JfbLogo({ size = 16, style }) {
  const ok = useJfbLogo();
  if (!ok) return null;
  return (
    <img src={JFB_LOGO} alt="" aria-hidden style={{
      height: size, width: "auto", maxWidth: size * 2, objectFit: "contain", flexShrink: 0, ...style,
    }} />
  );
}

/* AppFooter — the one footnote every screen ends with, so the disclaimer
   and contact read the same everywhere. The rates line shows when Settings
   can be opened from it; About is left out on the About screen, which has
   the credit and the full disclaimers. */
function AppFooter({ ratesEffective, onOpenSettings, onAbout }) {
  const link = linkBtn();
  const mailto = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Night Shift Calculator")}`;
  return (
    <footer className="nsc-footer" style={{ maxWidth: 560, margin: "0 auto", padding: "10px 20px 0", textAlign: "center", fontSize: 13, color: "var(--ink-faint)", lineHeight: 1.6 }}>
      <div>Estimate only. Check it against your pay slip.</div>
      <div>
        <JfbLogo size={14} style={{ marginRight: 6, verticalAlign: "-2px" }} />
        Unofficial. Not endorsed by the Jamaica Fire Brigade.
      </div>
      <div style={{ marginTop: 8, display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "2px 16px" }}>
        {ratesEffective && onOpenSettings && <button onClick={onOpenSettings} title={ratesEffective} style={link}>Rates</button>}
        <button onClick={onAbout} style={link}>How to use</button>
        <a href={mailto} style={link}>Contact</a>
        <span className="mono">v{APP_VERSION}</span>
      </div>
    </footer>
  );
}

/* copyText — copy to the clipboard and toast the real outcome. The async
   Clipboard API can be missing (non-HTTPS, older WebViews) or reject (denied
   permission), so fall back to a hidden textarea + execCommand before
   reporting failure. */
function copyText(text, okMessage) {
  const ok = () => showToast(okMessage || "Copied");
  const fail = () => showToast("Couldn't copy. Your browser blocked the clipboard.");
  const fallback = () => {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const done = document.execCommand("copy");
      document.body.removeChild(ta);
      done ? ok() : fail();
    } catch { fail(); }
  };
  try {
    const p = navigator.clipboard?.writeText(text);
    if (p && typeof p.then === "function") p.then(ok, fallback);
    else fallback();
  } catch { fallback(); }
}

/* shareApp — send someone the welcome page (what the app does and how to
   start): the phone's share sheet where there is one (WhatsApp, Messages
   and the rest), otherwise the link is copied. */
function shareApp() {
  const url = new URL(GUIDE_URL, window.location.href).href;
  if (navigator.share) {
    navigator.share({
      title: "Night Shift Calculator",
      text: "Works out your night shift allowances, overtime and holiday pay from your shift calendar:",
      url,
    }).catch(() => {});
    return;
  }
  copyText(url, "Link copied. Paste it to whoever you're sharing with");
}

/* downloadBlob — save a Blob as a file. Revoking the object URL in the same
   tick as click() can cancel the download in some browsers (notably Safari),
   so release it after a short delay, as share.jsx does for images. */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* sanitizeDecimal — keep digits and a single decimal point */
function sanitizeDecimal(v) {
  let s = String(v).replace(/[^0-9.]/g, "");
  const i = s.indexOf(".");
  if (i !== -1) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, "");
  return s;
}

/* useModalDismiss — close on Escape, lock background scroll, manage focus, and
   drive an exit animation. Returns { ref, closing, close }:
   - attach `ref` to the dialog container for initial focus + Tab focus-trap
   - call `close()` from the backdrop/close buttons; it plays the exit animation
     (toggling `closing`) and then unmounts via onClose after MODAL_EXIT_MS
     (immediately when reduced-motion is on). A sheet moves itself: it sets
     `exit`, which starts it leaving and says how long that takes
   Focus is always restored to the opener on unmount.
   Modals can stack (Reconcile opens over a snapshot's detail), so only the
   topmost one handles keys. Otherwise one Escape closes both, and the two
   Tab focus-traps pull focus back and forth. */
const MODAL_EXIT_MS = 180;
const modalStack = [];

/* Back-button layers. A modal, or Home's setup, holds one history entry while
   it's open, so the phone's Back button closes it instead of changing the
   screen underneath (or, from Home, leaving the app). Closing one from its
   own buttons takes the entry off again; that history.back() is swallowed
   here, ahead of App's popstate handler, so App doesn't read it as a move.
   Layers close newest first, so the top layer always owns the top entry. */
const backLayers = [];
let pendingPops = 0;
let popWaiters = [];
const settlePops = () => { const w = popWaiters; popWaiters = []; w.forEach((fn) => fn()); };
// Registered before App mounts, so it runs ahead of App's own listener.
window.addEventListener("popstate", (e) => {
  if (pendingPops > 0) {
    pendingPops--;
    e.stopImmediatePropagation();
    if (pendingPops === 0) settlePops();
    return;
  }
  const top = backLayers[backLayers.length - 1];
  if (!top || !top.pushed) return;
  backLayers.pop();
  top.pushed = false;
  e.stopImmediatePropagation();
  top.onBack();
});
function openBackLayer(onBack) {
  const layer = { onBack, pushed: false };
  try {
    window.history.pushState({ ...(window.history.state || {}), nscLayer: backLayers.length + 1 }, "");
    layer.pushed = true;
  } catch {}
  backLayers.push(layer);
  return layer;
}
/* Close a layer from the UI. Resolves once its entry is off the history
   (at once when Back already took it), so a screen change made after it
   lands on the right entry. */
function closeBackLayer(layer) {
  const i = backLayers.indexOf(layer);
  if (i !== -1) backLayers.splice(i, 1);
  if (layer.pushed) {
    layer.pushed = false;
    pendingPops++;
    try { window.history.back(); } catch { pendingPops--; }
  }
  if (pendingPops === 0) return Promise.resolve();
  return new Promise((resolve) => {
    popWaiters.push(resolve);
    // Backstop: if the browser never reports the pop, don't let the count
    // swallow the person's next real Back.
    setTimeout(() => { if (pendingPops > 0) { pendingPops = 0; settlePops(); } }, 600);
  });
}

function useModalDismiss(onClose) {
  const cbRef = useRefC(onClose);
  cbRef.current = onClose;
  const dialogRef = useRefC(null);
  const [closing, setClosing] = useStateC(false);
  const closingRef = useRefC(false);
  const layerRef = useRefC(null);
  const exit = useRefC(null);

  const close = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    // onClose waits until this modal's Back entry is gone, so a screen it
    // opens (Settings → About) is pushed onto the right entry.
    const left = layerRef.current ? closeBackLayer(layerRef.current) : Promise.resolve();
    layerRef.current = null;
    const finish = () => left.then(() => cbRef.current?.());
    if (prefersReducedMotion()) { finish(); return; }
    setClosing(true);
    setTimeout(finish, exit.current ? exit.current() : MODAL_EXIT_MS);
  };
  const closeRef = useRefC(close);
  closeRef.current = close;

  useEffectC(() => {
    const prevFocus = document.activeElement;
    const token = {};
    modalStack.push(token);
    layerRef.current = openBackLayer(() => closeRef.current?.());
    const focusables = () => {
      const root = dialogRef.current;
      if (!root) return [];
      return Array.from(root.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )).filter((el) => el.offsetParent !== null || el === document.activeElement);
    };
    if (dialogRef.current) {
      const f = focusables();
      // Without scrolling to it: a sheet is still below the screen here.
      (f[0] || dialogRef.current).focus?.({ preventScroll: true });
    }
    const onKey = (e) => {
      if (modalStack[modalStack.length - 1] !== token) return;
      if (e.key === "Escape") { closeRef.current?.(); return; }
      if (e.key === "Tab" && dialogRef.current) {
        const f = focusables();
        if (f.length === 0) { e.preventDefault(); return; }
        const first = f[0], last = f[f.length - 1], active = document.activeElement;
        if (e.shiftKey && (active === first || !dialogRef.current.contains(active))) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && (active === last || !dialogRef.current.contains(active))) {
          e.preventDefault(); first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      modalStack.splice(modalStack.indexOf(token), 1);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      // Unmounted without close() (its screen went away): drop its entry.
      if (layerRef.current) { closeBackLayer(layerRef.current); layerRef.current = null; }
      prevFocus?.focus?.();
    };
  }, []);
  // closingRef flips in the same tap as close(), so a modal can freeze its
  // content for the exit before the state update lands.
  return { ref: dialogRef, closing: closing || closingRef.current, close, exit };
}

Object.assign(window, {
  Card, Counts, ScreenTitle, useHead, useScreenHead, Cents, SectionHead, Row, Sub, SegToggle,
  StepPair, iconBtn, bareBtn, primaryBtn, ghostBtn, accentBtn, linkBtn, TickMark, TrendMark, To, HolidayDot,
  ModalFrame, ModalHead, Switch, PeriodNav, ChoiceCard, XIcon, ChevronIcon, FoldChevron, LineIcon, DownloadIcon, ImageIcon, CopyIcon,
  AnimatedNumber, SPRING, springPath, useSlide, useReorder, ChartTip, useChartCursor, PAY_PARTS, SplitBar, useFoldAway, AnimatedRow, sanitizeDecimal, useModalDismiss,
  openBackLayer, closeBackLayer, stepDay,
  prefersReducedMotion, Collapse, showToast, ToastHost, SwipeRow, Waiting,
  askConfirm, ConfirmHost, DutySummary, totalLabel, netApplies, SaveRow, AppFooter, useJfbLogo, JfbLogo,
  copyText, downloadBlob, shareApp,
  withTransition, usePauseCommit, tick, Haptic, useSwipePeriod, PeriodPager,
});
