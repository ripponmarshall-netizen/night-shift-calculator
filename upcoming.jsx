/* upcoming.jsx — the top of Home: the shifts coming up, at a glance. A row
   of the next seven days, then the next few shifts as cards beside their
   start times. It always starts from today, whichever pay period the pay
   card and the calendar below are on. What it lists comes from the calendar
   and, for days not logged yet, the saved rotation (upcomingRows in
   helpers.jsx); it never changes the pay. */
const { useState: useStateU, useEffect: useEffectU } = React;

const STRIP_DAYS = 7;
// The space between its days (styles.css, .nsc-up-week).
const STRIP_GAP = 5;
const SHIFT_ICON = { am7: "sun", pm3: "dusk", pm10: "moon", sd: "day" };

/* The time now, kept to the minute while the app is on screen, so "in 5h
   20m" counts down and a shift turns to "On now" by itself. */
function useNow() {
  const [now, setNow] = useStateU(() => new Date());
  useEffectU(() => {
    let timer = 0;
    const run = () => {
      clearTimeout(timer);
      if (document.visibilityState === "hidden") return;
      const t = new Date();
      setNow(t);
      timer = setTimeout(run, 60050 - (t.getSeconds() * 1000 + t.getMilliseconds()));
    };
    run();
    document.addEventListener("visibilitychange", run);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", run); };
  }, []);
  return now;
}

/* onDay(day): a day or its card was tapped (Home decides what opens).
   onCalendar(day): the month button. onRotation: fill a rotation, offered when
   nothing is coming up. */
function UpcomingShifts({ entries, plan, onDay, onCalendar, onRotation }) {
  const now = useNow();
  const today = ymd(now);
  const [picked, setPicked] = useStateU(null);
  const start = fromYmd(today);
  const week = Array.from({ length: STRIP_DAYS }, (_, i) => dayAhead(entries, plan, ymd(addDays(start, i)), now));
  // A day picked before midnight may have dropped off the row since.
  const from = picked && week.some((d) => d.key === picked) ? picked : today;
  const day = week.find((d) => d.key === from);
  const next = nextShift(entries, plan, now);
  let rows = upcomingRows(entries, plan, from, now);
  // The day you picked always has a line, even with nothing on it.
  if (from !== today && !rows.some((r) => r.day.key === from)) rows = [{ day, shift: null }, ...rows].slice(0, 4);
  // One line leads, with its status and how long there is to go: the shift
  // that's on, else the next one.
  const lead = rows.find((r) => r.shift && r.shift.state === "on") || rows.find((r) => isSameShift(r.shift, next));
  const at = week.indexOf(day);
  const inkRef = React.useRef(null);
  useSlide(inkRef, at, (el) => ({ x: at * (el.offsetWidth + STRIP_GAP), y: 0 }), 14);
  const rowKey = (r) => r.day.key + (r.shift ? r.shift.k : "off");
  const listRef = React.useRef(null);
  useReorder(listRef, rows.map(rowKey).join());

  return (
    <section aria-label="Upcoming shifts" className="nsc-up">
      <div className="nsc-up-head">
        <h2 className="nsc-up-title">Upcoming</h2>
        <button type="button" className="nsc-up-month" onClick={() => onCalendar(day)} aria-label={`${fmtDate(day.date, { month: "long", year: "numeric" })}. Show the calendar`}>
          <LineIcon name="calendar" size={18} />{fmtDate(day.date, { month: "short", year: "numeric" })}
        </button>
        <button type="button" className="nsc-up-add" onClick={() => onDay(day)} aria-label={`${day.logged ? "Edit" : "Add a shift on"} ${fmtDate(day.date, { weekday: "long", month: "long", day: "numeric" })}`}>
          <LineIcon name="calendarAdd" size={22} />
        </button>
      </div>

      <div className="nsc-up-week" role="group" aria-label="Next seven days">
        {/* The days' tiles, the ink that slides between them, then the days
            themselves: the ink passes under their words. */}
        <span aria-hidden className="nsc-up-tiles">{week.map((d) => <i key={d.key} />)}</span>
        <span ref={inkRef} aria-hidden className="nsc-up-ink" style={{ transform: `translateX(calc(${at} * (100% + ${STRIP_GAP}px)))` }} />
        {week.map((d) => <DayPill key={d.key} day={d} today={d.key === today} on={d.key === from} onPick={() => setPicked(d.key)} />)}
      </div>

      {rows.length ? (
        // A shift keeps its line as the day picked changes: it slides to its
        // new place, and only what wasn't there comes in.
        <ul ref={listRef} className="nsc-up-list">
          {rows.map((r) => (
            <UpcomingRow key={rowKey(r)} id={rowKey(r)} row={r} now={now} today={today}
              lead={r === lead} onOpen={() => onDay(r.day)} />
          ))}
        </ul>
      ) : (
        <button type="button" className="nsc-up-open" style={{ width: "100%" }} onClick={onRotation}>
          <LineIcon name="plus" /><span>Nothing coming up. Fill your rotation to see what's next</span>
        </button>
      )}
    </section>
  );
}

const isSameShift = (a, b) => !!a && !!b && a.key === b.key && a.k === b.k;

/* What a day holds, as a word or two under its date. Extra shifts are amber
   with a "+", as on the calendar; leave and swaps go by their code. */
function dayMark(day) {
  if (day.off) return { text: "Off" };
  if (!day.shifts.length) return { text: "–" };
  if (day.shifts.length > 1) return { text: `${day.shifts.length} shifts`, small: true };
  const s = day.shifts[0];
  const look = SHIFTS.find((x) => x.k === s.k);
  if (s.duty) return { text: DUTY_TYPES[s.duty].code, look: s.state === "away" ? null : look };
  return s.extra ? { text: "+" + look.label, extra: true } : { text: look.label, look };
}

function DayPill({ day, today, on, onPick }) {
  const m = dayMark(day);
  const color = m.extra ? (on ? "var(--extra-on)" : "var(--extra)")
    : m.look ? (on ? m.look.on : m.look.color)
    : on ? "var(--accent-faint)" : "var(--ink-faint)";
  const what = day.off ? "off day" : day.shifts.map((s) => SHIFT_LABEL[s.k] + (s.duty ? ` (${DUTY_TYPES[s.duty].label})` : "") + (s.extra ? ", extra" : "")).join(" and ") || "nothing logged";
  return (
    <button type="button" onClick={onPick} aria-pressed={on} className={"nsc-up-day" + (on ? " is-on" : "") + (today ? " is-today" : "")}
      aria-label={`${today ? "Today, " : ""}${fmtDate(day.date, { weekday: "long", month: "long", day: "numeric" })}: ${what}${day.holiday ? ", public holiday" : ""}`}>
      <span className="nsc-up-dow">{DAY_SHORT[day.date.getDay()]}</span>
      <span className="nsc-up-num mono">{day.date.getDate()}{day.holiday && <i aria-hidden />}</span>
      <span className={"nsc-up-mark" + (m.small ? " is-small" : "")} style={{ color }}>{m.text}</span>
    </button>
  );
}

/* When a line is, in a word where there is one: Tonight, Tomorrow, Sat 26. */
function whenLabel(row, today) {
  const { day, shift } = row;
  const ahead = Math.round((day.date - fromYmd(today)) / 86400000);
  if (ahead < 0) return "Last night";
  if (ahead === 0) return shift && shift.k === "pm10" ? "Tonight" : "Today";
  if (ahead === 1) return "Tomorrow";
  return `${fmtDate(day.date, { weekday: "long" })} ${day.date.getDate()}`;
}

function UpcomingRow({ id, row, now, today, lead, onOpen }) {
  const { day, shift: s } = row;
  const when = whenLabel(row, today);
  if (!s) {
    const add = day.off ? `${when} off` : `Nothing on ${when.replace(/^T/, "t")}`;
    return (
      <li data-row={id} className="nsc-up-row is-open">
        <span className="nsc-up-time" aria-hidden><b>{DAY_SHORT[day.date.getDay()]}</b></span>
        <button type="button" className="nsc-up-open" onClick={onOpen}>
          <LineIcon name="plus" size={18} /><span>{add}<em> · add a shift</em></span>
          {day.holiday && <span className="nsc-up-tag is-holiday">Holiday</span>}
        </button>
      </li>
    );
  }
  const look = SHIFTS.find((x) => x.k === s.k);
  const [, clock, half] = /^(.*)([AP]M)$/.exec(clockLabel(SHIFT_START[s.k]));
  const end = clockLabel(s.end.getHours() * 60 + s.end.getMinutes());
  const away = s.state === "away";
  const on = s.state === "on";
  const tags = [
    s.extra && <span key="x" className="nsc-up-tag is-extra">Extra</span>,
    s.duty && <span key="d" className="nsc-up-tag">{DUTY_TYPES[s.duty].label}</span>,
    // From the rotation, not on the calendar (so not in the pay) yet.
    s.planned && <span key="p" className="nsc-up-tag is-dot">Planned</span>,
    day.holiday && <span key="h" className="nsc-up-tag is-holiday">Holiday</span>,
  ].filter(Boolean);
  return (
    <li data-row={id} className={"nsc-up-row" + (lead ? " is-lead" : "") + (away ? " is-away" : "")}>
      <span className="nsc-up-time mono" aria-hidden><b>{clock.includes(":") ? clock : clock + ":00"}</b>{half}</span>
      <button type="button" className="nsc-up-card" onClick={onOpen}
        aria-label={`${when}, ${SHIFT_LABEL[s.k]} shift, ends ${end}${s.extra ? ", extra" : ""}${s.duty ? `, ${DUTY_TYPES[s.duty].label}` : ""}${day.holiday ? ", public holiday" : ""}${on ? ", on now" : lead ? `, ${untilLabel(s.start, now)}` : ""}${s.planned ? ", from your rotation, not logged yet" : ""}`}>
        <span className="nsc-disc" style={{ background: away ? "var(--fill)" : look.bg, color: away ? "var(--ink-faint)" : look.color }}><LineIcon name={SHIFT_ICON[s.k]} /></span>
        <span className="nsc-up-what">
          <span className="nsc-up-when">{when}</span>
          <span className="nsc-up-sub">{s.k === "sd" ? "Straight Day" : look.label} to {end} · {fmtHM(s.hours)}</span>
        </span>
        {!lead && tags.length > 0 && <span className="nsc-up-tags">{tags}</span>}
        {lead && (
          <span className="nsc-up-foot">
            <span className="nsc-up-tags">
              <span className="nsc-up-tag is-ink">{on ? "On now" : "Next"}</span>{tags}
            </span>
            <span className="nsc-up-left mono"><LineIcon name="clock" size={16} />{on ? `ends ${untilLabel(s.end, now)}` : untilLabel(s.start, now)}</span>
          </span>
        )}
      </button>
    </li>
  );
}

Object.assign(window, { UpcomingShifts });
