/* home.jsx — the Home page: the shifts coming up (upcoming.jsx), then the
   one place your own pay lives: the result
   (each part folds open to its lines and maths), the calendar you log shifts
   on, and the pay settings behind it, plus the plain-language setup (pay →
   commute → shifts). Setup never computes pay itself: answers become
   ordinary calendar entries (see rotationEntries / totalsEntries in helpers)
   and its preview runs the same aggregate() as everything else. */
const { useState: useStateH, useMemo: useMemoH, useEffect: useEffectH, useRef: useRefH } = React;

function periodShiftDays(entries, period) {
  return periodDays(period).filter((d) => hasShifts(entries[ymd(d)])).length;
}

/* A per-device display choice (the calendar folded shut, say). Kept apart
   from the saved data, so it never lands in a backup, and it's only a
   convenience: storage that's blocked or full just means the default. */
const UI_KEY = "nsc:ui";
function useUiPref(name, initial) {
  const [value, setValue] = useStateH(() => {
    try {
      const v = JSON.parse(localStorage.getItem(UI_KEY) || "{}")[name];
      return typeof v === typeof initial ? v : initial;
    } catch { return initial; }
  });
  const set = (v) => {
    setValue(v);
    try {
      const all = JSON.parse(localStorage.getItem(UI_KEY) || "{}");
      localStorage.setItem(UI_KEY, JSON.stringify({ ...all, [name]: v }));
    } catch {}
  };
  return [value, set];
}

/* Bring a section into view, below the sticky header (its scroll-margin-top),
   once the screen has re-rendered: it may have just unfolded, or only now be
   on screen at all, so `get` finds it then. Measured from the layout, not
   the screen: a card still rising into place (closing setup replays the
   entrance) would otherwise throw the target off by however far it has
   left to travel. block "center" centres it when it fits. */
function scrollToSection(get, block = "start") {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const el = get();
    if (!el) return;
    let top = 0;
    for (let n = el; n; n = n.offsetParent) top += n.offsetTop;
    const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    const room = window.innerHeight - margin;
    const y = block === "center" && el.offsetHeight < room
      ? top - margin - (room - el.offsetHeight) / 2
      : top - margin;
    window.scrollTo({ top: Math.max(0, y), behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }));
}

function HomeView(props) {
  const {
    period, entries, mode, basePay, setBasePay, basicDistance, defaultDist, counts, setCounts, totals, tax, onboarded,
    rotationAnchor, saveStatus, clipboard, onShiftPeriod, onLandPeriod, totalsOf, onShowPeriod, onApply, onWizardChange, onHeroVisible, onDistance,
    onOpenDay, onQuickAdd, onAutofill, onTemplates, onClearRotation, onSaveSnapshot, onCopyShare, copyDay, pasteDay, cancelCopy,
  } = props;
  const [wizard, setWizard] = useStateH(false);
  // The app hides the tab bar while setup is open, so the wizard's own
  // Back / See my pay bar can sit at the bottom of the screen.
  useEffectH(() => {
    onWizardChange?.(wizard);
    return () => onWizardChange?.(false);
  }, [wizard]);
  // Setup holds a history entry while it's open, so the phone's Back button
  // cancels it instead of leaving the app from Home.
  const wizardLayer = React.useRef(null);
  useEffectH(() => {
    if (!wizard) return;
    const layer = openBackLayer(() => setWizard(false));
    wizardLayer.current = layer;
    return () => {
      if (wizardLayer.current !== layer) return;
      wizardLayer.current = null;
      closeBackLayer(layer);
    };
  }, [wizard]);
  // Close setup from its own buttons. `then` (a screen change) waits until
  // setup's entry is off the history, so it's pushed onto the right one.
  const closeWizard = (then) => {
    const layer = wizardLayer.current;
    wizardLayer.current = null;
    const left = layer ? closeBackLayer(layer) : Promise.resolve();
    if (typeof then !== "function") { setWizard(false); return; }
    left.then(() => { setWizard(false); then(); });
  };
  // Opening or finishing setup swaps the whole card, so start at the top
  // (finishing from the foot of the tall rotation step otherwise lands
  // halfway down the result).
  const first = React.useRef(true);
  React.useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    window.scrollTo?.(0, 0);
  }, [wizard]);
  const shiftDays = periodShiftDays(entries, period);
  // A saved rotation runs on into every period, so an empty new period can be
  // filled in one tap with the same pay and distance answers. With taxi set
  // to Varies, new shifts start at the distance Varies seeds them with, and
  // the taxi choice itself is left alone. Like every rotation fill it keeps
  // what's already there (here, any holiday changed by hand).
  // rotationAnchor is the saved plan; each day takes the rotation in effect
  // that day, so a rotation changed partway through the period fills both
  // sides correctly. The plan itself is already saved, so it isn't changed.
  const fillRotation = () => {
    onApply({
      fill: planEntries(period, rotationAnchor, mode === "advanced" ? defaultDist || "S" : basicDistance),
      replace: false, basePay, dist: basicDistance, keepTaxi: true,
      counts: { pm3: "", pm10: "", am7: "" },
    });
    showToast("Rotation filled for this period");
  };
  const canQuickFill = !wizard && shiftDays === 0 && hasRotationIn(rotationAnchor, period);
  const welcome = shiftDays === 0 && !(Number(basePay.monthly) > 0) && !latestAnchor(rotationAnchor);

  const thisPeriod = periodKey(periodFor(new Date())) === periodKey(period);
  const fillCard = canQuickFill && (
    <Card id="fill-section" tone="cream" style={{ scrollMarginTop: "calc(var(--safe-top) + 72px)" }}>
      <h3 className="nsc-h">New pay period</h3>
      <div style={{ fontSize: 14, color: "var(--ink-dim)", lineHeight: 1.5, marginTop: 4 }}>
        Your rotation carries on into this period. Fill it in, then fix any days that were different.
      </div>
      <button onClick={fillRotation} style={{ ...accentBtn(), width: "100%", marginTop: 16 }}>
        Fill my rotation
      </button>
    </Card>
  );

  // The calendar folds shut to one line; the choice sticks on this device.
  const [calOpen, setCalOpen] = useUiPref("calendarOpen", true);
  // One pay setting open at a time, so the card stays short. A roster that
  // disagrees with the calendar opens on its check.
  const [fold, setFold] = useStateH(() => (totals.hasMismatch ? "roster" : null));
  const settingsRef = useRefH(null);
  const openSetting = (k) => {
    setFold(k);
    scrollToSection(() => settingsRef.current, "center");
  };
  const showCalendar = () => {
    setCalOpen(true);
    scrollToSection(() => document.getElementById("calendar-section"));
  };
  // "Show me the calendar" from the roster check: open it, then outline
  // every day for a moment so the counts can be checked against it.
  const [highlightDays, setHighlightDays] = useStateH(null);
  const highlightTimer = useRefH(0);
  useEffectH(() => () => clearTimeout(highlightTimer.current), []);
  const highlightCalendar = () => {
    clearTimeout(highlightTimer.current);
    setHighlightDays(new Set(periodDays(period).map(ymd)));
    highlightTimer.current = setTimeout(() => setHighlightDays(null), 3000);
    showCalendar();
  };

  // Upcoming's month button: the calendar holding the day it's on.
  const showCalendarOf = (day) => {
    if (periodKey(periodFor(day.date)) !== periodKey(period)) onShowPeriod(day.key);
    showCalendar();
  };

  // A day tapped in Upcoming. What's logged opens in the day editor and an
  // empty day takes a shift, both as on the calendar. But where the rotation
  // runs into a period with nothing logged yet, that period comes up on its
  // offer to fill it: one shift logged by itself would hide the offer and
  // count as the whole period's pay.
  const openUpcoming = (day) => {
    if (day.logged) { onOpenDay(day.date); return; }
    const its = periodFor(day.date);
    if (periodShiftDays(entries, its) > 0 || !hasRotationIn(rotationAnchor, its)) { onQuickAdd(day.date); return; }
    if (periodKey(its) !== periodKey(period)) onShowPeriod(day.key);
    scrollToSection(() => document.getElementById("fill-section"));
  };

  const calendar = (
    <div className="is-side is-pinned">
      <Calendar
        period={period} entries={entries} mode={mode} totals={totals}
        highlight={highlightDays} rotationAnchor={rotationAnchor}
        onLandPeriod={onLandPeriod} totalsOf={totalsOf}
        open={calOpen} onToggle={() => setCalOpen(!calOpen)}
        onOpenDay={onOpenDay} onQuickAdd={onQuickAdd} onClearRotation={onClearRotation}
        onAutofill={onAutofill} onTemplates={onTemplates} onSetup={() => setWizard(true)}
        clipboard={clipboard} copyDay={copyDay} pasteDay={pasteDay} cancelCopy={cancelCopy}
      />
    </div>
  );

  return (
    // Setup stays one phone-width column; otherwise the calendar goes beside
    // the result on an iPad.
    <main className={"nsc-view nsc-page " + (wizard ? "is-narrow" : "is-split")} style={{ padding: "4px 16px 0" }}>
      {wizard ? (
        <SetupWizard {...props} shiftDays={shiftDays} onDone={closeWizard} onLogByDay={() => closeWizard(showCalendar)} />
      ) : welcome ? (
        <div className="nsc-split has-side">
          <HomeWelcome period={period} onShiftPeriod={onShiftPeriod} onLandPeriod={onLandPeriod} onStart={() => setWizard(true)} onLogByDay={showCalendar} firstRun={!onboarded} />
          {calendar}
        </div>
      ) : (
        <div className="nsc-split has-side is-home">
          <div>
            {/* A new period started: filling it comes before anything else. */}
            {thisPeriod && fillCard}
            <UpcomingShifts entries={entries} plan={rotationAnchor} onDay={openUpcoming} onCalendar={showCalendarOf} onRotation={onAutofill} />
            {!thisPeriod && fillCard}
          </div>
          <PaySummary
            period={period} totals={totals} mode={mode} basicDistance={basicDistance} tax={tax}
            shiftDays={shiftDays} saveStatus={saveStatus} onShiftPeriod={onShiftPeriod} onLandPeriod={onLandPeriod} totalsOf={totalsOf}
            onSaveSnapshot={onSaveSnapshot} onCopyShare={onCopyShare} onHeroVisible={onHeroVisible}
            onAddPay={() => openSetting("pay")} onReviewRoster={() => openSetting("roster")}
          />
          {calendar}
          {/* One grid cell for both, so on an iPad they stack under the
              result beside the calendar. */}
          <div>
            <ShiftBreakdown totals={totals} onOpenDay={onOpenDay} />
            <div ref={settingsRef} style={{ scrollMarginTop: "calc(var(--safe-top) + 80px)" }}>
              <Card style={{ padding: "6px 16px" }}>
                <TaxiFold mode={mode} basicDistance={basicDistance} onChange={onDistance} totals={totals}
                  open={fold === "taxi"} onToggle={() => setFold(fold === "taxi" ? null : "taxi")} />
                <BasePayFold basePay={basePay} setBasePay={setBasePay}
                  open={fold === "pay"} onToggle={() => setFold(fold === "pay" ? null : "pay")} />
                <CrossCheckFold counts={counts} setCounts={setCounts} totals={totals} onShowCalendar={highlightCalendar} last
                  open={fold === "roster"} onToggle={() => setFold(fold === "roster" ? null : "roster")} />
              </Card>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

/* ----- empty period: invite to start ----- */
function HomeWelcome({ period, onShiftPeriod, onLandPeriod, onStart, onLogByDay, firstRun }) {
  return (
    <Card tone="sage">
      <PeriodPager swipe onShift={onShiftPeriod} onLand={onLandPeriod} near={(dir) => <PeriodNav period={shiftPeriod(period, dir)} />}>
        <PeriodNav period={period} onShift={onShiftPeriod} />
      </PeriodPager>
      <h2 className="nsc-title" style={{ padding: "44px 0 0" }}>
        {firstRun ? "Your night shift pay, worked out." : "Nothing logged for this period"}
      </h2>
      <p style={{ margin: "14px 0 0", fontSize: 16, color: "var(--ink-dim)", lineHeight: 1.5 }}>
        Three questions: your pay, your commute and your shifts. It takes about a minute.
      </p>
      <button onClick={onStart} style={{ ...primaryBtn(), width: "100%", padding: "17px 20px", fontSize: 16, marginTop: 26 }}>
        Get started
      </button>
      <button onClick={onLogByDay} style={homeLinkBtn}>Log day by day instead</button>
      {firstRun && (
        <div style={{ marginTop: 6, paddingTop: 14, borderTop: "1px solid var(--line-soft)", fontSize: 13, lineHeight: 1.5, color: "var(--ink-faint)" }}>
          Free, and works offline. What you enter stays on this phone. <a href={GUIDE_URL} style={linkBtn()}>See how it works</a>
        </div>
      )}
    </Card>
  );
}

/* ============ Pay settings (taxi, monthly pay, roster check) ============ */
/* A row that folds open: an icon, a title, one line saying what it's set to, and the
   controls underneath. */
function FoldRow({ icon, tint, title, detail, open, onToggle, warn, last, children }) {
  return (
    <div style={{ borderBottom: last ? "none" : "1px solid var(--line-soft)" }}>
      <button onClick={onToggle} aria-expanded={open} className="nsc-fold-btn" style={{
        display: "flex", alignItems: "center", gap: 13, width: "100%", padding: "13px 0",
        background: "transparent", border: "none", color: "var(--ink)", cursor: "pointer",
        textAlign: "left", fontFamily: "inherit",
      }}>
        <span className={"nsc-disc is-" + tint}><LineIcon name={icon} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 16, fontWeight: 500, letterSpacing: "-0.01em" }}>{title}</span>
          <span style={{ display: "block", fontSize: 13, lineHeight: 1.35, color: warn ? "var(--warn)" : "var(--ink-faint)", marginTop: 2 }}>{detail}</span>
        </span>
        <FoldChevron open={open} />
      </button>
      <Collapse open={open}><div style={{ padding: "4px 0 18px" }}>{children}</div></Collapse>
    </div>
  );
}

/* Taxi distance: "S"/"L" pay one distance on every shift; "mixed" (Varies)
   sets it per shift in the day editor. */
function TaxiFold({ mode, basicDistance, onChange, totals, open, onToggle }) {
  const value = mode === "advanced" ? "mixed" : basicDistance;
  const c = totals.cal;
  const rate = value === "L" ? totals.rates.taxiLong : totals.rates.taxiShort;
  const detail = value === "mixed"
    ? `Varies · Short ${c.shortPm3 + c.shortPm10} · Long ${c.longPm3 + c.longPm10}`
    : `${value === "L" ? "Long" : "Short"} · ${fmt(rate)} per 3PM or 10PM shift`;
  return (
    <FoldRow icon="car" tint="cream" title="Taxi distance" detail={detail} open={open} onToggle={onToggle}>
      <SegToggle
        full
        options={[
          { v: "S", l: "Short" },
          { v: "L", l: "Long" },
          { v: "mixed", l: "Varies" },
        ]}
        value={value} onChange={onChange}
      />
      <div style={{ fontSize: 13, color: "var(--ink-dim)", marginTop: 12, lineHeight: 1.5 }}>
        {value === "mixed"
          ? "Set Short or Long on each shift when you tap a day. Long shifts show a striped bar."
          : <>Each 3PM and 10PM shift pays <span className="mono" style={{ color: "var(--ink)" }}>{fmt(rate)}</span> taxi this period.</>}
        {c.sameDayPair > 0 && " A day with both a 3PM and a 10PM pays none."}
      </div>
    </FoldRow>
  );
}

function BasePayFold({ basePay, setBasePay, open, onToggle }) {
  // The fields show each keystroke; the pay is worked out again once typing
  // pauses. Changes from elsewhere (a backup restored, the online copy) come
  // in whenever nothing typed is waiting.
  const commit = usePauseCommit();
  const [draft, setDraft] = useStateH(basePay);
  useEffectH(() => { if (!commit.pending()) setDraft(basePay); }, [basePay]);
  const setP = (k, v) => {
    const val = sanitizeDecimal(v);
    setDraft((p) => ({ ...p, [k]: val }));
    commit.later(k, () => setBasePay((p) => ({ ...p, [k]: val })));
  };
  const monthly = Number(basePay.monthly) || 0;
  const detail = monthly > 0
    ? `${fmt(monthly)} basic · ${fmt(Number(basePay.compulsory) || 0)} compulsory`
    : "Not set · needed for base pay, overtime and tax";
  return (
    <FoldRow icon="wallet" tint="mint" title="Your monthly pay" detail={detail} warn={!(monthly > 0)} open={open} onToggle={onToggle}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, alignItems: "end" }}>
        <RateInput label="Monthly basic" unit="$" value={draft.monthly} onChange={(v) => setP("monthly", v)} />
        <RateInput label="Compulsory assignment" unit="$" value={draft.compulsory} onChange={(v) => setP("compulsory", v)} />
      </div>
    </FoldRow>
  );
}

/* Optional: type the counts from your roster and the calendar is checked
   against them. Counts never change the pay math. */
function CrossCheckFold({ counts, setCounts, totals, onShowCalendar, open, onToggle, last }) {
  const setC = (k, v) => setCounts((p) => ({ ...p, [k]: v.replace(/[^0-9]/g, "") }));
  const entered = counts.pm3 !== "" || counts.pm10 !== "" || counts.am7 !== "";
  const detail = totals.hasMismatch
    ? "Your roster counts don't match the calendar"
    : entered ? "Matches the calendar" : "Optional: compare with your roster";
  return (
    <FoldRow icon="check" tint="lav" title="Check against roster" detail={detail} warn={totals.hasMismatch} open={open} onToggle={onToggle} last={last}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
        <CountInput label="3PM" color="var(--sp1-mark)" value={counts.pm3} onChange={(v) => setC("pm3", v)} expected={totals.roster.pm3} flag={totals.mismatch.pm3} />
        <CountInput label="10PM" color="var(--sp2-mark)" value={counts.pm10} onChange={(v) => setC("pm10", v)} expected={totals.roster.pm10} flag={totals.mismatch.pm10} />
        <CountInput label="7AM" color="var(--am-mark)" value={counts.am7} onChange={(v) => setC("am7", v)} expected={totals.roster.am7} flag={totals.mismatch.am7} />
      </div>
      {totals.hasMismatch && (
        <button onClick={onShowCalendar} style={{
          ...ghostBtn(), marginTop: 12, width: "100%",
        }}>Show me the calendar</button>
      )}
    </FoldRow>
  );
}

function CountInput({ label, color, value, onChange, expected, flag }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: color }} />
        <span style={{ fontSize: 13, color: "var(--ink-dim)" }}>{label}</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 13, color: flag ? "var(--warn)" : "var(--ink-faint)" }}>cal <span className="mono">{expected}</span></span>
      </div>
      <input
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="0"
        aria-label={`${label} shift count`}
        className={"nsc-field" + (flag ? " is-bad" : "")}
      />
    </div>
  );
}

/* ============ Setup wizard ============ */
const blankTotals = { pm3: "", pm10: "", am7: "", pairs: "" };

function SetupWizard({ period, entries, mode, basePay, basicDistance, counts, totals, rates, ratesEffective, shiftDays, rotationAnchor, onApply, onLogByDay, onOpenSettings, onDone }) {
  const [step, setStep] = useStateH(0);
  // Each step starts at its question, not part-way down the last step (or
  // tucked under the sticky header, which is taller under a notch).
  const cardRef = React.useRef(null);
  React.useLayoutEffect(() => {
    const el = cardRef.current;
    const header = document.querySelector(".nsc-header");
    const below = header ? header.getBoundingClientRect().bottom : 0;
    if (el && el.getBoundingClientRect().top < below) el.scrollIntoView({ block: "start" });
  }, [step]);
  const [draft, setDraft] = useStateH(() => ({
    monthly: basePay.monthly || "",
    compulsory: basePay.compulsory || "",
    dist: basicDistance || "S",
    method: "rotation",
    // Any day the person works a 7AM. Start from a 7AM already on this
    // period's calendar if there is one, else the period's first day.
    am7Key: am7InPeriod(period, rotationAnchor) || firstAm7Key(entries, period) || ymd(period.start),
    // Prefill totals with what's already on the calendar for this period.
    totals: shiftDays > 0
      ? { pm3: String(totals.cal.pm3), pm10: String(totals.cal.pm10), am7: String(totals.cal.am7), pairs: String(totals.cal.sameDayPair) }
      : blankTotals,
    // Days already logged stay as they are, as in Auto-fill: a leave day or
    // swap is worth more than a clean slate. Switching it off replaces them.
    keep: true,
  }));
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const totalsErr = draft.method === "totals" ? totalsError(period, draft.totals) : null;
  const replace = draft.method === "totals" || !draft.keep;
  const plan = useMemoH(() => {
    const fill = draft.method === "rotation"
      ? rotationEntries(period, draft.am7Key, draft.dist)
      : totalsEntries(period, draft.totals, draft.dist);
    const nextCounts = draft.method === "totals"
      ? { pm3: numStr(draft.totals.pm3), pm10: numStr(draft.totals.pm10), am7: numStr(draft.totals.am7) }
      : replace ? { pm3: "", pm10: "", am7: "" } : counts;
    const nextMode = replace ? "basic" : mode;
    const bp = { monthly: draft.monthly, compulsory: draft.compulsory };
    // The rotation as anchor, so kept shifts that fall outside it count as extra.
    const anchor = draft.method === "rotation" ? draft.am7Key : null;
    const preview = aggregate(mergePeriodFill(entries, period, fill, replace), period, nextMode, draft.dist, nextCounts, bp, rates, anchor);
    return { fill, nextCounts, bp, preview };
  }, [draft, period, entries, mode, counts, rates, replace]);

  const steps = ["Your pay", "Your commute", "Your shifts"];
  const last = step === steps.length - 1;
  const finish = () => {
    if (totalsErr) return;
    onApply({
      fill: plan.fill, replace, basePay: plan.bp, dist: draft.dist, counts: plan.nextCounts,
      anchor: draft.method === "rotation" ? draft.am7Key : null,
    });
    onDone();
  };

  return (
    <div ref={cardRef} style={{ scrollMarginTop: "calc(var(--safe-top) + 84px)" }}>
    <Card>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <div className="label">
          Step {step + 1} of {steps.length} · {steps[step]}
        </div>
        <button onClick={() => onDone()} style={linkBtn(13)}>Cancel</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${steps.length}, 1fr)`, gap: 4, margin: "12px 0 24px" }} aria-hidden>
        {steps.map((_, i) => (
          <span key={i} style={{ height: 5, borderRadius: 3, background: "var(--fill)", overflow: "hidden" }}>
            <span style={{ display: "block", height: "100%", background: "var(--accent)", transformOrigin: "left", transform: `scaleX(${i <= step ? 1 : 0})`, transition: "transform 0.3s var(--ease-snappy)" }} />
          </span>
        ))}
      </div>

      <div key={step} className="nsc-step">
      {step === 0 && (
        <>
          <WizardTitle title="What's your monthly pay?" sub="From your pay slip. Used for base pay and the hourly rate for overtime. Leave blank to see allowances only." />
          <div style={{ display: "grid", gap: 12 }}>
            <HomeMoney label="Monthly basic" value={draft.monthly} onChange={(v) => set({ monthly: sanitizeDecimal(v) })} />
            <HomeMoney label="Compulsory assignment allowance" value={draft.compulsory} onChange={(v) => set({ compulsory: sanitizeDecimal(v) })} />
          </div>
        </>
      )}

      {step === 1 && (
        <>
          <WizardTitle title="How far is your commute?" sub="Sets the taxi allowance for your 3PM and 10PM shifts." />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <ChoiceCard active={draft.dist === "S"} onClick={() => set({ dist: "S" })} title="Short" detail={`${fmt(rates.taxiShort)} per 3PM or 10PM shift`} />
            <ChoiceCard active={draft.dist === "L"} onClick={() => set({ dist: "L" })} title="Long" detail={`${fmt(rates.taxiLong)} per 3PM or 10PM shift`} />
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <WizardTitle title="Which shifts did you work?" />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
            <ChoiceCard active={draft.method === "rotation"} onClick={() => set({ method: "rotation" })} title="My rotation" detail={<>7AM<To />3PM<To />10PM<To />off</>} />
            <ChoiceCard active={draft.method === "totals"} onClick={() => set({ method: "totals" })} title="My totals" detail="Just the shift counts" />
          </div>

          {draft.method === "rotation"
            ? <RotationPicker period={period} value={draft.am7Key} onChange={(k) => set({ am7Key: k })} />
            : <TotalsPicker values={draft.totals} onChange={(t) => set({ totals: t })} error={totalsErr} />}

          {shiftDays > 0 && (
            <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--line-soft)", fontSize: 13, color: "var(--ink-dim)", lineHeight: 1.45 }}>
              {draft.method === "rotation" ? (
                <label style={{ display: "flex", gap: 12, alignItems: "center", cursor: "pointer" }}>
                  <span style={{ flex: 1 }}>
                    Keep the {shiftDays} day{shiftDays === 1 ? "" : "s"} already logged and only fill empty days.{" "}
                    {!draft.keep ? "Switched off: this period's calendar will be replaced."
                      : plan.preview.extraShifts > 0 && <span style={{ color: "var(--extra)", fontWeight: 600 }}>{plan.preview.extraShifts} kept shift{plan.preview.extraShifts === 1 ? " falls" : "s fall"} outside this rotation and will show as extra.</span>}
                  </span>
                  <input type="checkbox" className="nsc-switch" checked={draft.keep} onChange={(e) => set({ keep: e.target.checked })} />
                </label>
              ) : (
                <>This replaces the {shiftDays} day{shiftDays === 1 ? "" : "s"} already logged for this period.</>
              )}
            </div>
          )}

          <button onClick={onLogByDay} style={homeLinkBtn}>
            Different schedule? Log day by day on the calendar
          </button>
        </>
      )}
      </div>

      {last && (
        <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 14, lineHeight: 1.5 }}>
          {/* "Rates effective Oct 2026" → "Using rates effective Oct 2026" (only the first letter drops). */}
          {ratesEffective === "Current rates" ? "Using the current JFB rates" : `Using ${ratesEffective.charAt(0).toLowerCase()}${ratesEffective.slice(1)}`}: SP1 {fmt(rates.sp1)} · SP2 {fmt(rates.sp2)} · Meal {fmt(rates.meal)}.{" "}
          <button onClick={onOpenSettings} style={linkBtn()}>Check rates</button>
        </div>
      )}

      {/* Sticks to the bottom of the screen, so the next step and the live
          estimate are always in reach, even under the tall rotation calendar. */}
      <div style={{
        position: "sticky", bottom: 0, zIndex: 2,
        margin: "18px -20px -20px", padding: "14px 20px calc(16px + var(--safe-bottom))",
        background: "var(--bg-1)", borderTop: "1px solid var(--line-soft)",
        borderRadius: "0 0 var(--r-card) var(--r-card)",
      }}>
        {last && (
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
            <span className="label">{totalLabel(plan.preview)}</span>
            <span style={{ fontSize: 26, fontWeight: 400, letterSpacing: "-0.035em" }}>
              {totalsErr ? <span className="mono">—</span> : <AnimatedNumber value={plan.preview.grand} format={fmt} />}
            </span>
          </div>
        )}
        <div style={{ display: "flex", gap: 8 }}>
          {step > 0 && <button onClick={() => setStep(step - 1)} style={ghostBtn()}>Back</button>}
          {last ? (
            <button onClick={finish} disabled={!!totalsErr} style={{ ...accentBtn(), flex: 1, opacity: totalsErr ? 0.5 : 1, cursor: totalsErr ? "not-allowed" : "pointer" }}>
              See my pay
            </button>
          ) : (
            <button onClick={() => setStep(step + 1)} style={{ ...primaryBtn(), flex: 1 }}>Next</button>
          )}
        </div>
      </div>
    </Card>
    </div>
  );
}

function WizardTitle({ title, sub }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <h2 className="nsc-title" style={{ padding: 0, fontSize: "clamp(27px, 7.8vw, 32px)" }}>{title}</h2>
      {sub && <div style={{ fontSize: 14, color: "var(--ink-dim)", lineHeight: 1.5, marginTop: 10 }}>{sub}</div>}
    </div>
  );
}

function HomeMoney({ label, value, onChange }) {
  return (
    <label style={{ display: "block" }}>
      <div style={{ fontSize: 13, color: "var(--ink-dim)", marginBottom: 7 }}>{label}</div>
      <div style={{ position: "relative" }}>
        <span style={{ position: "absolute", left: 16, top: "50%", transform: "translateY(-50%)", color: "var(--ink-faint)", fontSize: 17 }}>$</span>
        <input
          inputMode="decimal" value={value} placeholder="0.00"
          onChange={(e) => onChange(e.target.value)}
          className="nsc-field" style={{ minHeight: 56, paddingLeft: 32, fontSize: 20 }}
        />
      </div>
    </label>
  );
}

function firstAm7Key(entries, period) {
  for (const d of periodDays(period)) {
    const e = entries[ymd(d)];
    if (e && e.am7) return ymd(d);
  }
  return null;
}

/* The whole period as a calendar: tap any day you work a 7AM and the rotation
   fills in both directions, so days before the chosen date are covered too.
   Each cell shows the shift that day will get, so the grid is its own preview. */
/* fromKey (optional): the rotation changes on that day. Days before it keep
   the saved plan's rotation (shown dimmed, not tappable). */
function RotationPicker({ period, value, onChange, fromKey, plan }) {
  const days = periodDays(period);
  // Before the change: the saved plan's days. From it: the new cycle only,
  // so its off days show as off rather than the old rotation's shift.
  const preview = fromKey
    ? {
        ...Object.fromEntries(Object.entries(planEntries(period, plan, "S")).filter(([k]) => k < fromKey)),
        ...rotationEntries(period, value, "S", fromKey),
      }
    : rotationEntries(period, value, "S");
  const before = (key) => !!fromKey && key < fromKey;
  const lead = period.start.getDay();
  const todayKey = ymd(new Date());
  return (
    <>
      <div className="nsc-h" style={{ fontSize: 17 }}>Tap any day you work a 7AM</div>
      <div style={{ fontSize: 13, color: "var(--ink-dim)", marginTop: 4, marginBottom: 12, lineHeight: 1.45 }}>
        {fromKey
          ? "7AM, 3PM, 10PM, then off, from the day it starts. Dimmed days keep the rotation they had."
          : "7AM, 3PM, 10PM, then off fills in around it. Check it matches your roster."}
      </div>
      {/* Drawn as Home's calendar is, so the days read the same in both. */}
      <div aria-hidden className="nsc-cal-week" style={{ marginBottom: 4 }}>{["S", "M", "T", "W", "T", "F", "S"].map((w, i) => <span key={i}>{w}</span>)}</div>
      <div className="nsc-cascade" style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 4 }} role="group" aria-label="Rotation calendar">
        {Array.from({ length: lead }).map((_, i) => <div key={"b" + i} />)}
        {days.map((d, di) => {
          const key = ymd(d);
          const e = preview[key];
          const sh = e ? SHIFTS.find((s) => e[s.k]) : null;
          const anchor = key === value;
          const hol = holidayName(d);
          const old = before(key);
          return (
            <button
              key={key}
              onClick={() => onChange(key)}
              disabled={old}
              aria-pressed={anchor}
              className="nsc-pick"
              aria-label={`${key === todayKey ? "Today, " : ""}${fmtDate(d, { weekday: "long", month: "long", day: "numeric" })}: ${sh ? sh.label : "off"}${hol ? `, ${hol}` : ""}${anchor ? ", chosen 7AM" : ""}${old ? ", before the change" : ""}${fromKey === key ? ", new rotation starts" : ""}`}
              style={{
                "--i": lead + di,
                position: "relative", minHeight: 56, padding: "3px 2px 4px", borderRadius: 14, cursor: old ? "default" : "pointer", fontFamily: "inherit",
                display: "flex", flexDirection: "column", alignItems: "stretch", gap: 2, minWidth: 0, opacity: old ? 0.4 : 1,
                transition: "border-color 0.2s, box-shadow 0.2s, var(--press)",
                background: "transparent", color: "var(--ink)",
                border: `1px solid ${anchor || key === todayKey ? "var(--accent)" : fromKey === key ? "var(--ink-faint)" : "var(--cell-line)"}`,
                // The day tapped gets a heavier outline; so does the day a
                // new rotation starts, in gray.
                boxShadow: anchor ? "inset 0 0 0 1.5px var(--accent)" : fromKey === key ? "inset 0 0 0 1px var(--ink-faint)" : "none",
              }}
            >
              <span style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: 25 }}>
                <TodayDate date={d} today={key === todayKey} size={12.5} />
              </span>
              {sh
                ? <ShiftChip key={sh.k} k={sh.k} />
                : <span style={{ fontSize: 11.5, lineHeight: "20px", color: "var(--ink-faint)", textAlign: "center" }}>Off</span>}
              {hol && <span style={{ position: "absolute", left: "min(calc(50% + 10px), calc(100% - 8px))", top: 5, width: 6, height: 6, borderRadius: "50%", background: "var(--holiday)" }} />}
            </button>
          );
        })}
      </div>
      <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 8, lineHeight: 1.45 }}>
        {holidaysInPeriod(period).length > 0 && (
          <>
            <span style={{ display: "inline-block", width: 6, height: 6, borderRadius: "50%", background: "var(--holiday)", marginRight: 5, verticalAlign: "middle" }} />
            Public holiday.{" "}
          </>
        )}
        Add leave, exchanges and extra shifts on the calendar afterwards.
      </div>
    </>
  );
}

function TotalsPicker({ values, onChange, error }) {
  const [showPairs, setShowPairs] = useStateH(Number(values.pairs) > 0);
  const setK = (k, v) => onChange({ ...values, [k]: v });
  return (
    <>
      <div className="nsc-h" style={{ fontSize: 17, marginBottom: 8 }}>How many of each shift this period?</div>
      <div style={{ display: "grid" }}>
        <Stepper label="3PM shifts" color="var(--sp1-mark)" value={values.pm3} onChange={(v) => setK("pm3", v)} />
        <Stepper label="10PM shifts" color="var(--sp2-mark)" value={values.pm10} onChange={(v) => setK("pm10", v)} />
        <Stepper label="7AM shifts" color="var(--am-mark)" value={values.am7} onChange={(v) => setK("am7", v)} />
        {showPairs ? (
          <Stepper label="Days with a 3PM and a 10PM" hint="back-to-back · no taxi on these days" value={values.pairs} onChange={(v) => setK("pairs", v)} />
        ) : (
          <button onClick={() => setShowPairs(true)} style={{ ...linkBtn(), justifySelf: "start", fontSize: 13, marginTop: 12 }}>
            + Worked a 3PM and 10PM on the same day?
          </button>
        )}
      </div>
      {error && <div role="alert" style={{ fontSize: 13, color: "var(--warn)", marginTop: 10 }}>{error}</div>}
      <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 10, lineHeight: 1.45 }}>
        Totals leave out holiday pay. To count it, log your holiday shifts on the calendar.
      </div>
    </>
  );
}

function Stepper({ label, hint, color, value, onChange }) {
  const n = Math.max(0, Math.trunc(Number(value) || 0));
  const bump = (d) => onChange(String(Math.max(0, n + d)));
  const btn = { ...iconBtn(), fontSize: 20 };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 0", borderBottom: "1px solid var(--line-soft)" }}>
      {color && <span style={{ width: 9, height: 9, borderRadius: "50%", background: color, flexShrink: 0 }} />}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 500 }}>{label}</div>
        {hint && <div style={{ fontSize: 13, color: "var(--ink-faint)" }}>{hint}</div>}
      </div>
      <button onClick={() => bump(-1)} style={btn} aria-label={`Fewer ${label}`}>−</button>
      <input
        inputMode="numeric" value={value} placeholder="0"
        onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ""))}
        aria-label={label}
        className="nsc-field" style={{ width: 54, padding: "9px 4px", textAlign: "center", fontSize: 17 }}
      />
      <button onClick={() => bump(1)} style={btn} aria-label={`More ${label}`}>+</button>
    </div>
  );
}

const numStr = (v) => String(Math.max(0, Math.trunc(Number(v) || 0)));

const homeLinkBtn = { ...linkBtn(14), display: "block", width: "100%", margin: "12px 0 0", padding: "12px 4px", textAlign: "center" };

Object.assign(window, { HomeView, RotationPicker });
