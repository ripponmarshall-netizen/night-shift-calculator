/* templates.jsx — save/apply/manage day-of-week templates */
const { useState: useStateT } = React;

const DAY_NAMES = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

function TemplatesModal({ templates, onSave, onDelete, onApply, currentEntries, period, onClose }) {
  const dismiss = useModalDismiss(onClose);
  const { close } = dismiss;
  const [mode, setMode] = useStateT("apply"); // apply | save
  const [selected, setSelected] = useStateT(templates[0]?.id || null);
  const [newName, setNewName] = useStateT("");
  const [preserve, setPreserve] = useStateT(true);

  // Deleting the chosen template falls back to the first one left.
  const selectedTpl = templates.find((t) => t.id === selected) || templates[0] || null;
  const [isLeaving, removeTpl] = useFoldAway(onDelete);

  const saveCurrent = () => {
    const dows = extractTemplateFromWeek(currentEntries, period);
    if (Object.keys(dows).length === 0) {
      showToast("Add some shifts to the calendar first, then save them as a template");
      return;
    }
    const tpl = {
      id: "tpl-" + Date.now().toString(36),
      name: newName.trim() || `Template · ${new Date().toLocaleDateString()}`,
      days: dows,
      createdAt: new Date().toISOString(),
    };
    onSave(tpl);
    showToast(`Saved ${tpl.name}`);
    setSelected(tpl.id);
    setNewName("");
    setMode("apply");
  };

  return (
    <ModalFrame dismiss={dismiss} sheet tall label="Templates">
        <ModalHead title="Weekly templates" onClose={close} />

        <div style={{ marginBottom: 14 }}>
          <SegToggle
            options={[{ v: "apply", l: "Apply" }, { v: "save", l: "Save current week" }]}
            value={mode}
            onChange={setMode}
          />
        </div>

        {mode === "apply" ? (
          <>
            {templates.length === 0 ? (
              <div style={{
                padding: "20px 8px 8px", textAlign: "center",
                color: "var(--ink-dim)",
              }}>
                <span className="nsc-disc is-lav" style={{ width: 64, height: 64, marginBottom: 14 }}><LineIcon name="doc" size={28} /></span>
                <div className="nsc-h" style={{ color: "var(--ink)", marginBottom: 6 }}>No templates saved yet</div>
                <div style={{ fontSize: 14, color: "var(--ink-dim)", lineHeight: 1.5, maxWidth: 320, margin: "0 auto 18px" }}>
                  Fill in a typical week on the calendar, then save it here to reuse in any period.
                </div>
                <button onClick={() => setMode("save")} style={primaryBtn()}>Save current week</button>
              </div>
            ) : (
              <>
                <div style={{ display: "flex", flexDirection: "column", marginBottom: 4 }}>
                  {templates.map((t, i) => (
                    <AnimatedRow key={t.id} index={i} leaving={isLeaving(t.id)}>
                      <TemplateRow t={t} active={t.id === selectedTpl?.id} onSelect={() => setSelected(t.id)} onDelete={() => removeTpl(t.id)} />
                    </AnimatedRow>
                  ))}
                </div>

                {selectedTpl && (
                  <>
                    <label style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer", padding: "4px 0", marginTop: 6 }}>
                      <span style={{ fontSize: 15, flex: 1 }}>Keep days that already have shifts</span>
                      <input type="checkbox" className="nsc-switch" checked={preserve} onChange={(e) => setPreserve(e.target.checked)} />
                    </label>
                    <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
                      <button onClick={close} style={ghostBtn()}>Cancel</button>
                      <button onClick={() => { onApply(selectedTpl, { preserve }); showToast(`Applied ${selectedTpl.name}`); close(); }} style={{ ...accentBtn(), flex: 1 }}>
                        Apply to this period
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <div className="label" style={{ marginBottom: 6 }}>This period's typical week</div>
            <TemplatePreview dows={extractTemplateFromWeek(currentEntries, period)} />
            <div className="label" style={{ margin: "18px 0 8px" }}>Name</div>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Standard rotation"
              aria-label="Template name" className="nsc-field"
            />
            <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
              <button onClick={close} style={ghostBtn()}>Cancel</button>
              <button onClick={saveCurrent} style={{ ...accentBtn(), flex: 1 }}>Save template</button>
            </div>
          </>
        )}
    </ModalFrame>
  );
}

function TemplateRow({ t, active, onSelect, onDelete }) {
  return (
    <div onClick={onSelect} role="radio" aria-checked={active} tabIndex={0}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onSelect(); } }}
      style={{
      padding: "10px 12px 12px", marginBottom: 8,
      borderRadius: "var(--r-tile)",
      background: active ? "var(--mint)" : "var(--fill)",
      cursor: "pointer",
      display: "flex", flexDirection: "column", gap: 10,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{
          width: 20, height: 20, marginLeft: 4, flexShrink: 0, borderRadius: "50%",
          border: `2px solid ${active ? "var(--accent)" : "var(--ink-faint)"}`,
          background: active ? "var(--accent)" : "transparent",
          position: "relative",
        }}>
          {active && <span style={{ position: "absolute", inset: 4, borderRadius: "50%", background: "var(--accent-ink)" }} />}
        </span>
        <span style={{ fontSize: 16, fontWeight: 500, flex: 1, minWidth: 0 }}>{t.name}</span>
        <button onClick={async (e) => {
          e.stopPropagation();
          if (await askConfirm({ title: `Delete "${t.name}"?`, body: "Shifts already on your calendar aren't affected.", confirmLabel: "Delete", danger: true })) onDelete();
        }}
          style={bareBtn()}
          aria-label="Delete template"><XIcon /></button>
      </div>
      <TemplatePreview dows={t.days} small />
    </div>
  );
}

function TemplatePreview({ dows, small }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
      {[0,1,2,3,4,5,6].map((dow) => {
        const t = dows[dow];
        const has = hasShifts(t);
        return (
          <div key={dow} style={{
            padding: small ? 4 : 6,
            background: has ? (small ? "var(--on-tone)" : "var(--fill)") : "transparent",
            borderRadius: 12,
            display: "flex", flexDirection: "column", gap: 2,
            minHeight: small ? 40 : 50,
          }}>
            <div className="mono" style={{ fontSize: small ? 11 : 12, color: "var(--ink-faint)", textAlign: "center" }}>{DAY_NAMES[dow]}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, justifyContent: "flex-end" }}>
              {t?.am7 && <div style={{ height: 6, background: "var(--am-mark)", borderRadius: 3 }} />}
              {t?.pm3 && <div style={{ height: 6, background: "var(--sp1-mark)", borderRadius: 3 }} />}
              {t?.pm10 && <div style={{ height: 6, background: "var(--sp2-mark)", borderRadius: 3 }} />}
              {t?.sd && <div style={{ height: 6, background: "var(--sd-mark)", borderRadius: 3 }} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

Object.assign(window, { TemplatesModal });
