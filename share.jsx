/* share.jsx — render snapshot as PNG image for sharing */

// The app's own type: San Francisco on Apple devices, Geist elsewhere.
const SANS = '-apple-system, "SF Pro Display", "Geist", system-ui, sans-serif';
const FIG = '-apple-system, "SF Pro Text", "Geist", system-ui, sans-serif';

function renderSnapshotCanvas(snap, theme = "dark") {
  // Legacy/imported snapshots may lack totals; draw zeros rather than throw.
  snap = { ...snap, totals: snap.totals || {} };
  if (theme === "auto") {
    const prefersLight = typeof window !== "undefined" && window.matchMedia
      && window.matchMedia("(prefers-color-scheme: light)").matches;
    theme = prefersLight ? "light" : "dark";
  }
  const isDark = theme !== "light";
  const colors = isDark ? {
    bg: "#0b0d10",
    card: "#14171b",
    line: "#282d34",
    ink: "#f2f4f6",
    dim: "#a9b0b9",
    faint: "#8a929c",
    sp1: "#72aeea",
    sp2: "#ae9bea",
    am: "#74c391",
    partBase: "#d5dae0",
    partAllow: "#75808d",
    partExtra: "#f2ab4c",
  } : {
    bg: "#f2f3f5",
    card: "#ffffff",
    line: "#e1e5ea",
    ink: "#12171d",
    dim: "#535c67",
    faint: "#68717c",
    sp1: "#1c63b3",
    sp2: "#6446b4",
    am: "#1d7543",
    partBase: "#16243d",
    partAllow: "#93a1b5",
    partExtra: "#e0912f",
  };
  // The shift colours, as on the calendar.
  colors.shift = isDark
    ? { am7: colors.am, pm3: colors.sp1, pm10: colors.sp2, sd: "#62bcc6", extra: "#f2ab4c" }
    : { am7: colors.am, pm3: colors.sp1, pm10: colors.sp2, sd: "#0b6f80", extra: "#a35600" };

  // Laid out twice: once on a scratch canvas to see how tall it runs (a
  // period with extra shifts and leave has more lines), then for real at
  // that height. Never shorter than the 4:5 card it has always been.
  const W = 1080;
  const scratch = document.createElement("canvas");
  scratch.width = 1;
  scratch.height = 1;
  const H = Math.max(1350, paintSnapshot(scratch.getContext("2d"), snap, colors, W, 1350));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  paintSnapshot(canvas.getContext("2d"), snap, colors, W, H);
  return canvas;
}

/* Draw the saved result at W × H. Returns the height it needs. */
function paintSnapshot(ctx, snap, colors, W, H) {
  // bg
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, W, H);

  // outer card
  const pad = 60;
  drawRoundedRect(ctx, pad, pad, W - 2 * pad, H - 2 * pad, 40);
  ctx.fillStyle = colors.card;
  ctx.fill();
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 2;
  ctx.stroke();

  // header
  ctx.textBaseline = "top";
  ctx.fillStyle = colors.ink;
  ctx.font = `600 34px ${SANS}`;
  ctx.fillText(snap.period, pad + 50, pad + 54);
  // Same taxi wording as the app (Short / Long / Varies).
  const taxi = snap.mode === "advanced" ? "Taxi varies" : snap.basicDistance === "L" ? "Long taxi" : "Short taxi";
  ctx.fillStyle = colors.faint;
  ctx.font = `400 26px ${SANS}`;
  ctx.fillText("Night Shift Calculator · " + taxi, pad + 50, pad + 102);

  // the total
  const chipY = pad + 190;
  ctx.fillStyle = colors.dim;
  ctx.font = `400 28px ${SANS}`;
  // What the number actually is: gross only when a monthly basic was set.
  ctx.fillText(totalLabel(snap.totals), pad + 50, chipY);
  ctx.fillStyle = colors.ink;
  ctx.font = `600 96px ${FIG}`;
  ctx.fillText(fmt(snap.totals.grand), pad + 46, chipY + 42);

  // breakdown sections
  let y = chipY + 196;
  y = drawSection(ctx, "Base pay", snap.totals.baseSubtotal, pad + 50, y, W - 2 * pad - 100, colors.partBase, colors);
  drawLine(ctx, "Monthly basic", fmt(snap.totals.monthlyBasic), pad + 70, y, W - 2 * pad - 120, colors); y += 38;
  drawLine(ctx, "Compulsory assignment", fmt(snap.totals.compulsory), pad + 70, y, W - 2 * pad - 120, colors); y += 54;

  y = drawSection(ctx, "Allowances", snap.totals.allowanceSubtotal, pad + 50, y, W - 2 * pad - 100, colors.partAllow, colors);
  drawLine(ctx, "SP1, 3PM", fmt(snap.totals.sp1), pad + 70, y, W - 2 * pad - 120, colors); y += 38;
  drawLine(ctx, "SP2, 10PM", fmt(snap.totals.sp2), pad + 70, y, W - 2 * pad - 120, colors); y += 38;
  drawLine(ctx, "Meal", fmt(snap.totals.meal), pad + 70, y, W - 2 * pad - 120, colors); y += 38;
  drawLine(ctx, "Taxi", fmt(snap.totals.taxi), pad + 70, y, W - 2 * pad - 120, colors); y += 54;

  y = drawSection(ctx, "Extra hours", snap.totals.extraSubtotal, pad + 50, y, W - 2 * pad - 100, colors.partExtra, colors);
  const hrs = (n) => (inMinutes(snap.totals.rates) ? fmtHM(n) : `${fmtH(n)}h`);
  drawLine(ctx, `Holiday hours · ${hrs(snap.totals.holidayHours)}`, fmt(snap.totals.holidayPay), pad + 70, y, W - 2 * pad - 120, colors); y += 38;
  drawLine(ctx, `Overtime hours · ${hrs(snap.totals.otHours)}`, fmt(snap.totals.overtimePay), pad + 70, y, W - 2 * pad - 120, colors); y += 54;

  // Leave and exchanges: a record only (their effect is already in the
  // totals above). One line each; the image grows to fit them.
  const plural = (n) => `${n} shift${n === 1 ? "" : "s"}`;
  const extraN = Number(snap.totals.extraShifts) || 0;
  const sdOt = Number(snap.totals.sdOtHours) || 0;
  const leaveN = Number(snap.totals.leaveShifts) || 0;
  const exchN = Number(snap.totals.exchangedShifts) || 0;
  const coverN = Number(snap.totals.duties?.exchangeFor) || 0;
  const notes = [
    extraN > 0 && [`Extra shifts · ${plural(extraN)} · ${fmtHM(snap.totals.extraHours)}`, "in total hours"],
    sdOt > 0 && [`OT after Straight Day · ${fmtHM(sdOt)}`, "in total hours"],
    leaveN > 0 && [`On leave · ${plural(leaveN)} · ${hrs(snap.totals.leaveHours)}`, "no allowance"],
    exchN > 0 && [`Exchange leave · ${plural(exchN)}`, "not paid"],
    coverN > 0 && [`Exchange for · ${plural(coverN)}`, "paid as normal"],
  ].filter(Boolean);
  for (const [label, value] of notes) {
    drawLine(ctx, label, value, pad + 70, y, W - 2 * pad - 120, colors);
    y += 38;
  }

  // Shifts per type, and each extra shift by date (a saved result from
  // before the shift log was kept has none to show).
  const log = Array.isArray(snap.totals.shifts) ? snap.totals.shifts : [];
  if (log.length) {
    if (notes.length) y += 12;
    const b = shiftBreakdown(log);
    const dur = (n) => fmtDur(n, snap.totals.rates);
    y = drawSection(ctx, "Shifts", `${b.total.n} · ${dur(b.total.hours)}`, pad + 50, y, W - 2 * pad - 100, colors.faint, colors);
    for (const r of b.rows) {
      if (!r.n) continue;
      drawSwatch(ctx, pad + 70, y, colors.shift[r.k]);
      const bits = [`${SHIFT_LABEL[r.k]} × ${r.n}`, r.extra && `${r.extra} extra`, r.hol > 0 && `${dur(r.hol)} holiday`].filter(Boolean);
      drawLine(ctx, bits.join(" · "), dur(r.hours), pad + 92, y, W - 2 * pad - 142, colors);
      y += 38;
    }
    if (b.after.days) {
      drawLine(ctx, `OT after Straight Day · ${b.after.days} day${b.after.days === 1 ? "" : "s"}`, dur(b.after.hours), pad + 92, y, W - 2 * pad - 142, colors);
      y += 38;
    }
    const extras = log.filter((s) => s.extra);
    if (extras.length) {
      y += 8;
      ctx.fillStyle = colors.faint;
      ctx.font = `600 20px ${FIG}`;
      ctx.fillText("Extra shifts", pad + 70, y);
      y += 34;
      const MAX = 10;
      for (const s of extras.slice(0, extras.length > MAX ? MAX - 1 : MAX)) {
        const d = fromYmd(s.date);
        drawSwatch(ctx, pad + 70, y, colors.shift.extra);
        const day = fmtDate(d, { weekday: "short", month: "short", day: "numeric" });
        drawLine(ctx, `${day} · ${SHIFT_LABEL[s.k]} · ${shiftSpan(s)}`, dur(s.hours), pad + 92, y, W - 2 * pad - 142, colors);
        y += 38;
      }
      if (extras.length > MAX) {
        drawLine(ctx, `and ${extras.length - (MAX - 1)} more`, "", pad + 92, y, W - 2 * pad - 142, colors);
        y += 38;
      }
    }
  }
  const needed = y + 40 + pad + 60;

  // footer
  ctx.fillStyle = colors.faint;
  ctx.font = `500 20px ${FIG}`;
  ctx.textAlign = "center";
  ctx.fillText("Night Shift Calculator · Estimate only · Saved " + fmtDate(new Date(snap.at), { month: "short", day: "numeric", year: "numeric" }), W / 2, H - pad - 60);
  ctx.textAlign = "left";

  return needed;
}

/* A shift's colour mark beside its line. */
function drawSwatch(ctx, x, y, color) {
  drawRoundedRect(ctx, x, y + 3, 6, 20, 3);
  ctx.fillStyle = color;
  ctx.fill();
}

/* A part of the pay: a rule across, its colour mark and name, its subtotal. */
function drawSection(ctx, label, subtotal, x, y, w, accent, colors) {
  ctx.fillStyle = colors.line;
  ctx.fillRect(x, y, w, 2);
  drawRoundedRect(ctx, x, y + 27, 14, 14, 4);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.fillStyle = colors.ink;
  ctx.font = `600 28px ${SANS}`;
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + 28, y + 35);
  ctx.font = `600 28px ${FIG}`;
  ctx.textAlign = "right";
  // A money subtotal, or a figure already in words ("24 · 191h").
  ctx.fillText(typeof subtotal === "string" ? subtotal : fmt(subtotal), x + w, y + 35);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  return y + 68;
}

function drawLine(ctx, label, value, x, y, w, colors) {
  ctx.fillStyle = colors.dim;
  ctx.font = `400 24px ${SANS}`;
  ctx.fillText(label, x, y);
  ctx.fillStyle = colors.ink;
  ctx.font = `400 24px ${FIG}`;
  ctx.textAlign = "right";
  ctx.fillText(value, x + w, y);
  ctx.textAlign = "left";
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function downloadSnapshotImage(snap, theme) {
  const canvas = renderSnapshotCanvas(snap, theme);
  canvas.toBlob((blob) => {
    if (blob) downloadBlob(blob, `night-shift-${snap.periodKey || "snapshot"}.png`);
  }, "image/png");
}

/* Safari only allows clipboard.write() during the tap itself, so it's
   called straight away with a promise of the PNG rather than after the
   canvas has been encoded (which Safari rejects as not user-initiated). */
async function copySnapshotImage(snap, theme) {
  if (!navigator.clipboard?.write || !window.ClipboardItem) throw new Error("Clipboard image not supported");
  const png = new Promise((resolve, reject) => {
    renderSnapshotCanvas(snap, theme).toBlob((b) => (b ? resolve(b) : reject(new Error("No image"))), "image/png");
  });
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}

Object.assign(window, { renderSnapshotCanvas, downloadSnapshotImage, copySnapshotImage });
