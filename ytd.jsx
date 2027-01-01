/* ytd.jsx — Year-to-date dashboard */
const { useState: useStateY } = React;

/* One year's saved periods: this year's, or the latest year's that has any
   (yearShown in helpers.jsx), with arrows to the others. */
function YTDDashboard({ snapshots }) {
  const [picked, setPicked] = useStateY(null);
  const years = snapYears(snapshots);
  const year = yearShown(snapshots, picked);
  const isNow = year === new Date().getFullYear();
  const at = years.indexOf(year);
  const thisYear = snapshots.filter((s) => snapYear(s) === year);

  const stats = (() => {
    // Legacy/imported snapshots may omit newer totals fields; coerce so a single
    // missing value can't turn an entire reduce (and the whole dashboard) into NaN.
    const f = (s, k) => Number(s.totals?.[k]) || 0;
    const total = thisYear.reduce((a, s) => a + f(s, "grand"), 0);
    const hours = thisYear.reduce((a, s) => a + f(s, "totalHours"), 0);
    const holHours = thisYear.reduce((a, s) => a + f(s, "holidayHours"), 0);
    const otHours = thisYear.reduce((a, s) => a + f(s, "otHours"), 0);
    // Extra (overtime) shifts worked this year, and their time.
    const extraN = thisYear.reduce((a, s) => a + f(s, "extraShifts"), 0);
    const extraHours = thisYear.reduce((a, s) => a + f(s, "extraHours"), 0);
    const sumAllow = thisYear.reduce((a, s) => a + f(s, "allowanceSubtotal"), 0);
    const sumBase = thisYear.reduce((a, s) => a + f(s, "baseSubtotal"), 0);
    const sumExtra = thisYear.reduce((a, s) => a + f(s, "extraSubtotal"), 0);
    const biggest = [...thisYear].sort((a, b) => f(b, "grand") - f(a, "grand"))[0];
    // monthly bucket by snapshot's pay period start month
    const monthly = Array(12).fill(0);
    for (const s of thisYear) {
      const m = s.periodKey ? fromYmd(s.periodKey).getMonth() : new Date(s.at).getMonth();
      monthly[m] += f(s, "grand");
    }
    return { total, hours, holHours, otHours, extraN, extraHours, sumAllow, sumBase, sumExtra, biggest, monthly };
  })();

  if (thisYear.length === 0) return null;

  // Hours read as hours and minutes once the latest saved period was
  // counted in minutes.
  const latest = [...thisYear].sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const hrs = inMinutes(latest?.totals?.rates) ? fmtHM : hrs1;
  // Totals count up from zero when History opens.
  const count = (v, format) => <AnimatedNumber value={v} format={format} from={0} durationMs={900} />;

  const periods = `${thisYear.length} pay period${thisYear.length === 1 ? "" : "s"}`;
  const yearBtn = (off) => ({ ...iconBtn(), opacity: off ? 0.4 : 1, cursor: off ? "default" : "pointer" });

  return (
    <Card tone="lav">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <h3 className="label nsc-dot" style={{ margin: 0 }}>{isNow ? `${year} so far` : `${year} total`}</h3>
          {years.length > 1 && <div className="label" style={{ marginTop: 3 }}>{periods}</div>}
        </div>
        {years.length > 1 ? (
          <div style={{ display: "flex", gap: 6 }}>
            <button onClick={() => setPicked(years[at + 1])} disabled={at >= years.length - 1} style={yearBtn(at >= years.length - 1)} aria-label="Earlier year"><ChevronIcon dir="left" /></button>
            <button onClick={() => setPicked(years[at - 1])} disabled={at <= 0} style={yearBtn(at <= 0)} aria-label="Later year"><ChevronIcon /></button>
          </div>
        ) : <span className="label">{periods}</span>}
      </div>

      {/* The year's pay on its own line, then its hours two by two. */}
      <div className="nsc-total is-wide" style={{ marginTop: 26 }}><AnimatedNumber value={stats.total} format={fmt} from={0} durationMs={900} cents /></div>
      <div className="mono" style={{ fontSize: 14, color: "var(--ink-dim)", marginTop: 10 }}>
        {thisYear.length > 1 ? `${fmt(stats.total / thisYear.length)} a period on average` : "Before tax, from your saved period"}
      </div>
      <div className="nsc-tiles" style={{ "--cols": 2, margin: "22px 0 26px" }}>
        {/* Total, not "worked": it includes leave hours. */}
        <YearFig label="Total hours" value={count(stats.hours, hrs)} sub="leave included" />
        <YearFig label="Overtime hours" value={count(stats.otHours, hrs)} sub="paid ×1.5" />
        <YearFig label="Holiday hours" value={count(stats.holHours, hrs)} sub="paid ×2" />
        {/* A counter of extra (overtime) shifts, as the shift breakdown
            keeps per period. Saved before extra shifts were kept: 0. */}
        <YearFig label="Extra shifts" value={count(stats.extraN, (v) => String(Math.round(v)))}
          sub={stats.extraN > 0 ? `${fmtHM(stats.extraHours)} worked` : "none saved yet"} />
      </div>

      <div className="label" style={{ marginBottom: 8 }}>By month</div>
      <MonthlyBars key={year} monthly={stats.monthly} isNow={isNow} />

      <div className="label" style={{ margin: "24px 0 10px" }}>Where it came from</div>
      <Composition allow={stats.sumAllow} base={stats.sumBase} extra={stats.sumExtra} total={stats.total} />

      {/* With one period, "biggest" just repeats Earned YTD. */}
      {thisYear.length > 1 && stats.biggest && (
        <div className="nsc-tile" style={{ marginTop: 20, padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div className="label">Biggest period</div>
            <div style={{ fontSize: 15, marginTop: 2 }}>{stats.biggest.period}</div>
          </div>
          <div className="mono" style={{ fontSize: 17, fontWeight: 500 }}>{fmt(Number(stats.biggest.totals?.grand) || 0)}</div>
        </div>
      )}
    </Card>
  );
}

/* Year totals to one decimal ("25.7h"). */
const hrs1 = (n) => numFmt(Math.round((Number(n) || 0) * 10) / 10, 0, 1) + "h";

function YearFig({ label, value, sub }) {
  return (
    <div className="nsc-tile" style={{ padding: "13px 14px" }}>
      <div className="label">{label}</div>
      <div className="mono" style={{ fontSize: "clamp(19px, 6vw, 24px)", fontWeight: 400, letterSpacing: "-0.035em", marginTop: 6, whiteSpace: "nowrap" }}>{value}</div>
      <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 2 }}>{sub}</div>
    </div>
  );
}

/* One column per month on a shared baseline. The latest month with a saved
   period is solid ink and the rest a step back, only the peak carries a
   printed value, and hover, tap or arrow keys read out any month. */
function MonthlyBars({ monthly, isNow }) {
  const max = Math.max(0, ...monthly);
  const peak = max > 0 ? monthly.indexOf(max) : -1;
  const latest = monthly.reduce((a, v, i) => (v > 0 ? i : a), -1);
  const thisMonth = isNow ? new Date().getMonth() : -1;
  const [cur, setCur, cursorProps] = useChartCursor(12, (i) => monthly[i] > 0);
  return (
    <div {...cursorProps} className="nsc-col" role="group"
      aria-label="Totals by month. Use the arrow keys to read each month."
      style={{ position: "relative", paddingTop: 18, touchAction: "pan-y" }}>
      <div style={{
        display: "grid", gridTemplateColumns: "repeat(12, minmax(0, 1fr))", gap: 2,
        height: 104, alignItems: "end", borderBottom: "1px solid var(--line)",
      }}>
        {monthly.map((v, i) => {
          const h = max > 0 ? (v / max) * 100 : 0;
          const on = cur === i;
          return (
            // The whole column is the hit target, not just the painted bar.
            <div key={i} onPointerEnter={() => setCur(i)} onPointerDown={() => setCur(i)}
              style={{ position: "relative", height: "100%", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
              {/* The value fades in once its bar has sprung up and settled
                  (the spring's overshoot would run through it), and steps
                  aside while the readout is up. */}
              {i === peak && (
                <span className="mono" aria-hidden={cur != null || undefined} style={{
                  position: "absolute", bottom: `calc(${h}% + 3px)`, left: "50%", transform: "translateX(-50%)",
                  zIndex: 1, fontSize: 11.5, color: "var(--ink-dim)", whiteSpace: "nowrap",
                  opacity: cur == null ? 1 : 0, transition: "opacity 0.15s ease",
                  animation: `nscFadeIn 0.3s ease-out ${120 + i * 35 + 650}ms backwards`,
                }}>{fmtShort(v)}</span>
              )}
              {v > 0 && (
                <div className="nsc-grow-y" style={{
                  width: "78%", maxWidth: 24, height: `${h}%`, minHeight: 2,
                  borderRadius: "7px 7px 0 0",
                  background: i === latest ? "var(--accent)" : "color-mix(in oklab, var(--accent) 38%, var(--bg-1))",
                  opacity: cur == null || on ? 1 : 0.55,
                  animationDelay: `${120 + i * 35}ms`,
                  transition: "height 0.7s var(--ease-snappy), opacity 0.15s ease",
                }} />
              )}
            </div>
          );
        })}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(12, minmax(0, 1fr))", gap: 2, marginTop: 5 }}>
        {monthly.map((_, i) => (
          <div key={i} className="mono" style={{
            textAlign: "center", fontSize: 11.5,
            color: i === thisMonth ? "var(--ink)" : "var(--ink-faint)", fontWeight: i === thisMonth ? 600 : 400,
          }}>{monthName(i)[0]}</div>
        ))}
      </div>
      {cur != null && monthly[cur] > 0 && (
        <ChartTip xPct={((cur + 0.5) / 12) * 100} value={fmt(monthly[cur])}
          label={`${monthNameLong(cur)}${cur === peak ? " · best month" : ""}`} />
      )}
    </div>
  );
}

/* The year's pay split into its parts (the same bar Home and Details show
   under their totals). Pointing at a part or its key spotlights it. */
function Composition({ allow, base, extra, total }) {
  const [focus, setFocus] = useStateY(null);
  if (total <= 0) total = 1;
  const sums = { allowanceSubtotal: allow, baseSubtotal: base, extraSubtotal: extra };
  const dim = (k) => (focus && focus !== k ? 0.3 : 1);
  return (
    <div onPointerLeave={() => setFocus(null)}>
      <SplitBar totals={sums} focus={focus} onFocusPart={setFocus} delay={0.45} />
      <div style={{ display: "flex", marginTop: 12, gap: "8px 16px", flexWrap: "wrap" }}>
        {PAY_PARTS.map((p) => (
          <CompKey key={p.key} color={p.color} label={p.label} value={sums[p.field]} pct={(sums[p.field] / total) * 100}
            opacity={dim(p.key)} onEnter={() => setFocus(p.key)} />
        ))}
      </div>
    </div>
  );
}

function CompKey({ color, label, value, pct, opacity, onEnter }) {
  return (
    <div onPointerEnter={onEnter} style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, opacity, transition: "opacity 0.15s ease" }}>
      <span style={{ width: 9, height: 9, borderRadius: "50%", background: color }} />
      <span className="mono" style={{ fontSize: 13, color: "var(--ink-dim)" }}>{label}</span>
      <span className="mono" style={{ fontSize: 13, color: "var(--ink)", fontWeight: 500 }}>{fmtShort(value)}</span>
      <span className="mono" style={{ fontSize: 13, color: "var(--ink-faint)" }}>({pct.toFixed(0)}%)</span>
    </div>
  );
}

Object.assign(window, { YTDDashboard });
