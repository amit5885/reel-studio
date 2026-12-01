// Data blocks — bars, gauge, scale, crowd, tracker
import { W, clamp, lerp, spring, pendulum, ease, rgba, fmtNum, mix, rng } from '../core.mjs';
import { font, rr, card, icon, stripRich, layoutRich } from '../draw.mjs';

const itemAt = (p, i, step = 0.14) => (p.items?.[i]?.at ?? (p.at || 0) + i * (p.stagger ?? step));

export const bars = {
  doc: 'Horizontal bar comparison. Bars grow with overshoot; the highlight bar is in accent colour.',
  params: '{ items:[{label, value, highlight?, at?}], at=0, stagger=0.14, prefix, suffix, decimals, compact, y=740, title? }',
  draw(ctx, p, env) {
    const { S, t } = env; const items = p.items || [];
    const max = p.max || Math.max(...items.map(i => i.value)) || 1;
    const rowH = Math.min(170, 860 / Math.max(1, items.length));
    const top = (p.y ?? 740) - (rowH * items.length) / 2;
    if (p.title) {
      const a = spring(t - (p.at || 0), 'snappy');
      ctx.save(); ctx.globalAlpha = clamp(a); ctx.font = font(S, 'sans', 50, 800); ctx.fillStyle = S.sub; ctx.textAlign = 'left';
      ctx.fillText(stripRich(p.title), 90, top - 40); ctx.restore();
    }
    items.forEach((it, i) => {
      const at = itemAt(p, i), s = spring(t - at, 'pop'); if (s <= 0) return;
      const y = top + i * rowH, barW = 860 * (it.value / max) * s;
      const col = it.highlight ? (it.color || S.accent) : mix(S.ink, S.bg, 0.72);
      ctx.save(); ctx.globalAlpha = clamp(s * 3);
      ctx.font = font(S, 'sans', 46, 700); ctx.fillStyle = it.highlight ? S.ink : S.sub; ctx.textAlign = 'left';
      ctx.fillText(stripRich(it.label), 90, y + 44);
      if (S.shadow === 'hard') { ctx.fillStyle = S.line; rr(ctx, 98, y + 70, Math.max(24, barW), rowH * 0.42, 14); ctx.fill(); }
      if (S.glow && it.highlight) { ctx.shadowColor = col; ctx.shadowBlur = 40; }
      ctx.fillStyle = col; rr(ctx, 90, y + 62, Math.max(24, barW), rowH * 0.42, 14); ctx.fill();
      ctx.shadowBlur = 0;
      if (S.outline) { ctx.lineWidth = 4; ctx.strokeStyle = S.line; rr(ctx, 90, y + 62, Math.max(24, barW), rowH * 0.42, 14); ctx.stroke(); }
      const v = lerp(0, it.value, ease.outExpo(clamp((t - at) / 0.8)));
      ctx.font = font(S, 'display', 64); ctx.textAlign = 'right'; ctx.fillStyle = it.highlight ? (it.color || S.accent) : S.ink;
      ctx.fillText(it.display || fmtNum(v, { decimals: p.decimals || 0, compact: p.compact, prefix: p.prefix || '', suffix: p.suffix || '' }), 950, y + 44);
      ctx.restore();
    });
  },
  cues: p => (p.items || []).map((it, i) => ({ t: itemAt(p, i), sfx: it.highlight ? 'pop2' : 'tick' })),
};

export const gauge = {
  doc: 'Semicircle meter. The needle swings past the value and settles like a real needle.',
  params: '{ value:0..1, valueText?, label?, at=0, y=800, zones:["good","warn","bad"] }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0, cy = p.y ?? 800, R = 380;
    const a = spring(t - at, 'pop'); if (a <= 0) return;
    ctx.save(); ctx.globalAlpha = clamp(a * 2); ctx.translate(W / 2, cy); ctx.scale(lerp(0.7, 1, a), lerp(0.7, 1, a));
    const zones = (p.zones || ['good', 'warn', 'bad']).map(z => S[z] || z);
    zones.forEach((c, i) => {
      ctx.beginPath(); ctx.lineWidth = 70; ctx.lineCap = 'butt'; ctx.strokeStyle = c;
      const a0 = Math.PI + (i / zones.length) * Math.PI + 0.02, a1 = Math.PI + ((i + 1) / zones.length) * Math.PI - 0.02;
      ctx.arc(0, 0, R, a0, a0 + (a1 - a0) * clamp((t - at - i * 0.08) / 0.3)); ctx.stroke();
    });
    if (S.outline) { ctx.lineWidth = 5; ctx.strokeStyle = S.line; ctx.beginPath(); ctx.arc(0, 0, R + 37, Math.PI, 0); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, R - 37, Math.PI, 0); ctx.stroke(); }
    for (let k = 0; k <= 10; k++) { const ang = Math.PI + (k / 10) * Math.PI; ctx.strokeStyle = rgba(S.ink, 0.5); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(Math.cos(ang) * (R - 70), Math.sin(ang) * (R - 70)); ctx.lineTo(Math.cos(ang) * (R - 92), Math.sin(ang) * (R - 92)); ctx.stroke(); }
    const target = clamp(p.value ?? 0.5);
    const sweep = spring(t - at - 0.15, 'bouncy');
    const ang = Math.PI + Math.PI * clamp(target * sweep, -0.03, 1.03) + pendulum(t - at - 0.9, 0.04, 2.2, 3);
    ctx.rotate(ang);
    ctx.fillStyle = S.ink; ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(R - 30, 0); ctx.lineTo(0, 14); ctx.closePath(); ctx.fill();
    ctx.rotate(-ang);
    ctx.fillStyle = S.ink; ctx.beginPath(); ctx.arc(0, 0, 30, 0, 6.283); ctx.fill();
    ctx.fillStyle = S.bg; ctx.beginPath(); ctx.arc(0, 0, 12, 0, 6.283); ctx.fill();
    ctx.textAlign = 'center';
    if (p.valueText || p.value != null) {
      ctx.font = font(S, 'display', 150); ctx.fillStyle = S.ink;
      ctx.fillText(p.valueText || Math.round(target * 100 * sweep) + '%', 0, 175);
    }
    if (p.label) { ctx.font = font(S, 'sans', 50, 700); ctx.fillStyle = S.sub; ctx.fillText(stripRich(p.label), 0, 255); }
    ctx.restore();
  },
  cues: p => [{ t: p.at || 0, sfx: 'swish' }, { t: (p.at || 0) + 0.55, sfx: 'tick' }],
};

export const scale = {
  doc: 'Balance scale that tips toward the heavier side with a damped wobble. Use for trade-offs ("cost vs time").',
  params: '{ left:{label, weight, icon?}, right:{label, weight, icon?}, at=0, tipAt?, y=760 }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0, tipAt = p.tipAt ?? at + 0.7, cy = p.y ?? 760;
    const a = spring(t - at, 'pop'); if (a <= 0) return;
    const lw = p.left?.weight ?? 1, rw = p.right?.weight ?? 1;
    const target = clamp((rw - lw) / Math.max(1, lw + rw) * 1.4, -1, 1) * 0.3;
    const ang = t < tipAt ? pendulum(t - at, 0.05, 1.4, 2.5) : target * spring(t - tipAt, 'bouncy');
    ctx.save(); ctx.globalAlpha = clamp(a * 2); ctx.translate(520, cy); ctx.scale(lerp(0.8, 1, a), lerp(0.8, 1, a));
    // stand
    ctx.fillStyle = S.ink; ctx.beginPath(); ctx.moveTo(-26, -10); ctx.lineTo(26, -10); ctx.lineTo(70, 420); ctx.lineTo(-70, 420); ctx.closePath(); ctx.fill();
    rr(ctx, -170, 410, 340, 36, 18); ctx.fill();
    // beam
    ctx.save(); ctx.rotate(ang);
    ctx.fillStyle = S.ink; rr(ctx, -345, -22, 690, 30, 15); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -8, 30, 0, 6.283); ctx.fillStyle = S.accent; ctx.fill();
    for (const side of [-1, 1]) {
      const bx = side * 320, by = -8;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(-ang);
      ctx.strokeStyle = S.ink; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-110, 190); ctx.moveTo(0, 0); ctx.lineTo(110, 190); ctx.stroke();
      ctx.fillStyle = S.ink; ctx.beginPath(); ctx.ellipse(0, 192, 135, 22, 0, 0, Math.PI); ctx.fill();
      const d = side < 0 ? p.left : p.right;
      if (d) {
        const heavy = side < 0 ? lw > rw : rw > lw;
        const cw = 270, ch = 150;
        card(ctx, S, -cw / 2, 190 - ch - 10, cw, ch, { fill: heavy ? S.accent : S.card, r: 22 });
        ctx.textAlign = 'center'; ctx.fillStyle = heavy ? '#fff' : S.cardInk;
        if (d.icon) icon(ctx, d.icon, 0, 190 - ch + 36, 56, heavy ? '#fff' : S.cardInk);
        ctx.font = font(S, 'sans', d.icon ? 50 : 58, 900); ctx.fillText(stripRich(d.label), 0, 190 - 10 - (d.icon ? 24 : 50));
      }
      ctx.restore();
    }
    ctx.restore(); ctx.restore();
  },
  cues: p => [{ t: p.at || 0, sfx: 'pop' }, { t: (p.tipAt ?? (p.at || 0) + 0.7) + 0.08, sfx: 'thud', kick: 0.3 }],
};

export const crowd = {
  doc: 'Grid of people that ripples in; some turn accent-coloured. Use for "1 in 5 people…", market size, audience.',
  params: '{ total=40, highlight=8, cols=8, at=0, highlightAt?, label?, labelAt?, y=720, icon="person" }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0, n = Math.min(p.total || 40, 80), cols = p.cols || 8;
    const rows = Math.ceil(n / cols), cell = Math.min(112, 900 / cols), cy = p.y ?? 720;
    const x0 = W / 2 - (cols * cell) / 2 + cell / 2, y0 = cy - (rows * cell) / 2 + cell / 2;
    const hAt = p.highlightAt ?? at + 0.9;
    // scatter the highlighted ones deterministically (seeded shuffle)
    const order = [...Array(n).keys()], R = rng(n * 31 + (p.highlight || 0));
    for (let k = n - 1; k > 0; k--) { const j = Math.floor(R() * (k + 1)); [order[k], order[j]] = [order[j], order[k]]; }
    const hl = new Set(order.slice(0, p.highlight || 0));
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols), c = i % cols, x = x0 + c * cell, y = y0 + r * cell;
      const dist = Math.hypot(c - (cols - 1) / 2, r - (rows - 1) / 2);
      const s = spring(t - at - dist * 0.045, 'pop'); if (s <= 0) continue;
      const on = hl.has(i) && t > hAt;
      const bump = on ? 1 + 0.25 * Math.exp(-8 * (t - hAt)) : 1;
      ctx.save(); ctx.globalAlpha = clamp(s * 2);
      icon(ctx, p.icon || 'person', x, y, cell * 0.78 * s * bump, on ? S.accent : rgba(S.ink, 0.35), { width: 2.6, fill: on ? null : null });
      ctx.restore();
    }
    if (p.label) {
      const a = spring(t - (p.labelAt ?? hAt + 0.1), 'slam'); if (a <= 0) return;
      ctx.save(); ctx.globalAlpha = clamp(a * 2); ctx.textAlign = 'center';
      ctx.font = font(S, 'display', 130); ctx.fillStyle = S.ink;
      ctx.translate(W / 2, y0 + rows * cell + 100); ctx.scale(lerp(1.8, 1, a), lerp(1.8, 1, a));
      ctx.fillText(stripRich(p.label).toUpperCase(), 0, 0); ctx.restore();
    }
  },
  cues: p => [{ t: p.at || 0, sfx: 'roll', dur: 0.5 }, { t: p.highlightAt ?? (p.at || 0) + 0.9, sfx: 'ding' },
    ...(p.label ? [{ t: p.labelAt ?? (p.highlightAt ?? (p.at || 0) + 0.9) + 0.1, sfx: 'impact', kick: 0.4 }] : [])],
};

export const tracker = {
  doc: 'Vertical timeline / progress tracker. Each step lights up on its cue, the line fills between steps.',
  params: '{ steps:[{label, at?, sub?}], at=0, stagger=0.5, y=760, title? }',
  draw(ctx, p, env) {
    const { S, t } = env; const steps = p.steps || [];
    const gap = Math.min(250, 900 / Math.max(1, steps.length));
    const top = (p.y ?? 760) - (gap * (steps.length - 1)) / 2, x = 200;
    const times = steps.map((s, i) => s.at ?? (p.at || 0) + i * (p.stagger ?? 0.5));
    const a0 = spring(t - (p.at || 0), 'snappy'); if (a0 <= 0) return;
    ctx.save(); ctx.globalAlpha = clamp(a0 * 2);
    ctx.strokeStyle = rgba(S.ink, 0.15); ctx.lineWidth = 12; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + gap * (steps.length - 1)); ctx.stroke();
    // fill
    let fillY = top;
    for (let i = 1; i < steps.length; i++) fillY = lerp(fillY, top + gap * i, clamp(spring(t - times[i] + 0.25, 'snappy')));
    ctx.strokeStyle = S.accent; if (S.glow) { ctx.shadowColor = S.accent; ctx.shadowBlur = 30; }
    if (t > times[0]) { ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, fillY); ctx.stroke(); }
    ctx.shadowBlur = 0;
    steps.forEach((st, i) => {
      const y = top + gap * i, s = spring(t - times[i], 'bouncy'), done = i < steps.length - 1 && t > times[i + 1];
      ctx.fillStyle = s > 0 ? S.accent : S.faint; ctx.beginPath(); ctx.arc(x, y, 46 * (s > 0 ? lerp(0.6, 1, s) : 0.6), 0, 6.283); ctx.fill();
      if (S.outline) { ctx.lineWidth = 4; ctx.strokeStyle = S.line; ctx.stroke(); }
      if (s > 0) icon(ctx, done ? 'check' : 'sparkle', x, y, 50, '#fff', { width: 3.2 });
      ctx.globalAlpha = clamp(a0 * 2) * (s > 0 ? clamp(s * 2) : 0.35);
      ctx.textAlign = 'left'; ctx.font = font(S, 'sans', 70, 800); ctx.fillStyle = s > 0 ? S.ink : S.sub;
      const bump = s > 0 ? 1 + 0.18 * Math.exp(-7 * (t - times[i])) : 1;
      ctx.save(); ctx.translate(x + 100, y); ctx.scale(bump, bump); ctx.translate(-(x + 100), -y);
      ctx.fillText(stripRich(st.label), x + 100 + (1 - clamp(s)) * 40, y + (st.sub ? 4 : 24)); ctx.restore();
      if (st.sub) { ctx.font = font(S, 'sans', 44, 500); ctx.fillStyle = S.sub; ctx.fillText(stripRich(st.sub), x + 100, y + 62); }
      ctx.globalAlpha = clamp(a0 * 2);
    });
    ctx.restore();
  },
  cues: p => (p.steps || []).map((s, i) => ({ t: s.at ?? (p.at || 0) + i * (p.stagger ?? 0.5), sfx: 'tick' })),
};
