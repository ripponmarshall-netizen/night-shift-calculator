/* crew.jsx — the Watch tab (named Crew in the code): several people on the
   same shift. One shared crew
   calendar, each person's own days that differ (leave, swaps, extras), their
   pay and taxi distance, and one report for everyone (Word record sheets,
   CSV or text), which can be saved to History. It never
   computes pay itself: memberTotals runs the same aggregate() as every other
   screen on each person's calendar. */
const { useState: useStateW, useMemo: useMemoW, useEffect: useEffectW, useRef: useRefW } = React;

function CrewView({ period, crew, setCrew, myEntries, myRotation, rates, tax, saved, onSave, onShiftPeriod }) {
  const [openId, setOpenId] = useStateW(null);
  const [dayEdit, setDayEdit] = useStateW(null); // { who: "crew" | member id, key }
  const [fillOpen, setFillOpen] = useStateW(false);
  const member = crew.members.find((m) => m.id === openId) || null;

  // A person's page holds a history entry while it's open, so the phone's
  // Back button returns to the crew list instead of leaving the screen.
  const layerRef = useRefW(null);
  useEffectW(() => {
    if (!openId) return;
    const layer = openBackLayer(() => showPerson(null));
    layerRef.current = layer;
    return () => {
      if (layerRef.current !== layer) return;
      layerRef.current = null;
      closeBackLayer(layer);
    };
  }, [openId]);
  const closePerson = () => {
    const layer = layerRef.current;
    layerRef.current = null;
    if (layer) closeBackLayer(layer);
    showPerson(null);
  };
  // A person's page comes in from the right over the list, and goes back the
  // way it came, to where the list was left.
  const listAt = useRefW(0);
  const firstRef = useRefW(true);
  const showPerson = (id) => {
    if (id) listAt.current = window.scrollY;
    withTransition(id ? "push" : "pop", () => setOpenId(id), window.settleEntrances);
  };
  React.useLayoutEffect(() => {
    if (firstRef.current) { firstRef.current = false; return; }
    window.scrollTo?.(0, openId ? 0 : listAt.current);
  }, [openId]);

  const crewTotals = useMemoW(
    () => aggregate(crew.entries, period, "basic", "S", null, {}, rates, crew.rotations),
    [crew.entries, period, rates, crew.rotations]
  );
  const rows = useMemoW(() => crewRows(crew, period, rates, tax), [crew, period, rates, tax]);
  // The crew's result as it would be saved; compared with the saved one.
  const live = useMemoW(() => crewSnapshot(crew, period, rates, tax, rows), [crew, period, rows]);
  const liveSig = useMemoW(() => crewSnapSig(live), [live]);
  const savedSig = useMemoW(() => saved && crewSnapSig(saved), [saved]);
  const saveStatus = !saved ? { state: "none" }
    : { state: savedSig === liveSig ? "saved" : "changed", at: saved.at };

  /* ----- crew calendar ----- */
  const setCrewEntries = (fn) => setCrew((c) => ({ ...c, entries: fn(c.entries) }));
  // rotate(plan): the watch's rotation plan after this, when it changes it.
  // keepHolidays: a rotation fill replaces shifts, not the dates' holidays.
  const replacePeriod = (fill, message, { rotate, keepHolidays } = {}) => {
    // Undo puts back only this period's crew days, so edits made to other
    // periods while the toast is up survive.
    const before = {};
    for (const d of periodDays(period)) if (crew.entries[ymd(d)]) before[ymd(d)] = crew.entries[ymd(d)];
    const beforeRotations = crew.rotations;
    setCrew((c) => ({
      ...c,
      entries: keepHolidays ? mergePeriodFill(c.entries, period, fill, true) : { ...clearPeriodEntries(c.entries, period), ...fill },
      // A rotation is set from this period on; earlier periods keep theirs.
      ...(rotate ? { rotations: rotate(c.rotations) } : {}),
    }));
    showToast(message, { action: { label: "Undo", onClick: () => setCrew((c) => ({
      ...c, entries: { ...clearPeriodEntries(c.entries, period), ...before }, rotations: beforeRotations,
    })) } });
  };
  const copyMine = () => {
    const fill = {};
    for (const d of periodDays(period)) {
      const day = crewDayFrom(myEntries[ymd(d)]);
      if (day) fill[ymd(d)] = day;
    }
    if (!Object.values(fill).some(hasShifts)) { showToast("No shifts on your own calendar this period"); return; }
    replacePeriod(fill, "Watch shifts copied from yours", { rotate: (plan) => copyRotation(plan, myRotation, period) });
  };
  const clearCrew = async () => {
    const ok = await askConfirm({
      title: `Clear the watch's shifts for ${periodLabel(period)}?`,
      body: "Everyone's days that differ from the watch are kept.",
      confirmLabel: "Clear shifts", danger: true,
    });
    if (ok) replacePeriod({}, "Watch shifts cleared");
  };

  /* ----- people ----- */
  const updateMember = (id, fn) => setCrew((c) => ({ ...c, members: c.members.map((m) => (m.id === id ? fn(m) : m)) }));
  const addMember = (name, empNo, rank) => {
    const m = { ...newMember(name, empNo), rank: String(rank || "").trim() };
    setCrew((c) => ({ ...c, members: [...c.members, m] }));
    showToast(`Added ${m.name || "person"}`);
  };
  const removeMember = async (m) => {
    const ok = await askConfirm({
      title: `Remove ${m.name || "this person"}?`,
      body: "Their pay, taxi distance and days that differ from the watch are removed too.",
      confirmLabel: "Remove", danger: true,
    });
    if (!ok) return;
    closePerson();
    setCrew((c) => ({ ...c, members: c.members.filter((x) => x.id !== m.id) }));
    showToast(`Removed ${m.name || "person"}`, { action: { label: "Undo", onClick: () => setCrew((c) => (c.members.some((x) => x.id === m.id) ? c : { ...c, members: [...c.members, m] })) } });
  };

  /* ----- day editor (crew day, or one person's day) ----- */
  const editing = dayEdit && (dayEdit.who === "crew" ? "crew" : crew.members.find((m) => m.id === dayEdit.who));
  const editEntry = !editing ? null
    : editing === "crew" ? crew.entries[dayEdit.key]
    : memberEntries(crew.entries, editing)[dayEdit.key];
  const onDayChange = (updater) => {
    const { who, key } = dayEdit;
    const clone = (e) => (e ? { ...e, dist: { ...(e.dist || blankDay().dist) } } : blankDay());
    if (who === "crew") {
      setCrewEntries((prev) => {
        const next = { ...prev };
        const updated = updater(clone(prev[key]));
        if (!hasShifts(updated) && updated.holiday == null) delete next[key]; else next[key] = updated;
        return next;
      });
    } else {
      setCrew((c) => {
        const m = c.members.find((x) => x.id === who);
        if (!m) return c;
        const updated = updater(clone(memberEntries(c.entries, m)[key]));
        return { ...c, members: c.members.map((x) => (x.id === who ? setMemberDay(c.entries, x, key, updated) : x)) };
      });
    }
  };
  const onDayClear = () => {
    const { who, key } = dayEdit;
    if (who === "crew") {
      const prev = crew.entries[key];
      setCrewEntries((p) => { const n = { ...p }; delete n[key]; return n; });
      if (hasShifts(prev)) showToast("Watch day cleared", { action: { label: "Undo", onClick: () => setCrewEntries((p) => ({ ...p, [key]: prev })) } });
    } else {
      const before = crew.members.find((x) => x.id === who);
      updateMember(who, (m) => setMemberDay(crew.entries, m, key, blankDay()));
      if (before) showToast("Day cleared", { action: { label: "Undo", onClick: () => updateMember(who, (m) => ({ ...m, days: before.days })) } });
    }
  };

  return (
    <>
      {member ? (
        <CrewPersonPage key={member.id}
          period={period} crew={crew} member={member} rates={rates} tax={tax}
          dupe={!!member.empNo && crew.members.some((x) => x.id !== member.id && x.empNo && x.empNo.toLowerCase() === member.empNo.toLowerCase())}
          onShiftPeriod={onShiftPeriod}
          onBack={closePerson}
          onChange={(fn) => updateMember(member.id, fn)}
          onOpenDay={(d) => setDayEdit({ who: member.id, key: ymd(d) })}
          onRemove={() => removeMember(member)}
        />
      ) : (
        <main key="crew" className="nsc-view nsc-page is-split nsc-split" style={{ padding: "4px 16px 0" }}>
          <ScreenTitle>Your watch</ScreenTitle>
          {/* On an iPad: the watch calendar pinned on the left, the people and totals beside it. */}
          <div className="is-pinned">
            <Card tone="sky" style={{ padding: 8 }}>
              <PeriodNav period={period} onShift={onShiftPeriod} style={{ padding: "12px 12px 4px" }} />
              <div style={{ padding: "8px 12px 16px" }}>
                {/* Until the watch has shifts; after that the calendar starts higher. */}
                {Object.keys(crew.entries).length === 0 && <div style={{ fontSize: 14, color: "var(--ink-dim)", lineHeight: 1.5, marginBottom: 14 }}>
                  The shifts everyone on the watch works. Each person starts from this calendar; open a person to mark their leave, swaps or extra shifts.
                </div>}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  <button onClick={() => setFillOpen(true)} style={crewToolBtn}>Fill rotation</button>
                  <button onClick={copyMine} style={crewToolBtn}>Copy my shifts</button>
                  {periodDays(period).some((d) => crew.entries[ymd(d)]) && <button onClick={clearCrew} style={crewToolBtn}>Clear</button>}
                </div>
              </div>
              <div className="nsc-inset" style={{ padding: "10px 6px 12px" }}>
                <Calendar compact period={period} entries={crew.entries} mode="basic" totals={crewTotals}
                  rotationAnchor={crew.rotations} onOpenDay={(d) => setDayEdit({ who: "crew", key: ymd(d) })} />
              </div>
              <div style={{ padding: "14px 12px 10px", fontSize: 14, color: "var(--ink-dim)" }}>
                <span className="mono" style={{ color: "var(--ink)" }}>{crewTotals.cal.am7}</span> 7AM ·{" "}
                <span className="mono" style={{ color: "var(--ink)" }}>{crewTotals.cal.pm3}</span> 3PM ·{" "}
                <span className="mono" style={{ color: "var(--ink)" }}>{crewTotals.cal.pm10}</span> 10PM ·{" "}
                {crewTotals.cal.sd > 0 && <><span className="mono" style={{ color: "var(--ink)" }}>{crewTotals.cal.sd}</span> SD ·{" "}</>}
                <span className="mono" style={{ color: "var(--ink)" }}>{fmtDur(crewTotals.totalHours, rates)}</span>
              </div>
            </Card>
          </div>

          <div>
            <CrewPeople crew={crew} rows={rows} period={period}
              onSort={(v) => setCrew((c) => ({ ...c, sortBy: v }))}
              onAdd={addMember} onOpen={showPerson} />

            {rows.length > 0 && (
              <CrewTotals snap={live} crew={crew} period={period} saveStatus={saveStatus}
                onDetails={(k, v) => setCrew((c) => ({ ...c, [k]: v }))}
                onSave={() => onSave(live)} />
            )}
          </div>
        </main>
      )}

      {editing && (
        <DayModal
          key={dayEdit.who}
          dayKey={dayEdit.key}
          onPrev={stepDay(dayEdit.key, -1, period, (key) => setDayEdit((d) => d && { ...d, key }))}
          onNext={stepDay(dayEdit.key, 1, period, (key) => setDayEdit((d) => d && { ...d, key }))}
          entry={editEntry || blankDay()}
          mode="basic"
          slot={rotationSlot(dayEdit.key, crew.rotations)}
          defaultDist={editing === "crew" ? "S" : editing.dist}
          onClose={() => setDayEdit(null)}
          onChange={onDayChange}
          onClear={onDayClear}
        />
      )}
      {fillOpen && (
        <CrewFillModal period={period} anchor={periodRotation(crew.rotations, period) || periodRotation(myRotation, period) || latestAnchor(crew.rotations) || latestAnchor(myRotation)}
          onApply={(key) => replacePeriod(rotationEntries(period, key, "S"), "Watch rotation filled", {
            rotate: (plan) => setRotationFrom(plan, period, key), keepHolidays: true,
          })}
          onClose={() => setFillOpen(false)} />
      )}
    </>
  );
}

const crewToolBtn = { ...ghostBtn(), padding: "12px 15px", fontSize: 14 };

/* "R. Marshall" → RM: a person's mark in the list. */
const initials = (name) => {
  const w = String(name || "").split(/[^\p{L}]+/u).filter(Boolean);
  return ((w[0]?.[0] || "?") + (w.length > 1 ? w[w.length - 1][0] : "")).toUpperCase();
};

/* ----- the list of people, with quick add ----- */
function CrewPeople({ crew, rows, period, onSort, onAdd, onOpen }) {
  const [name, setName] = useStateW("");
  const [empNo, setEmpNo] = useStateW("");
  const [rank, setRank] = useStateW("");
  const nameRef = useRefW(null);
  const taken = (no) => !!no && crew.members.some((m) => m.empNo && m.empNo.toLowerCase() === no.trim().toLowerCase());
  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) { nameRef.current?.focus(); return; }
    onAdd(name, empNo, rank);
    setName(""); setEmpNo(""); setRank("");
    nameRef.current?.focus();
  };
  // An employee number used twice is almost always a typo.
  const counts = {};
  for (const m of crew.members) if (m.empNo) counts[m.empNo.toLowerCase()] = (counts[m.empNo.toLowerCase()] || 0) + 1;

  return (
    <Card>
      <SectionHead
        title={`People${rows.length ? ` · ${rows.length}` : ""}`}
        subtitle="Same shift, each with their own pay and taxi"
        right={rows.length > 1 && (
          <SegToggle small options={[{ v: "name", l: "Name" }, { v: "empNo", l: "Emp. no." }]} value={crew.sortBy} onChange={onSort} />
        )}
      />

      {rows.length === 0 && (
        <div style={{ fontSize: 14, color: "var(--ink-dim)", lineHeight: 1.5, marginBottom: 16 }}>
          Add everyone on the watch by name and employee number. Each person's pay is worked out from the watch calendar above.
        </div>
      )}

      {rows.map(({ member: m, totals: t }, i) => {
        const diff = memberDiffKeys(m, period).length;
        const dupe = m.empNo && counts[m.empNo.toLowerCase()] > 1;
        return (
          <AnimatedRow key={m.id} index={i}>
            <button onClick={() => onOpen(m.id)} style={{
              display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "11px 0",
              background: "transparent", border: "none", borderTop: i ? "1px solid var(--line-soft)" : "none",
              color: "var(--ink)", cursor: "pointer", textAlign: "left", fontFamily: "inherit",
              transition: "background 0.18s, var(--press)",
            }}>
              <span aria-hidden className="nsc-disc is-sky" style={{ fontSize: 15, fontWeight: 500 }}>{initials(m.name)}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 500, letterSpacing: "-0.01em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.name || "Unnamed"}</div>
                <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 2, lineHeight: 1.4 }}>
                  {m.rank && <>{m.rank} · </>}
                  {m.empNo ? <span className="mono" style={{ color: dupe ? "var(--warn)" : undefined }}>#{m.empNo}{dupe ? " (used twice)" : ""}</span> : "No emp. no."}
                  {" · "}{m.dist === "L" ? "Long" : "Short"} taxi
                  {diff > 0 && <> · {diff} day{diff === 1 ? "" : "s"} different</>}
                </div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div className="mono" style={{ fontSize: 16, fontWeight: 500 }}>{fmt(t.grand)}</div>
                <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 2 }}>{totalLabel(t, true)}</div>
              </div>
            </button>
          </AnimatedRow>
        );
      })}

      <form onSubmit={submit} style={{ marginTop: rows.length ? 6 : 4, paddingTop: 20, borderTop: "1px solid var(--line-soft)" }}>
        <h3 className="nsc-h" style={{ fontSize: 17, marginBottom: 14 }}>Add a person</h3>
        <CrewField inputRef={nameRef} label="Name" value={name} onChange={setName} placeholder="e.g. R. Marshall" capitalize="words" />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
          <CrewField label="Employee no." value={empNo} onChange={setEmpNo} placeholder="e.g. 10234" capitalize="characters" maxLength={30} />
          <CrewField label="Rank" value={rank} onChange={setRank} placeholder="e.g. L/Cpl" capitalize="words" maxLength={40} />
        </div>
        {taken(empNo) && <div style={{ fontSize: 13, color: "var(--warn)", marginTop: 6 }}>Someone on the watch already has this employee number.</div>}
        <button type="submit" style={{ ...accentBtn(), width: "100%", marginTop: 14 }}>Add to watch</button>
      </form>
    </Card>
  );
}

function CrewField({ label, value, onChange, placeholder, capitalize, inputRef, maxLength = 60 }) {
  return (
    <label style={{ display: "block", minWidth: 0 }}>
      <div className="label" style={{ marginBottom: 6 }}>{label}</div>
      <input ref={inputRef} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        autoComplete="off" autoCapitalize={capitalize} spellCheck={false} maxLength={maxLength}
        className="nsc-field" />
    </label>
  );
}

/* The ways out for a crew result, live or saved: Word record sheets, a CSV
   spreadsheet, or plain text to paste. */
function crewExports(snap) {
  return {
    word: () => downloadBlob(new Blob([crewDocx(snap)], { type: DOCX_TYPE }), crewDocxName(snap)),
    // The BOM tells Excel the file is UTF-8, so accented names survive.
    csv: () => downloadBlob(new Blob(["﻿" + crewCsv(snap.rows, snap.period)], { type: "text/csv" }), `watch-${snap.periodKey}.csv`),
    text: () => copyText(crewText(snap.rows, snap.period), "Watch summary copied"),
  };
}
const crewSum = (rows, f) => (rows || []).reduce((a, r) => a + (Number(r.totals?.[f]) || 0), 0);

/* ----- the whole crew: totals, the report and saving it ----- */
function CrewTotals({ snap, crew, period, saveStatus, onDetails, onSave }) {
  const rows = snap.rows;
  const allow = crewSum(rows, "allowanceSubtotal"), gross = crewSum(rows, "grand");
  const anyBase = rows.some((r) => Number(r.totals.baseSubtotal) > 0);
  const out = crewExports(snap);
  return (
    <Card>
      <SectionHead title="Watch totals" subtitle={`${rows.length} ${rows.length === 1 ? "person" : "people"} · ${snap.period}`} />
      <Row label="Allowances (SP1, SP2, meal, taxi)" value={fmt(allow)} />
      {anyBase && <Row label="Base pay + extra hours" value={fmt(gross - allow)} />}
      <Sub label={anyBase ? "Watch gross" : "Watch allowances"} value={fmt(gross)} />
      <SaveRow status={saveStatus} onSave={onSave} onCopy={out.text} />

      <div style={{ marginTop: 22, paddingTop: 20, borderTop: "1px solid var(--line-soft)" }}>
        <h3 className="nsc-h" style={{ fontSize: 17 }}>Record sheets</h3>
        <div style={{ fontSize: 14, color: "var(--ink-dim)", marginTop: 4, marginBottom: 14, lineHeight: 1.45 }}>
          One JFB Regular and Overtime Record Sheet per person, as a Word document on legal paper.
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
          <CrewField label="Watch name" value={crew.watch || ""} onChange={(v) => onDetails("watch", v)} placeholder="e.g. D WATCH" capitalize="characters" maxLength={30} />
          <CrewField label="Station" value={crew.station || ""} onChange={(v) => onDetails("station", v)} placeholder="e.g. Port Antonio" capitalize="words" maxLength={40} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, marginTop: 12 }}>
          <button onClick={out.word} style={{ ...accentBtn(), paddingInline: 8 }}>Word record sheets</button>
          <button onClick={out.csv} style={ghostBtn()}>Download CSV</button>
        </div>
        <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 12, lineHeight: 1.45 }}>
          {hasRotationIn(crew.rotations, period)
            ? "Shifts on the watch rotation go under Regular Time. Shifts outside it, or marked extra in the day, go under Overtime."
            : "No watch rotation is saved, so only shifts marked extra in the day go under Overtime. Use Fill rotation to split the rest."}
        </div>
      </div>
    </Card>
  );
}

/* ----- History: saved crews ----- */
function CrewHistory({ list, onDelete }) {
  const [openAt, setOpenAt] = useStateW(null);
  const sorted = useMemoW(() => [...list].sort((a, b) => b.periodKey.localeCompare(a.periodKey) || String(b.at).localeCompare(String(a.at))), [list]);
  // A deleted save folds away before it leaves the list (Undo is on the toast).
  const [isLeaving, remove] = useFoldAway(onDelete);
  return (
    <Card>
      <SectionHead title="Saved watches" subtitle={`${list.length} saved`} />
      {sorted.map((s, i) => {
        const open = openAt === s.at;
        const out = crewExports(s);
        return (
          <AnimatedRow key={s.at} index={i} leaving={isLeaving(s.at)}>
            <div style={{ borderTop: "1px solid var(--line-soft)" }}>
              <button onClick={() => setOpenAt(open ? null : s.at)} aria-expanded={open} className="nsc-fold-btn" style={{
                display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "15px 0",
                background: "transparent", border: "none", color: "var(--ink)", cursor: "pointer", textAlign: "left", fontFamily: "inherit",
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 16, fontWeight: 500, letterSpacing: "-0.01em" }}>{s.period}</div>
                  <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 2 }}>
                    {s.watch ? `${s.watch} · ` : ""}{s.rows.length} {s.rows.length === 1 ? "person" : "people"}
                  </div>
                </div>
                <span className="mono" style={{ fontSize: 16, fontWeight: 500 }}>{fmt(crewSum(s.rows, "grand"))}</span>
                <FoldChevron open={open} />
              </button>
              <Collapse open={open}>
                <div style={{ padding: "0 0 16px" }}>
                  {s.rows.map((r, j) => (
                    <div key={r.member.id || j} style={{ display: "flex", gap: 8, padding: "7px 0", fontSize: 14 }}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        {r.member.name || "Unnamed"}
                        <span style={{ color: "var(--ink-faint)" }}>{r.member.rank ? ` · ${r.member.rank}` : ""}{r.member.empNo ? ` · #${r.member.empNo}` : ""}</span>
                      </span>
                      <span className="mono">{fmt(r.totals.grand)}</span>
                    </div>
                  ))}
                  <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 8 }}>
                    Saved {fmtDate(new Date(s.at), { month: "short", day: "numeric", year: "numeric" })}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
                    <button onClick={out.word} style={accentBtn()}>Word sheets</button>
                    <button onClick={out.csv} style={ghostBtn()}>CSV</button>
                    <button onClick={out.text} style={ghostBtn()}>Copy summary</button>
                    <button onClick={() => remove(s.at)} style={{ ...ghostBtn(), color: "var(--holiday)" }}>Delete</button>
                  </div>
                </div>
              </Collapse>
            </div>
          </AnimatedRow>
        );
      })}
    </Card>
  );
}

/* ----- one person ----- */
function CrewPersonPage({ period, crew, member: m, dupe, rates, tax, onShiftPeriod, onBack, onChange, onOpenDay, onRemove }) {
  const entries = useMemoW(() => memberEntries(crew.entries, m), [crew.entries, m]);
  const t = useMemoW(() => memberTotals(crew.entries, m, period, rates, crew.rotations), [crew.entries, m, period, rates, crew.rotations]);
  const diffs = memberDiffKeys(m, period);
  const showNet = netApplies(t, tax);
  const net = showNet ? estimateNet(t, tax).net : null;
  const setPay = (k, v) => onChange((x) => ({ ...x, basePay: { ...x.basePay, [k]: sanitizeDecimal(v) } }));
  const matchCrew = (key) => onChange((x) => { const days = { ...x.days }; delete days[key]; return { ...x, days }; });
  const matchAll = () => {
    const before = m.days;
    onChange((x) => { const days = { ...x.days }; for (const k of diffs) delete days[k]; return { ...x, days }; });
    showToast("Matched to the watch", { action: { label: "Undo", onClick: () => onChange((x) => ({ ...x, days: before })) } });
  };
  const copySummary = () => {
    const who = (m.name || "Unnamed") + (m.empNo ? ` · #${m.empNo}` : "");
    copyText(who + "\n" + summaryText(t, periodLabel(period), net), "Summary copied");
  };

  return (
    <main className="nsc-view nsc-page is-split" style={{ padding: "4px 16px 0" }}>
      <div>
        {/* Back: a chevron and where it goes. */}
        <button onClick={onBack} style={{
          display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, padding: "0 20px 0 14px", borderRadius: 999,
          background: "var(--disc)", border: "none", color: "var(--ink)", fontSize: 15, fontWeight: 500, cursor: "pointer",
        }}><ChevronIcon dir="left" size={14} />Watch</button>
        <ScreenTitle style={{ paddingTop: 16, overflowWrap: "anywhere" }}>{m.name || "Unnamed"}</ScreenTitle>
      </div>

      {/* On an iPad: the calendar pinned on the left, the details and pay beside it. */}
      <div className="nsc-split">
        <div className="is-right">
          <Card>
            <SectionHead title="Details" subtitle="Saved as you type" />
            <CrewField label="Name" value={m.name} onChange={(v) => onChange((x) => ({ ...x, name: v.slice(0, 60) }))} capitalize="words" />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
              <CrewField label="Employee no." value={m.empNo} onChange={(v) => onChange((x) => ({ ...x, empNo: v.slice(0, 30) }))} capitalize="characters" maxLength={30} />
              <CrewField label="Rank" value={m.rank || ""} onChange={(v) => onChange((x) => ({ ...x, rank: v.slice(0, 40) }))} capitalize="words" maxLength={40} />
            </div>
            {dupe && <div style={{ fontSize: 13, color: "var(--warn)", marginTop: 6 }}>Someone else on the watch has this employee number.</div>}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 12, alignItems: "end" }}>
              <RateInput label="Monthly basic" unit="$" value={m.basePay.monthly} onChange={(v) => setPay("monthly", v)} />
              <RateInput label="Compulsory" unit="$" value={m.basePay.compulsory} onChange={(v) => setPay("compulsory", v)} />
            </div>
            <div className="label" style={{ margin: "12px 0 6px" }}>Taxi distance</div>
            <SegToggle full options={[{ v: "S", l: "Short" }, { v: "L", l: "Long" }]} value={m.dist} onChange={(v) => onChange((x) => ({ ...x, dist: v }))} />
            <div style={{ fontSize: 13, color: "var(--ink-faint)", marginTop: 10, lineHeight: 1.45 }}>
              Leave the monthly basic blank to work out allowances only.
            </div>
          </Card>
        </div>

        <div className="is-left is-pinned">
          <Card tone="sky" style={{ padding: 8 }}>
            <PeriodNav period={period} onShift={onShiftPeriod} style={{ padding: "12px 12px 4px" }} />
            <div style={{ padding: "8px 12px 16px", fontSize: 14, color: "var(--ink-dim)", lineHeight: 1.45 }}>
              The watch's shifts, plus {m.name ? `${m.name}'s` : "this person's"} own changes. Tap a day to mark leave, a swap or an extra shift.
            </div>
            <div className="nsc-inset" style={{ padding: "10px 6px 12px" }}>
              <Calendar compact period={period} entries={entries} mode="basic" totals={t} rotationAnchor={crew.rotations} onOpenDay={onOpenDay} />
            </div>
            {diffs.length > 0 && (
              <div style={{ padding: "14px 12px 8px" }}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                  <span className="label">Different from the watch</span>
                  {diffs.length > 1 && <button onClick={matchAll} style={linkBtn(13)}>Match all</button>}
                </div>
                {diffs.map((k) => (
                  <div key={k} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", fontSize: 14 }}>
                    <span style={{ width: 92, flexShrink: 0, color: "var(--ink-dim)" }}>{fmtDate(fromYmd(k), { weekday: "short", month: "short", day: "numeric" })}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      {crewDayText(crew.entries[k])}<To /><strong style={{ fontWeight: 600 }}>{crewDayText(m.days[k])}</strong>
                    </span>
                    <button onClick={() => matchCrew(k)} style={{ ...linkBtn(13), whiteSpace: "nowrap" }}>Match watch</button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="is-right">
          <Card>
            <div className="label">{totalLabel(t)}</div>
            <div className="nsc-total is-wide" style={{ marginTop: 10 }}>
              <AnimatedNumber value={t.grand} format={fmt} cents />
            </div>
            {t.grand > 0 && <div style={{ marginTop: 20 }}><SplitBar totals={t} /></div>}
            <div style={{ marginTop: 12 }}>
              <Row label={`SP1 · ${t.cal.pm3} × 3PM`} value={fmt(t.sp1)} />
              <Row label={`SP2 · ${t.cal.pm10} × 10PM`} value={fmt(t.sp2)} />
              <Row label="Meal" value={fmt(t.meal)} />
              <Row label={`Taxi · ${m.dist === "L" ? "Long" : "Short"}`} value={fmt(t.taxi)} />
              <Sub label="Allowances" value={fmt(t.allowanceSubtotal)} />
              {t.baseSubtotal > 0 && (
                <>
                  <Row label="Monthly basic + compulsory" value={fmt(t.baseSubtotal)} />
                  <Row label={`Holiday ×2 · ${fmtDur(t.holidayHours, rates)}`} value={fmt(t.holidayPay)} />
                  <Row label={`Overtime ×1.5 · ${fmtDur(t.otHours, rates)}`} value={fmt(t.overtimePay)} />
                </>
              )}
              <Row label="Total hours" value={fmtDur(t.totalHours, rates)} faint />
              {t.extraShifts > 0 && <Row label={`Extra shifts ×${t.extraShifts}`} value={fmtHM(t.extraHours)} faint />}
              {t.sdOtHours > 0 && <Row label="Overtime after Straight Day" value={fmtHM(t.sdOtHours)} faint />}
              {net != null && <Sub label="Estimated net" value={fmt(net)} />}
            </div>
            <DutySummary totals={t} style={{ marginTop: 10 }} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, marginTop: 14 }}>
              <button onClick={copySummary} style={ghostBtn()}>Copy summary</button>
              <button onClick={onRemove} style={{ ...ghostBtn(), paddingInline: 8, color: "var(--holiday)" }}>Remove from watch</button>
            </div>
          </Card>
          <ShiftBreakdown totals={t} onOpenDay={onOpenDay} />
        </div>
      </div>
    </main>
  );
}

/* A day's shifts in a few characters: "3PM", "7AM VL", "SD (OT) +2h 30m",
   or "Off". An overtime mark set by hand and the overtime after a Straight
   Day show too, so a day that differs only by them says how. */
function crewDayText(e) {
  if (!hasShifts(e)) return "Off";
  return SHIFTS.filter((s) => e[s.k]).map((s) => {
    const d = shiftDuty(e, s.k);
    const ot = otSet(e, s.k);
    const after = s.k === "sd" ? sdOtHours(e) : 0;
    return s.label + (d ? ` ${DUTY_TYPES[d].code}` : "")
      + (ot == null ? "" : ot ? " (OT)" : " (not OT)")
      + (after > 0 ? ` +${fmtHM(after)}` : "");
  }).join(" + ");
}

/* Fill the crew's period with the rotation: the same picker as Home. */
function CrewFillModal({ period, anchor, onApply, onClose }) {
  const dismiss = useModalDismiss(onClose);
  const [key, setKey] = useStateW(() => am7InPeriod(period, anchor) || ymd(period.start));
  return (
    <ModalFrame dismiss={dismiss} sheet label="Fill the watch rotation">
      <ModalHead title="Fill the watch rotation" onClose={dismiss.close} />
      <RotationPicker period={period} value={key} onChange={setKey} />
      <div style={{ fontSize: 13, color: "var(--ink-dim)", marginTop: 10, lineHeight: 1.45 }}>
        Replaces the watch's shifts for this period. Each person's own changes are kept.
      </div>
      <div className="nsc-sheet-actions">
        <button onClick={dismiss.close} style={ghostBtn()}>Cancel</button>
        <button onClick={() => { onApply(key); dismiss.close(); }} style={{ ...accentBtn(), flex: 1 }}>Fill rotation</button>
      </div>
    </ModalFrame>
  );
}

Object.assign(window, { CrewView, CrewHistory });
