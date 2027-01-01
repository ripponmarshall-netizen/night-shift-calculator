/* app.jsx — main app with bottom taskbar (Home / Watch / History + live total), two columns on iPad and desktop */

const { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } = React;

/* History-state key for in-app screens, so the phone's Back button returns to
   Home instead of leaving the app. Only one entry is ever pushed above Home;
   moves between non-Home screens replace it. */
const NAV_KEY = "nscView";
// Screens a history entry can name. Anything else (an entry left by an older
// version, say the Details screen Home has taken over) opens Home.
const VIEWS = ["home", "crew", "history", "about"];
// Their order left to right, so a change of screen slides the right way.
const VIEW_ORDER = { home: 0, crew: 1, history: 2, about: 3 };
const viewMove = (from, to) => ((VIEW_ORDER[to] || 0) >= (VIEW_ORDER[from] || 0) ? "tab-forward" : "tab-back");

/* The screens, memoised: App re-renders for things that don't touch them (a
   day or Settings opening, the floating total appearing on scroll), and a
   screen re-renders only when one of its props changes. For that to hold,
   handlers come from useHandlers, so they keep one identity. */
const HomeScreen = React.memo(HomeView);
const CrewScreen = React.memo(CrewView);
const HistoryScreen = React.memo(SnapshotsView);
const Footer = React.memo(AppFooter);
const TaskbarMemo = React.memo(Taskbar);

/* Entrance animations (cards rising, pills popping, calendar days
   cascading in, bars drawing) play the first time a screen is seen in a
   session. Coming back to a screen they're finished before its first paint,
   so it's simply there, moved in by the view transition, rather than
   assembling itself again: on Home that's over a hundred animations, every
   visit, and the screen couldn't be read until they'd settled. Animations
   that start later (a new pill, the calendar opening) still play. */
const ENTRANCES = new Set(["nscRise", "nscPopIn", "nscCellIn", "nscRevealX", "nscSheen"]);
window.settleEntrances = settleEntrances;
function settleEntrances() {
  if (!document.getAnimations) return;
  for (const a of document.getAnimations()) {
    const el = a.effect && a.effect.target;
    if (ENTRANCES.has(a.animationName) && el && !el.closest(".nsc-tabbar, [role=dialog]")) {
      try { a.finish(); } catch {}
    }
  }
}

/* useHandlers({ a: () => ..., ... }) — the same functions on every render
   (so they don't count as changed props), each running the latest version
   of its handler, with this render's state. Keys must stay the same. */
function useHandlers(fns) {
  const latest = useRef(fns);
  latest.current = fns;
  const stable = useRef(null);
  if (!stable.current) {
    stable.current = {};
    for (const k of Object.keys(fns)) stable.current[k] = (...args) => latest.current[k](...args);
  }
  return stable.current;
}

/* Today's date key, which changes at midnight while the app is open (a night
   shift crosses it) and when the app is brought back on a later day. The
   memoised screens take it as a prop, so their "today" marks move on. */
function useToday() {
  const [today, setToday] = useState(() => ymd(new Date()));
  useEffect(() => {
    let timer = 0;
    const check = () => {
      setToday(ymd(new Date()));
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
      clearTimeout(timer);
      timer = setTimeout(check, midnight - now);
    };
    check();
    const onWake = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onWake);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", onWake); };
  }, []);
  return today;
}

function App() {
  // Read storage once on mount, not on every render (each read parses the
  // whole saved state, snapshots included).
  const [initial] = useState(loadState);
  const [mode, setMode] = useState(initial.mode || "basic");
  const [view, setView] = useState("home");
  // Always open on today's pay period; the last-viewed one is not restored,
  // so a new month never opens on stale shifts.
  const [periodAnchor, setPeriodAnchor] = useState(() => ymd(new Date()));
  const [entries, setEntries] = useState(initial.entries || {});
  const [basicDistance, setBasicDistance] = useState(initial.basicDistance || "S");
  const [defaultDist, setDefaultDist] = useState(initial.defaultDist || "S");
  const [counts, setCounts] = useState(initial.counts || { pm3: "", pm10: "", am7: "" });
  const [basePay, setBasePay] = useState(initial.basePay || { monthly: "", compulsory: "" });
  const [rates, setRates] = useState(initial.rates || DEFAULT_RATES);
  const [tax, setTax] = useState(initial.tax || DEFAULT_TAX);
  const [ratesHistory, setRatesHistory] = useState(initial.ratesHistory || []);
  const [templates, setTemplates] = useState(initial.templates || []);
  const [snapshots, setSnapshots] = useState(initial.snapshots || []);
  const [theme, setTheme] = useState(initial.theme || "auto");
  const [otUnit, setOtUnit] = useState(OT_UNITS.includes(initial.otUnit) ? initial.otUnit : "hours");
  const [onboarded, setOnboarded] = useState(initial.onboarded ?? false);
  // The rotation plan: which 7AM cycle holds from which pay period on
  // (see setRotationFrom). Drives Off days and extra-shift colour. Older
  // saves kept one rotationAnchor for all time.
  const [rotations, setRotations] = useState(() => sanitizeRotations(Array.isArray(initial.rotations) ? initial.rotations : initial.rotationAnchor));
  // Several people on the same shift (Crew tab): a shared calendar plus each
  // person's own days, pay and taxi distance.
  const [crew, setCrew] = useState(() => sanitizeCrew(initial.crew) || blankCrew());
  // Crew results saved to History, one per pay period.
  const [crewHistory, setCrewHistory] = useState(() => sanitizeCrewHistory(initial.crewHistory));
  const [openDay, setOpenDay] = useState(null);
  const [quickDay, setQuickDay] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [autofillOpen, setAutofillOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [reconcileTarget, setReconcileTarget] = useState(null);
  const [clipboard, setClipboard] = useState(null);
  // Setting up (onboarding.jsx): { kind, period, opened }, in place of the
  // screens while it's open. A new person's first open starts there; anyone
  // with something saved goes straight to Home, and so does whoever chose to
  // look around first (welcomed, kept on this phone only).
  const [welcomed, setWelcomed] = useUiPref("welcomed", false);
  const [setup, setSetup] = useState(() => (!welcomed && needsWelcome(initial) ? { kind: "first", period: periodFor(new Date()) } : null));
  // Whether Home's own total is on screen: null until it has been measured,
  // so the floating total doesn't flash in on arrival.
  const [heroVisible, setHeroVisible] = useState(null);
  const today = useToday();
  const period = useMemo(() => periodFor(fromYmd(periodAnchor)), [periodAnchor]);
  // A phone keeps an installed app suspended rather than closing it, so
  // "opens on today's period" also has to hold when it's brought back. If a
  // new pay period started while it was away and you were still on what was
  // then the current one, move on to today's; a period you'd browsed to on
  // purpose is left alone.
  const todayPeriodRef = useRef(periodKey(periodFor(new Date())));
  useEffect(() => {
    const onWake = () => {
      if (document.visibilityState !== "visible") return;
      const now = periodKey(periodFor(new Date()));
      const was = todayPeriodRef.current;
      if (now === was) return;
      todayPeriodRef.current = now;
      setPeriodAnchor((a) => (periodKey(periodFor(fromYmd(a))) === was ? ymd(new Date()) : a));
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, []);
  const effectiveRates = useMemo(() => ratesAt(period, ratesHistory, rates), [period, ratesHistory, rates]);
  // What every calculation runs on: the period's rates, plus how overtime is
  // counted (hours or minutes), which isn't a rate and so isn't in Past rates.
  const calcRates = useMemo(() => ({ ...effectiveRates, otUnit }), [effectiveRates, otUnit]);
  const ratesLabel = (p) => {
    const e = rateEntryAt(p, ratesHistory);
    return e
      ? "Rates effective " + fmtDate(effDate(e.effectiveFrom), { month: "short", year: "numeric" })
      : "Current rates";
  };
  const ratesEffectiveLabel = useMemo(() => ratesLabel(period), [ratesHistory, period]);
  const setupRatesLabel = setup ? ratesLabel(setup.period) : "";

  // The app is on screen: the loading screen settles its icon and opens
  // onto the page (index.html).
  useEffect(() => { window.nscSplashDone?.(); }, []);

  // Everything a Backup file holds, and so what the online copy holds: all
  // but the period on screen, which always opens on today's.
  const dataState = useMemo(
    () => ({ mode, entries, basicDistance, defaultDist, counts, basePay, rates, tax, ratesHistory, templates, theme, otUnit, snapshots, onboarded, rotations, crew, crewHistory }),
    [mode, entries, basicDistance, defaultDist, counts, basePay, rates, tax, ratesHistory, templates, theme, otUnit, snapshots, onboarded, rotations, crew, crewHistory]
  );
  useEffect(() => {
    saveState({ ...dataState, periodAnchor });
  }, [dataState, periodAnchor]);

  // Glass or solid: the tab bar and the floating total (styles.css). Kept on
  // this phone only, as it's about how this phone draws them.
  const [solidBars, setSolidBars] = useUiPref("solidBars", false);
  useLayoutEffect(() => {
    if (solidBars) document.documentElement.setAttribute("data-bars", "solid");
    else document.documentElement.removeAttribute("data-bars");
  }, [solidBars]);

  // In the same commit as the change (a layout effect), so the fade between
  // themes (withTransition) has the new colours to fade to.
  useLayoutEffect(() => {
    const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;
    const apply = () => {
      const resolved = theme === "auto" ? (mq?.matches ? "light" : "dark") : theme;
      document.body.setAttribute("data-theme", resolved);
      // index.html sets it on <html> before the app loads (no flash of the
      // wrong theme); keep the two in step.
      document.documentElement.setAttribute("data-theme", resolved);
      const meta = document.getElementById("theme-color-meta");
      if (meta) meta.setAttribute("content", resolved === "light" ? "#f2f2f7" : "#000000");
      // iOS colours the status bar from this strip (index.html, styles.css)
      // and can hold on to its old colour when only a CSS variable changes,
      // so set the colour on the strip itself.
      const strip = document.querySelector(".nsc-statusbar");
      if (strip) strip.style.backgroundColor = resolved === "light" ? "#f2f2f7" : "#000000";
    };
    apply();
    if (theme === "auto" && mq) {
      const fade = () => withTransition("theme", apply);
      mq.addEventListener?.("change", fade);
      return () => mq.removeEventListener?.("change", fade);
    }
  }, [theme]);

  const totals = useMemo(
    () => aggregate(entries, period, mode, basicDistance, counts, basePay, calcRates, rotations),
    [entries, period, mode, basicDistance, counts, basePay, calcRates, rotations]
  );

  const setEntry = (key, updater) => {
    setEntries((prev) => {
      const next = { ...prev };
      const cur = prev[key] ? { ...prev[key], dist: { ...prev[key].dist } } : blankDay();
      const updated = updater(cur);
      const empty = !hasShifts(updated) && updated.holiday == null;
      if (empty) delete next[key]; else next[key] = updated;
      return next;
    });
  };

  const saveSnapshot = () => {
    // The per-day hour maps only drive the calendar; History never reads
    // them, so they'd just bloat every saved period in storage.
    const { dayHours, dayHolidayHours, ...kept } = totals;
    const snap = {
      at: new Date().toISOString(),
      period: periodLabel(period),
      periodKey: periodKey(period),
      mode,
      basicDistance,
      totals: { ...kept, rates: { ...totals.rates } },
      counts,
      basePay,
      tax: { ...tax },
    };
    setSnapshots((prev) => {
      // de-dupe by periodKey: replace existing, but keep its pay-slip
      // reconciliation so re-saving a period doesn't throw that work away.
      const old = prev.find((s) => s.periodKey === snap.periodKey);
      const filtered = prev.filter((s) => s.periodKey !== snap.periodKey);
      return [...filtered, old?.reconcile ? { ...snap, reconcile: old.reconcile } : snap];
    });
    flashTotal();
  };

  /* Is this period already in History, and does it still match? Compared on
     the result and on its shift log, so moving a shift to another day
     counts as a change even when the pay comes out the same: the saved
     breakdown lists each shift by date. */
  const saveStatus = useMemo(() => {
    const saved = snapshots.find((s) => s.periodKey === periodKey(period));
    if (!saved) return { state: "none" };
    // Extra shifts and overtime after a Straight Day are in the saved
    // record too, so marking a shift overtime (no change to pay) counts.
    const keys = ["grand", "allowanceSubtotal", "baseSubtotal", "extraSubtotal", "totalHours", "holidayHours", "otHours", "leaveShifts", "exchangedShifts", "extraShifts", "sdOtHours"];
    const near = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.005;
    // Duty marks that don't move the pay (orderly, exchange for) still
    // belong in the saved record, so a change to them counts too.
    const same = keys.every((k) => near(saved.totals?.[k], totals[k]))
      && DUTY_KEYS.every((k) => near(saved.totals?.duties?.[k], totals.duties[k]));
    // Saved before the shift log was kept: saving again adds it.
    const noLog = !Array.isArray(saved.totals?.shifts);
    if (same && noLog && totals.shifts.length) return { state: "changed", at: saved.at, reason: "breakdown" };
    const sameLog = noLog || shiftLogSig(saved.totals.shifts) === shiftLogSig(totals.shifts);
    // The saved record's copied summary shows pay after tax, worked out with
    // the tax settings saved beside it.
    const net = (t, x) => (t && netApplies(t, x) ? estimateNet(t, x).net : 0);
    const sameNet = !saved.tax || near(net(saved.totals, saved.tax), net(totals, tax));
    return { state: same && sameLog && sameNet ? "saved" : "changed", at: saved.at };
  }, [snapshots, period, totals, tax]);

  /* Undo puts back only what was removed, so a period saved while the
     toast is up isn't wiped by restoring an older list. A restored result
     never replaces a newer save of the same period. */
  const restoreSnapshots = (removed) => setSnapshots((cur) => [
    ...cur,
    ...removed.filter((r) => !cur.some((c) => c.at === r.at || (r.periodKey && c.periodKey === r.periodKey))),
  ]);
  const deleteSnapshot = (at) => {
    const gone = snapshots.find((s) => s.at === at);
    setSnapshots((prev) => prev.filter((s) => s.at !== at));
    showToast(`Deleted ${gone?.period || "saved result"}`, { action: { label: "Undo", onClick: () => gone && restoreSnapshots([gone]) } });
  };
  const clearSnapshots = async () => {
    const ok = await askConfirm({
      title: crewHistory.length ? "Delete your saved periods?" : "Delete all of History?",
      body: `This removes all ${snapshots.length} saved result${snapshots.length === 1 ? "" : "s"}, including any pay slip checks.`
        + (crewHistory.length ? " Saved watches are kept." : ""),
      confirmLabel: "Delete all", danger: true,
    });
    if (!ok) return;
    const prev = snapshots;
    setSnapshots([]);
    showToast("History cleared", { action: { label: "Undo", onClick: () => restoreSnapshots(prev) } });
  };

  /* Crew saves: one per period, like the person's own. Saving again
     replaces that period's crew result. */
  const saveCrew = (snap) => {
    const saved = { ...snap, at: new Date().toISOString() };
    setCrewHistory((prev) => [...prev.filter((s) => s.periodKey !== saved.periodKey), saved]);
  };
  const deleteCrewSave = (at) => {
    const gone = crewHistory.find((s) => s.at === at);
    setCrewHistory((prev) => prev.filter((s) => s.at !== at));
    showToast(`Deleted watch for ${gone?.period || "that period"}`, { action: { label: "Undo", onClick: () => gone && setCrewHistory((cur) => (
      cur.some((c) => c.periodKey === gone.periodKey) ? cur : [...cur, gone]
    )) } });
  };

  /* templates */
  const saveTemplate = (tpl) => setTemplates((prev) => [...prev, tpl]);
  const deleteTemplate = (id) => setTemplates((prev) => prev.filter((t) => t.id !== id));
  const applyTemplateToPeriod = (tpl, opts) => {
    setEntries((prev) => fillDays(prev, applyTemplate(tpl, period), !!opts?.preserve));
  };

  /* reconciliation */
  const saveReconcile = (snapId, recon) => {
    setSnapshots((prev) => prev.map((s) => s.at === snapId ? { ...s, reconcile: recon } : s));
  };

  /* ICS export */
  const exportICS = () => {
    const periodEntries = {};
    // A day holding only a holiday override has no shifts to export.
    for (const d of periodDays(period)) {
      const k = ymd(d);
      if (hasShifts(entries[k])) periodEntries[k] = entries[k];
    }
    if (Object.keys(periodEntries).length === 0) {
      showToast("No shifts logged for this period yet");
      return;
    }
    const ics = toICS(periodEntries);
    // Named for the period it holds (periodAnchor can be any day in it).
    downloadBlob(new Blob([ics], { type: "text/calendar" }), `night-shift-${periodKey(period)}.ics`);
  };

  /* clipboard (long-press to copy day shifts) */
  const copyDay = (key) => {
    const e = entries[key];
    if (!hasShifts(e)) return false;
    setClipboard({ srcKey: key, entry: { ...e, dist: { ...e.dist }, ...(e.hours ? { hours: { ...e.hours } } : {}), ...(e.duty ? { duty: { ...e.duty } } : {}), ...(e.ot ? { ot: { ...e.ot } } : {}) } });
    return true;
  };
  const pasteDay = (key) => {
    if (!clipboard) return false;
    // Keep the target day's own holiday setting; it belongs to the date, not
    // to the shifts being pasted.
    setEntries((prev) => ({ ...prev, [key]: { ...clipboard.entry, dist: { ...clipboard.entry.dist }, holiday: prev[key]?.holiday ?? null } }));
    return true;
  };
  const cancelCopy = () => setClipboard(null);

  const reset = async () => {
    const ok = await askConfirm({
      title: `Reset ${periodLabel(period)}?`,
      body: "Clears this period's shifts and roster counts. Your monthly pay, rates and History are kept.",
      confirmLabel: "Reset period", danger: true,
    });
    if (!ok) return;
    // Monthly pay is kept: it applies to every period, not just this one.
    // Undo puts back only this period's days, so edits made elsewhere while
    // the toast is up survive.
    const before = {};
    for (const d of periodDays(period)) if (entries[ymd(d)]) before[ymd(d)] = entries[ymd(d)];
    const beforeCounts = counts;
    setEntries((prev) => clearPeriodEntries(prev, period));
    setCounts({ pm3: "", pm10: "", am7: "" });
    showToast("Period reset", { action: { label: "Undo", onClick: () => {
      setEntries((cur) => ({ ...clearPeriodEntries(cur, period), ...before }));
      setCounts(beforeCounts);
    } } });
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ ...dataState, periodAnchor }, null, 2)], { type: "application/json" });
    downloadBlob(blob, `night-shift-${periodAnchor}.json`);
  };
  /* Load a Backup file's data (or the online copy) into the app. */
  const applyBackup = (obj) => {
    const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
    // Only accept known values, so a hand-edited or foreign file can't
    // leave the screens and the math disagreeing about the mode.
    const oneOf = (v, list) => list.includes(v);
    if (oneOf(obj.mode, ["basic", "advanced"])) setMode(obj.mode);
    // The period the backup was viewing isn't restored: like a fresh
    // start, a restore stays on today's pay period, so an old backup
    // doesn't open on (and stay stuck on) a past month.
    if (isObj(obj.entries)) setEntries(sanitizeEntries(obj.entries));
    if (oneOf(obj.basicDistance, ["S", "L"])) setBasicDistance(obj.basicDistance);
    if (oneOf(obj.defaultDist, ["S", "L"])) setDefaultDist(obj.defaultDist);
    // Fill in anything an older (or hand-edited) backup is missing, so a
    // missing rate can't quietly pay $0 and a missing field can't leave
    // Settings with blank, uncontrolled inputs.
    const digits = (v) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/[^0-9]/g, "") : "");
    if (isObj(obj.counts)) setCounts({ pm3: digits(obj.counts.pm3), pm10: digits(obj.counts.pm10), am7: digits(obj.counts.am7) });
    const money = (v) => (typeof v === "string" || typeof v === "number" ? sanitizeDecimal(v) : "");
    if (isObj(obj.basePay)) setBasePay({ monthly: money(obj.basePay.monthly), compulsory: money(obj.basePay.compulsory) });
    const numbers = (defaults, o) => {
      const out = { ...defaults };
      for (const k of Object.keys(defaults)) {
        const v = o[k];
        if (typeof defaults[k] === "boolean") { if (typeof v === "boolean") out[k] = v; }
        else if (v !== "" && v != null && Number.isFinite(Number(v)) && Number(v) >= 0) out[k] = Number(v);
      }
      return out;
    };
    if (isObj(obj.rates)) setRates(sanitizeRates(obj.rates));
    if (isObj(obj.tax)) setTax(numbers(DEFAULT_TAX, obj.tax));
    // Lists keep only entries in the shape their screens read, so one
    // broken entry can't crash Settings, Templates or History.
    if (Array.isArray(obj.ratesHistory)) setRatesHistory(sanitizeRatesHistory(obj.ratesHistory));
    if (Array.isArray(obj.templates)) setTemplates(sanitizeTemplates(obj.templates));
    if (oneOf(obj.theme, ["auto", "dark", "light"])) setTheme(obj.theme);
    if (oneOf(obj.otUnit, OT_UNITS)) setOtUnit(obj.otUnit);
    if (Array.isArray(obj.snapshots)) setSnapshots(sanitizeSnapshots(obj.snapshots));
    if (typeof obj.onboarded === "boolean") setOnboarded(obj.onboarded);
    if (Array.isArray(obj.rotations) || obj.rotationAnchor === null || typeof obj.rotationAnchor === "string") {
      setRotations(sanitizeRotations(Array.isArray(obj.rotations) ? obj.rotations : obj.rotationAnchor));
    }
    const importedCrew = sanitizeCrew(obj.crew);
    if (importedCrew) setCrew(importedCrew);
    if (Array.isArray(obj.crewHistory)) setCrewHistory(sanitizeCrewHistory(obj.crewHistory));
  };
  const importJson = () => {
    const inp = document.createElement("input");
    // Some Android pickers grey out .json files that are only matched by type.
    inp.type = "file"; inp.accept = "application/json,.json";
    // iOS Safari can drop the change event of a picker that isn't in the
    // page, so it stays attached (hidden) until a file is chosen or not.
    inp.style.display = "none";
    document.body.appendChild(inp);
    inp.addEventListener("cancel", () => inp.remove());
    inp.onchange = async () => {
      const f = inp.files?.[0];
      inp.remove();
      if (!f) return;
      try {
        const obj = JSON.parse(await f.text());
        const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
        if (!isObj(obj)) { showToast("That file isn't a Night Shift backup"); return; }
        const ok = await askConfirm({
          title: "Restore this backup?",
          body: "It replaces what's on this device now: shifts, pay, rates, watch and History"
            + (cloud.meta.user ? ", and your online copy too, since you're signed in" : "")
            + ". Save a backup first if you might want today's data back.",
          confirmLabel: "Restore", danger: true,
        });
        if (!ok) return;
        applyBackup(obj);
        showToast("Backup restored");
      } catch (e) { showToast("Couldn't read that file. Pick a backup .json file."); }
    };
    inp.click();
  };

  // Optional sign-in: keeps dataState and the online copy in step.
  const cloud = useCloudSync(dataState, applyBackup);
  // A notification an hour before each shift (needs Save online).
  const reminders = useShiftReminders(entries, rotations, cloud);
  const [cloudOpen, setCloudOpen] = useState(false);
  const openCloud = () => (cloud.status === "conflict" && cloud.conflict ? cloud.setAskOpen(true) : setCloudOpen(true));

  const copySummary = () => {
    const net = netApplies(totals, tax) ? estimateNet(totals, tax).net : null;
    copyText(summaryText(totals, periodLabel(period), net), "Summary copied");
  };

  /* Setup. Nothing changes until it's finished, and doing it over can be
     undone: that puts back this period's days and the old answers, and
     leaves alone anything changed elsewhere since. */
  const setupPlace = useRef(null);
  const openSetup = (kind) => {
    setupPlace.current = { top: window.scrollY };
    setSetup({ kind: kind === "again" && needsWelcome(dataState) ? "first" : kind, opened: true,
      period: kind === "period" ? period : periodFor(new Date()) });
  };
  const closeSetup = () => {
    setupPlace.current = setupPlace.current || { top: 0 };
    setWelcomed(true);
    setSetup(null);
  };
  // Back where it was opened from, or at the top of Home once it's done.
  useLayoutEffect(() => {
    if (setup || !setupPlace.current) return;
    window.scrollTo?.(0, setupPlace.current.top);
    setupPlace.current = null;
  }, [setup]);
  const finishSetup = (plan, answers) => {
    const p = setup.period, had = setup.kind !== "first";
    const before = { counts, basePay, basicDistance, defaultDist, mode, rotations, onboarded };
    const days = {};
    for (const d of periodDays(p)) if (entries[ymd(d)]) days[ymd(d)] = entries[ymd(d)];
    const write = (v, put) => {
      setEntries(put);
      setCounts(v.counts);
      setBasePay(v.basePay);
      setBasicDistance(v.basicDistance);
      setDefaultDist(v.defaultDist);
      setMode(v.mode);
      setRotations(v.rotations);
      setOnboarded(v.onboarded);
    };
    write({
      counts: plan.counts, basePay: { monthly: answers.monthly, compulsory: answers.compulsory },
      basicDistance: plan.mode === "advanced" ? basicDistance : plan.dist, defaultDist: plan.dist,
      mode: plan.mode, rotations: plan.rotations, onboarded: true,
    }, () => plan.entries);
    setPeriodAnchor(ymd(p.start));
    setupPlace.current = { top: 0 };
    closeSetup();
    places.current.home = 0;
    if (viewRef.current !== "home") go("home");
    if (had) showToast("New setup saved", { action: { label: "Undo", onClick: () => write(before, (cur) => ({ ...clearPeriodEntries(cur, p), ...days })) } });
  };
  // An online copy or a backup loaded from the welcome: there's nothing left
  // to set up.
  useEffect(() => {
    if (setup && setup.kind === "first" && !needsWelcome(dataState)) closeSetup();
  }, [dataState]);
  const setupNow = useMemo(() => setup && {
    period: setup.period, entries, plan: rotations, counts, mode, defaultDist, basicDistance, basePay, tax, onboarded,
    rates: { ...ratesAt(setup.period, ratesHistory, rates), otUnit },
  }, [setup, entries, rotations, counts, mode, defaultDist, basicDistance, basePay, tax, onboarded, ratesHistory, rates, otUnit]);

  /* One tap on Home fills a new period from the saved rotation. */
  const fillRotation = (fill) => {
    setEntries((prev) => mergePeriodFill(prev, period, fill, false));
    setCounts({ pm3: "", pm10: "", am7: "" });
    setOnboarded(true);
  };

  /* Screen navigation that keeps the phone's Back button inside the app:
     leaving Home pushes one history entry, moving between other screens
     replaces it, and returning Home pops it (so Back from Home exits). */
  const viewRef = useRef(view);
  viewRef.current = view;
  // Every change of screen goes through here (taps and the Back button).
  // Where each screen was left, so coming back to one finds your place.
  const places = useRef({});
  const showView = (v) => {
    places.current[viewRef.current] = window.scrollY;
    withTransition(viewMove(viewRef.current, v), () => setView(v));
  };
  const go = (v) => {
    // Tapping the screen you're on takes you back to its top.
    if (v === view) { window.scrollTo?.({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" }); return; }
    const h = window.history;
    const onStack = h?.state && h.state[NAV_KEY] && h.state[NAV_KEY] !== "home";
    if (v === "home") {
      if (onStack) { h.back(); return; } // popstate below sets the view
      showView("home");
      return;
    }
    try {
      if (onStack) h.replaceState({ [NAV_KEY]: v }, "");
      else h.pushState({ [NAV_KEY]: v }, "");
    } catch {}
    showView(v);
  };
  useEffect(() => {
    try {
      // A reload can land on an entry a modal or setup held; nothing's open now.
      const st = { ...(window.history.state || {}), [NAV_KEY]: "home" };
      delete st.nscLayer;
      // The app keeps each screen's place itself; the browser's own memory of
      // it would put a list back at the top after Back.
      window.history.scrollRestoration = "manual";
      window.history.replaceState(st, "");
    } catch {}
    const onPop = (e) => {
      const v = e.state && e.state[NAV_KEY];
      const next = VIEWS.includes(v) ? v : "home";
      if (next !== viewRef.current) showView(next);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // Each screen opens where you left it (at its top the first time, and
  // About always), not at the scroll position the last screen was left at.
  // Before paint, so the new screen never flashes at the old offset.
  const seenViews = useRef(new Set());
  React.useLayoutEffect(() => {
    window.scrollTo?.(0, view === "about" ? 0 : places.current[view] || 0);
    if (seenViews.current.has(view)) settleEntrances();
    else seenViews.current.add(view);
  }, [view]);
  // A side column is pinned on wide screens only while all of it fits
  // between the header and the tab bar. A taller one (the calendar on an
  // iPad turned sideways) scrolls with the page, or its last rows would sit
  // under the tab bar where no amount of scrolling reaches them. Its height
  // changes as days are filled in, and the room changes as Safari's toolbar
  // shows and hides, so this re-checks on both.
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const header = document.querySelector(".nsc-header");
      const dock = document.querySelector(".nsc-dock");
      const top = header ? header.getBoundingClientRect().bottom + 16 : 0;
      // Sizes, not positions: the dock may still be sliding in.
      const bottom = window.innerHeight - 8 - (dock
        ? dock.offsetHeight + (parseFloat(getComputedStyle(dock.parentElement).paddingBottom) || 0)
        : 0);
      document.querySelectorAll(".nsc-split > .is-pinned").forEach((el) => {
        ro.observe(el);
        el.classList.toggle("is-fit", el.offsetHeight <= bottom - top);
      });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
    const ro = new ResizeObserver(schedule);
    ro.observe(document.body);
    // Columns come and go without a screen change (a watch member opening).
    const mo = new MutationObserver(schedule);
    mo.observe(document.getElementById("root") || document.body, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    return () => {
      ro.disconnect(); mo.disconnect();
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  const applyAutofill = (opts) => {
    // Rotation: the tapped 7AM day anchors the cycle across the whole period
    // and is saved, just as setup does.
    // fromKey: the rotation changed partway through the period. Only that
    // day and after are filled and saved; earlier days keep their rotation.
    const fill = opts.pattern === "rotation"
      ? rotationEntries(period, opts.am7Key, opts.defaultDist, opts.fromKey)
      : autofillPattern(period, opts);
    if (opts.pattern === "rotation") {
      setRotations((r) => setRotationFrom(r, period, opts.am7Key, opts.fromKey));
      // A rotation covers the whole period (or the rest of it), so without
      // "keep" it replaces those days; otherwise
      // shifts left on the new off days would linger as extras and still be
      // paid.
      setEntries((prev) => mergePeriodFill(prev, period, fill, !opts.preserve, opts.fromKey));
    } else {
      setEntries((prev) => fillDays(prev, fill, opts.preserve));
    }
  };

  /* Taxi distance: "S"/"L" apply one distance to every shift (Quick mode);
     "mixed" sets it per shift in the day editor (Detailed mode). Switching
     to mixed seeds new shifts with the distance that was in use. */
  const setDistanceChoice = (v) => {
    if (v === "mixed") {
      if (mode !== "advanced") setDefaultDist(basicDistance);
      setMode("advanced");
    } else {
      setBasicDistance(v);
      setDefaultDist(v);
      setMode("basic");
    }
  };

  /* flash total animation hook */
  const totalChipRef = useRef(null);
  const flashTotal = () => {
    if (!totalChipRef.current) return;
    totalChipRef.current.classList.remove("flash");
    void totalChipRef.current.offsetWidth;
    totalChipRef.current.classList.add("flash");
  };

  const h = useHandlers({
    go,
    home: () => go("home"),
    about: () => go("about"),
    openSettings: () => setSettingsOpen(true),
    openDay: (d) => setOpenDay(ymd(d)),
    // The new period slides in from the side it's on; its calendar is
    // simply there (settled), as the slide already brings it in.
    // then() runs with the new period's render (a swiped card puts itself
    // back there, so the slide starts from where the finger left it).
    shiftPeriod: (d, then) => withTransition(
      d > 0 ? "period-next" : "period-prev",
      () => { setPeriodAnchor(ymd(shiftPeriod(period, d).start)); if (typeof then === "function") then(); },
      settleEntrances,
    ),
    // A page dragged to another period has landed (PeriodPager): the rest of
    // the screen changes with it, settled, before the next frame.
    landPeriod: (d) => {
      setPeriodAnchor(ymd(shiftPeriod(period, d).start));
      queueMicrotask(settleEntrances);
    },
    // What a period comes to, for the page coming in beside this one.
    totalsOf: (p) => aggregate(entries, p, mode, basicDistance, counts, basePay, { ...ratesAt(p, ratesHistory, rates), otUnit }, rotations),
    // Upcoming's days can be in the next pay period: put it on screen.
    showPeriod: (key) => setPeriodAnchor(key),
    // The floating total, back to the pay card it stands in for.
    pay: () => scrollToSection(() => document.getElementById("pay-section")),
    // An empty day on Home's calendar: add a shift in one more tap.
    quickAdd: (d) => setQuickDay(ymd(d)),
    fillRotation,
    setup: () => openSetup("period"),
    autofill: () => setAutofillOpen(true),
    templates: () => setTemplatesOpen(true),
    clearRotation: () => {
      const prev = rotations;
      setRotations((r) => setRotationFrom(r, period, null));
      showToast("Rotation stopped from this period on. Your shifts are unchanged.", { action: { label: "Undo", onClick: () => setRotations(prev) } });
    },
    distance: setDistanceChoice,
    saveSnapshot,
    copySummary,
    copyDay,
    pasteDay,
    cancelCopy,
    saveCrew,
    deleteCrewSave,
    deleteSnapshot,
    clearSnapshots,
    reconcile: (snap) => setReconcileTarget(snap),
  });

  return (
    <div data-screen-label={view === "history" ? "History" : view === "about" ? "About" : view === "crew" ? "Watch" : "Home"}
         style={{ position: "relative", paddingBottom: setup ? 0 : "calc(var(--dock-h) + var(--dock-gap) + 68px)" }}>
      <div className="nsc-wash" aria-hidden />
      {setup && (
        <Onboarding
          kind={setup.kind} opened={!!setup.opened} now={setupNow}
          keeps={{ saved: snapshots.length, people: crew.members.length, online: !!cloud.meta.user }}
          ratesEffective={setupRatesLabel}
          onFinish={finishSetup} onLeave={closeSetup}
          onSignIn={openCloud} onRestore={importJson} onBackup={exportJson}
          onOpenSettings={h.openSettings}
        />
      )}
      {!setup && <Header title={view === "history" ? "History" : view === "about" ? "Help" : view === "crew" ? "Watch" : "Night Shift"} small={view === "home" || view === "crew" ? periodLabel(period) : null}
        onSettings={() => setSettingsOpen(true)} cloud={cloud} onCloud={openCloud} />}

      {!setup && view === "home" && (
        <HomeScreen
          today={today}
          period={period} entries={entries} mode={mode}
          basePay={basePay} setBasePay={setBasePay}
          basicDistance={basicDistance} defaultDist={defaultDist} onDistance={h.distance}
          counts={counts} setCounts={setCounts}
          totals={totals} tax={tax} rates={calcRates}
          ratesEffective={ratesEffectiveLabel}
          onboarded={onboarded}
          rotationAnchor={rotations}
          saveStatus={saveStatus}
          clipboard={clipboard}
          onHeroVisible={setHeroVisible}
          onOpenDay={h.openDay}
          onQuickAdd={h.quickAdd}
          onShiftPeriod={h.shiftPeriod}
          onLandPeriod={h.landPeriod}
          totalsOf={h.totalsOf}
          onShowPeriod={h.showPeriod}
          onFillRotation={h.fillRotation}
          onSetup={h.setup}
          onAutofill={h.autofill}
          onTemplates={h.templates}
          onClearRotation={h.clearRotation}
          onSaveSnapshot={h.saveSnapshot}
          onCopyShare={h.copySummary}
          onOpenSettings={h.openSettings}
          copyDay={h.copyDay}
          pasteDay={h.pasteDay}
          cancelCopy={h.cancelCopy}
        />
      )}

      {!setup && view === "crew" && (
        <CrewScreen
          today={today}
          period={period}
          crew={crew} setCrew={setCrew}
          myEntries={entries} myRotation={rotations}
          rates={calcRates} tax={tax}
          saved={crewHistory.find((s) => s.periodKey === periodKey(period))}
          onSave={h.saveCrew}
          onShiftPeriod={h.shiftPeriod}
        />
      )}

      {!setup && view === "history" && (
        <HistoryScreen
          snapshots={snapshots}
          crewHistory={crewHistory}
          onDeleteCrew={h.deleteCrewSave}
          theme={theme}
          onDelete={h.deleteSnapshot}
          onBack={h.home}
          onReconcile={h.reconcile}
        />
      )}

      {!setup && view === "about" && <AboutView onBack={() => go("home")} rates={calcRates} onSetup={() => openSetup("again")} />}

      {/* One footnote for every screen. */}
      {!setup && view !== "about" && (
        <Footer
          ratesEffective={ratesEffectiveLabel}
          onOpenSettings={h.openSettings}
          onAbout={h.about}
        />
      )}

      {!setup && <TaskbarMemo
        activeTab={view}
        onTab={h.go}
        total={totals.grand}
        totalShort={totalLabel(totals, true)}
        totalSlot={view === "home"}
        showTotal={view === "home" && heroVisible === false}
        onTotal={h.pay}
        totalChipRef={totalChipRef}
      />}

      {openDay && (
        <DayModal
          dayKey={openDay}
          // Its own period: Upcoming can open a day outside the one on screen.
          onPrev={stepDay(openDay, -1, periodFor(fromYmd(openDay)), setOpenDay)}
          onNext={stepDay(openDay, 1, periodFor(fromYmd(openDay)), setOpenDay)}
          entry={entries[openDay] || blankDay()}
          mode={mode}
          slot={rotationSlot(openDay, rotations)}
          defaultDist={mode === "advanced" ? defaultDist : basicDistance}
          onClose={() => setOpenDay(null)}
          onChange={(updater) => setEntry(openDay, updater)}
          onClear={() => {
            const key = openDay, prev = entries[key];
            setEntries((p) => { const n = { ...p }; delete n[key]; return n; });
            if (hasShifts(prev) || prev?.holiday != null) showToast("Day cleared", { action: { label: "Undo", onClick: () => setEntries((p) => ({ ...p, [key]: prev })) } });
          }}
        />
      )}

      {quickDay && (
        <QuickAddSheet
          dayKey={quickDay}
          entry={entries[quickDay] || blankDay()}
          slot={rotationSlot(quickDay, rotations)}
          defaultDist={mode === "advanced" ? defaultDist : basicDistance}
          onAdd={(updater) => setEntry(quickDay, updater)}
          onUndo={(key, prev) => setEntries((p) => { const n = { ...p }; if (prev) n[key] = prev; else delete n[key]; return n; })}
          onClose={(more) => { const key = quickDay; setQuickDay(null); if (more) setOpenDay(key); }}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          rates={rates} setRates={setRates}
          tax={tax} setTax={setTax}
          ratesHistory={ratesHistory} setRatesHistory={setRatesHistory}
          theme={theme} setTheme={(t) => withTransition("theme", () => setTheme(t))} solidBars={solidBars} setSolidBars={setSolidBars}
          otUnit={otUnit} setOtUnit={setOtUnit}
          ratesEffective={ratesEffectiveLabel} period={period}
          onExportICS={exportICS}
          onReset={reset}
          onClearHistory={snapshots.length ? clearSnapshots : null}
          onExport={exportJson}
          onImport={importJson}
          cloud={cloud}
          onCloud={openCloud}
          reminders={reminders}
          onAbout={setup ? null : () => go("about")}
          onSetup={setup ? null : () => openSetup("again")}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {autofillOpen && <AutofillModal period={period} mode={mode} defaultDist={mode === "advanced" ? defaultDist : basicDistance} rotationAnchor={rotations} existing={entries} onApply={applyAutofill} onClose={() => setAutofillOpen(false)} />}
      {templatesOpen && (
        <TemplatesModal
          templates={templates}
          onSave={saveTemplate}
          onDelete={deleteTemplate}
          onApply={applyTemplateToPeriod}
          currentEntries={entries}
          period={period}
          onClose={() => setTemplatesOpen(false)}
        />
      )}
      {reconcileTarget && (
        <ReconcileModal
          snapshot={reconcileTarget}
          onSave={(recon) => saveReconcile(reconcileTarget.at, recon)}
          onClose={() => setReconcileTarget(null)}
        />
      )}

      {cloudOpen && <CloudModal cloud={cloud} onClose={() => setCloudOpen(false)} />}
      {cloud.askOpen && cloud.conflict && <CloudConflictModal cloud={cloud} onExport={exportJson} />}

      <ToastHost />
      <ConfirmHost />
    </div>
  );
}

/* ============ Header ============ */
/* The screen's name, large, with its buttons beside it. Once the page has
   scrolled it draws in a little and the name makes way for a small one: the
   pay period on Home and Watch (small), else the same name. A screen can put
   more here while it's open (useScreenHead in components.jsx): Home's
   calendar button, or the way back from a page one level down, whose own name
   stays on the page until it has scrolled away. On a phone, Home's three parts
   stand in the name's place as tabs (HomeTabs). */
function Header({ title, small: smallTitle, onSettings, cloud, onCloud }) {
  const [scrolled, setScrolled] = useState(false);
  const [small, setSmall] = useState(false);
  const head = useHead();
  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 4);
      // Two marks, so it can't flicker between them at one.
      setSmall((was) => window.scrollY > (was ? 40 : 90));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const back = head?.back;
  const busy = !!(head?.calendar && cloud.meta.user);
  return (
    <header className={"nsc-header" + (scrolled ? " is-scrolled" : "") + (small ? " is-small" : "") + (busy ? " is-busy" : "") + (head?.calendar ? " has-parts" : "")}>
      <div className="nsc-header-row">
        {back && (
          <div className="nsc-bar-group">
            <button type="button" className="nsc-bar-btn" onClick={back.go} aria-label={`Back to ${back.to}`}><ChevronIcon dir="left" size={17} /></button>
          </div>
        )}
        {head?.calendar && <HomeTabs onCalendar={head.calendar.go} />}
        <h1 className="nsc-header-title">
          <span>{back ? "" : head?.title || title}</span>
          <span aria-hidden={back ? undefined : "true"}>{head?.small || smallTitle || title}</span>
        </h1>
        <div className="nsc-bar-group">
          {head?.calendar && <button type="button" className="nsc-bar-btn is-calendar" onClick={head.calendar.go} aria-label={head.calendar.label}><LineIcon name="calendar" size={22} /></button>}
          <CloudButton cloud={cloud} onOpen={onCloud} />
          <button type="button" className="nsc-bar-btn" onClick={onSettings} title="Settings" aria-label="Settings">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          </button>
        </div>
      </div>
    </header>
  );
}

/* Home's parts, side by side in its header: the one being read is underlined,
   and a tap goes to another. On an iPad the calendar is already in view beside
   the rest, so there the header keeps its name and calendar button instead
   (.has-parts in styles.css). */
const HOME_PARTS = [
  { label: "Upcoming" },
  { label: "Pay", id: "pay-section" },
  { label: "Calendar", id: "calendar-section" },
];
function HomeTabs({ onCalendar }) {
  const [at, setAt] = useState(0);
  // The tab tapped keeps the line while the page is on its way there. At the
  // foot of a short page a part can't reach the top, so the tap has the last
  // word until the page moves again.
  const going = useRef(0);
  const line = useRef(null);
  const row = useRef(null);
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      if (performance.now() < going.current) return;
      // The part whose top has come into the upper part of the screen.
      const mark = window.innerHeight * 0.4;
      let n = 0;
      HOME_PARTS.forEach((p, i) => {
        const el = p.id && document.getElementById(p.id);
        if (el && el.getBoundingClientRect().top < mark) n = i;
      });
      setAt(n);
    };
    const onScroll = () => { frame = frame || requestAnimationFrame(read); };
    const byHand = () => { going.current = 0; };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    for (const e of ["pointerdown", "wheel", "keydown"]) window.addEventListener(e, byHand, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      for (const e of ["pointerdown", "wheel", "keydown"]) window.removeEventListener(e, byHand);
    };
  }, []);
  // The line slides to the open tab and takes its width. First drawn, it's
  // simply there.
  const place = () => {
    const tab = row.current?.children[at], el = line.current;
    if (!tab || !el) return;
    const first = !el.style.width;
    if (first) el.style.transition = "none";
    el.style.width = `${tab.offsetWidth}px`;
    el.style.transform = `translateX(${tab.offsetLeft}px)`;
    if (first && tab.offsetWidth) el.style.transition = "";
  };
  useLayoutEffect(place, [at]);
  useEffect(() => {
    if (!window.ResizeObserver) return;
    // The phone's font can land after the first draw, and the tabs widen.
    const ro = new ResizeObserver(place);
    for (const b of row.current.querySelectorAll("button")) ro.observe(b);
    return () => ro.disconnect();
  }, [at]);
  const open = (i) => {
    going.current = performance.now() + 1200;
    setAt(i);
    if (i === 2) onCalendar();
    else if (i === 1) scrollToSection(() => document.getElementById("pay-section"));
    else window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };
  return (
    <nav ref={row} className="nsc-parts" aria-label="On this page">
      {HOME_PARTS.map((p, i) => (
        <button key={p.label} type="button" aria-current={at === i ? "true" : undefined} onClick={() => open(i)}>{p.label}</button>
      ))}
      <span ref={line} aria-hidden className="nsc-parts-line" />
    </nav>
  );
}

/* ============ About ============ */
/* How to use the app, short enough to read standing up: three steps in the
   open, then one fold per question. The credit and disclaimers mirror the
   README's. The welcome page has the same steps with pictures. */
function AboutView({ onBack, rates, onSetup }) {
  useScreenHead({ small: "How to use the app", back: { to: "Home", go: onBack } });
  const mailto = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Night Shift Calculator")}`;
  const [openGuide, setOpenGuide] = useState(null);
  const fold = (id) => ({ open: openGuide === id, onToggle: () => setOpenGuide((o) => (o === id ? null : id)) });
  const b = (t) => <strong style={{ color: "var(--ink)", fontWeight: 600 }}>{t}</strong>;
  const r = rates || DEFAULT_RATES;
  const over = inMinutes(r) ? fmtHM(r.threshold) : `${r.threshold} hours`;
  return (
    <main className="nsc-view" style={{ maxWidth: 640, margin: "0 auto", padding: "4px 16px 0" }}>
      <ScreenTitle>How to use<br />the app</ScreenTitle>

      <Card tone="cream">
        <GuideSteps steps={[
          ["Set up once", <>Say how your shifts run, how far you travel and what your basic pay is. The whole pay period fills in, and the next one is a single tap.</>],
          ["Change the days that were different", <>Tap a day, or {b("+")} beside the tabs, for an extra shift, leave or a swap. Public holidays are already marked.</>],
          ["Save it, then check your slip", <>Under {b("Pay")}, tap {b("Save to History")}. When the pay slip comes, open the period in History and compare it line by line.</>],
        ]} />
        <div style={{ display: "flex", gap: 8, marginTop: 22, flexWrap: "wrap" }}>
          <a href={GUIDE_URL} style={{ ...primaryBtn(), flex: "1 1 130px", textAlign: "center", textDecoration: "none" }}>Picture guide</a>
          <button onClick={shareApp} style={{ ...ghostBtn(), flex: "1 1 130px" }}>Share the app</button>
        </div>
      </Card>

      <Card style={{ padding: "0 20px" }}>
        <SettingsLink icon="undo" title="Set up again" detail="Not happy with your setup? Go back to the welcome questions. You see what changes first." onClick={onSetup} />
      </Card>

      <Card style={{ paddingTop: 6, paddingBottom: 6 }}>
        <GuideSection {...fold("round")} icon="day" title="Finding your way round">
          <GuideRule label="Home" value={<>What's coming up, then your pay, then the calendar. On a phone, the names along the top go straight to each part.</>} />
          <GuideRule label={<>The {b("+")} button</>} value="Adds a shift to the day picked in the week along the top, or opens the one that's there." />
          <GuideRule label="Your total" value="Floats over the tabs once the pay card is out of sight. Tap it to go back to it." />
          <GuideRule label="The tabs" value="Tuck into a circle as you scroll down. Scroll up, or tap the circle, to bring them back." />
          <GuideRule label="History" value="Every period you've saved, the year so far, and your pay slip checks. Swipe a period left to delete it." />
        </GuideSection>

        <GuideSection {...fold("rules")} icon="sigma" title="How the pay is worked out">
          <GuideRule label="3PM shift" value={`SP1 ${fmt(r.sp1)}, meal ${fmt(r.meal)} and taxi`} />
          <GuideRule label="10PM shift" value={`SP2 ${fmt(r.sp2)}, meal ${fmt(r.meal)} and taxi`} />
          <GuideRule label="Taxi" value={`${fmt(r.taxiShort)} Short or ${fmt(r.taxiLong)} Long. None on a day with both a 3PM and a 10PM.`} />
          <GuideRule label="7AM, Straight Day" value="Hours only, no allowances." />
          <GuideRule label="Left early" value="Allowances need more than half the shift. The hours you worked still count." />
          <GuideRule label="Hourly rate" value={`Monthly basic ÷ ${r.threshold}`} />
          <GuideRule label="Overtime" value={`Time over ${over} in the period, at 1.5 times the hourly rate. Holiday time isn't counted here.`} />
          <GuideRule label="Holiday" value="Every hour on a public holiday, at 2 times the hourly rate. A 10PM is split at midnight." />
          <GuideRule label="After tax" value="NIS, NHT, Education Tax and PAYE, on everything but meal and taxi." />
        </GuideSection>

        <GuideSection {...fold("labels")} icon="calendar" title="What the calendar labels mean">
          <LabelRow chip={<ShiftChip k="pm3" />} title="A shift" detail="Green 7AM, blue 3PM, plum 10PM. SD, in teal, is a Straight Day, 8:30AM to 4:30PM." />
          <LabelRow chip={<ShiftChip k="pm3" extra />} title="Extra shift" detail="Outside your rotation. Its hours are already in your total, so it isn't paid twice." />
          <LabelRow chip={<ShiftChip k="pm3" duty="vacation" />} title="Leave: VL, DL, SL, TO" detail="Hours count as ordinary hours. No allowances." />
          <LabelRow chip={<ShiftChip k="pm3" duty="exchangeLeave" />} title="Exchange leave" detail="Someone covers your shift. No hours, no allowances." />
          <LabelRow chip={<ShiftChip k="pm3" duty="exchangeFor" />} title="Exchange for, orderly" detail="EXF and ORD are paid as a normal shift." />
          <LabelRow chip={<span style={{ display: "block", width: 7, height: 7, borderRadius: "50%", background: "var(--holiday)", margin: "7px auto 0" }} />} title="Public holiday" detail="Hours worked that day pay double." />
        </GuideSection>

        <GuideSection {...fold("calendar")} icon="calendarAdd" title="Adding and changing shifts">
          <GuideRule label="An empty day" value="Tap it on the calendar, then tap the shift. It's marked extra if your rotation has you off." />
          <GuideRule label="Upcoming" value="Tap a day to list what follows it, or a shift to change it. Days not logged yet follow your rotation and say Planned." />
          <GuideRule label="Auto-fill" value="Fills a rotation or one shift type. Use Partway through if your rotation changed mid-period." />
          <GuideRule label="Templates" value="Keeps a week's pattern to use again." />
          <GuideRule label="Hold a day" value="Copies it. Then tap empty days to paste." />
          <GuideRule label="More options" value="Hours worked, overtime after a Straight Day, leave and exchanges for that day." />
        </GuideSection>

        <GuideSection {...fold("again")} icon="undo" title="If your setup is wrong">
          <GuideRule label="Set up again" value={<>The button above, or in Settings. It fills in this pay period again and changes your rotation, taxi and monthly pay. Days you added or changed yourself can stay. History, your watch, your rates and every other period's shifts aren't touched, and you can undo it.</>} />
          <GuideRule label="New rotation" value={<>If it changed partway through the period, use {b("Auto-fill")} on the calendar, then {b("Partway through")}.</>} />
          <GuideRule label="One period" value={<>{b(<>Settings<To />Backup<To />Reset this period</>)} empties it and keeps your pay and rotation.</>} />
        </GuideSection>

        <GuideSection {...fold("watch")} icon="people" title="Pay for your whole watch">
          <GuideText>Open the {b("Watch")} tab, fill the watch's rotation and add each person. Tap a person to set their pay, leave and extra shifts. {b("Word record sheets")} makes a JFB Regular and Overtime Record Sheet for everyone.</GuideText>
        </GuideSection>

        <GuideSection {...fold("rates")} icon="wallet" title="When the rates change">
          <GuideText>Before you change anything, open {b(<>Settings<To />Past rates</>)} and save the current rates, dated before your earliest period. Then type the new rates under {b("Rates")} and save them again with the date they start. Each period uses the rates in force on its first day.</GuideText>
        </GuideSection>

        <GuideSection {...fold("phone")} icon="save" title="New phone, or two phones">
          <GuideText>Go to {b(<>Settings<To />Backup</>)}. Either save a backup file and restore it on the new phone, or use {b("Save online")} to sign in with an email and have the same data on both.</GuideText>
        </GuideSection>

        <GuideSection {...fold("install")} icon="plus" title="Put it on your Home Screen">
          <GuideRule label="iPhone, iPad" value={<>In Safari, tap {b("Share")}, then {b("Add to Home Screen")}.</>} />
          <GuideRule label="Android" value={<><a href={ANDROID_APK_URL} style={{ color: "var(--ink)" }}>Download the Android app</a>, or in Chrome tap {b("⋮")}, then {b("Install app")}.</>} />
          <GuideText>It works without data and updates itself when you're online. Shift reminders are in Settings<To />Backup.</GuideText>
          <GuideText><div style={{ marginTop: 10 }}>{b("On an iPhone, add it before you set it up.")} The app on your Home Screen keeps its own data, apart from Safari's. Already set up in Safari? Save a backup there and restore it in the app.</div></GuideText>
        </GuideSection>

        <GuideSection {...fold("wrong")} icon="check" title="A number looks wrong" last>
          <GuideText>Tap any line marked <em>ƒ</em> to see its working, then check your rates in Settings. If a public holiday is wrong, open that day and change it. Still wrong? <a href={mailto} style={{ color: "var(--ink)" }}>Email me</a> the pay period and a screenshot.</GuideText>
        </GuideSection>
      </Card>

      <Card>
        <SectionHead title="About" />
        <div style={{ fontSize: 14, lineHeight: 1.55, color: "var(--ink-dim)", display: "grid", gap: 12 }}>
          <div>Made by {b("L/Cpl. R. Marshall")}, Portland Division, Workflow Coaching and Optimisation.</div>
          <div style={{ display: "flex", gap: 12 }}>
            <JfbLogo size={36} style={{ marginTop: 3 }} />
            <div>{b("Unofficial.")} Made by a member, for members. Not made, checked or endorsed by the Jamaica Fire Brigade, whose name and logo appear only to show who the app is for.</div>
          </div>
          <div>{b("Estimates only.")} Not payroll advice and not JFB pay records. Check every result against your official pay records.</div>
          <div>{b("Your data")} stays on this phone unless you sign in to save it online. Then a copy, including names and employee numbers on your watch, is kept with Neon, a database service in the United States, in a database run by the app's maker. In the app only your account can open it, and you can delete it any time from Settings<To />Backup.</div>
          <div>{b("AI.")} Built with help from Claude, by Anthropic. The concept, design, calculations and content were directed and checked by L/Cpl. R. Marshall.</div>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "8px 16px", flexWrap: "wrap", marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--line-soft)", fontSize: 13 }}>
          <a href={mailto} style={{ color: "var(--ink)" }}>{CONTACT_EMAIL}</a>
          <span style={{ color: "var(--ink-faint)" }}>Version {APP_VERSION}</span>
        </div>
      </Card>
    </main>
  );
}

/* One question in About: a row that folds open. Only one is open at a time,
   so the page stays short. */
function GuideSection({ icon, open, onToggle, title, last, children }) {
  return (
    <div style={{ borderBottom: last ? "none" : "1px solid var(--line-soft)" }}>
      <button onClick={onToggle} aria-expanded={open} className="nsc-fold-btn" style={{
        display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 56, padding: "8px 0",
        background: "transparent", border: "none", color: "var(--ink)", cursor: "pointer",
        textAlign: "left", fontFamily: "inherit", fontSize: 16, fontWeight: 500, letterSpacing: "-0.01em",
      }}>
        <span className="nsc-disc" style={{ marginRight: 2 }}><LineIcon name={icon} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>{title}</span>
        <FoldChevron open={open} />
      </button>
      <Collapse open={open}><div style={{ paddingBottom: 16 }}>{children}</div></Collapse>
    </div>
  );
}

/* The three steps, in order: a number, what to do, and how. */
function GuideSteps({ steps }) {
  return (
    <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 18 }}>
      {steps.map(([title, text], i) => (
        <li key={i} style={{ display: "flex", gap: 14 }}>
          <span aria-hidden className="nsc-disc is-round mono" style={{ background: "var(--disc)", width: 38, height: 38, fontSize: 16, fontWeight: 500 }}>{i + 1}</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 500, letterSpacing: "-0.01em" }}>{title}</div>
            <div style={{ fontSize: 14, lineHeight: 1.5, color: "var(--ink-dim)", marginTop: 2 }}>{text}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

function GuideText({ children }) {
  return <div style={{ fontSize: 14, lineHeight: 1.55, color: "var(--ink-dim)", maxWidth: "62ch" }}>{children}</div>;
}

/* One line of a fold: what it is, then what it does. */
function GuideRule({ label, value }) {
  return (
    <div style={{ display: "flex", gap: 14, padding: "6px 0", fontSize: 14, lineHeight: 1.45, color: "var(--ink-dim)" }}>
      <span style={{ width: 92, flexShrink: 0, color: "var(--ink)", fontWeight: 500 }}>{label}</span>
      <span style={{ minWidth: 0 }}>{value}</span>
    </div>
  );
}

/* One calendar label: the chip as the calendar draws it, then what it does
   to pay. */
function LabelRow({ chip, title, detail }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 14, padding: "7px 0" }}>
      <div style={{ width: 44, flexShrink: 0, paddingTop: 1 }}>{chip}</div>
      <div style={{ minWidth: 0, fontSize: 14, lineHeight: 1.45 }}>
        <div style={{ fontWeight: 500, color: "var(--ink)" }}>{title}</div>
        <div style={{ color: "var(--ink-dim)" }}>{detail}</div>
      </div>
    </div>
  );
}

/* ============ Taskbar (with live total + tabs) ============ */
function Taskbar({ activeTab, onTab, total, totalShort, totalSlot, showTotal, onTotal, totalChipRef }) {
  const tabs = [
    { id: "home", label: "Home", icon: HomeIcon },
    { id: "crew", label: "Watch", icon: CrewIcon },
    { id: "history", label: "History", icon: HistoryIcon },
  ];
  const at = tabs.findIndex((t) => t.id === activeTab);
  // On About the pill fades where it was.
  const pillRef = useRef(null);
  const pillAt = useRef(0);
  if (at >= 0) pillAt.current = at;
  // Away from Home the + goes and the bar takes its room, so the pill heads
  // for where its tab will be, not where it is as the bar starts to widen.
  useSlide(pillRef, pillAt.current, (el) => {
    const dock = el.closest(".nsc-dock");
    const room = dock.parentElement.clientWidth - 2 * dock.offsetLeft;
    return { x: ((room - (dock.offsetWidth - el.parentElement.offsetWidth)) / 3) * pillAt.current, y: 0 };
  });

  // iOS keeps fixed bars on the layout viewport, so with the on-screen
  // keyboard up the tab bar floats loose over the page (on an iPad, often
  // mid-screen) and moves as it scrolls. Step it aside while typing; the
  // keyboard shrinks the visual viewport, which is how it's spotted.
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => setKeyboard(vv.scale < 1.05 && window.innerHeight - vv.height > 120);
    onResize();
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, []);

  // With the floating total up, scrolling down tucks the tabs into a circle
  // at the left and brings the total down beside it, so more of the page
  // shows. Scrolling back up, or a tap on the circle, brings them back.
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    if (!showTotal) { setTucked(false); return; }
    // Kept to the page's own ends, so its bounce there isn't a change of mind.
    const at = () => Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - window.innerHeight));
    let last = at();
    const onScroll = () => {
      const y = at(), by = y - last;
      if (Math.abs(by) < 8) return;
      last = y;
      setTucked(by > 0);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [showTotal]);

  // The screen's main act (on Home, + for the day picked), in a round button
  // of its own at the right of the tabs, where the thumb is. It stays put
  // when they tuck away, and its label stays with it as it goes.
  const add = useHead()?.add;
  const lastAdd = useRef(null);
  if (add) lastAdd.current = add;

  return (
    <nav aria-label="Main" className={"nsc-tabbar" + (keyboard ? " is-away" : "") + (tucked ? " is-tucked" : "") + (add ? " has-add" : "")} aria-hidden={keyboard || undefined}>
      {/* Live total: floats above the tabs once Home's own total has
          is off screen (reading what's coming up, or logging shifts on the
          calendar). Tap it to go to the full result. */}
      {totalSlot && (
        <div className={"total-chip-slot" + (showTotal ? "" : " is-hidden")} aria-hidden={showTotal ? undefined : "true"}>
          <button ref={totalChipRef} type="button" className="total-chip" onClick={onTotal} tabIndex={showTotal ? undefined : -1}
            aria-label={`${totalShort} ${fmt(total)}. Show your pay`}>
            <span className="total-chip-name">{totalShort}</span>
            <span className="total-chip-sum"><AnimatedNumber value={total} format={fmt} /></span>
            <span aria-hidden className="total-chip-go"><ChevronIcon size={11} /></span>
          </button>
        </div>
      )}

      <div className="nsc-dock">
        <div role="tablist">
          {/* The highlight behind the open tab. None on About, which isn't
              a tab. */}
          <span ref={pillRef} aria-hidden className="nsc-dock-pill" style={{ transform: `translateX(${pillAt.current * 100}%)`, opacity: at < 0 || tucked ? 0 : 1 }} />
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button key={t.id} role="tab" aria-selected={active} className="nsc-tab"
                aria-label={tucked && active ? "Show the tabs" : undefined} onClick={() => (tucked ? setTucked(false) : onTab(t.id))}>
                <Icon filled={active} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <button type="button" className="nsc-add" onClick={() => add?.go()} aria-label={lastAdd.current?.label || "Add"}
        tabIndex={add ? undefined : -1} aria-hidden={add ? undefined : "true"}>
        <LineIcon name="plus" size={27} />
      </button>
    </nav>
  );
}

/* Tab icons: a line drawing, filled in when its tab is the one open. */
const tabIcon = { width: 21, height: 21, viewBox: "0 0 24 24", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round", fill: "none", "aria-hidden": true };
function HomeIcon({ filled }) {
  return <svg {...tabIcon}>
    <path d="M4.5 10.6 12 4.5l7.5 6.1V19a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z" fill={filled ? "currentColor" : "none"} />
    <path d="M10 20v-5h4v5" stroke={filled ? "var(--knock)" : "currentColor"} />
  </svg>;
}
function CrewIcon({ filled }) {
  const fill = filled ? "currentColor" : "none";
  return <svg {...tabIcon}>
    <circle cx="9" cy="8.2" r="3.2" fill={fill} /><path d="M3 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5z" fill={fill} />
    <path d="M15.5 5.1a3.2 3.2 0 0 1 0 6.2" /><path d="M17.5 14.4c2.1.6 3.5 2.6 3.5 5.1" />
  </svg>;
}
function HistoryIcon({ filled }) {
  return <svg {...tabIcon}>
    <rect x="4.5" y="4" width="15" height="16" rx="2.5" fill={filled ? "currentColor" : "none"} />
    <path d="M8.5 9h7M8.5 12.5h7M8.5 16h4" stroke={filled ? "var(--knock)" : "currentColor"} />
  </svg>;
}

/* mount */
ReactDOM.createRoot(document.getElementById("root")).render(<App />);
