/* summary.jsx — Home's pay card: the total, what it comes to after tax, and
   its three parts as tiles. A tile opens its lines underneath, one at a time,
   and a line marked ƒ shows how it was worked out. */
const { useState: useStateS, useRef: useRefS, useEffect: useEffectS } = React;

function PaySummary({ period, totals, mode, basicDistance, tax, shiftDays, saveStatus, onShiftPeriod, onLandPeriod, totalsOf, onSaveSnapshot, onCopyShare, onHeroVisible, onAddPay, onReviewRoster }) {
  const [openSec, setOpenSec] = useStateS(null);
  const [math, setMath] = useStateS(null);
  const [showNet, setShowNet] = useStateS(false);
  const [part, setPart] = useStateS(null);

  // unit "h" shows the result as hours (in the unit overtime is counted
  // in); money otherwise.
  const showMath = (label, formula, value, unit) => setMath({ label, formula, value, unit, rates: totals.rates });
  const byMin = inMinutes(totals.rates);
  const hrs = (v) => (byMin ? fmtHM(v) : fmtH(v));
  const thrLabel = byMin ? fmtHM(totals.rates.threshold) : String(totals.rates.threshold);
  // Extra shifts per shift type. Always hours and minutes: it's a count of
  // time worked, read against the roster, not a figure in the pay math.
  const extraKinds = SHIFTS.filter((s) => totals.extraBy?.[s.k]?.n > 0);
  const n = (k, word) => `${k} ${word}${k === 1 ? "" : "s"}`;
  const toggle = (k) => setOpenSec((p) => (p === k ? null : k));
  const parts = { open: openSec, onToggle: toggle, focus: part, onEnter: setPart };
  // Leave, orderly and exchange shifts: a row under the tiles, only when there are any.
  const dutyCount = DUTY_KEYS.reduce((a, k) => a + (Number(totals.duties?.[k]) || 0), 0);

  // Tell the app when this total is on screen, so the floating total pill
  // above the tabs only shows once it has scrolled away.
  const heroRef = useRefS(null);
  useEffectS(() => {
    const el = heroRef.current;
    if (!el || !onHeroVisible) return;
    if (typeof IntersectionObserver === "undefined") { onHeroVisible(false); return; }
    const io = new IntersectionObserver(([e]) => onHeroVisible(e.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); onHeroVisible(null); };
  }, []);

  const extra = totals.extraShifts || 0;
  // Time worked on after a Straight Day ended (older saves have none).
  const sdOt = Number(totals.sdOtHours) || 0;
  // The period and what it comes to: this one, and (t, for p) the one coming
  // in beside it as the card is dragged.
  const head = (p, t, live) => {
    const taxBreak = estimateNet(t, tax);
    const net = taxBreak.net;
    const hasNet = netApplies(t, tax);
    const noBasic = !(Number(t.monthlyBasic) > 0);
    return (
      <>
        <PeriodNav period={p} onShift={onShiftPeriod} />

        <div ref={live ? heroRef : undefined} className="nsc-hero">
          <div className="label">{totalLabel(t)}</div>
          {/* Scales down on narrow phones, so a six-figure total stays inside the card. */}
          <div className="nsc-total" style={{ marginTop: 10 }}>
            <AnimatedNumber value={t.grand} format={fmt} cents />
          </div>
          {hasNet && (
            <button onClick={() => setShowNet((v) => !v)} aria-expanded={showNet} className="nsc-fold-btn" style={{
              display: "inline-flex", alignItems: "center", gap: 7, margin: "0 0 -10px", padding: "13px 0",
              background: "transparent", border: "none", color: "var(--ink-dim)", fontSize: 15, cursor: "pointer", fontFamily: "inherit",
            }}>
              <span>About <span className="mono" style={{ color: "var(--ink)", fontWeight: 500 }}>{fmt(net)}</span> after tax</span>
              <FoldChevron open={showNet} size={10} />
            </button>
          )}
          {noBasic && (
            <div style={{ fontSize: 14, color: "var(--ink-dim)", marginTop: 10, lineHeight: 1.45 }}>
              Base pay, overtime and tax aren't included.{" "}
              <button onClick={onAddPay} style={{ ...linkBtn(), color: "var(--ink)", fontWeight: 500 }}>Add your monthly pay</button>
            </div>
          )}
          {t.grand > 0 && (
            <div style={{ marginTop: 22 }}>
              <SplitBar totals={t} focus={live ? part : null} onFocusPart={setPart} />
            </div>
          )}
          <Collapse open={showNet && hasNet}>
            <div className="nsc-panel" style={{ marginTop: 18, paddingBottom: 14 }}>
              <div className="label" style={{ marginBottom: 6 }}>Estimated deductions</div>
              {taxBreak.lines.map((l, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "5px 0", fontSize: 14 }}>
                  <span style={{ color: "var(--ink-dim)" }}>{l.label} {l.note && <span style={{ color: "var(--ink-faint)" }}>· {l.note}</span>}</span>
                  <span className="mono" style={{ color: "var(--ink)" }}>− {fmt(l.value)}</span>
                </div>
              ))}
              <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0 0", borderTop: "1px solid var(--line-soft)", marginTop: 6 }}>
                <span style={{ fontSize: 14, fontWeight: 500 }}>Estimated net</span>
                <span className="mono" style={{ fontSize: 15, fontWeight: 600 }}>{fmt(net)}</span>
              </div>
              <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 10, lineHeight: 1.5 }}>
                Meal and taxi ({fmt(taxBreak.exempt)}) are tax-free, so deductions are on {fmt(taxBreak.taxable)}. JM brackets: NIS, NHT, Education Tax, PAYE. Verify in Settings.
              </div>
            </div>
          </Collapse>
        </div>
      </>
    );
  };

  return (
    // Scrolled to from the floating total: lands below the sticky header.
    <Card id="pay-section" tone="sage" style={{ scrollMarginTop: "calc(var(--safe-top) + 72px)" }}>
      <PeriodPager swipe onShift={onShiftPeriod} onLand={onLandPeriod} near={(dir) => { const p = shiftPeriod(period, dir); return head(p, totalsOf(p)); }}>
        {head(period, totals, true)}
      </PeriodPager>

      <div onPointerLeave={() => setPart(null)}>
        <div className="nsc-tiles is-money" style={{ "--n": Math.max(...[totals.allowanceSubtotal, totals.baseSubtotal, totals.extraSubtotal].map((v) => fmt(v).length)) }}>
          <PartTile {...parts} k="allow" icon="moon" label="Allowances" value={totals.allowanceSubtotal} />
          <PartTile {...parts} k="base" icon="wallet" label="Base pay" value={totals.baseSubtotal} />
          <PartTile {...parts} k="extra" icon="clock" label="Extra hours" value={totals.extraSubtotal} />
        </div>

        <PartPanel open={openSec === "allow"} title="Allowances" value={totals.allowanceSubtotal}>
          <Row label="SP1 (3PM)" value={fmt(totals.sp1)} formula onClick={() => showMath("SP1 — 3PM allowance", `${n(totals.cal.pm3, "shift")} × ${fmt(totals.rates.sp1)} per shift`, totals.sp1)} />
          <Row label="SP2 (10PM)" value={fmt(totals.sp2)} formula onClick={() => showMath("SP2 — 10PM allowance", `${n(totals.cal.pm10, "shift")} × ${fmt(totals.rates.sp2)} per shift`, totals.sp2)} />
          <Row label="Meal" value={fmt(totals.meal)} formula onClick={() => showMath("Meal allowance", `(${totals.cal.pm3} × 3PM + ${totals.cal.pm10} × 10PM) × ${fmt(totals.rates.meal)} = ${totals.cal.pm3 + totals.cal.pm10} × ${fmt(totals.rates.meal)}`, totals.meal)} />
          <Row label="Taxi" value={fmt(totals.taxi)} formula onClick={() => showMath("Taxi allowance",
            mode === "basic"
              ? `${n(totals.cal.pm3 + totals.cal.pm10, "shift")} (3PM + 10PM) × ${fmt(basicDistance === "L" ? totals.rates.taxiLong : totals.rates.taxiShort)} (${basicDistance === "L" ? "Long" : "Short"})${totals.taxiDeduct > 0 ? `\nminus ${n(totals.cal.sameDayPair, "same-day pair")} × 2 × rate = − ${fmt(totals.taxiDeduct)}` : ""}`
              : `Short (${totals.cal.shortPm3 + totals.cal.shortPm10}) × ${fmt(totals.rates.taxiShort)}\n+ Long (${totals.cal.longPm3 + totals.cal.longPm10}) × ${fmt(totals.rates.taxiLong)}${totals.taxiDeduct > 0 ? `\n− pair deduction ${fmt(totals.taxiDeduct)}` : ""}`,
            totals.taxi)} />
          {totals.taxiDeduct > 0 && <Row label={`Same-day pair deduction (×${totals.cal.sameDayPair})`} value={"− " + fmt(totals.taxiDeduct)} faint />}
          {totals.leaveShifts > 0 && <Row label={`Shifts on leave (×${totals.leaveShifts})`} value="no allowance" faint />}
          {totals.exchangedShifts > 0 && <Row label={`Exchange leave (×${totals.exchangedShifts})`} value="no allowance" faint />}
        </PartPanel>

        <PartPanel open={openSec === "base"} title="Base pay" value={totals.baseSubtotal}>
          <Row label="Monthly Basic" value={fmt(totals.monthlyBasic)} />
          <Row label="Compulsory assignment" value={fmt(totals.compulsory)} />
          <Row label="Hourly rate" value={fmt(totals.hourlyRate)} formula onClick={() => showMath("Hourly rate", `Monthly Basic ÷ ${totals.rates.threshold}\n${fmt(totals.monthlyBasic)} ÷ ${totals.rates.threshold}`, totals.hourlyRate)} />
        </PartPanel>

        <PartPanel open={openSec === "extra"} title="Extra hours" value={totals.extraSubtotal}>
          <Row label="Total hours" value={hrs(totals.totalHours)} />
          {totals.exchangedShifts > 0 && <Row label="Exchange leave (not counted)" value={hrs(totals.exchangedHours)} faint />}
          <Row label="Holiday hours" value={hrs(totals.holidayHours)} />
          <Row label="Non-holiday hours" value={hrs(totals.nonHolidayHours)} />
          <Row label={`${byMin ? "Time" : "Hours"} over ${thrLabel}`} value={hrs(totals.otHours)} formula onClick={() => showMath(byMin ? "Overtime time" : "Overtime hours",
            byMin
              ? `Non-holiday time − threshold, in whole minutes\n${hrs(totals.nonHolidayHours)} − ${thrLabel} (clamped ≥ 0)\n= ${numFmt(Math.round(totals.otHours * 60), 0, 3)} minutes`
              : `Non-holiday hours − threshold\n${fmtH(totals.nonHolidayHours)} − ${totals.rates.threshold} (clamped ≥ 0)`,
            totals.otHours, "h")} />
          <Row label="Holiday pay (×2)" value={fmt(totals.holidayPay)} formula onClick={() => showMath("Holiday pay", byMin
            ? `${hrs(totals.holidayHours)} (${numFmt(Math.round(totals.holidayHours * 60), 0, 3)} min) × ${fmt(totals.hourlyRate / 60)}/min × 2`
            : `${fmtH(totals.holidayHours)} hours × ${fmt(totals.hourlyRate)}/h × 2`, totals.holidayPay)} />
          <Row label="Overtime pay (×1.5)" value={fmt(totals.overtimePay)} formula onClick={() => showMath("Overtime pay", byMin
            ? `${hrs(totals.otHours)} (${numFmt(Math.round(totals.otHours * 60), 0, 3)} min) × ${fmt(totals.hourlyRate / 60)}/min × 1.5\n(${fmt(totals.hourlyRate)}/h ÷ 60 = ${fmt(totals.hourlyRate / 60)}/min)`
            : `${fmtH(totals.otHours)} hours × ${fmt(totals.hourlyRate)}/h × 1.5`, totals.overtimePay)} />
          {/* Extra shifts are time, not a pay line: their hours are already
              in the total above, and overtime is only the time over the
              threshold, so the two are shown apart. */}
          {extra > 0 && (
            <>
              <Row muted top label="Extra shifts · overtime shifts" />
              {extraKinds.map((s) => (
                <Row key={s.k} label={`${SHIFT_LABEL[s.k]} × ${totals.extraBy[s.k].n}`} value={fmtHM(totals.extraBy[s.k].h)} />
              ))}
              <Row label={`All extra shifts × ${extra}`} value={fmtHM(totals.extraHours)} formula onClick={() => showMath("Extra shift time",
                `${extraKinds.map((s) => `${SHIFT_LABEL[s.k]} × ${totals.extraBy[s.k].n} = ${fmtHM(totals.extraBy[s.k].h)}`).join("\n")}\n\nShifts outside your rotation, or marked overtime in the day. Already part of total hours. Overtime pay is only the time over ${thrLabel}, so extra shifts aren't paid again on top.`,
                totals.extraHours, "hm")} />
            </>
          )}
          {/* Overtime after a Straight Day: time, like extra shifts. */}
          {sdOt > 0 && (
            <Row label={`Overtime after Straight Day × ${totals.sdOtDays}`} value={fmtHM(sdOt)} formula onClick={() => showMath("Overtime after a Straight Day",
              `Time you stayed on after a Straight Day ended at 4:30PM, on ${n(totals.sdOtDays, "day")}: ${fmtHM(sdOt)}.\n\nAlready part of total hours, so it counts toward the time over ${thrLabel} (×1.5). On a public holiday it's holiday time (×2) instead: the part before midnight by that day, the rest by the next.`,
              sdOt, "hm")} />
          )}
        </PartPanel>

        {dutyCount > 0 && (
          <>
            <button onClick={() => toggle("duty")} aria-expanded={openSec === "duty"} className="nsc-tile nsc-fold-btn" style={{
              display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 48, marginTop: 6, fontSize: 14,
            }}>
              <LineIcon name="calendar" />
              <span style={{ flex: 1, minWidth: 0 }}>Leave & duties</span>
              <span className="mono" style={{ color: "var(--ink-dim)" }}>{n(dutyCount, "shift")}</span>
              <FoldChevron open={openSec === "duty"} />
            </button>
            <Collapse open={openSec === "duty"}><div className="nsc-panel"><DutySummary totals={totals} bare /></div></Collapse>
          </>
        )}
      </div>

      {/* How many shifts and hours is the calendar card's own header. */}
      {shiftDays === 0 && <div style={{ fontSize: 14, color: "var(--ink-dim)", marginTop: 14 }}>No shifts logged yet</div>}

      {totals.hasMismatch && (
        <button onClick={onReviewRoster} style={{
          marginTop: 6, width: "100%", minHeight: 48, padding: "10px 14px", textAlign: "left", cursor: "pointer", fontFamily: "inherit",
          background: "var(--cream)", border: "none", borderRadius: "var(--r-tile)",
          color: "var(--ink)", fontSize: 14, lineHeight: 1.4,
        }}>Your roster counts don't match the calendar. <span style={{ textDecoration: "underline", textUnderlineOffset: 3 }}>Review</span></button>
      )}

      {/* Nothing to save or share until a shift is logged. */}
      {(shiftDays > 0 || saveStatus?.state !== "none") && <SaveRow status={saveStatus} onSave={onSaveSnapshot} onCopy={onCopyShare} />}

      {math && <MathPopover {...math} onClose={() => setMath(null)} />}
    </Card>
  );
}

/* One part of the total (allowances, base pay, extra hours) as a tile: its
   amount, and the dot that names its stretch of the bar above. */
function PartTile({ k, icon, label, value, open, onToggle, focus, onEnter }) {
  const color = PAY_PARTS.find((p) => p.key === k).color;
  return (
    <button onClick={() => onToggle(k)} aria-expanded={open === k} className="nsc-tile nsc-fold-btn"
      onPointerEnter={(e) => { if (e.pointerType === "mouse") onEnter(k); }}
      style={{ opacity: focus && focus !== k ? 0.5 : 1 }}>
      <span className="nsc-tile-top" aria-hidden>
        <LineIcon name={icon} />
        <span style={{ width: 9, height: 9, borderRadius: "50%", background: color }} />
      </span>
      <span className="nsc-tile-value"><AnimatedNumber value={value} format={fmt} cents /></span>
      <span className="nsc-tile-label">{label}</span>
    </button>
  );
}

/* The lines behind a tile. */
function PartPanel({ open, title, value, children }) {
  return (
    <Collapse open={open}>
      <div className="nsc-panel">
        {children}
        <Sub label={title} value={fmt(value)} />
        <div style={{ fontSize: 13, color: "var(--ink-faint)", padding: "4px 0 6px" }}>Tap a line marked ƒ to see how it's worked out.</div>
      </div>
    </Collapse>
  );
}

function MathPopover({ label, formula, value, unit, rates, onClose }) {
  const dismiss = useModalDismiss(onClose);
  const { close } = dismiss;
  return (
    <ModalFrame dismiss={dismiss} zIndex={80} maxWidth={380} label={label}>
        <div className="label">How this is calculated</div>
        <div className="nsc-h" style={{ fontSize: 20, marginTop: 4 }}>{label}</div>
        <pre className="mono" style={{
          margin: "16px 0 0", padding: 16,
          background: "var(--fill)", border: "none",
          borderRadius: "var(--r-tile)", color: "var(--ink-dim)",
          fontSize: 15, lineHeight: 1.5,
          whiteSpace: "pre-wrap", wordBreak: "break-word",
        }}>{formula}</pre>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginTop: 18 }}>
          <span className="label">Result</span>
          <span className="mono" style={{ fontSize: 26, fontWeight: 400, letterSpacing: "-0.035em" }}>{unit === "hm" || (unit === "h" && inMinutes(rates)) ? fmtHM(value) : unit === "h" ? `${fmtH(value)}h` : fmt(value)}</span>
        </div>
        <button onClick={close} style={{ ...primaryBtn(), width: "100%", marginTop: 18 }}>Got it</button>
    </ModalFrame>
  );
}

Object.assign(window, { PaySummary, MathPopover });
