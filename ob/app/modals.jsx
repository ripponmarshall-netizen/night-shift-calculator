/* modals.jsx — DayModal, SettingsModal, AutofillModal */
const { useState: useStateM } = React;

/* ============ Day modal ============ */
/* onPrev / onNext: step to the day before or after without closing the
   sheet (null at the ends of the pay period). The day's rows slide in from
   the side it came from, and the sheet goes back to its top. */
function DayModal({ dayKey, entry: liveEntry, mode, slot, defaultDist, onClose, onChange, onClear, onPrev, onNext }) {
  const dismiss = useModalDismiss(onClose);
  const { close } = dismiss;
  // While the sheet slides away (after Clear day, say), keep showing the day
  // as it was, so its rows don't fold shut and drop the sheet mid-exit.
  const shown = React.useRef(liveEntry);
  if (!dismiss.closing) shown.current = liveEntry;
  const entry = shown.current;
  // Which way the last step went, for the slide (1 later, -1 earlier).
  const lastKey = React.useRef(dayKey);
  const dir = React.useRef(0);
  if (lastKey.current !== dayKey) {
    dir.current = dayKey > lastKey.current ? 1 : -1;
    lastKey.current = dayKey;
  }
  React.useEffect(() => {
    if (dir.current) dismiss.ref.current?.scrollTo?.({ top: 0 });
  }, [dayKey]);
  // Arrow keys step days too, unless a field has the keyboard.
  React.useEffect(() => {
    const el = dismiss.ref.current;
    if (!el) return;
    const onKey = (e) => {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.closest?.("[role=radiogroup]")) return;
      const go = e.key === "ArrowLeft" ? onPrev : e.key === "ArrowRight" ? onNext : null;
      if (go) { e.preventDefault(); go(); }
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, [onPrev, onNext]);
  return (
    <ModalFrame dismiss={dismiss} sheet day={dayKey} zIndex={60} maxWidth={540} label={`Edit ${fmtDate(fromYmd(dayKey), { weekday: "long", month: "long", day: "numeric" })}`} style={{ "--modal-pad": "16px" }}>
      <div key={dayKey} className={"nsc-day-swap" + (dir.current > 0 ? " from-next" : dir.current < 0 ? " from-prev" : "")}>
        <DayEditor dayKey={dayKey} entry={entry} mode={mode} slot={slot} defaultDist={defaultDist} onChange={onChange} close={close} />
      </div>
      {/* Pinned to the foot of the sheet, so Done is always in reach however
          many shifts are open above it. */}
      <div className="nsc-sheet-actions">
        {(hasShifts(entry) || entry.holiday != null)
          ? <button onClick={() => { onClear(); close(); }} style={{ ...ghostBtn(), paddingInline: "min(20px, 4vw)", whiteSpace: "nowrap" }}>Clear day</button>
          : <span />}
        <div style={{ flex: 1 }} />
        {(onPrev || onNext) && (
          <StepPair back="Previous day" onBack={onPrev} next="Next day" onNext={onNext} />
        )}
        <button onClick={close} style={{ ...primaryBtn(), paddingInline: "min(22px, 5vw)", minWidth: "min(92px, 22vw)", minHeight: 48 }}>Done</button>
      </div>
    </ModalFrame>
  );
}

/* QuickAddSheet — a tap on an empty day on Home's calendar. Most often
   that's an extra shift to log, so the day's four shifts are big buttons:
   one tap adds it (marked extra when the rotation has the day off or
   another shift, as in the day editor) and closes, with Undo. More options
   opens the full day editor (hours, leave, taxi, holiday). */
function QuickAddSheet({ dayKey, entry, slot, defaultDist, onAdd, onUndo, onClose }) {
  const more = React.useRef(false);
  const dismiss = useModalDismiss(() => onClose(more.current));
  const { close } = dismiss;
  const date = fromYmd(dayKey);
  const holName = holidayName(date);
  const title = fmtDate(date, { weekday: "long", month: "long", day: "numeric" });
  const added = (k) => toggleShift(entry, k, defaultDist);
  const add = (k) => {
    if (dismiss.closing) return;
    const before = hasShifts(entry) || entry.holiday != null ? entry : null;
    const extra = isOvertimeShift(added(k), k, slot);
    onAdd((e) => toggleShift(e, k, defaultDist));
    tick();
    showToast(`${extra ? "Extra " : ""}${SHIFT_LABEL[k]} added on ${fmtDate(date, { weekday: "short", month: "short", day: "numeric" })}`, {
      action: { label: "Undo", onClick: () => onUndo(dayKey, before) },
    });
    close();
  };
  return (
    <ModalFrame dismiss={dismiss} sheet day={dayKey} zIndex={60} maxWidth={540} label={`Add a shift on ${title}`} style={{ "--modal-pad": "16px" }}>
      <ModalHead title={title} onClose={close}>
        {holName && <div style={{ color: "var(--holiday)" }}><HolidayDot />{holName}</div>}
        {slot && (
          <div style={{ color: "var(--ink-dim)" }}>
            {slot === "off" ? "Off day, so a shift here is extra" : `${SHIFT_LABEL[slot]} day on your rotation`}
          </div>
        )}
      </ModalHead>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {DAY_SHIFTS.map((sh) => {
          const extra = isOvertimeShift(added(sh.k), sh.k, slot);
          return (
            <button key={sh.k} onClick={() => add(sh.k)} aria-label={`Add ${extra ? "an extra" : "a"} ${SHIFT_LABEL[sh.k]} shift`} style={{
              position: "relative", display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "space-between", gap: 14,
              minHeight: 104, padding: "15px 16px 14px", borderRadius: "var(--r-tile)", textAlign: "left", cursor: "pointer", fontFamily: "inherit",
              background: sh.bg, border: "none",
              color: "var(--ink)", transition: "background 0.18s, var(--press)",
            }}>
              <span aria-hidden style={{ width: 11, height: 11, borderRadius: "50%", background: sh.mark, flexShrink: 0 }} />
              <span>
                <span style={{ display: "block", fontSize: 20, fontWeight: 500, letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>{SHIFT_LABEL[sh.k]}</span>
                <span style={{ display: "block", fontSize: 13, color: "var(--ink-dim)", lineHeight: 1.35, marginTop: 2 }}>{sh.hours}</span>
              </span>
              <Haptic />
            </button>
          );
        })}
      </div>
      <button onClick={() => { more.current = true; close(); }} style={{ ...ghostBtn(), width: "100%", marginTop: 8 }}>
        More options <span style={{ color: "var(--ink-faint)", fontWeight: 400 }}>· hours, leave, holiday</span>
      </button>
    </ModalFrame>
  );
}

/* One day's rows in the day editor: its shifts, then its public holiday
   setting. Keyed by the day, so stepping to another day starts its folds
   afresh. */
function DayEditor({ dayKey, entry, mode, slot, defaultDist, onChange, close }) {
  const date = fromYmd(dayKey);
  const autoHolName = holidayName(date);
  const isAutoHoliday = !!autoHolName;
  const isHol = entry.holiday == null ? isAutoHoliday : entry.holiday;
  const [showHol, setShowHol] = useStateM(entry.holiday != null);
  // Ticking a shift takes off any it overlaps (a Straight Day and a 7AM or
  // 3PM), and trims overtime after a Straight Day to end by a 10PM's start
  // (toggleShift). Either says so, with Undo.
  const toggle = (k) => {
    const before = entry;
    const clash = before[k] ? [] : clashingShifts(before, k);
    const trims = !before[k] && k === "pm10" && before.sd && Number(before.sdOt) > SD_OT_BEFORE_PM10;
    onChange((e) => toggleShift(e, k, defaultDist));
    tick();
    const notes = [];
    if (clash.length) notes.push(`Took the ${clash.map((c) => SHIFT_LABEL[c]).join(" and ")} off: it overlaps the ${SHIFT_LABEL[k]}`);
    if (trims) notes.push(`Overtime after the Straight Day now ends at 10PM (${fmtHM(SD_OT_BEFORE_PM10)})`);
    if (notes.length) showToast(notes.join(". "), { action: { label: "Undo", onClick: () => onChange(() => before) } });
  };
  const setDuty = (k, v) => onChange((e) => {
    const duty = { ...(e.duty || {}) };
    if (v) duty[k] = v; else delete duty[k];
    return { ...e, duty: Object.keys(duty).length ? duty : undefined };
  });
  // Only a choice that differs from the rotation's is kept (null = automatic).
  const setOvertime = (k, v) => onChange((e) => {
    const ot = { ...(e.ot || {}) };
    if (v == null) delete ot[k]; else ot[k] = v;
    return { ...e, ot: Object.keys(ot).length ? ot : undefined };
  });
  const setSdOt = (raw) => onChange((e) => {
    // Up to 16h, or until 10PM when a 10PM follows the same day.
    let v = sanitizeDecimal(raw);
    if (Number(v) > sdOtMax(e)) v = String(sdOtMax(e));
    const next = { ...e };
    if (v === "") delete next.sdOt; else next.sdOt = v;
    return next;
  });
  const setHoliday = (v) => onChange((e) => ({ ...e, holiday: v }));
  const setDist = (k, v) => onChange((e) => ({ ...e, dist: { ...e.dist, [k]: v } }));
  const setHours = (k, raw) => onChange((e) => {
    // One shift is at most a day long (the math caps it there too).
    let v = sanitizeDecimal(raw);
    if (Number(v) > MAX_SHIFT_HOURS) v = String(MAX_SHIFT_HOURS);
    const hours = { ...(e.hours || {}) };
    if (v === "") delete hours[k]; else hours[k] = v;
    return { ...e, hours: Object.keys(hours).length ? hours : undefined };
  });

  const title = fmtDate(date, { weekday: "long", month: "long", day: "numeric" });

  return (
    <>
        <ModalHead title={title} onClose={close}>
          {autoHolName && <div style={{ color: "var(--holiday)" }}><HolidayDot />{autoHolName}</div>}
          {slot && (
            <div style={{ color: "var(--ink-dim)" }}>
              {slot === "off" ? "Off day on your rotation" : `${SHIFT_LABEL[slot]} day on your rotation`}
            </div>
          )}
        </ModalHead>

        <div className="nsc-group">
        {DAY_SHIFTS.map((sh) => (
          <ShiftBlock key={sh.k} sh={sh} entry={entry} mode={mode} slot={slot}
            onToggle={() => toggle(sh.k)} onHours={setHours}
            onDist={(v) => setDist(sh.k, v)} onDuty={(v) => setDuty(sh.k, v)}
            onOvertime={(v) => setOvertime(sh.k, v)} onSdOt={setSdOt} />
        ))}
        </div>

        {/* Holidays are set automatically; the override stays folded away
            unless it's in use. */}
        <div className="nsc-group" style={{ paddingBlock: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 500, letterSpacing: "-0.01em" }}>Public holiday</div>
              <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 1 }}>{isHol ? "Yes, hours worked pay double" : "No"}{entry.holiday == null ? "" : " · set by you"}</div>
            </div>
            {!showHol && (
              <button onClick={() => setShowHol(true)} style={linkBtn(14)}>Change</button>
            )}
          </div>
          {showHol && (
            <div style={{ marginTop: 10 }}>
              <SegToggle
                small full
                options={[{ v: "auto", l: "Automatic" }, { v: "off", l: "Not a holiday" }, { v: "on", l: "Holiday" }]}
                value={entry.holiday == null ? "auto" : entry.holiday ? "on" : "off"}
                onChange={(v) => setHoliday(v === "auto" ? null : v === "on")}
              />
            </div>
          )}
        </div>

    </>
  );
}

const DAY_SHIFTS = SHIFTS.map((s) => ({
  ...s,
  label: `${SHIFT_LABEL[s.k]} shift`,
  hours: s.k === "pm10" ? `${stdHours(s.k)}h · crosses midnight`
    : s.k === "sd" ? `${stdHours(s.k)}h · 8:30AM to 4:30PM`
    : `${stdHours(s.k)}h`,
}));

/* One shift in the day editor: the tick box, then (while it's on) its
   hours, overtime after it (a Straight Day), taxi distance, whether it's an
   overtime shift, and its duty, sliding open under it. */
function ShiftBlock({ sh, entry, mode, slot, onToggle, onHours, onDist, onDuty, onOvertime, onSdOt }) {
  const on = !!entry[sh.k];
  const duty = shiftDuty(entry, sh.k);
  const pay = duty ? DUTY_TYPES[duty].pay : "full";
  return (
    <div style={{ borderBottom: "1px solid var(--line-soft)" }}>
      <DayToggle label={sh.label} hours={sh.hours} color={sh.mark} active={on} duty={duty}
        extra={isOvertimeShift(entry, sh.k, slot)} onClick={onToggle} />
      <Collapse open={on}>
        <div style={{ padding: "0 0 10px 40px" }}>
          {/* A given-away shift has no hours, and only a paid shift has a
              taxi distance, so those rows fold away instead of showing
              settings that can't change anything. A Straight Day has no
              taxi; overtime after it needs the day worked, not on leave. */}
          <Collapse open={pay !== "none"}>
            <TimeRow keyName={sh.k} entry={entry} onChange={onHours} />
          </Collapse>
          {sh.k === "sd" && (
            <Collapse open={pay === "full"}>
              <HoursMinutesRow
                label={entry.pm10 ? "Overtime after 4:30PM (to 10PM)" : "Overtime after 4:30PM"} raw={entry.sdOt != null ? String(entry.sdOt) : ""} std={0}
                ariaHours="Overtime hours after the Straight Day" ariaMinutes="Overtime minutes after the Straight Day"
                onChange={onSdOt}
              />
            </Collapse>
          )}
          {mode === "advanced" && sh.k !== "sd" && (
            <Collapse open={pay === "full"}>
              <DistRow value={entry.dist?.[sh.k] || "S"} onChange={onDist} />
            </Collapse>
          )}
          <Collapse open={pay !== "none"}>
            <OvertimeRow k={sh.k} entry={entry} slot={slot} onChange={onOvertime} />
          </Collapse>
          <DutyRow value={duty} onChange={onDuty} shift={SHIFT_LABEL[sh.k]} />
        </div>
      </Collapse>
    </div>
  );
}

/* One setting under a ticked shift: its name on the left, its control on the
   right. */
const optionRow = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 46, padding: "4px 0" };

/* Whether this shift is an overtime (extra) shift. It starts at what the
   rotation says (outside it = overtime) and the switch changes it; switching
   back to the rotation's answer clears the choice. */
function OvertimeRow({ k, entry, slot, onChange }) {
  const auto = autoOvertime(k, slot);
  const set = otSet(entry, k);
  const on = set == null ? auto : set;
  const why = set != null ? "Set by you"
    : !slot ? "No rotation saved, so mark it here"
    : auto ? "Outside your rotation"
    : "On your rotation";
  return (
    <label style={{ ...optionRow, cursor: "pointer" }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14 }}>Extra shift</span>
        <span style={{ display: "block", fontSize: 13, color: "var(--ink-faint)", marginTop: 1 }}>{why}</span>
      </span>
      <Switch checked={on}
        onChange={(e) => onChange(e.target.checked === auto ? null : e.target.checked)}
        aria-label={`${SHIFT_LABEL[k]} is an extra (overtime) shift`} />
    </label>
  );
}

/* Duty for one shift, folded to one line like the holiday setting. The
   choices are grouped by what they do to pay:
   - worked: paid as normal (regular, orderly, exchange for)
   - leave: hours kept as ordinary hours, no SP1, SP2, meal or taxi
   - given away: exchange leave, no hours and no allowances */
const DUTY_GROUPS = [
  { title: "Worked · paid as normal", options: [{ v: null, l: "Regular" }, ...DUTY_KEYS.filter((k) => DUTY_TYPES[k].pay === "full").map((k) => ({ v: k, l: DUTY_TYPES[k].short }))] },
  { title: "Leave · hours count, no allowances", options: DUTY_KEYS.filter((k) => DUTY_TYPES[k].pay === "hours").map((k) => ({ v: k, l: DUTY_TYPES[k].short })) },
  { title: "Swapped out · no hours, no allowances", options: DUTY_KEYS.filter((k) => DUTY_TYPES[k].pay === "none").map((k) => ({ v: k, l: DUTY_TYPES[k].short })) },
];
/* What the chosen duty does to this shift's pay, in one line. */
const DUTY_NOTES = {
  orderly: "Orderly duty: paid as a normal shift, and listed under Leave & duties.",
  exchangeFor: "Exchange for: you're covering someone else's shift. All hours and allowances count as normal.",
  exchangeLeave: "Exchange leave: someone else covers this shift. It earns no hours and no SP1, SP2, meal or taxi.",
};
const LEAVE_NOTE = "On leave: the hours count as ordinary hours (never holiday ×2), but no SP1, SP2, meal or taxi for this shift.";
function DutyRow({ value, onChange, shift }) {
  const [open, setOpen] = useStateM(!!value);
  const note = value ? (isLeave(value) ? LEAVE_NOTE : DUTY_NOTES[value]) : null;
  // Keep the last note on screen while it folds away, so the text doesn't
  // vanish before the collapse animation finishes.
  const lastNote = React.useRef(note);
  if (note) lastNote.current = note;
  return (
    <div>
      <div style={optionRow}>
        <span>
          <span style={{ display: "block", fontSize: 14 }}>Leave, orderly or exchange</span>
          <span style={{ display: "block", fontSize: 13, color: "var(--ink-faint)", marginTop: 1 }}>{value ? DUTY_TYPES[value].label : "None, a regular shift"}</span>
        </span>
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} style={linkBtn(14)}>{open ? "Hide" : "Change"}</button>
      </div>
      <Collapse open={open}>
        <div role="radiogroup" aria-label={`Duty for the ${shift} shift`} style={{ paddingTop: 4 }}>
          {DUTY_GROUPS.map((g) => (
            <div key={g.title}>
              <div style={{ fontSize: 13, color: "var(--ink-faint)", margin: "12px 0 7px" }}>{g.title}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {g.options.map((o) => {
                  const active = (value || null) === o.v;
                  return (
                    <button key={o.l} role="radio" aria-checked={active} onClick={() => onChange(o.v)} style={{
                      padding: "11px 16px", borderRadius: 999,
                      border: "none",
                      background: active ? "var(--accent)" : "var(--fill)",
                      color: active ? "var(--accent-ink)" : "var(--ink)",
                      fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: "inherit",
                      whiteSpace: "nowrap",
                      transition: "background 0.18s, color 0.18s, border-color 0.18s, var(--press)",
                    }}>{o.l}</button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Collapse>
      <Collapse open={!!note}>
        <div style={{ fontSize: 13, color: "var(--ink-faint)", lineHeight: 1.45, paddingTop: 8 }}>
          {note || lastNote.current}
        </div>
      </Collapse>
    </div>
  );
}

/* extra: this shift isn't on the rotation for the day, so ticking it marks
   an extra shift (shown in the extra colour). */
function DayToggle({ label, hours, color, active, extra, duty, onClick }) {
  if (extra) color = "var(--extra-fill)";
  const pay = active && duty ? DUTY_TYPES[duty].pay : "full";
  return (
    <button onClick={onClick} aria-pressed={active} className="nsc-daytoggle" style={{
      position: "relative", display: "flex", alignItems: "center", gap: 12,
      width: "100%", minHeight: 64, padding: "10px 0",
      background: "transparent", border: "none", color: "var(--ink)",
      cursor: "pointer", textAlign: "left", transition: "var(--press)",
      fontFamily: "inherit",
    }}>
      <span className={"nsc-check" + (active ? " is-on" : "")} style={{
        width: 28, height: 28, borderRadius: "50%", flexShrink: 0,
        border: `1.5px solid ${active ? color : "var(--ring)"}`,
        background: active ? color : "transparent",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        {active && <svg width="14" height="14" viewBox="0 0 12 12" fill="none"><path className="nsc-tick" d="M2 6.5L4.8 9L10 3.5" stroke={extra ? "var(--extra-fill-ink)" : "var(--bg-1)"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}
      </span>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 16, fontWeight: 500, letterSpacing: "-0.01em" }}>
          {label}
          {extra && active && <span style={{ marginLeft: 8, fontSize: 13, fontWeight: 600, color: "var(--extra)" }}>Extra</span>}
          {active && duty && (
            <span style={{ marginLeft: 8, fontSize: 13, color: "var(--ink-dim)", whiteSpace: "nowrap" }}>{DUTY_TYPES[duty].label}</span>
          )}
        </div>
        <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 2 }}>
          {pay === "none" ? "Not worked · no hours or allowances" : pay === "hours" ? `${hours} · no allowances` : hours}
        </div>
      </div>
      <Haptic />
    </button>
  );
}

function DistRow({ value, onChange }) {
  return (
    <div style={optionRow}>
      <span style={{ fontSize: 14 }}>Taxi</span>
      <SegToggle small options={[{ v: "S", l: "Short" }, { v: "L", l: "Long" }]} value={value} onChange={onChange} />
    </div>
  );
}

/* Editable actual time for a shift, as hours and minutes (easier to type
   than 6.67). Stored as decimal hours (6h 40m is 6.666667), which the math
   uses as is, or rounds back to the whole minute when overtime is counted in
   minutes. Both boxes blank = the standard hours, shown as placeholders. A
   partial shift's time counts toward total/overtime; only more than half a
   shift earns the per-shift allowance. */
const hmFromRaw = (r) => {
  if (r === "" || !(Number(r) >= 0)) return { h: "", m: "" };
  const t = Math.round(Number(r) * 60);
  return { h: String(Math.floor(t / 60)), m: t % 60 ? String(t % 60) : "" };
};
function TimeRow({ keyName, entry, onChange }) {
  const raw = entry.hours && entry.hours[keyName] != null ? String(entry.hours[keyName]) : "";
  return (
    <HoursMinutesRow
      label="Time worked" raw={raw} std={stdHours(keyName)}
      ariaHours={`Hours worked for ${SHIFT_LABEL[keyName]} shift`} ariaMinutes={`Minutes worked for ${SHIFT_LABEL[keyName]} shift`}
      onChange={(v) => onChange(keyName, v)}
    />
  );
}

/* A time as two boxes, hours and minutes, sent on as decimal hours ("" when
   both are blank). std is what blank means, shown greyed in the boxes. */
function HoursMinutesRow({ label, raw, std, ariaHours, ariaMinutes, onChange }) {
  // The boxes keep what's typed (a blank minutes box mid-edit); they only
  // reload when the stored hours change from elsewhere (shift ticked off,
  // or a time over the most allowed, capped).
  const [draft, setDraft] = useStateM(() => hmFromRaw(raw));
  const sent = React.useRef(raw);
  React.useEffect(() => {
    if (raw !== sent.current) { sent.current = raw; setDraft(hmFromRaw(raw)); }
  }, [raw]);
  const update = (patch) => {
    const d = { ...draft, ...patch };
    setDraft(d);
    const out = d.h === "" && d.m === "" ? ""
      : String(Math.round(((Number(d.h) || 0) + (Number(d.m) || 0) / 60) * 1e6) / 1e6);
    sent.current = out;
    onChange(out);
  };
  const box = { width: 50, minHeight: 44, borderRadius: 14, padding: "8px 11px", textAlign: "right" };
  const unit = { fontSize: 13, color: "var(--ink-faint)" };
  const stdMin = Math.round((std % 1) * 60);
  // Tapping a box selects what's in it, so typing replaces it (6 → 7)
  // instead of running on to 67. After the tap, or iOS drops the selection.
  const selectAll = (e) => {
    const el = e.target;
    setTimeout(() => { try { el.setSelectionRange(0, el.value.length); } catch {} }, 0);
  };
  return (
    <div style={{ ...optionRow, flexWrap: "wrap" }}>
      <span style={{ fontSize: 14 }}>{label}</span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        {/* Once minutes are typed, a blank hours box means 0 hours, so its
            placeholder says so instead of still showing the standard hours. */}
        <input
          inputMode="numeric" value={draft.h} placeholder={draft.m === "" ? String(Math.floor(std)) : "0"} maxLength={2}
          onChange={(e) => update({ h: e.target.value.replace(/\D/g, "").slice(0, 2) })} onFocus={selectAll}
          aria-label={ariaHours} className="nsc-field" style={box}
        />
        <span className="mono" style={unit}>h</span>
        <input
          inputMode="numeric" value={draft.m} placeholder={draft.h === "" ? String(stdMin).padStart(2, "0") : "00"} maxLength={2}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, 2);
            update({ m: v !== "" && Number(v) > 59 ? "59" : v });
          }} onFocus={selectAll}
          aria-label={ariaMinutes} className="nsc-field" style={box}
        />
        <span className="mono" style={unit}>m</span>
      </span>
    </div>
  );
}

/* ============ Settings ============ */
function SettingsModal({ rates, setRates, tax, setTax, ratesHistory, setRatesHistory, theme, setTheme, solidBars, setSolidBars, otUnit, setOtUnit, ratesEffective, period, onExportICS, onReset, onClearHistory, onExport, onImport, cloud, onCloud, reminders, onAbout, onSetup, onClose }) {
  const [tab, setTab] = useStateM("rates");
  // About (or the Save online sheet) opens once Settings has closed (with
  // its exit, and its Back entry gone), so its own entry lands where Back
  // expects it.
  const next = React.useRef(null);
  const dismiss = useModalDismiss(() => { onClose(); next.current?.(); });
  const closeThen = (fn) => { next.current = fn; dismiss.close(); };
  return (
    <ModalFrame dismiss={dismiss} sheet tall label="Settings">
        <ModalHead title="Settings" onClose={dismiss.close} />
        <div style={{ marginBottom: 16 }}>
          <SegToggle fit options={[
            { v: "rates", l: "Rates" },
            { v: "tax", l: "Tax" },
            { v: "history", l: "Past rates" },
            { v: "theme", l: "Theme" },
            { v: "data", l: "Backup" },
          ]} value={tab} onChange={(t) => { setTab(t); if (dismiss.ref.current) dismiss.ref.current.scrollTop = 0; }} small />
        </div>
        <div style={{ display: tab === "rates" ? "block" : "none" }}><RatesTab rates={rates} setRates={setRates} ratesEffective={ratesEffective} otUnit={otUnit} setOtUnit={setOtUnit} period={period} ratesHistory={ratesHistory} setRatesHistory={setRatesHistory} /></div>
        <div style={{ display: tab === "tax" ? "block" : "none" }}><TaxTab tax={tax} setTax={setTax} /></div>
        <div style={{ display: tab === "history" ? "block" : "none" }}><RateHistoryTab ratesHistory={ratesHistory} setRatesHistory={setRatesHistory} currentRates={rates} /></div>
        <div style={{ display: tab === "theme" ? "block" : "none" }}><ThemeTab theme={theme} setTheme={setTheme} solidBars={solidBars} setSolidBars={setSolidBars} /></div>
        <div style={{ display: tab === "data" ? "block" : "none" }}>
          {(cloud || reminders) && (
            <div className="nsc-group" style={{ marginBottom: 12 }}>
              {cloud && <CloudCard cloud={cloud} onOpen={() => closeThen(onCloud)} />}
              {reminders && <RemindersCard reminders={reminders} onCloud={() => closeThen(onCloud)} />}
            </div>
          )}
          <DataTab onExport={onExport} onImport={onImport} onExportICS={onExportICS} onReset={onReset} onClearHistory={onClearHistory} online={!!cloud?.meta.user} />
        </div>
        {/* On every tab. Not while setup itself has Settings open (Check rates). */}
        {(onSetup || onAbout) && (
          <div className="nsc-group" style={{ marginTop: 20 }}>
            {onSetup && <SettingsLink icon="undo" title="Set up again" detail="Back to the welcome questions. You see what changes first." onClick={() => closeThen(onSetup)} />}
            {onAbout && <SettingsLink icon="doc" title="How to use the app" detail="Steps, shortcuts and about" onClick={() => closeThen(onAbout)} />}
          </div>
        )}
    </ModalFrame>
  );
}

/* A row that leaves Settings for a page of its own. */
function SettingsLink({ icon, title, detail, onClick }) {
  return (
    <button onClick={onClick} style={{
      display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", padding: "13px 0",
      background: "transparent", border: "none", borderBottom: "1px solid var(--line-soft)",
      color: "var(--ink)", cursor: "pointer", fontFamily: "inherit",
    }}>
      <span className="nsc-disc"><LineIcon name={icon} /></span>
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: "block", fontSize: 16, fontWeight: 500, letterSpacing: "-0.01em" }}>{title}</span>
        <span style={{ display: "block", fontSize: 13, color: "var(--ink-faint)", marginTop: 2, lineHeight: 1.4 }}>{detail}</span>
      </span>
      <span aria-hidden style={{ display: "inline-flex", color: "var(--ink-faint)" }}><ChevronIcon size={13} /></span>
    </button>
  );
}

/* Backup and housekeeping, kept out of the everyday screens. */
function DataTab({ onExport, onImport, onExportICS, onReset, onClearHistory, online }) {
  const item = (icon, title, detail, onClick, danger) => (
    <button onClick={onClick} style={{
      display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", padding: "13px 0",
      background: "transparent", border: "none", borderBottom: "1px solid var(--line-soft)",
      color: danger ? "var(--holiday)" : "var(--ink)", cursor: "pointer", fontFamily: "inherit",
    }}>
      <span className="nsc-disc"><LineIcon name={icon} /></span>
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: "block", fontSize: 16, fontWeight: 500, letterSpacing: "-0.01em" }}>{title}</span>
        <span style={{ display: "block", fontSize: 13, color: "var(--ink-faint)", marginTop: 2, lineHeight: 1.4 }}>{detail}</span>
      </span>
    </button>
  );
  return (
    <div>
      <div className="nsc-group">
        {item("save", "Save a backup", "Download everything as a JSON file", onExport)}
        {item("restore", "Restore a backup", "Load a JSON file you saved before", onImport)}
        {item("calendarAdd", "Add shifts to my calendar", "Download this period as an .ics file", onExportICS)}
      </div>
      <div className="nsc-group">
        {item("undo", "Reset this period", "Clears this period's shifts and roster counts. Pay, rates and History are kept.", onReset, true)}
        {onClearHistory && item("trash", "Clear History", "Deletes every saved period. Your shifts and pay stay as they are.", onClearHistory, true)}
      </div>
      <div style={{ fontSize: 13, color: "var(--ink-faint)", lineHeight: 1.5, marginTop: 14 }}>
        {online
          ? "Your data is on this device and saved online. A backup file is still a good idea now and then."
          : "Your data stays on this device unless you sign in to save it online. Save a backup before changing phones or clearing your browser."}
      </div>
    </div>
  );
}

const ratesToDraft = (r) => {
  const out = {};
  for (const k of Object.keys(r)) out[k] = String(r[k]);
  return out;
};

/* Keep a tab's fields in step when its values change from outside (a backup
   restored from Backup, an Undo, Reset to defaults). A field that already
   holds the same number ("12." mid-typing) or isn't valid yet is left alone. */
function useSyncedDraft(value, toDraft, setDraft, errors) {
  React.useEffect(() => {
    const want = toDraft(value);
    setDraft((d) => {
      let next = d;
      for (const k of Object.keys(want)) {
        if (errors[k]) continue;
        const same = typeof want[k] === "boolean" ? d[k] === want[k] : Number(d[k]) === Number(want[k]);
        if (!same) next = { ...next, [k]: want[k] };
      }
      return next;
    });
  }, [value]);
}

/* Rates and tax save as you type: each valid field is applied once typing
   pauses (usePauseCommit), and a field that isn't valid keeps its last saved
   value until it's fixed. Closing Settings never throws edits away. */
function RatesTab({ rates, setRates, ratesEffective, otUnit, setOtUnit, period, ratesHistory, setRatesHistory }) {
  const [draft, setDraft] = useStateM(() => ratesToDraft(rates));
  const [errors, setErrors] = useStateM({});
  const commit = usePauseCommit();
  const set = (k, v) => {
    const raw = sanitizeDecimal(v);
    setDraft((p) => ({ ...p, [k]: raw }));
    const n = Number(raw);
    const err = raw === "" || !Number.isFinite(n) || n < 0 ? "Not saved. Must be 0 or more"
      : k === "threshold" && !(n > 0) ? "Not saved. Must be more than 0" : null;
    setErrors((e) => { const x = { ...e }; if (err) x[k] = err; else delete x[k]; return x; });
    if (!err) commit.later(k, () => setRates((r) => ({ ...r, [k]: n })));
  };
  useSyncedDraft(rates, ratesToDraft, setDraft, errors);
  const resetDefaults = () => {
    // A value typed a moment ago would otherwise land after the reset.
    commit.cancel();
    const prev = rates;
    setRates({ ...DEFAULT_RATES });
    setErrors({});
    showToast("Rates reset to defaults", { action: { label: "Undo", onClick: () => setRates(prev) } });
  };
  // A Past rates entry covering the open period takes precedence over these.
  const overridden = ratesEffective && ratesEffective !== "Current rates";
  // One tap to make the rates typed here count for the open period and after,
  // as a Past rates entry dated its first day (replacing one already there).
  const start = period && ymd(period.start);
  const hasErrors = Object.keys(errors).length > 0;
  const applyFromPeriod = () => {
    commit.flush();
    const now = { ...rates };
    for (const k of Object.keys(ratesToDraft(rates))) if (draft[k] !== "" && Number.isFinite(Number(draft[k]))) now[k] = Number(draft[k]);
    const before = (ratesHistory || []).filter((x) => String(x.effectiveFrom).slice(0, 10) === start);
    const entry = { effectiveFrom: start, rates: now };
    setRatesHistory((prev) => [...prev.filter((x) => String(x.effectiveFrom).slice(0, 10) !== start), entry]);
    showToast(`These rates now apply from ${fmtDate(period.start, { month: "short", day: "numeric" })}`, {
      action: { label: "Undo", onClick: () => setRatesHistory((prev) => [...prev.filter((x) => x !== entry), ...before]) },
    });
  };
  return (
    <div>
      {overridden && (
        <div className="nsc-note is-warn" style={{ marginBottom: 14 }}>
          <div>This period uses the rates saved in Past rates ({ratesEffective.replace("Rates effective ", "from ")}), so a change here won't move its pay.</div>
          {period && <button onClick={applyFromPeriod} disabled={hasErrors} style={{ ...linkBtn(13), marginTop: 6 }}>Use the rates below from {fmtDate(period.start, { month: "short", day: "numeric" })}</button>}
        </div>
      )}
      {/* Inputs line up along each row even when one label wraps. */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, alignItems: "end" }}>
        <RateInput label="SP1 (3PM, per shift)" unit="$" value={draft.sp1} onChange={(v) => set("sp1", v)} error={errors.sp1} />
        <RateInput label="SP2 (10PM, per shift)" unit="$" value={draft.sp2} onChange={(v) => set("sp2", v)} error={errors.sp2} />
        <RateInput label="Meal (per shift)" unit="$" value={draft.meal} onChange={(v) => set("meal", v)} error={errors.meal} />
        <RateInput label="Overtime after (monthly)" unit="h" value={draft.threshold} onChange={(v) => set("threshold", v)} error={errors.threshold} />
        <RateInput label="Taxi, short" unit="$" value={draft.taxiShort} onChange={(v) => set("taxiShort", v)} error={errors.taxiShort} />
        <RateInput label="Taxi, long" unit="$" value={draft.taxiLong} onChange={(v) => set("taxiLong", v)} error={errors.taxiLong} />
      </div>
      {setOtUnit && (
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--line-soft)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 15, fontWeight: 500 }}>Count overtime in</span>
            <SegToggle small options={[{ v: "hours", l: "Hours" }, { v: "minutes", l: "Minutes" }]} value={otUnit} onChange={setOtUnit} />
          </div>
          <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 6, lineHeight: 1.5 }}>
            {otUnit === "minutes"
              ? "Every shift is counted to the whole minute, and time shows as 6h 30m."
              : "Time is counted and shown as decimal hours, so 6h 30m is 6.5h."}
          </div>
        </div>
      )}
      <SettingsFooter onDefaults={resetDefaults} />
    </div>
  );
}

function SettingsFooter({ onDefaults }) {
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 18, alignItems: "center" }}>
      <span style={{ fontSize: 13, color: "var(--ink-faint)", marginRight: "auto" }}>Changes save automatically.</span>
      <button onClick={onDefaults} style={{ ...ghostBtn(), whiteSpace: "nowrap" }}>Reset to defaults</button>
    </div>
  );
}

const taxToDraft = (t) => {
  const out = {};
  // Round for display: the NIS cap default is 5,000,000 / 12, which would
  // otherwise show as 416666.6666666667. The stored value stays exact until
  // the field is edited.
  for (const k of Object.keys(t)) {
    out[k] = typeof t[k] === "boolean" ? t[k]
      : typeof t[k] === "number" ? String(Math.round(t[k] * 100) / 100)
      : String(t[k]);
  }
  return out;
};

const TAX_PCT_KEYS = new Set(["nis", "nht", "eduTax", "payeRate1", "payeRate2", "pension"]);

function TaxTab({ tax, setTax }) {
  const [draft, setDraft] = useStateM(() => taxToDraft(tax));
  const [errors, setErrors] = useStateM({});
  const commit = usePauseCommit();
  const set = (k, v) => {
    if (typeof v === "boolean") {
      setDraft((p) => ({ ...p, [k]: v }));
      setTax((t) => ({ ...t, [k]: v }));
      return;
    }
    const raw = sanitizeDecimal(v);
    setDraft((p) => ({ ...p, [k]: raw }));
    const n = Number(raw);
    const err = raw === "" || !Number.isFinite(n) || n < 0 ? "Not saved. Must be 0 or more"
      : TAX_PCT_KEYS.has(k) && n > 100 ? "Not saved. Must be 0–100%" : null;
    setErrors((e) => { const x = { ...e }; if (err) x[k] = err; else delete x[k]; return x; });
    if (!err) commit.later(k, () => setTax((t) => ({ ...t, [k]: n })));
  };
  useSyncedDraft(tax, taxToDraft, setDraft, errors);
  const resetDefaults = () => {
    // A value typed a moment ago would otherwise land after the reset.
    commit.cancel();
    const prev = tax;
    setTax({ ...DEFAULT_TAX });
    setErrors({});
    showToast("Tax reset to defaults", { action: { label: "Undo", onClick: () => setTax(prev) } });
  };
  const field = (k, label, unit) => <RateInput label={label} unit={unit} value={draft[k]} onChange={(v) => set(k, v)} error={errors[k]} />;
  return (
    <div>
      <label style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 0", cursor: "pointer" }}>
        <span style={{ fontSize: 15, flex: 1, lineHeight: 1.4 }}>Calculate Jamaica payroll deductions (NIS, NHT, Education Tax, PAYE)</span>
        <Switch checked={draft.enabled} onChange={(e) => set("enabled", e.target.checked)} />
      </label>
      {draft.enabled && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10, alignItems: "end" }}>
            {field("nis", "NIS", "%")}
            {field("nisCapMonthly", "NIS cap (monthly)", "$")}
            {field("nht", "NHT", "%")}
            {field("eduTax", "Education Tax", "%")}
            {field("payeThreshold", "PAYE threshold (monthly)", "$")}
            {field("payeRate1", "PAYE rate (lower)", "%")}
            {field("payeBreak2", "PAYE break point (monthly)", "$")}
            {field("payeRate2", "PAYE rate (upper)", "%")}
            {field("pension", "Pension (if any)", "%")}
          </div>
          <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 10, lineHeight: 1.5 }}>
            Defaults follow TAJ 2025/26 rates (tax-free threshold from 1 April 2026). Check against your latest pay slip. Estimates only.
          </div>
        </>
      )}
      <SettingsFooter onDefaults={resetDefaults} />
    </div>
  );
}

function RateHistoryTab({ ratesHistory, setRatesHistory, currentRates }) {
  const [date, setDate] = useStateM("");
  const list = [...(ratesHistory || [])].sort((a, b) => effDate(b.effectiveFrom) - effDate(a.effectiveFrom));
  // Keyed by date (plus a count for an old backup's same-date pair), not by
  // position in ratesHistory: a delete shifts positions, and the rows after
  // it would remount and rise in again.
  const seen = {};
  const rowKey = (e) => { const d = String(e.effectiveFrom); seen[d] = (seen[d] || 0) + 1; return `${d}#${seen[d]}`; };
  const addEntry = () => {
    if (!date) { showToast("Pick the date these rates started first"); return; }
    const entry = { effectiveFrom: date, rates: { ...currentRates } };
    // One entry per date: saving the same date again replaces it. Two entries
    // with one date would tie in ratesAt(), and the older one would win.
    const others = (ratesHistory || []).filter((x) => String(x.effectiveFrom).slice(0, 10) !== date);
    setRatesHistory([...others, entry]);
    setDate("");
  };
  // Past periods are worked out with these rates, so a delete can be undone.
  const [isLeaving, remove] = useFoldAway((e) => {
    setRatesHistory((prev) => prev.filter((x) => x !== e));
    showToast("Past rates deleted", { action: { label: "Undo", onClick: () => setRatesHistory((prev) => (prev.includes(e) ? prev : [...prev, e])) } });
  });
  return (
    <div>
      <div style={{ fontSize: 14, color: "var(--ink-dim)", marginBottom: 14, lineHeight: 1.5 }}>
        When a rate changes: save the old rates here first, dated before your earliest period. Then change them in Rates and save again with the date the new ones started. A date partway through a pay period counts from the next period.
      </div>
      {list.length === 0 ? (
        <div style={{ padding: "14px 0", borderTop: "1px solid var(--line-soft)", borderBottom: "1px solid var(--line-soft)", color: "var(--ink-dim)", fontSize: 14 }}>
          None saved. Your current rates apply to every period.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {list.map((e, i) => (
            <AnimatedRow key={rowKey(e)} index={i} leaving={isLeaving(e)}>
              <div style={{
                display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
                padding: "10px 0", borderBottom: "1px solid var(--line-soft)",
              }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 500, color: "var(--ink)" }}>From {fmtDate(effDate(e.effectiveFrom), { month: "short", day: "numeric", year: "numeric" })}</div>
                  <div className="mono" style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 2 }}>
                    SP1 {fmt(e.rates.sp1)} · SP2 {fmt(e.rates.sp2)} · Meal {fmt(e.rates.meal)}
                  </div>
                </div>
                {/* Delete by identity: `list` is sorted, so its index doesn't match ratesHistory's. */}
                <button onClick={() => remove(e)} style={{ ...bareBtn(), marginRight: -12 }} aria-label="Delete these rates" title="Delete"><XIcon /></button>
              </div>
            </AnimatedRow>
          ))}
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 16, alignItems: "center", flexWrap: "wrap" }}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date these rates started" className="nsc-field" style={{ flex: "1 1 140px", width: "auto", minWidth: 0 }} />
        <button onClick={addEntry} style={{ ...primaryBtn(), flex: "1 1 auto" }}>Save current rates</button>
      </div>
    </div>
  );
}

function ThemeTab({ theme, setTheme, solidBars, setSolidBars }) {
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
        <ThemeCard active={theme === "dark"} onClick={() => setTheme("dark")} label="Dark" looks={["dark"]} />
        <ThemeCard active={theme === "light"} onClick={() => setTheme("light")} label="Light" looks={["light"]} />
        <ThemeCard active={theme === "auto"} onClick={() => setTheme("auto")} label="Auto" looks={["light", "dark"]} />
      </div>
      <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 10 }}>
        Auto follows your phone's light or dark setting.
      </div>
      <label className="nsc-group" style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 20, paddingBlock: 12, cursor: "pointer" }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 16, fontWeight: 500, letterSpacing: "-0.01em" }}>Solid tab bar</span>
          <span style={{ display: "block", fontSize: 13, color: "var(--ink-faint)", marginTop: 2, lineHeight: 1.4 }}>Stops the page showing through it. Easier to read, and lighter work for an older phone.</span>
        </span>
        <Switch checked={solidBars} onChange={(e) => setSolidBars(e.target.checked)} />
      </label>
    </div>
  );
}

/* looks: the themes drawn in the little screen, side by side for Auto. Each
   half carries its own data-theme, so it's painted with the real colours. */
function ThemeCard({ active, onClick, label, looks }) {
  const block = (bg, style) => <span style={{ display: "block", background: bg, ...style }} />;
  return (
    <button onClick={onClick} aria-pressed={active} style={{
      padding: 8, borderRadius: "var(--r-tile)",
      background: "var(--fill)",
      border: `1.5px solid ${active ? "var(--accent)" : "transparent"}`,
      cursor: "pointer", fontFamily: "inherit", textAlign: "center",
      display: "flex", flexDirection: "column", gap: 8,
    }}>
      <span aria-hidden style={{ display: "flex", width: "100%", height: 96, borderRadius: 13, overflow: "hidden" }}>
        {looks.map((l) => (
          <span key={l} data-theme={l} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 5, padding: 8, background: "var(--bg)" }}>
            {block("var(--ink)", { width: "60%", height: 5, borderRadius: 3 })}
            {block("var(--sage)", { flex: 1, borderRadius: 9 })}
            {block("var(--bg-1)", { height: 16, borderRadius: 7 })}
            {block("var(--lav)", { height: 10, borderRadius: 5 })}
          </span>
        ))}
      </span>
      <span style={{ fontSize: 14, fontWeight: 500, color: "var(--ink)", paddingBottom: 3 }}>{label}</span>
    </button>
  );
}

/* unit: "$" shows before the value; "%" or "h" after it. */
function RateInput({ label, value, onChange, error, unit }) {
  const pre = unit === "$";
  return (
    <div>
      <div className="label" style={{ marginBottom: 6 }}>{label}</div>
      <div style={{ position: "relative" }}>
        {unit && (
          <span aria-hidden style={{
            position: "absolute", top: "50%", transform: "translateY(-50%)",
            [pre ? "left" : "right"]: 15, color: "var(--ink-faint)", fontSize: 15, pointerEvents: "none",
          }}>{unit}</span>
        )}
        <input
          inputMode="decimal" value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          aria-invalid={error ? "true" : undefined}
          className={"nsc-field" + (error ? " is-bad" : "")}
          style={unit ? { [pre ? "paddingLeft" : "paddingRight"]: pre ? 28 : 34 } : undefined}
        />
      </div>
      {error && <div style={{ fontSize: 13, color: "var(--warn)", marginTop: 5 }}>{error}</div>}
    </div>
  );
}

/* ============ Autofill ============ */
function AutofillModal({ period, mode, defaultDist, rotationAnchor, existing, onApply, onClose }) {
  const dismiss = useModalDismiss(onClose);
  const { close } = dismiss;
  const days = periodDays(period);
  const [startKey, setStartKey] = useStateM(ymd(period.start));
  // Rotation: any day the person works a 7AM, picked on the same calendar as
  // setup. Starts from the saved rotation when there is one.
  const [am7Key, setAm7Key] = useStateM(() => am7InPeriod(period, rotationAnchor) || ymd(period.start));
  const [pattern, setPattern] = useStateM("rotation");
  const [span, setSpan] = useStateM("rest");
  const [dist, setDist] = useStateM(defaultDist || "S");
  const [preserve, setPreserve] = useStateM(true);
  const isRotation = pattern === "rotation";
  // A rotation can change partway through the period (a new watch or
  // roster): the days before the change keep the rotation they had.
  // Defaults to today when today is inside the period, else its second day.
  const [midway, setMidway] = useStateM(false);
  const [fromKey, setFromKeyRaw] = useStateM(() => {
    const t = ymd(new Date());
    return days.some((d) => ymd(d) === t) && t > ymd(period.start) ? t : ymd(days[1] || days[0]);
  });
  // Keep the tapped 7AM on or after the change, on the same cycle, so the
  // preview's anchor never sits among the dimmed days.
  const snapAm7 = (key, from) => {
    if (key >= from) return key;
    const off = Math.round((fromYmd(from) - fromYmd(key)) / 86400000);
    return ymd(addDays(fromYmd(key), Math.ceil(off / 4) * 4));
  };
  const setFromKey = (k) => { setFromKeyRaw(k); setAm7Key((a) => snapAm7(a, k)); };
  const chooseMidway = (v) => {
    setMidway(v);
    if (v) setAm7Key((a) => snapAm7(a, fromKey));
    // Days after the change are usually still on the old rotation, so keeping
    // them would leave its shifts in place (and paid as extras on the new off
    // days). Replace them by default; the switch is still there.
    setPreserve(!v);
  };
  const from = isRotation && midway ? fromKey : undefined;
  const fromLabel = from ? fmtDate(fromYmd(from), { weekday: "short", month: "short", day: "numeric" }) : "";

  const preview = isRotation
    ? rotationEntries(period, am7Key, dist, from)
    : autofillPattern(period, { startKey, pattern, days: span, defaultDist: dist });
  const fillCount = Object.keys(preview).filter(
    (k) => !(preserve && hasShifts(existing?.[k]))
  ).length;
  // Without "keep", a rotation replaces the whole period (off days too), or
  // from the change day on.
  const loggedDays = days.filter((d) => (!from || ymd(d) >= from) && hasShifts(existing?.[ymd(d)])).length;
  const replacesAll = isRotation && !preserve && loggedDays > 0;

  return (
    <ModalFrame dismiss={dismiss} sheet tall label="Auto-fill shifts">
        <ModalHead title="Auto-fill shifts" onClose={close} />

        <FieldLabel>Pattern</FieldLabel>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
          <ChoiceCard active={isRotation} onClick={() => setPattern("rotation")}
            title="Standard rotation" detail="4-day cycle with an off day" />
          {DAY_SHIFTS.map((sh) => (
            <ChoiceCard key={sh.k} active={pattern === sh.k} onClick={() => setPattern(sh.k)}
              title={`${SHIFT_LABEL[sh.k]} only`} detail={sh.hours} color={sh.mark} />
          ))}
        </div>

        {isRotation ? (
          <>
            <FieldLabel>Rotation starts</FieldLabel>
            <SegToggle full options={[
              { v: false, l: "Whole period" },
              { v: true, l: "Partway through" },
            ]} value={midway} onChange={chooseMidway} />
            {midway && (
              <>
                <FieldLabel>New rotation from</FieldLabel>
                <select value={fromKey} onChange={(e) => setFromKey(e.target.value)} style={selectStyle} aria-label="New rotation from">
                  {days.slice(1).map((d) => <option key={ymd(d)} value={ymd(d)}>
                    {fmtDate(d, { weekday: "short", month: "short", day: "numeric" })}
                  </option>)}
                </select>
              </>
            )}
            <div style={{ height: 12 }} />
            <RotationPicker period={period} value={am7Key} onChange={setAm7Key}
              fromKey={from} plan={rotationAnchor} />
          </>
        ) : (
          <>
            <FieldLabel>Start</FieldLabel>
            <select value={startKey} onChange={(e) => setStartKey(e.target.value)} style={selectStyle} aria-label="Start day">
              {days.map((d) => <option key={ymd(d)} value={ymd(d)}>
                {fmtDate(d, { weekday: "short", month: "short", day: "numeric" })}
              </option>)}
            </select>

            <FieldLabel>Fill</FieldLabel>
            <SegToggle full options={[
              { v: 7, l: "7 days" },
              { v: 14, l: "14 days" },
              { v: "rest", l: "Rest of period" },
            ]} value={span} onChange={setSpan} />
          </>
        )}

        {/* Only matters when distance varies per shift; otherwise the
            period-wide Short/Long applies. */}
        {mode === "advanced" && (
          <>
            <FieldLabel>Taxi distance</FieldLabel>
            <SegToggle options={[{ v: "S", l: "Short" }, { v: "L", l: "Long" }]} value={dist} onChange={setDist} />
          </>
        )}

        <label style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 14, cursor: "pointer", padding: "8px 0" }}>
          <span style={{ fontSize: 15, flex: 1 }}>Keep days that already have shifts</span>
          <Switch checked={preserve} onChange={(e) => setPreserve(e.target.checked)} />
        </label>

        <div className="nsc-note" style={{ marginTop: 10 }}>
          Will fill <span className="mono" style={{ color: "var(--ink)", fontWeight: 600 }}>{fillCount}</span> day{fillCount === 1 ? "" : "s"} with shifts.
          {preserve && " Days you've already logged won't change."}
          {replacesAll && <span style={{ color: "var(--warn)" }}> Replaces the {loggedDays} day{loggedDays === 1 ? "" : "s"} already logged {from ? `from ${fromLabel}` : "this period"}.</span>}
          {from && " Days before it stay as they are."}
        </div>

        <div className="nsc-sheet-actions">
          <button onClick={close} style={ghostBtn()}>Cancel</button>
          <button onClick={() => {
            onApply(isRotation
              ? { pattern, am7Key, defaultDist: dist, preserve, fromKey: from }
              : { startKey, pattern, days: span, defaultDist: dist, preserve });
            showToast(fillCount > 0 ? `Filled ${fillCount} day${fillCount === 1 ? "" : "s"}` : "Nothing to fill");
            close();
          }} style={{ ...accentBtn(), flex: 1 }}>
            Apply
          </button>
        </div>
    </ModalFrame>
  );
}

function FieldLabel({ children }) {
  return <div className="label" style={{ margin: "16px 0 8px" }}>{children}</div>;
}

const selectStyle = {
  width: "100%", background: "var(--fill)", border: "1px solid transparent",
  borderRadius: "var(--r-field)", minHeight: 48, padding: "11px 15px", color: "var(--ink)", fontSize: 16, fontFamily: "inherit",
};

Object.assign(window, { DayModal, QuickAddSheet, SettingsModal, SettingsLink, AutofillModal });
