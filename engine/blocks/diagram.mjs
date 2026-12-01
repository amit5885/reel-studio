// Diagram blocks — route, orbit, stack
import { W, clamp, lerp, spring, gravity, squash, rgba, rng } from '../core.mjs';
import { font, rr, card as drawCard, icon, stripRich } from '../draw.mjs';

const nodeAt = (p, list, i, step) => list[i].at ?? (p.at || 0) + i * (p.stagger ?? step);

export const route = {
  doc: 'Map-style route: a line travels node to node, each node pops when reached. Use for journeys, funnels, "how X gets from A to B".',
  params: '{ nodes:[{label, icon?, at?}], at=0, stagger=0.7, y=760, h=900 }',
  draw(ctx, p, env) {
    const { S, t } = env; const nodes = p.nodes || []; const n = nodes.length; if (!n) return;
    const cy = p.y ?? 760, h = p.h || 900, top = cy - h / 2;
    const pts = nodes.map((_, i) => ({ x: n === 1 ? W / 2 : i % 2 ? 720 : 300, y: top + (n === 1 ? h / 2 : (i / (n - 1)) * h) }));
    const times = nodes.map((_, i) => nodeAt(p, nodes, i, 0.7));
    const a0 = clamp((t - (p.at || 0) + 0.2) / 0.3); if (a0 <= 0) return;
    ctx.save(); ctx.globalAlpha = a0;
    // street grid hint
    ctx.strokeStyle = rgba(S.ink, 0.05); ctx.lineWidth = 26;
    for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(0, top + k * h / 4); ctx.lineTo(W, top + k * h / 4 + 60); ctx.stroke(); }
    // dashed preview
    ctx.setLineDash([4, 26]); ctx.lineCap = 'round'; ctx.lineWidth = 10; ctx.strokeStyle = rgba(S.ink, 0.25);
    ctx.beginPath(); pts.forEach((q, i) => (i ? curveTo(ctx, pts[i - 1], q) : ctx.moveTo(q.x, q.y))); ctx.stroke(); ctx.setLineDash([]);
    // travelled path
    ctx.strokeStyle = S.accent; ctx.lineWidth = 14; if (S.glow) { ctx.shadowColor = S.accent; ctx.shadowBlur = 30; }
    let head = pts[0];
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < n; i++) {
      const f = clamp((t - (times[i] - 0.45)) / 0.45); if (f <= 0) break;
      const seg = sampleCurve(pts[i - 1], pts[i], f);
      seg.forEach(q => ctx.lineTo(q.x, q.y)); head = seg.at(-1);
    }
    if (t > times[0]) ctx.stroke();
    ctx.shadowBlur = 0;
    if (t > times[0]) { ctx.fillStyle = S.ink; ctx.beginPath(); ctx.arc(head.x, head.y, 18, 0, 6.283); ctx.fill(); }
    nodes.forEach((nd, i) => {
      const s = spring(t - times[i], 'bouncy'); const q = pts[i];
      const r = 46 * (s > 0 ? s : 0.5);
      ctx.fillStyle = s > 0 ? S.accent : S.faint; ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(14, r), 0, 6.283); ctx.fill();
      if (S.outline) { ctx.lineWidth = 4; ctx.strokeStyle = S.line; ctx.stroke(); }
      if (s <= 0) return;
      const rip = (t - times[i]) * 1.6; if (rip < 1) { ctx.strokeStyle = rgba(S.accent, 1 - rip); ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(q.x, q.y, 46 + rip * 90, 0, 6.283); ctx.stroke(); }
      if (nd.icon) icon(ctx, nd.icon, q.x, q.y, 50 * s, '#fff', { width: 2.6 });
      ctx.save(); ctx.globalAlpha = clamp(s * 2);
      ctx.font = font(S, 'sans', 44, 800); const lbl = stripRich(nd.label); const tw = ctx.measureText(lbl).width;
      const left = q.x > W / 2; const lx = left ? q.x - 80 - tw - 40 : q.x + 80;
      drawCard(ctx, S, lx, q.y - 42, tw + 40, 84, { r: 22, lift: 0.5 });
      ctx.fillStyle = S.cardInk; ctx.textAlign = 'left'; ctx.fillText(lbl, lx + 20, q.y + 15);
      ctx.restore();
    });
    ctx.restore();
  },
  cues: p => (p.nodes || []).flatMap((nd, i) => [...(i ? [{ t: nodeAt(p, p.nodes, i, 0.7) - 0.4, sfx: 'swish' }] : []), { t: nodeAt(p, p.nodes, i, 0.7), sfx: 'pop' }]),
};
function ctrl(a, b) { return { x: (a.x + b.x) / 2 + (b.y - a.y) * 0.25 * (a.x < b.x ? 1 : -1), y: (a.y + b.y) / 2 }; }
function curveTo(ctx, a, b) { const c = ctrl(a, b); ctx.quadraticCurveTo(c.x, c.y, b.x, b.y); }
function sampleCurve(a, b, f, steps = 24) {
  const c = ctrl(a, b), out = [];
  for (let k = 1; k <= Math.ceil(steps * f); k++) { const u = Math.min(f, k / steps); out.push({ x: (1 - u) ** 2 * a.x + 2 * (1 - u) * u * c.x + u * u * b.x, y: (1 - u) ** 2 * a.y + 2 * (1 - u) * u * c.y + u * u * b.y }); }
  return out.length ? out : [a];
}

export const orbit = {
  doc: 'Hub and satellites: a centre node with items that fly out and connect. Use for ecosystems, "everything X touches", tools around a product.',
  params: '{ center:{label, icon?}, items:[{label, icon?, at?}], at=0, stagger=0.35, y=760, r=340 }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0, cy = p.y ?? 760, R = p.r || 320, items = p.items || [];
    const cs = spring(t - at, 'bouncy'); if (cs <= 0) return;
    const rot = (t - at) * 0.12;
    items.forEach((it, i) => {
      const it0 = nodeAt(p, items, i, 0.35) + 0.25; const s = spring(t - it0, 'pop'); if (s <= 0) return;
      const ang = -Math.PI / 2 + (i / items.length) * Math.PI * 2 + rot;
      let x = W / 2 + Math.cos(ang) * R * s, y = cy + Math.sin(ang) * R * s;
      ctx.save(); ctx.strokeStyle = rgba(S.accent, 0.5); ctx.lineWidth = 5; ctx.setLineDash([14, 12]); ctx.lineDashOffset = -t * 60;
      ctx.beginPath(); ctx.moveTo(W / 2, cy); ctx.lineTo(x, y); ctx.stroke(); ctx.restore();
      ctx.save(); ctx.globalAlpha = clamp(s * 2);
      ctx.font = font(S, 'sans', 40, 800); const lbl = stripRich(it.label); const tw = Math.max(ctx.measureText(lbl).width + 50, it.icon ? 150 : 0);
      const bh = it.icon ? 150 : 88;
      x = clamp(x, 80 + tw / 2, 960 - tw / 2);   // keep satellites out of the right-rail UI
      drawCard(ctx, S, x - tw / 2, y - bh / 2, tw, bh, { r: 24, lift: 0.5 });
      if (it.icon) icon(ctx, it.icon, x, y - 24, 54, S.accent, { width: 2.4 });
      ctx.fillStyle = S.cardInk; ctx.textAlign = 'center'; ctx.fillText(lbl, x, y + (it.icon ? 50 : 13));
      ctx.restore();
    });
    ctx.save(); ctx.translate(W / 2, cy); ctx.scale(cs, cs);
    if (S.glow) { ctx.shadowColor = S.accent; ctx.shadowBlur = 80; }
    if (S.shadow === 'hard') { ctx.fillStyle = S.line; ctx.beginPath(); ctx.arc(10, 12, 130, 0, 6.283); ctx.fill(); }
    ctx.fillStyle = S.accent; ctx.beginPath(); ctx.arc(0, 0, 130, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
    if (S.outline) { ctx.lineWidth = S.outline; ctx.strokeStyle = S.line; ctx.stroke(); }
    if (p.center?.icon) icon(ctx, p.center.icon, 0, -26, 90, '#fff', { width: 2.4 });
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = font(S, 'sans', p.center?.icon ? 38 : 50, 900);
    ctx.fillText(stripRich(p.center?.label || ''), 0, p.center?.icon ? 62 : 17);
    ctx.restore();
  },
  cues: p => [{ t: p.at || 0, sfx: 'pop', kick: 0.3 }, ...(p.items || []).map((it, i) => ({ t: nodeAt(p, p.items, i, 0.35) + 0.25, sfx: 'tick' }))],
};

const DROP = 900, G = 5200;
const landDelay = Math.sqrt((2 * DROP) / G);
export const stack = {
  doc: 'Cards fall from above with gravity, bounce and stack into a tower. Use for "it adds up", costs piling, layers of a system.',
  params: '{ items:[{text, at?, color?}], at=0, stagger=0.45, base=1240, total?:"label shown on top at the end" }',
  draw(ctx, p, env) {
    const { S, t } = env; const items = p.items || [], base = p.base ?? 1240, ch = 120, gap = 14;
    const r = rng(42);
    items.forEach((it, i) => {
      const at = nodeAt(p, items, i, 0.45); if (t < at) return;
      const restY = base - (i + 1) * (ch + gap);
      const y = restY + gravity(t - at, DROP, G, 0.3);
      const sq = squash(t - at, landDelay, 0.14);
      const rot0 = (r() - 0.5) * 0.2, rot = rot0 * clamp(1 - (t - at - landDelay) * 3);
      const col = it.color ? (S[it.color] || it.color) : i === items.length - 1 ? S.accent : S.card;
      ctx.save(); ctx.translate(W / 2, y + ch); ctx.rotate(rot); ctx.scale(2 - sq, sq); ctx.translate(-W / 2, -(y + ch));
      drawCard(ctx, S, 160, y, 760, ch, { fill: col, r: 22, lift: 0.6 });
      ctx.font = font(S, 'sans', 50, 800); ctx.textAlign = 'center';
      ctx.fillStyle = col === S.card ? S.cardInk : '#fff'; ctx.fillText(stripRich(it.text), W / 2, y + ch / 2 + 17);
      ctx.restore();
    });
    if (p.total) {
      const tat = (items.length ? nodeAt(p, items, items.length - 1, 0.45) : 0) + landDelay + 0.3;
      const s = spring(t - tat, 'slam'); if (s <= 0) return;
      ctx.save(); ctx.translate(W / 2, base - items.length * (ch + gap) - 110); ctx.scale(lerp(2, 1, s), lerp(2, 1, s)); ctx.globalAlpha = clamp(s * 3);
      ctx.font = font(S, 'display', 120); ctx.textAlign = 'center'; ctx.fillStyle = S.accent; ctx.fillText(stripRich(p.total).toUpperCase(), 0, 0); ctx.restore();
    }
  },
  cues: p => [...(p.items || []).map((it, i) => ({ t: nodeAt(p, p.items, i, 0.45) + landDelay, sfx: 'thud', kick: 0.15 })),
    ...(p.total ? [{ t: (p.items?.length ? nodeAt(p, p.items, p.items.length - 1, 0.45) : 0) + landDelay + 0.3, sfx: 'impact', shake: 0.6 }] : [])],
};
