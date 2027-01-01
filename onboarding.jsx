/* onboarding.jsx — the welcome a new person gets when the app opens, and the
   questions that set it up: shifts, taxi, pay, then a look at the result
   before any of it is saved. The same screens do setup over (Settings, How
   to use), and set up the pay period on screen (Home).

   Setup never works out pay itself: answers become ordinary calendar entries
   (setupPlan in helpers.jsx) and the preview runs the same aggregate() as
   everything else. Nothing is saved until the last button, so leaving at any
   point leaves everything as it was. */
const { useState: useStateO, useMemo: useMemoO, useEffect: useEffectO, useRef: useRefO } = React;

/* Safari on an iPhone or iPad, not the app on its Home Screen. iOS keeps the
   two apart: what's set up in Safari isn't there when the icon is opened. */
const IN_IOS_BROWSER = IOS_TOUCH && !navigator.standalone
  && !(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);

const SETUP_STEPS = ["shifts", "taxi", "pay", "check"];
// What each kind of setup opens on.
const SETUP_FIRST = { first: "welcome", again: "again", period: "shifts" };
const noTotals = { pm3: "", pm10: "", am7: "", pairs: "" };

/* kind: "first"  the app's first open, from a welcome
         "again"  doing setup over, from what that changes and keeps
         "period" the pay period on Home, straight to the questions
   opened: by a tap, so Back from its first screen closes it (the welcome at
   launch has nothing behind it).
   now: what's saved, as setupPlan takes it, with basePay, basicDistance,
   rates (for this period), tax and onboarded.
   keeps: what stays, to say so: { saved, people, online }.
   onFinish(plan, answers) saves; onLeave() closes with nothing changed. */
function Onboarding({ kind, opened, now, keeps, ratesEffective, onFinish, onLeave, onSignIn, onRestore, onBackup, onOpenSettings }) {
  const { period, entries, plan, counts } = now;
  const redo = kind === "again";
  // Each screen forward holds a history entry, so the phone's Back button
  // goes back one screen, and out of the app only from the welcome.
  const [stack, setStack] = useStateO([SETUP_FIRST[kind]]);
  const depth = useRefO(1);
  const layers = useRefO([]);
  const dir = useRefO(0);
  const leaving = useRefO(false);
  const step = stack[stack.length - 1];

  const show = (next, way) => { dir.current = way; depth.current = next.length; setStack(next); };
  const openLayer = () => {
    layers.current.push(openBackLayer(() => {
      layers.current.pop();
      if (depth.current > 1) show(stackRef.current.slice(0, -1), -1);
      else leave();
    }));
  };
  const stackRef = useRefO(stack);
  stackRef.current = stack;
  const open = (name) => { openLayer(); show([...stack, name], 1); };
  const back = () => {
    if (stack.length < 2) { leave(); return; }
    const top = layers.current.pop();
    if (top) closeBackLayer(top);
    show(stack.slice(0, -1), -1);
  };
  // Off the history first, one entry at a time, so what comes next (a
  // screen, a sheet) lands on the entry it should.
  const leave = async (then) => {
    if (leaving.current) return;
    leaving.current = true;
    const all = layers.current;
    layers.current = [];
    for (const l of all.reverse()) await closeBackLayer(l);
    (typeof then === "function" ? then : onLeave)();
  };
  useEffectO(() => {
    if (opened) openLayer();
    // Closed from outside (an online copy loaded): take its entries off.
    return () => {
      const all = layers.current;
      layers.current = [];
      (async () => { for (const l of all.reverse()) await closeBackLayer(l); })();
    };
  }, []);

  // Each screen opens at its top, with its heading read out.
  const headRef = useRefO(null);
  React.useLayoutEffect(() => {
    window.scrollTo?.(0, 0);
    if (dir.current) headRef.current?.focus?.({ preventScroll: true });
  }, [step]);

  // Answers already given fill themselves in. A new person's start empty:
  // a first day or a distance filled in for them is easily left wrong.
  const known = redo || now.onboarded;
  const was = useMemoO(() => setupMadeDays(entries, period, plan, counts, now.mode === "advanced" ? now.defaultDist : null), []);
  const logged = periodDays(period).filter((d) => hasShifts(entries[ymd(d)])).length;
  const mine = logged - was.days.length;
  const [draft, setDraft] = useStateO(() => {
    const anchor = am7InPeriod(period, plan);
    const pairs = was.by === "totals" ? periodDays(period).filter((d) => { const e = entries[ymd(d)]; return e && e.pm3 && e.pm10; }).length : 0;
    return {
      method: was.by === "totals" ? "totals" : anchor || !logged ? "rotation" : "days",
      am7Key: anchor,
      totals: was.by === "totals" ? { ...noTotals, ...counts, pairs: pairs ? String(pairs) : "" } : noTotals,
      dist: !known ? null : now.mode === "advanced" ? "mixed" : now.basicDistance,
      monthly: now.basePay.monthly || "",
      compulsory: now.basePay.compulsory || "",
      keep: true,
    };
  });
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const totalsErr = draft.method === "totals" ? totalsError(period, draft.totals) : null;
  const plan2 = useMemoO(() => setupPlan(now, draft), [draft, now]);
  const preview = useMemoO(() => aggregate(
    plan2.entries, period, plan2.mode, plan2.dist, plan2.counts,
    { monthly: draft.monthly, compulsory: draft.compulsory }, now.rates, plan2.rotations,
  ), [plan2, draft.monthly, draft.compulsory]);

  const ready = step === "shifts" ? (draft.method === "rotation" ? !!draft.am7Key : !totalsErr)
    : step === "taxi" ? !!draft.dist : true;
  const at = SETUP_STEPS.indexOf(step);
  // Opened from the last screen to change one answer: back to it after.
  const editing = stack.indexOf("check") !== -1 && step !== "check";
  const next = () => { if (editing) back(); else open(SETUP_STEPS[at + 1]); };
  const finish = () => leave(() => onFinish(plan2, draft));

  const go = step === "welcome" ? { label: "Get started", run: () => open("shifts") }
    : step === "again" ? { label: "Start", run: () => open("shifts") }
    : step === "check" ? { label: kind === "first" ? "Open the app" : redo ? "Use this setup" : "See my pay", run: finish }
    : { label: editing ? "Done" : step === "pay" && !(Number(draft.monthly) > 0) ? "Continue without pay" : "Continue", run: next };

  return (
    <div className="nsc-ob" data-screen-label="Setup">
      <div className="nsc-ob-bar">
        {at >= 0 && (stack.length > 1 || kind !== "period") && (
          <button type="button" className="nsc-ob-back" onClick={back} aria-label="Back"><ChevronIcon dir="left" size={17} /></button>
        )}
        {at >= 0 && (
          <div className="nsc-ob-dots" role="img" aria-label={`Step ${at + 1} of ${SETUP_STEPS.length}`}>
            {SETUP_STEPS.map((s, i) => <i key={s} className={i <= at ? "is-done" : undefined} />)}
          </div>
        )}
        {step !== "welcome" && (
          <button type="button" className="nsc-ob-leave" onClick={() => leave()}>{kind === "first" ? "Skip" : "Cancel"}</button>
        )}
      </div>

      <main key={step} className={"nsc-ob-main" + (dir.current > 0 ? " from-next" : dir.current < 0 ? " from-prev" : "")}>
        {step === "welcome" && <ObWelcome headRef={headRef} />}
        {step === "again" && <ObAgain headRef={headRef} period={period} refilled={was.days.length} mine={mine} keeps={keeps} onBackup={onBackup} />}
        {step === "shifts" && (
          <>
            <ObTitle headRef={headRef} title="How do your shifts run?" sub={<>For {periodLabel(period)}. You can change any day afterwards.</>} />
            <div className="nsc-group" role="radiogroup" aria-label="How do your shifts run?">
              <ObPick on={draft.method === "rotation"} onPick={() => set({ method: "rotation" })} title="On the rotation" detail={<>7AM<To />3PM<To />10PM<To />off</>} />
              <ObPick on={draft.method === "totals"} onPick={() => set({ method: "totals" })} title="I know my totals" detail="Just how many of each shift" />
              <ObPick on={draft.method === "days"} onPick={() => set({ method: "days" })} title="No set pattern" detail="Add each day on the calendar yourself" />
            </div>
            {draft.method === "rotation" && <Card style={{ marginTop: 12 }}><RotationPicker period={period} value={draft.am7Key} onChange={(k) => set({ am7Key: k })} /></Card>}
            {draft.method === "totals" && <Card style={{ marginTop: 12 }}><TotalsPicker values={draft.totals} onChange={(t) => set({ totals: t })} error={totalsErr} /></Card>}
            <ObLogged method={draft.method} mine={mine} refilled={was.days.length} keep={draft.keep} onKeep={(keep) => set({ keep })} extra={preview.extraShifts} />
          </>
        )}
        {step === "taxi" && (
          <>
            <ObTitle headRef={headRef} title="How far do you travel?" sub="This sets the taxi you're paid for each 3PM and 10PM shift. If you're not sure, pick the amount you're usually paid." />
            <div className="nsc-group" role="radiogroup" aria-label="How far do you travel?">
              <ObPick on={draft.dist === "S"} onPick={() => set({ dist: "S" })} title="Short" detail={`${fmt(now.rates.taxiShort)} a shift`} />
              <ObPick on={draft.dist === "L"} onPick={() => set({ dist: "L" })} title="Long" detail={`${fmt(now.rates.taxiLong)} a shift`} />
              <ObPick on={draft.dist === "mixed"} onPick={() => set({ dist: "mixed" })} title="It varies" detail={`Set it on each shift. They start as ${now.defaultDist === "L" ? "Long" : "Short"}.`} />
            </div>
            <p className="nsc-ob-note">A day with both a 3PM and a 10PM pays no taxi.</p>
          </>
        )}
        {step === "pay" && (
          <>
            <ObTitle headRef={headRef} title="What's your monthly pay?" sub="It's on your pay slip. The app needs it for base pay, overtime and holiday pay. Leave it blank to see allowances only." />
            <Card>
              <div style={{ display: "grid", gap: 16 }}>
                <HomeMoney label="Monthly basic" value={draft.monthly} onChange={(v) => set({ monthly: sanitizeDecimal(v) })} />
                <HomeMoney label="Compulsory assignment allowance" value={draft.compulsory} onChange={(v) => set({ compulsory: sanitizeDecimal(v) })} />
              </div>
            </Card>
            <ObHourly monthly={Number(draft.monthly) || 0} rates={now.rates} />
          </>
        )}
        {step === "check" && (
          <ObCheck headRef={headRef} kind={kind} period={period} draft={draft} plan={plan2} preview={preview} keeps={keeps}
            ratesEffective={ratesEffective} rates={now.rates} onEdit={open} onOpenSettings={onOpenSettings} />
        )}
      </main>

      <div className="nsc-ob-foot">
        {/* Once the last answer is in, the button says so by waking up. */}
        <button type="button" onClick={go.run} disabled={!ready} className="nsc-ob-go" style={primaryBtn()}>{go.label}</button>
        {step === "welcome" && <ObHaveData onSkip={() => leave()} onSignIn={onSignIn} onRestore={onRestore} />}
        {step === "again" && <button type="button" onClick={() => leave()} style={{ ...linkBtn(15), margin: 0 }}>Keep my setup</button>}
      </div>
    </div>
  );
}

function ObTitle({ title, sub, headRef }) {
  return (
    <div className="nsc-ob-head">
      <h1 ref={headRef} tabIndex={-1} className="nsc-title">{title}</h1>
      {sub && <p>{sub}</p>}
    </div>
  );
}

/* One of a few answers, as a row with a tick. */
function ObPick({ on, onPick, title, detail }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} className="nsc-ob-row">
      <span className="nsc-ob-words"><b>{title}</b><span>{detail}</span></span>
      <span aria-hidden className={"nsc-ob-tick" + (on ? " is-on" : "")}>{on && <TickMark style={{ margin: 0, width: 13, height: 13 }} />}</span>
    </button>
  );
}

/* A line that says something: an icon, what, and a few words on it. With
   onOpen, a way to change it. */
function ObLine({ icon, title, detail, onOpen }) {
  const inside = (
    <>
      <span className="nsc-disc">{typeof icon === "string" ? <LineIcon name={icon} /> : icon}</span>
      <span className="nsc-ob-words"><b>{title}</b>{detail && <span>{detail}</span>}</span>
      {onOpen && <span aria-hidden style={{ display: "inline-flex", color: "var(--ink-faint)" }}><ChevronIcon size={13} /></span>}
    </>
  );
  return onOpen
    ? <button type="button" className="nsc-ob-row" onClick={onOpen}>{inside}</button>
    : <div className="nsc-ob-row">{inside}</div>;
}

/* ----- the welcome ----- */
function ObWelcome({ headRef }) {
  return (
    <>
      <div className="nsc-ob-hello">
        <img src="icon-192.svg" alt="" width="76" height="76" />
        <h1 ref={headRef} tabIndex={-1} className="nsc-title">Know your pay before the slip comes</h1>
      </div>
      {IN_IOS_BROWSER && (
        <div className="nsc-note is-warn" style={{ margin: "22px 4px 0", fontSize: 15 }}>
          <strong style={{ color: "var(--ink)", fontWeight: 600 }}>Add it to your Home Screen first.</strong> In Safari, tap Share, then Add to Home Screen, and set it up from there. The app on your Home Screen doesn't see what you enter here.
        </div>
      )}
      <div className="nsc-ob-points">
        <ObPoint icon="calendar" tone="sky" title="Fill in your rotation" text="Tap one day you work a 7AM and the whole pay period fills in." />
        <ObPoint icon="wallet" tone="sage" title="See what every shift adds" text="Allowances, overtime and holiday pay, worked out line by line." />
        <ObPoint icon="check" tone="lav" title="Check your pay slip" text="Save the period, then compare it when the slip comes." />
      </div>
      <p className="nsc-ob-note">Free, and works offline. What you enter stays on this phone unless you choose to save it online. Made by a member. Not an official Jamaica Fire Brigade app.</p>
    </>
  );
}
function ObPoint({ icon, tone, title, text }) {
  return (
    <div>
      <span className="nsc-disc" style={{ background: `var(--${tone})` }}><LineIcon name={icon} size={24} /></span>
      <span className="nsc-ob-words"><b>{title}</b><span>{text}</span></span>
    </div>
  );
}

/* Under Get started: for someone who has the app on another phone, or who
   only wants a look. */
function ObHaveData({ onSkip, onSignIn, onRestore }) {
  const [open, setOpen] = useStateO(false);
  return (
    <>
      <div className="nsc-ob-links">
        <button type="button" onClick={() => setOpen(true)} style={{ ...linkBtn(15), margin: 0 }}>I already use it</button>
        <button type="button" onClick={onSkip} style={{ ...linkBtn(15), margin: 0 }}>Look around first</button>
      </div>
      {open && <ObBringSheet onClose={() => setOpen(false)} onSignIn={onSignIn} onRestore={onRestore} />}
    </>
  );
}
function ObBringSheet({ onClose, onSignIn, onRestore }) {
  const then = useRefO(null);
  const dismiss = useModalDismiss(() => { onClose(); then.current?.(); });
  const pick = (fn) => { then.current = fn; dismiss.close(); };
  return (
    <ModalFrame dismiss={dismiss} sheet label="Bring your data over">
      <ModalHead title="Bring your data over" onClose={dismiss.close} />
      <div className="nsc-group">
        <ObLine icon={<CloudGlyph size={20} />} title="Sign in" detail="If you saved your data online before" onOpen={() => pick(onSignIn)} />
        <ObLine icon="restore" title="Restore a backup" detail="If you have a backup file from Settings" onOpen={() => { onRestore(); dismiss.close(); }} />
      </div>
    </ModalFrame>
  );
}

/* ----- doing it over: what changes and what stays, before anything does ----- */
function ObAgain({ headRef, period, refilled, mine, keeps, onBackup }) {
  const days = (n) => `${n} day${n === 1 ? "" : "s"}`;
  return (
    <>
      <ObTitle headRef={headRef} title="Set up again" sub="Answer the questions again, starting from your answers now. Nothing changes until you finish, and you can undo it then." />
      <h2 className="nsc-ob-label">What changes</h2>
      <div className="nsc-group">
        <ObLine icon="calendar" title={`Calendar for ${periodLabel(period)}`}
          detail={`${refilled ? `The ${days(refilled)} your last setup filled in ${refilled === 1 ? "is" : "are"} filled in again.` : "Filled in from your answers."}${mine > 0 ? ` The ${days(mine)} you added or changed yourself can stay.` : ""}`} />
        <ObLine icon="undo" title="Your rotation" detail={`From ${fmtDate(period.start, { day: "numeric", month: "long" })} on`} />
        <ObLine icon="wallet" title="Taxi distance and monthly pay" detail="Also used for any earlier period you haven't saved to History" />
      </div>
      <h2 className="nsc-ob-label">What stays</h2>
      <div className="nsc-group">
        <ObLine icon="clock" title="History" detail={keeps.saved ? `${keeps.saved} saved period${keeps.saved === 1 ? "" : "s"}, with any pay slip checks` : "Nothing saved there yet"} />
        <ObLine icon="calendarAdd" title="Shifts in every other pay period" />
        {keeps.people > 0 && <ObLine icon="people" title="Your watch" detail={`${keeps.people} ${keeps.people === 1 ? "person" : "people"}, their shifts and pay`} />}
        <ObLine icon="sigma" title="Rates, tax and templates" />
      </div>
      <p className="nsc-ob-note">
        {keeps.online && "You're signed in, so your online copy follows once you finish. "}
        <button type="button" onClick={onBackup} style={linkBtn()}>Save a backup first</button>
      </p>
    </>
  );
}

/* Days already on the calendar, and what the answers do with them. */
function ObLogged({ method, mine, refilled, keep, onKeep, extra }) {
  const days = (n) => `${n} day${n === 1 ? "" : "s"}`;
  if (method === "totals") {
    const all = mine + refilled;
    if (!all) return null;
    return (
      <div className={"nsc-note" + (mine > 0 ? " is-warn" : "")} style={{ marginTop: 14 }}>
        This replaces the {days(all)} on this period's calendar{mine > 0 ? `, ${mine === all ? "including" : `${mine} of them`} ${mine === all ? "the ones you" : "ones you"} added or changed yourself` : ""}.
      </div>
    );
  }
  if (!mine) return null;
  return (
    <div className="nsc-group" style={{ marginTop: 12 }}>
      <label className="nsc-ob-row" style={{ cursor: "pointer" }}>
        <span className="nsc-ob-words">
          <b>Keep the {days(mine)} I logged</b>
          <span>
            {!keep ? "They'll be taken off this period's calendar."
              : method === "rotation" && extra > 0 ? `Added or changed by you. ${extra} shift${extra === 1 ? "" : "s"} outside this rotation will show as extra.`
              : "Added or changed by you: leave, swaps, extra shifts and the like."}
          </span>
        </span>
        <Switch checked={keep} onChange={(e) => onKeep(e.target.checked)} />
      </label>
    </div>
  );
}

/* What an hour comes to, as soon as the basic is typed: a wrong figure
   shows here before it reaches every total. */
function ObHourly({ monthly, rates }) {
  if (!(monthly > 0)) return null;
  const hour = monthly / rates.threshold;
  return (
    <div className="nsc-group" style={{ marginTop: 12 }}>
      {[["An hour", 1], ["An hour of overtime", 1.5], ["An hour on a public holiday", 2]].map(([label, x]) => (
        <div key={label} className="nsc-ob-row" style={{ minHeight: 46 }}>
          <span className="nsc-ob-words" style={{ fontSize: 15 }}>{label}</span>
          <span className="mono" style={{ fontSize: 15 }}>{fmt(hour * x)}</span>
        </div>
      ))}
    </div>
  );
}

/* ----- the answers, and what they come to ----- */
function ObCheck({ headRef, kind, period, draft, plan, preview, keeps, rates, ratesEffective, onEdit, onOpenSettings }) {
  const c = preview.cal;
  const shifts = c.am7 + c.pm3 + c.pm10 + (c.sd || 0);
  const coming = nextShift(plan.entries, plan.rotations);
  const look = coming && SHIFTS.find((s) => s.k === coming.k);
  const monthly = Number(draft.monthly) || 0;
  const how = draft.method === "rotation" ? "On the rotation" : draft.method === "totals" ? "From your totals" : "Added day by day";
  const days = (n) => `${n} day${n === 1 ? "" : "s"}`;
  return (
    <>
      <ObTitle headRef={headRef} title={kind === "first" ? "Ready when you are" : "Check your answers"} sub="Tap an answer to change it. Nothing is saved until you finish." />
      <Card tone="sage">
        <div className="label nsc-dot">{periodLabel(period)}</div>
        {shifts > 0 || monthly > 0 ? (
          <>
            <div className="nsc-figure nsc-ob-total"><Cents value={preview.grand} /></div>
            <div style={{ fontSize: 14, color: "var(--ink-dim)", marginTop: 4 }}>{totalLabel(preview)}</div>
          </>
        ) : (
          <div style={{ fontSize: 16, lineHeight: 1.45, marginTop: 8 }}>Your pay shows once you add your first shift.</div>
        )}
        {coming && (
          <div className="nsc-ob-next">
            <span className="nsc-disc is-solid" style={{ color: look.color }}><LineIcon name={{ am7: "sun", pm3: "dusk", pm10: "moon", sd: "day" }[coming.k]} /></span>
            <span className="nsc-ob-words"><b>Next shift</b><span>{fmtDate(coming.start, { weekday: "long", day: "numeric", month: "long" })}, {SHIFT_LABEL[coming.k]}</span></span>
          </div>
        )}
      </Card>
      <div className="nsc-group">
        <ObLine icon="calendar" title={how} detail={draft.method === "days" && !shifts ? "Nothing on the calendar yet" : [c.am7 && `${c.am7} × 7AM`, c.pm3 && `${c.pm3} × 3PM`, c.pm10 && `${c.pm10} × 10PM`, c.sd && `${c.sd} × Straight Day`].filter(Boolean).join(" · ")} onOpen={() => onEdit("shifts")} />
        <ObLine icon="car" title={draft.dist === "mixed" ? "Taxi varies" : `${draft.dist === "L" ? "Long" : "Short"} taxi`}
          detail={draft.dist === "mixed" ? "Set on each shift" : `${fmt(draft.dist === "L" ? rates.taxiLong : rates.taxiShort)} for a 3PM or 10PM`} onOpen={() => onEdit("taxi")} />
        <ObLine icon="wallet" title="Monthly pay" detail={monthly > 0 ? `${fmt(monthly)} basic · ${fmt(Number(draft.compulsory) || 0)} compulsory` : "Not set, so allowances only"} onOpen={() => onEdit("pay")} />
      </div>
      {kind !== "first" && (plan.changed.length > 0 || plan.refilled.length > 0) && (
        <p className="nsc-ob-note" style={{ color: "var(--ink-dim)" }}>
          {plan.changed.length > 0 && (plan.kept
            ? `The ${days(plan.changed.length)} you logged yourself ${plan.changed.length === 1 ? "stays" : "stay"}. `
            : `The ${days(plan.changed.length)} you logged yourself ${plan.changed.length === 1 ? "is" : "are"} taken off this period's calendar. `)}
          {keeps.saved > 0 ? "History and every other pay period stay as they are." : "Every other pay period stays as it is."}
        </p>
      )}
      <p className="nsc-ob-note">
        {/* "Rates effective Oct 2026" → "Using rates effective Oct 2026" (only the first letter drops). */}
        {ratesEffective === "Current rates" ? "Using the current JFB rates" : `Using ${ratesEffective.charAt(0).toLowerCase()}${ratesEffective.slice(1)}`}: SP1 {fmt(rates.sp1)}, SP2 {fmt(rates.sp2)}, meal {fmt(rates.meal)}.{" "}
        <button type="button" onClick={onOpenSettings} style={linkBtn()}>Check rates</button>
      </p>
    </>
  );
}

Object.assign(window, { Onboarding });
