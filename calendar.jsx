/* calendar.jsx — period calendar with labelled shift chips, rotation off days / extras, warning highlights */

/* compact: the Watch screens' version — just the grid and legend; tap a day
   to edit it. The full version is Home's "Your shifts" card: it folds shut
   to one line (open / onToggle) and adds Auto-fill, Templates, Setup,
   long-press copy and the period's rotation and holidays, and on an iPhone
   its days can be dragged to the next or last period (PeriodPager).
   page: just the days as the full version draws them, for the period coming
   in beside it. */
function Calendar({ page, onLandPeriod, totalsOf, period, entries, mode, onOpenDay, onQuickAdd, totals, highlight, onAutofill, onTemplates, onSetup, clipboard, copyDay, pasteDay, cancelCopy, rotationAnchor, onClearRotation, compact, open = true, onToggle }) {
  // Counts each time the calendar opens (not when it shuts), so the days
  // cascade in again as it opens but stay in place while it folds away.
  const [opens, setOpens] = React.useState(0);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpens(opens + 1);
  }
  const days = periodDays(period);
  const leadBlanks = period.start.getDay();
  const headWeek = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  const periodHolidays = holidaysInPeriod(period);
  const stats = rotationStats(entries, period, rotationAnchor);
  // Shifts worked (leave is counted on its own beside it). The cal counts
  // only hold shifts that earn their allowance, which leaves out a short
  // one (half its hours or less) that was still worked.
  const shiftCount = Array.isArray(totals.shifts)
    ? totals.shifts.filter((s) => !s.given && !isLeave(s.duty)).length
    : totals.cal.am7 + totals.cal.pm3 + totals.cal.pm10 + (totals.cal.sd || 0);
  const todayKey = ymd(new Date());
  // Legend entries only for what this period actually shows.
  const anyHoliday = days.some((d) => { const e = entries[ymd(d)]; return e?.holiday == null ? isJamaicaHoliday(d) : e.holiday; });
  const leaveCount = totals.leaveShifts || 0;
  const leaveCodes = LEAVE_KEYS.filter((k) => totals.duties?.[k] > 0).map((k) => DUTY_TYPES[k].code);
  const orderlyCount = totals.duties?.orderly || 0;
  const exchForCount = totals.duties?.exchangeFor || 0;
  const exchLeaveCount = totals.exchangedShifts || 0;
  const anyStraightDay = days.some((d) => entries[ymd(d)]?.sd);

  const grid = (
    <>
      <div style={{ padding: compact ? "0 0 8px" : "0 12px 8px" }}>
        <div className="nsc-cal-week">
          {headWeek.map((d) => <span key={d}>{d}</span>)}
        </div>
      </div>

      <div className="nsc-cascade" style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 4, padding: compact ? "0 0 12px" : "0 12px 14px" }}>
        {Array.from({ length: leadBlanks }).map((_, i) => <div key={"b" + i} />)}
        {days.map((d, di) => {
          const key = ymd(d);
          const e = entries[key];
          const isHol = e?.holiday == null ? isJamaicaHoliday(d) : e.holiday;
          const has = hasShifts(e);
          const slot = rotationSlot(key, rotationAnchor);
          const extras = extraShiftKeys(e, slot);
          const isOff = slot === "off" && !has;
          const hours = totals.dayHours[key] || 0;
          const holidayHrs = totals.dayHolidayHours[key] || 0;
          // Hours differ from the standard ones (a short shift, a shift
          // given away, or overtime after a Straight Day): show the day's
          // real total under the chips.
          const sdOt = sdOtHours(e);
          const partial = has && (sdOt > 0 || SHIFTS.some((s) => e[s.k] && (!worksShift(e, s.k) || effHours(e, s.k) !== stdHours(s.k))));
          const isHighlighted = highlight && highlight.has(key);
          const canCopy = !compact && !!copyDay;
          const isClipboardSource = canCopy && clipboard && clipboard.srcKey === key;
          const isPasteTarget = canCopy && !!clipboard && !has;
          const isToday = key === todayKey;
          const dateStr = (isToday ? "Today, " : "") + fmtDate(d, { weekday: "long", month: "long", day: "numeric" });
          const shiftList = SHIFTS.filter((s) => e?.[s.k]).map((s) => {
            const duty = shiftDuty(e, s.k);
            return (extras.includes(s.k) ? "overtime " : "") + SHIFT_LABEL[s.k] + (duty ? ` (${DUTY_TYPES[duty].label})` : "")
              + (s.k === "sd" && sdOt > 0 ? ` with ${fmtHM(sdOt)} overtime after` : "");
          });
          const ariaLabel = has
            ? `${dateStr}: ${shiftList.join(", ")}, ${inMinutes(totals.rates) ? fmtHM(hours) : `${fmtH0(hours)} hours`}${isHol ? ", holiday" : ""}`
            : `${dateStr}: ${isOff ? "off day" : "no shifts"}${isHol ? ", holiday" : ""}`;
          return (
            <DayButton
              key={key}
              day={key}
              ariaLabel={ariaLabel}
              hasShifts={has}
              isClipboardActive={canCopy && !!clipboard}
              onTap={() => {
                if (isPasteTarget) pasteDay(key);
                // An empty day is most often an extra shift to add: a quick
                // pick of the shift, with the full editor one tap further.
                else if (!has && onQuickAdd) onQuickAdd(d);
                else onOpenDay(d);
              }}
              onLongPress={() => { if (canCopy && has && !clipboard) copyDay(key); }}
              className={"nsc-day" + (isHighlighted ? " pulse-day" : "")}
              style={{
                "--i": leadBlanks + di,
                position: "relative",
                // Every row the same height whatever its days hold, so adding
                // a shift never moves the calendar. Two shifts share the room
                // one has, with a line for the hours; only three make a row taller.
                minHeight: 76,
                borderRadius: 14,
                // Each day in its own outlined square, today's in ink. The
                // outline also marks the day being copied, the days it can
                // go on, and those the roster check points to.
                border: `1px solid ${
                  isClipboardSource ? "var(--accent)"
                  : isPasteTarget ? "var(--ink-faint)"
                  : isHighlighted ? "var(--warn)"
                  : isToday ? "var(--accent)" : "var(--cell-line)"
                }`,
                background: isClipboardSource ? "var(--fill)" : "transparent",
                color: "var(--ink)",
                padding: "2px 2px 3px",
                display: "flex",
                flexDirection: "column",
                alignItems: "stretch",
                gap: 1,
                cursor: "pointer",
                transition: "background 0.2s, border-color 0.2s, var(--press)",
                overflow: "hidden",
                fontFamily: "inherit",
                WebkitTouchCallout: "none",
                WebkitUserSelect: "none",
                userSelect: "none",
              }}
            >
              <div style={{ position: "relative", display: "flex", justifyContent: "center", alignItems: "center", minHeight: 26 }}>
                <TodayDate date={d} today={isToday} size={13.5} />
                {isHol && <span title={holidayName(d) || "Holiday"} style={{ position: "absolute", left: "min(calc(50% + 11px), calc(100% - 8px))", top: 5, width: 6, height: 6, borderRadius: "50%", background: "var(--holiday)" }} />}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                {SHIFTS.filter((s) => e?.[s.k]).map((s) => (
                  <ShiftChip key={s.k} k={s.k} extra={extras.includes(s.k)} duty={shiftDuty(e, s.k)} long={mode === "advanced" && e.dist?.[s.k] === "L"} slim={shiftList.length > 1} />
                ))}
                {isOff && <span style={{ fontSize: 11.5, lineHeight: "20px", color: "var(--ink-faint)", textAlign: "center" }}>Off</span>}
              </div>
              {(partial || holidayHrs > 0) && (
                <div className="mono" style={{ fontSize: "clamp(9px, 2.7vw, 11px)", lineHeight: "12px", color: "var(--ink-faint)", textAlign: "center", whiteSpace: "nowrap" }}>
                  {/* Compact (13h40) so a cell never wraps it on a narrow phone. */}
                  {inMinutes(totals.rates) ? fmtHMc(hours) : `${fmtH0(hours)}h`}{holidayHrs > 0 ? "*" : ""}
                </div>
              )}
            </DayButton>
          );
        })}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 14px", padding: compact ? "4px 0 0" : "4px 20px 18px", alignItems: "center" }}>
        {/* The chips name their own shift, so only what isn't written out
            needs a key. */}
        {stats.extra > 0 && <Legend code="+" extra label="Extra shift" />}
        {anyHoliday && <Legend color="var(--holiday)" label="Public holiday" />}
        {totals.holidayHours > 0 && <Legend code="*" label="Holiday hours, paid ×2" />}
        {anyStraightDay && <Legend code="SD" label="Straight Day" />}
        {leaveCodes.length > 0 && <Legend code={leaveCodes.join(" ")} label="Leave" />}
        {orderlyCount > 0 && <Legend code="ORD" label="Orderly" />}
        {exchForCount > 0 && <Legend code="EXF" label="Exchange for" />}
        {exchLeaveCount > 0 && <Legend code="EXL" label="Exchange leave" />}
        {/* The counts are in the card's header (and Home's pay card). */}
        {!compact && shiftCount > 0 && <div style={{ fontSize: 13, color: "var(--ink-faint)" }}>Hold a day to copy it</div>}
      </div>
    </>
  );

  if (compact || page) return grid;
  const near = (dir) => {
    const p = shiftPeriod(period, dir);
    return <Calendar page period={p} entries={entries} mode={mode} totals={totalsOf(p)} rotationAnchor={rotationAnchor} />;
  };

  const tool = { ...ghostBtn(), padding: "12px 6px", fontSize: "clamp(12.5px, 3.5vw, 14px)", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, whiteSpace: "nowrap", minWidth: 0 };
  const extra = stats.extra;
  return (
    // Scrolled to from "Show me the calendar": lands below the sticky header.
    <Card id="calendar-section" style={{ padding: 0, overflow: "hidden", scrollMarginTop: "calc(var(--safe-top) + 80px)" }}>
      <button onClick={onToggle} aria-expanded={open} className="nsc-fold-btn" style={{
        display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "20px 20px 14px",
        background: "transparent", border: "none", color: "var(--ink)", cursor: "pointer",
        textAlign: "left", fontFamily: "inherit",
      }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="label" style={{ display: "block" }}>Your shifts</span>
          <span className="nsc-month">
            {monthName(period.start.getMonth())} – {monthName(period.end.getMonth())}
            <span>{period.start.getFullYear() === period.end.getFullYear() ? period.end.getFullYear() : `${period.start.getFullYear()}–${String(period.end.getFullYear()).slice(2)}`}</span>
          </span>
          {/* What the grid holds, so a folded calendar still says it. */}
          <span style={{ display: "block", fontSize: 13, color: "var(--ink-faint)", marginTop: 3 }}>
            {shiftCount > 0 ? <>
              <span className="mono">{shiftCount}</span> shift{shiftCount === 1 ? "" : "s"} · <span className="mono">{fmtDur(totals.totalHours, totals.rates)}</span>
              {extra > 0 && <> · <span className="mono" style={{ color: "var(--extra)" }}>{extra} extra</span></>}
              {leaveCount > 0 && <> · <span className="mono">{leaveCount}</span> leave</>}
            </> : open ? "Tap a day to add a shift" : "No shifts logged yet"}
          </span>
        </span>
        <span className="nsc-go"><FoldChevron open={open} size={13} /></span>
      </button>

      <Collapse open={open}>
      <div className="nsc-tools" style={{ padding: "0 16px 12px", display: "grid", gridTemplateColumns: onSetup ? "repeat(3, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: 6 }}>
        <button onClick={onAutofill} style={tool}>
          <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>
          </svg>
          Auto-fill
        </button>
        <button onClick={onTemplates} style={tool}>
          <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9h6M9 13h6M9 17h4"/>
          </svg>
          Templates
        </button>
        {onSetup && (
          <button onClick={onSetup} style={tool}>
            <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>
            </svg>
            Setup
          </button>
        )}
      </div>

      {clipboard && (
        <div style={{
          margin: "0 16px 10px", padding: "8px 8px 8px 16px",
          background: "var(--mint)",
          borderRadius: 22,
          display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap",
        }}>
          <span style={{ fontSize: 13, color: "var(--ink)", flex: 1 }}>
            Copied. Tap empty days to paste
            <span style={{ color: "var(--ink-faint)" }}> ({SHIFTS.filter((s) => clipboard.entry[s.k]).map((s) => s.label).join(" + ")})</span>
          </span>
          <button onClick={cancelCopy} style={{ ...primaryBtn(), padding: "8px 16px", fontSize: 13 }}>Done</button>
        </div>
      )}

      {/* Keyed by the openings, so the days cascade in again each time the
          calendar opens instead of appearing all at once. */}
      <PeriodPager key={opens} pad={0} onLand={onLandPeriod} near={near}>{grid}</PeriodPager>

      {hasRotationIn(rotationAnchor, period) && (
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, margin: "0 20px", padding: "14px 0", borderTop: "1px solid var(--line-soft)", fontSize: 13, lineHeight: 1.5, color: "var(--ink-dim)" }}>
          <span style={{ flex: 1 }}>Rotation 7AM<To />3PM<To />10PM<To />Off.{rotationChangesIn(rotationAnchor, period).map((r) => (
            <React.Fragment key={r.from}> {r.anchor ? "Changes" : "Stops"} on {fmtDate(fromYmd(r.from), { weekday: "short", month: "short", day: "numeric" })}.</React.Fragment>
          ))} Shifts outside it count as <span style={{ color: "var(--extra)", fontWeight: 600 }}>extra</span>.</span>
          <button onClick={onClearRotation} style={{ ...linkBtn(), whiteSpace: "nowrap" }}>Stop</button>
        </div>
      )}

      {periodHolidays.length > 0 && (
        <div style={{ margin: "0 20px", padding: "14px 0 18px", borderTop: "1px solid var(--line-soft)", display: "grid", gap: 4, fontSize: 13 }}>
          {periodHolidays.map((h) => (
            <div key={h.date.toISOString()} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <span style={{ color: "var(--ink-dim)" }}>{h.name}</span>
              <span className="mono" style={{ color: "var(--holiday)" }}>{monthName(h.date.getMonth())} {h.date.getDate()}</span>
            </div>
          ))}
        </div>
      )}
      </Collapse>
    </Card>
  );
}

/* One shift (k, as in SHIFTS) on a calendar day: its name on a pastel of its
   colour, so colour is never the only cue. Extra (overtime) shifts are the one solid chip, in
   amber with a "+". Leave is its code (VL, DL, SL, TO) on plain gray, since
   it earns no allowance; exchange leave (EXL) is struck out, since it isn't
   worked at all. Orderly (ORD) and exchange for (EXF) are worked shifts:
   their code in the shift's colour. slim: one of two on the same day. */
function ShiftChip({ k, extra, long, duty, slim }) {
  const { label, color, bg } = SHIFTS.find((s) => s.k === k);
  const pay = duty ? DUTY_TYPES[duty].pay : "full";
  const off = pay !== "full";
  const text = duty ? DUTY_TYPES[duty].code : (extra ? "+" : "") + label;
  // "+10PM" is a character wider than any other chip, so it gets a touch
  // smaller and tighter, or it clips to "+10P" on phones under ~360px.
  const wide = text.length > 4;
  return (
    <span className="mono nsc-chip-in" style={{
      position: "relative", display: "block", textAlign: "center",
      // Shrinks a little on 320px phones so "10PM" fits a seventh of the width.
      fontSize: wide ? "clamp(8px, 2.6vw, 11px)" : "clamp(9px, 2.95vw, 11.5px)",
      fontWeight: 600, lineHeight: slim ? "14px" : "20px", letterSpacing: wide ? "-0.05em" : "-0.02em",
      borderRadius: 999,
      background: off ? "var(--fill)" : extra ? "var(--extra-fill)" : bg,
      color: pay === "hours" ? "var(--ink-dim)" : pay === "none" ? "var(--ink-faint)" : extra ? "var(--extra-fill-ink)" : color,
      textDecoration: pay === "none" ? "line-through" : "none",
      overflow: "hidden", whiteSpace: "nowrap",
    }}>
      {long && !off && <span aria-hidden style={{ position: "absolute", inset: 0, opacity: 0.2, background: "repeating-linear-gradient(45deg, transparent 0 3px, currentColor 3px 4px)" }} />}
      <span style={{ position: "relative" }}>{text}</span>
    </span>
  );
}

/* The day number; today's gets a solid disc so "where am I in the period"
   is answered at a glance. */
function TodayDate({ date, today, size = 11 }) {
  return (
    <span className="mono" style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center",
      minWidth: "1.85em", height: "1.85em", borderRadius: 999,
      fontSize: size, fontWeight: today ? 600 : 400,
      ...(today ? { background: "var(--accent)", color: "var(--accent-ink)" } : { color: "var(--ink)" }),
    }}>{date.getDate()}</span>
  );
}

function DayButton({ day, ariaLabel, onTap, onLongPress, hasShifts, isClipboardActive, children, style, className }) {
  const timerRef = React.useRef(null);
  const movedRef = React.useRef(false);
  const longPressedRef = React.useRef(false);
  const startPosRef = React.useRef(null);
  // Held to be copied, the day sinks under the finger, and comes up off the
  // calendar on --lift's spring as it's copied. Letting go sets it back.
  const elRef = React.useRef(null);
  const sizeRef = React.useRef(null);
  const size = (to, spring) => {
    const el = elRef.current;
    if (!el?.animate || prefersReducedMotion()) return;
    const from = parseFloat(getComputedStyle(el).scale) || 1;
    sizeRef.current?.cancel();
    const path = spring ? springPath({ from: from * 1000, to: to * 1000, spring: SPRING.lift }).map((v) => v / 1000) : [from, to];
    el.style.zIndex = to === 1 ? "" : "2";
    sizeRef.current = el.animate(path.map((scale) => ({ scale: String(scale) })), {
      duration: spring ? ((path.length - 1) * 1000) / 60 : 380, delay: spring ? 0 : 70,
      easing: spring ? "linear" : "cubic-bezier(0.3, 0.5, 0.4, 1)", fill: to === 1 ? "none" : "forwards",
    });
  };
  const rest = () => { if (sizeRef.current) { size(1, true); sizeRef.current = null; } };

  const clearTimer = () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
  };
  const start = (e) => {
    if (e.button !== 0) return; // right-click / pen barrel: not a press
    movedRef.current = false;
    longPressedRef.current = false;
    startPosRef.current = { x: e.clientX, y: e.clientY };
    if (hasShifts && !isClipboardActive) {
      size(0.92);
      timerRef.current = setTimeout(() => {
        if (!movedRef.current) {
          longPressedRef.current = true;
          tick(20);
          size(1.1, true);
          onLongPress?.();
        }
      }, 450);
    }
  };
  // A mouse hovering after the press isn't a drag; only track while pressed,
  // or a later keyboard Enter on this day would be swallowed as a scroll.
  const end = () => { startPosRef.current = null; rest(); };
  const move = (e) => {
    if (!startPosRef.current) return;
    const dx = Math.abs(e.clientX - startPosRef.current.x);
    const dy = Math.abs(e.clientY - startPosRef.current.y);
    if (dx > 8 || dy > 8) {
      movedRef.current = true;
      clearTimer();
      if (!longPressedRef.current) rest();
    }
  };
  // Tap is handled on `click` so the cell is operable by mouse, touch, keyboard
  // (Enter/Space on the native button) and assistive tech alike. Pointer
  // handlers only detect a long-press (copy) and drag/scroll, then swallow the
  // trailing pointer-driven click so those gestures don't also open the editor.
  const onClick = () => {
    clearTimer();
    if (longPressedRef.current) { longPressedRef.current = false; return; }
    if (movedRef.current) { movedRef.current = false; return; }
    onTap?.();
  };

  return (
    <button
      ref={elRef}
      data-day={day}
      type="button"
      aria-label={ariaLabel}
      className={className}
      style={style}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={() => { clearTimer(); end(); }}
      onPointerLeave={() => { clearTimer(); end(); }}
      // A held finger also opens the phone's context menu / text callout,
      // which covers the calendar just as the day is copied.
      onContextMenu={(e) => { if (timerRef.current || longPressedRef.current) e.preventDefault(); }}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/* One entry in the key: a dot, or the mark as it appears on the calendar. */
function Legend({ color, label, code, extra }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--ink-faint)" }}>
      {code
        ? <span className="mono" style={{ fontSize: 11.5, fontWeight: 600, color: extra ? "var(--extra)" : "var(--ink-dim)" }}>{code}</span>
        : <span style={{ width: 7, height: 7, borderRadius: "50%", background: color }} />}
      <span>{label}</span>
    </div>
  );
}

Object.assign(window, { Calendar, ShiftChip, TodayDate });
