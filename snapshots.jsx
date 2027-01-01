/* snapshots.jsx — history list with sparkline */
const { useState: useStateSn, useMemo: useMemoSn } = React;

function SnapshotsView({ snapshots, crewHistory, onDeleteCrew, theme, onDelete, onBack, onReconcile }) {
  // Track the open snapshot by id and look it up live, so a reconciliation
  // saved while it's open shows immediately instead of a stale copy.
  const [selectedAt, setSelectedAt] = useStateSn(null);
  const list = snapshots || [];
  const selected = list.find((s) => s.at === selectedAt) || null;
  // Order by pay period (not capture time), so "vs previous" and the sparkline
  // compare consecutive periods even when an older period is saved later.
  // Legacy snapshots without periodKey fall back to their capture date.
  const sortedAsc = useMemoSn(() => [...list].sort(snapOrder), [list]);
  const sortedDesc = useMemoSn(() => [...sortedAsc].reverse(), [sortedAsc]);

  // Coerce grand so a legacy/imported snapshot missing the field can't yield NaN.
  const g = (s) => Number(s?.totals?.grand) || 0;
  const max = Math.max(1, ...sortedAsc.map(g));
  const avg = sortedAsc.length ? sortedAsc.reduce((a, s) => a + g(s), 0) / sortedAsc.length : 0;
  // Scrubbing the trend swaps the header from the latest period to the one
  // under the crosshair, so the readout never covers the chart.
  const cursor = useChartCursor(sortedAsc.length);
  const trendAt = cursor[0] == null ? null : Math.min(cursor[0], sortedAsc.length - 1);
  const shownIdx = trendAt ?? sortedAsc.length - 1;
  const latest = sortedAsc[shownIdx];
  const prev = sortedAsc[shownIdx - 1];
  const delta = latest && prev ? g(latest) - g(prev) : 0;
  const deltaPct = g(prev) ? (delta / g(prev)) * 100 : 0;

  // A deleted row folds away before it leaves the list (the app's Undo toast
  // still covers it).
  const [isLeaving, remove] = useFoldAway(onDelete);
  // Saved crews go first when they're all there is, not under an empty card.
  const crewCard = crewHistory?.length > 0 && <CrewHistory list={crewHistory} onDelete={onDeleteCrew} />;
  const ytd = yearShown(list) != null;

  return (
    // On an iPad, with periods saved: the year's total on the
    // left, the saved periods beside it.
    <main className={"nsc-view nsc-page" + (ytd ? " is-split nsc-split" : "")} style={{ padding: "4px 16px 0" }}>
      {ytd && <div className="is-pinned"><YTDDashboard snapshots={list} /></div>}
      {list.length === 0 && crewCard}
      <div>
        <Card>
          <SectionHead title={crewCard ? "Your saved periods" : "Saved periods"} subtitle={list.length ? <>{list.length} saved<span className="nsc-touch-only"> · swipe one left to delete it</span></> : null} />

          {/* Sparkline */}
          {sortedAsc.length >= 2 && (
            <div style={{ marginBottom: 16 }}>
              {/* On a narrow phone the change wraps under the total rather than
                  running out of the box. */}
              <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: "8px 12px", marginBottom: 14 }}>
                <div>
                  <div className="label">{trendAt == null ? "Latest" : latest.period}</div>
                  <div className="nsc-figure" style={{ fontSize: 30, lineHeight: 1.1, marginTop: 5 }}>
                    <AnimatedNumber value={g(latest)} format={fmt} still={trendAt != null} />
                  </div>
                  {/* The counting number is too chatty to announce; read the settled value instead. */}
                  <span aria-live="polite" style={srOnly}>{trendAt == null ? "" : `${latest.period}: ${fmt(g(latest))}`}</span>
                </div>
                {/* Under a cent either way reads as no change, not a green rise. */}
                <span className={"nsc-pill mono" + (!prev || Math.abs(delta) < 0.005 ? " is-flat" : delta > 0 ? "" : " is-down")} title="Against the period before">
                  {!prev ? "First saved"
                    : Math.abs(delta) < 0.005 ? "No change"
                    : <><TrendMark up={delta > 0} />{fmt(Math.abs(delta))} ({deltaPct >= 0 ? "+" : ""}{deltaPct.toFixed(1)}%)</>}
                </span>
              </div>
              <Sparkline points={sortedAsc.map(g)} avg={avg} cursor={cursor} />
              <div className="mono" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--ink-faint)", marginTop: 10 }}>
                <svg aria-hidden width="14" height="2"><line x1="0" x2="14" y1="1" y2="1" stroke="var(--ink-faint)" strokeDasharray="3 3" /></svg>
                avg {fmt(avg)} · high {fmt(max)}
              </div>
            </div>
          )}

          {list.length === 0 ? (
            <EmptyState onBack={onBack} />
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {sortedDesc.map((s, i) => {
                const prevSnap = sortedDesc[i + 1];
                const raw = prevSnap ? g(s) - g(prevSnap) : 0;
                const d = Math.abs(raw) < 0.005 ? 0 : raw;
                return (
                  <AnimatedRow key={s.at} index={i} leaving={isLeaving(s.at)}>
                    <SnapRow snap={s} delta={d} onOpen={() => setSelectedAt(s.at)} onDelete={() => remove(s.at)} />
                  </AnimatedRow>
                );
              })}
            </div>
          )}
        </Card>

        {list.length > 0 && crewCard}
      </div>

      {selected && <SnapshotDetail snap={selected} theme={theme} onClose={() => setSelectedAt(null)} onReconcile={onReconcile} onDelete={() => remove(selected.at)} />}
    </main>
  );
}

/* A small share action: its icon over its label. */
const actionTile = {
  ...ghostBtn(), display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
  gap: 7, padding: "14px 6px 12px", borderRadius: "var(--r-tile)", fontSize: 13, minWidth: 0, whiteSpace: "nowrap",
};

const srOnly = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" };

function snapOrder(a, b) {
  const key = (s) => s.periodKey || ymd(new Date(s.at));
  const k = key(a).localeCompare(key(b));
  return k !== 0 ? k : new Date(a.at) - new Date(b.at);
}

/* A smooth line through every point that never bends past one (a monotone
   cubic, Fritsch and Carlson), so the curve can't show a high or low that
   wasn't saved. */
function smoothPath(pts) {
  const n = pts.length;
  const f = (v) => v.toFixed(2);
  if (n < 3) return pts.map((p, i) => `${i ? "L" : "M"}${f(p[0])},${f(p[1])}`).join(" ");
  const dx = [], slope = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    slope.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1));
  }
  const m = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    const a = slope[i - 1], b = slope[i];
    m.push(a * b <= 0 ? 0 : (2 * a * b) / (a + b));
  }
  m.push(slope[n - 2]);
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = dx[i] / 3;
    d += ` C${f(x0 + h)},${f(y0 + m[i] * h)} ${f(x1 - h)},${f(y1 - m[i + 1] * h)} ${f(x1)},${f(y1)}`;
  }
  return d;
}

/* Trend across every saved period. The line draws in left to right to a dot
   on the latest; hover, drag, tap or arrow keys move a crosshair
   that snaps to the nearest period, and the card's header reads it out. */
function Sparkline({ points, avg, cursor }) {
  const W = 600, H = 104, P = 10;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const n = points.length;
  const stepX = n > 1 ? (W - 2 * P) / (n - 1) : 0;
  const x = (i) => P + i * stepX;
  const y = (v) => H - P - ((v - min) / range) * (H - 2 * P);
  const pathD = smoothPath(points.map((v, i) => [x(i), y(v)]));
  const areaD = pathD + ` L${x(n - 1).toFixed(2)},${H - P} L${P},${H - P} Z`;
  const avgY = y(avg);
  const pct = (i) => (x(i) / W) * 100;

  const [cur, setCur, cursorProps] = cursor;
  const nearest = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const fx = ((e.clientX - r.left) / r.width) * W;
    setCur(Math.max(0, Math.min(n - 1, Math.round((fx - P) / (stepX || 1)))));
  };

  // The chart stretches to the card's width (preserveAspectRatio none), so
  // strokes keep their weight via non-scaling-stroke and the dots are HTML
  // laid over it, which stay round at any width.
  return (
    <div {...cursorProps} className="nsc-col" role="group"
      aria-label="Total per saved period. Use the arrow keys to read each period."
      onPointerMove={nearest} onPointerDown={nearest}
      style={{ position: "relative", height: H, touchAction: "pan-y", cursor: "crosshair" }}>
      <svg className="nsc-reveal-x" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: "100%", height: H, display: "block" }} aria-hidden>
        <defs>
          <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--trend)" stopOpacity="0.16"/>
            <stop offset="100%" stopColor="var(--trend)" stopOpacity="0"/>
          </linearGradient>
        </defs>
        <path d={areaD} fill="url(#sparkFill)" />
        <line x1={P} x2={W - P} y1={avgY} y2={avgY} stroke="var(--ink-faint)" strokeDasharray="3 3" strokeWidth="1" opacity="0.6" vectorEffect="non-scaling-stroke" />
        <path d={pathD} fill="none" stroke="var(--trend)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {cur != null && (
        <span aria-hidden style={{
          position: "absolute", top: 0, bottom: 0, left: `${pct(cur)}%`, width: 1,
          background: "var(--line)", transform: "translateX(-0.5px)", pointerEvents: "none",
        }} />
      )}
      {points.map((v, i) => {
        const on = cur === i;
        const last = i === n - 1;
        if (!last && !on) return null;
        return (
          <span key={i} aria-hidden style={{
            position: "absolute", left: `${pct(i)}%`, top: `${(y(v) / H) * 100}%`,
            transform: "translate(-50%, -50%)", pointerEvents: "none",
          }}>
            {/* Inner span pops in, so its scale doesn't fight the centring. */}
            <span className="nsc-spark-dot" style={{
              display: "block", width: 11, height: 11, borderRadius: "50%",
              background: on ? "var(--accent)" : "var(--trend)",
              boxShadow: "0 0 0 3px var(--bg-1)",
              animationDelay: on ? "0s" : "1.1s",
            }} />
          </span>
        );
      })}
    </div>
  );
}

/* The whole row opens the saved result. Swiping it left deletes it, as does
   Delete in the result it opens; either way there's an Undo toast (in the
   app), so no confirm step is needed. */
function SnapRow({ snap, delta, onOpen, onDelete }) {
  const t = snap.totals || {};
  const reconciled = !!snap.reconcile;
  return (
    <div style={{ borderTop: "1px solid var(--line-soft)" }}>
      <SwipeRow onDelete={onDelete} label={`Delete ${snap.period}`}>
      <button onClick={onOpen} aria-label={`Open ${snap.period}`} style={{
        width: "100%", minWidth: 0, display: "flex", alignItems: "center", gap: "8px 12px", flexWrap: "wrap",
        position: "relative", padding: "15px 22px 15px 0", background: "transparent", border: "none", borderRadius: "var(--r-field)",
        color: "var(--ink)", cursor: "pointer", textAlign: "left", fontFamily: "inherit",
      }}>
        {/* On a narrow phone the amount wraps under the period instead of
            squeezing it to one word per line. */}
        <div style={{ flex: "1 1 150px", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 16, fontWeight: 500, letterSpacing: "-0.01em" }}>{snap.period}</span>
            {reconciled && <span title="Checked against your pay slip" className="nsc-pill" style={{ padding: "2px 9px", fontSize: 13 }}><TickMark />Pay slip</span>}
          </div>
          <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 3 }}>
            Saved {fmtDate(new Date(snap.at), { month: "short", day: "numeric", year: "numeric" })} · {snap.mode === "advanced" ? "Taxi varies" : snap.basicDistance === "L" ? "Long taxi" : "Short taxi"}
            {Number(t.extraShifts) > 0 && <> · <span className="mono" style={{ color: "var(--extra)", fontWeight: 600 }}>{Number(t.extraShifts)} extra</span></>}
          </div>
        </div>
        <div style={{ textAlign: "right", marginLeft: "auto" }}>
          <div className="mono" style={{ fontSize: 16, fontWeight: 500 }}>{fmt(t.grand)}</div>
          {delta !== 0 && (
            <div className="mono" style={{ fontSize: 13, color: delta > 0 ? "var(--ok)" : "var(--holiday)", marginTop: 2 }}>
              <TrendMark up={delta > 0} />{fmt(Math.abs(delta))}
            </div>
          )}
        </div>
        <span aria-hidden className="nsc-row-go" style={{ right: 2 }}><ChevronIcon size={13} /></span>
      </button>
      </SwipeRow>
    </div>
  );
}

function EmptyState({ onBack }) {
  return (
    <div style={{
      padding: "20px 8px 12px", textAlign: "center", color: "var(--ink-dim)",
    }}>
      <span className="nsc-disc is-big is-lav" style={{ marginBottom: 14 }}><LineIcon name="clock" size={28} /></span>
      <div className="nsc-h" style={{ marginBottom: 6, color: "var(--ink)" }}>Nothing saved yet</div>
      <div style={{ fontSize: 14, color: "var(--ink-dim)", maxWidth: 320, margin: "0 auto 20px", lineHeight: 1.5 }}>
        Tap <strong>Save to History</strong> on Home to keep this period's result. Then you can compare periods and check it against your pay slip.
      </div>
      <button onClick={onBack} style={primaryBtn()}>Go to my shifts</button>
    </div>
  );
}

function SnapshotDetail({ snap, theme, onClose, onReconcile, onDelete }) {
  // The row folds away once the sheet has gone, where it can be seen to.
  const deleting = React.useRef(false);
  const dismiss = useModalDismiss(() => { onClose(); if (deleting.current) onDelete(); });
  const { close } = dismiss;
  const t = snap.totals || {};
  const copy = () => {
    const net = netApplies(t, snap.tax) ? estimateNet(t, snap.tax).net : null;
    copyText(summaryText(t, snap.period, net), "Summary copied");
  };
  const downloadPng = () => { downloadSnapshotImage(snap, theme); showToast("Image downloaded"); };
  const copyPng = async () => {
    try {
      await copySnapshotImage(snap, theme);
      showToast("Image copied");
    } catch {
      showToast("Couldn't copy image — try Download");
    }
  };
  const recon = snap.reconcile;
  // Same rule as the pay slip check itself.
  const { total: reconTotal, hasGrand: reconHasGrand, hasTotal: reconHasTotal, variance: reconVar } = reconTotals(recon, t);
  return (
    <ModalFrame dismiss={dismiss} sheet zIndex={80} maxWidth={540} label={`Saved result, ${snap.period}`}>
        <ModalHead title={snap.period} onClose={close}>
          <div className="mono" style={{ color: "var(--ink-faint)" }}>Saved {fmtDate(new Date(snap.at), { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}</div>
        </ModalHead>

        <div className="nsc-card is-tone is-sage" style={{ marginBottom: 12 }}>
          <div className="label nsc-dot">{totalLabel(t)}</div>
          <div className="nsc-total is-wide" style={{ margin: "14px 0 20px" }}><AnimatedNumber value={Number(t.grand) || 0} format={fmt} cents /></div>
          <SplitBar totals={t} delay={0.2} />
        </div>

        <div className="nsc-group" style={{ paddingBlock: "8px 6px" }}>
        <Row label="Allowance" muted />
        <Row label="SP1" value={fmt(t.sp1)} />
        <Row label="SP2" value={fmt(t.sp2)} />
        <Row label="Meal" value={fmt(t.meal)} />
        <Row label="Taxi" value={fmt(t.taxi)} />
        <Sub label="Allowance subtotal" value={fmt(t.allowanceSubtotal)} />

        </div>
        <div className="nsc-group" style={{ paddingBlock: "8px 6px" }}>
        <Row label="Base Pay" muted />
        <Row label="Monthly Basic" value={fmt(t.monthlyBasic)} />
        <Row label="Compulsory assignment" value={fmt(t.compulsory)} />
        <Sub label="Base Pay subtotal" value={fmt(t.baseSubtotal)} />

        </div>
        <div className="nsc-group" style={{ paddingBlock: "8px 6px" }}>
        <Row label="Extra Hours" muted />
        <Row label="Total hours" value={fmtDur(t.totalHours, t.rates)} />
        <Row label="Holiday hours" value={fmtDur(t.holidayHours, t.rates)} />
        <Row label="Overtime hours" value={fmtDur(t.otHours, t.rates)} />
        <Row label="Hourly rate" value={fmt(t.hourlyRate)} />
        <Row label="Holiday pay (×2)" value={fmt(t.holidayPay)} />
        <Row label="Overtime pay (×1.5)" value={fmt(t.overtimePay)} />
        <Sub label="Extra Hours subtotal" value={fmt(t.extraSubtotal)} />
        {Number(t.extraShifts) > 0 && (
          <Row label={`Extra shifts ×${t.extraShifts} · overtime shifts`} value={fmtHM(t.extraHours)} faint />
        )}
        {Number(t.sdOtHours) > 0 && (
          <Row label="Overtime after Straight Day" value={fmtHM(t.sdOtHours)} faint />
        )}
        </div>

        <DutySummary totals={t} style={{ marginTop: 14 }} />

        {/* The main action across the sheet, then the three ways to share it
            as even tiles, so they never wrap into a ragged second row. */}
        <div style={{ marginTop: 20, display: "grid", gap: 8 }}>
          <button style={accentBtn()} onClick={() => onReconcile(snap)}>
            {recon ? "Edit pay slip check" : "Check against pay slip"}
          </button>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
            <button style={actionTile} onClick={downloadPng}><DownloadIcon />Download PNG</button>
            <button style={actionTile} onClick={copyPng}><ImageIcon />Copy image</button>
            <button style={actionTile} onClick={copy}><CopyIcon />Copy text</button>
          </div>
          <button style={{ ...bareBtn(), width: "100%", color: "var(--holiday)", fontSize: 15, fontWeight: 500 }} onClick={() => { deleting.current = true; close(); }}>Delete this result</button>
        </div>

        {recon && (
          <div style={{
            marginTop: 20, paddingTop: 14, borderTop: "1px solid var(--line-soft)",
          }}>
            <div style={{ fontSize: 17, fontWeight: 500, marginBottom: 8 }}>Pay slip check</div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={{ fontSize: 14 }}>{!reconHasGrand && reconHasTotal ? "Pay slip, lines entered" : "Pay slip total"}</span>
              <span className="mono" style={{ fontSize: 16, fontWeight: 600 }}>{reconHasTotal ? fmt(reconTotal) : "—"}</span>
            </div>
            {reconHasTotal && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 4 }}>
                <span style={{ fontSize: 14, color: "var(--ink-dim)" }}>{reconHasGrand ? "Against the estimate" : "Against the estimate for those lines"}</span>
                <span className="mono" style={{ fontSize: 14, fontWeight: 600, color: reconVar > -0.01 ? "var(--ok)" : "var(--holiday)" }}>
                  {Math.abs(reconVar) < 0.01 ? <><TickMark />match</> : `${reconVar > 0 ? "+" : ""}${fmt(reconVar)}`}
                </span>
              </div>
            )}
            {recon.notes && (
              <div className="mono" style={{ fontSize: 13, color: "var(--ink-dim)", marginTop: 8, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                {recon.notes}
              </div>
            )}
          </div>
        )}

        {/* Every shift the result was worked out from. A period saved
            before the shift log was kept has only its totals. */}
        {Array.isArray(t.shifts) ? <ShiftBreakdown totals={t} bare /> : Number(t.totalHours) > 0 && (
          <div className="nsc-note" style={{ marginTop: 14 }}>
            Saved before the app kept a shift-by-shift breakdown. Open {snap.period} on Home and tap <strong style={{ color: "var(--ink)" }}>Save changes</strong> to add it.
          </div>
        )}
    </ModalFrame>
  );
}

Object.assign(window, { SnapshotsView });
