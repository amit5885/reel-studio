// draw.mjs — shared drawing helpers: fonts, rich text, cards, icons, backgrounds, grain, vignette.
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { W, H, rgba, rng, clamp, lerp, noise1 } from './core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let fontsLoaded = false;
export function loadFonts(extraDir) {
  if (fontsLoaded) return;
  const dirs = [path.join(ROOT, 'assets/fonts')];
  if (extraDir && fs.existsSync(extraDir)) dirs.push(extraDir);
  const map = {
    'Inter.ttf': 'Inter', 'Anton-Regular.ttf': 'Anton', 'InstrumentSerif-Italic.ttf': 'Instrument Serif',
    'InstrumentSerif-Regular.ttf': 'Instrument Serif', 'JetBrainsMono.ttf': 'JetBrains Mono',
    'BarlowCondensed-ExtraBold.ttf': 'Barlow Condensed',
  };
  for (const d of dirs) for (const f of fs.readdirSync(d)) {
    if (!/\.(ttf|otf|woff2?)$/i.test(f)) continue;
    GlobalFonts.registerFromPath(path.join(d, f), map[f] || path.basename(f).replace(/[-_].*$|\.\w+$/g, ''));
  }
  fontsLoaded = true;
}

export const font = (S, kind = 'sans', size = 64, weight = 800) => {
  // Snap to x00 weights: napi-canvas ignores the transform for in-between variable-font weights.
  weight = Math.min(900, Math.max(100, Math.round(weight / 100) * 100));
  if (kind === 'serif') return `italic 400 ${size}px "${S.serif}"`;
  if (kind === 'display') return `400 ${size}px "${S.display}"`;
  if (kind === 'mono') return `${weight > 600 ? 700 : 500} ${size}px "${S.mono}"`;
  if (kind === 'condensed') return `800 ${size}px "${S.condensed}"`;
  return `${weight} ${size}px "${S.sans}"`;
};

// ---------- rich text: "*word*" = accent (italic serif, accent colour), "_word_" = colour only ----------
export function parseRich(text) {
  const out = [];
  const re = /(\*[^*]+\*|_[^_]+_|\S+)/g;
  let m;
  while ((m = re.exec(text))) {
    const tok = m[0];
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      tok.slice(1, -1).split(/\s+/).forEach(w => out.push({ w, accent: 'serif' }));
    } else if (tok.startsWith('_') && tok.endsWith('_') && tok.length > 2) {
      tok.slice(1, -1).split(/\s+/).forEach(w => out.push({ w, accent: 'color' }));
    } else out.push({ w: tok, accent: null });
  }
  return out;
}
export const stripRich = s => String(s || '').replace(/[*_]/g, '');

// Lay out rich words into centred lines. Returns { items:[{w,x,y,width,accent,font,line}], height, size }
export function layoutRich(ctx, S, text, { maxW = 880, size = 92, kind = 'sans', weight = 800, lineH = 1.08, align = 'center', upper = false } = {}) {
  const words = parseRich(upper ? text.toUpperCase() : text);
  const fontFor = a => (a === 'serif' ? font(S, 'serif', Math.round(size * 1.3)) : font(S, kind, size, weight));
  ctx.save();
  const space = (() => { ctx.font = font(S, kind, size, weight); return ctx.measureText(' ').width; })();
  const lines = [[]]; let lw = 0;
  for (const wd of words) {
    ctx.font = fontFor(wd.accent);
    const wW = ctx.measureText(wd.w).width;
    if (lw > 0 && lw + space + wW > maxW) { lines.push([]); lw = 0; }
    lines.at(-1).push({ ...wd, width: wW, font: fontFor(wd.accent) });
    lw += (lw > 0 ? space : 0) + wW;
  }
  ctx.restore();
  const items = []; const lh = size * lineH;
  lines.forEach((ln, li) => {
    const total = ln.reduce((s, x) => s + x.width, 0) + space * (ln.length - 1);
    let x = align === 'center' ? -total / 2 : align === 'right' ? -total : 0;
    for (const it of ln) { items.push({ ...it, x, y: li * lh, line: li }); x += it.width + space; }
  });
  return { items, height: lines.length * lh, lines: lines.length, size, lh };
}

// Largest font size (<= max) at which text fits in maxLines
export function fitSize(ctx, S, text, { maxW = 880, max = 120, min = 44, maxLines = 3, kind = 'sans', weight = 800, upper = false } = {}) {
  for (let s = max; s >= min; s -= 4) {
    const L = layoutRich(ctx, S, text, { maxW, size: s, kind, weight, upper });
    if (L.lines <= maxLines) return s;
  }
  return min;
}

// ---------- shapes ----------
export function rr(ctx, x, y, w, h, r = 24) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// Card that respects the style's shadow language
export function card(ctx, S, x, y, w, h, { fill = S.card, r = S.radius, stroke = null, glowColor = S.accent, lift = 1 } = {}) {
  ctx.save();
  if (S.shadow === 'hard') {
    ctx.fillStyle = S.line; rr(ctx, x + 12 * lift, y + 14 * lift, w, h, r); ctx.fill();
  } else if (S.shadow === 'glow') {
    ctx.shadowColor = rgba(glowColor, 0.55); ctx.shadowBlur = 50 * lift;
  } else {
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 40 * lift; ctx.shadowOffsetY = 18 * lift;
  }
  ctx.fillStyle = fill; rr(ctx, x, y, w, h, r); ctx.fill();
  ctx.shadowColor = 'transparent';
  if (S.outline) { ctx.lineWidth = S.outline; ctx.strokeStyle = S.line; rr(ctx, x, y, w, h, r); ctx.stroke(); }
  else if (stroke || S.shadow === 'glow') { ctx.lineWidth = 3; ctx.strokeStyle = stroke || rgba(glowColor, 0.7); rr(ctx, x, y, w, h, r); ctx.stroke(); }
  ctx.restore();
}

// Halftone dot field inside a rect (paper style shadows, wipes)
export function halftone(ctx, x, y, w, h, color, { step = 18, size = 0.5, angle = 0.4 } = {}) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = color;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  for (let i = -w; i < w * 2; i += step) for (let j = -h; j < h * 2; j += step) {
    const px = x + i * cos - j * sin, py = y + i * sin + j * cos;
    if (px < x - step || px > x + w + step || py < y - step || py > y + h + step) continue;
    ctx.beginPath(); ctx.arc(px, py, step * size * 0.5, 0, 6.283); ctx.fill();
  }
  ctx.restore();
}

// ---------- icons: drawn on a 24-unit grid, centred at (cx,cy), size in px ----------
const ICONS = {
  check: c => { c.moveTo(5, 12.5); c.lineTo(10, 17.5); c.lineTo(19.5, 6.5); },
  cross: c => { c.moveTo(6, 6); c.lineTo(18, 18); c.moveTo(18, 6); c.lineTo(6, 18); },
  arrow: c => { c.moveTo(4, 12); c.lineTo(19, 12); c.moveTo(13, 6); c.lineTo(19, 12); c.lineTo(13, 18); },
  up: c => { c.moveTo(12, 20); c.lineTo(12, 5); c.moveTo(6, 11); c.lineTo(12, 5); c.lineTo(18, 11); },
  down: c => { c.moveTo(12, 4); c.lineTo(12, 19); c.moveTo(6, 13); c.lineTo(12, 19); c.lineTo(18, 13); },
  bolt: c => { c.moveTo(13, 2.5); c.lineTo(5, 13.5); c.lineTo(11.5, 13.5); c.lineTo(10.5, 21.5); c.lineTo(19, 10); c.lineTo(12.5, 10); c.closePath(); },
  person: c => { c.arc(12, 7.5, 3.8, 0, 6.283); c.moveTo(4.5, 21); c.bezierCurveTo(4.5, 14, 19.5, 14, 19.5, 21); },
  dollar: c => { c.moveTo(12, 2.5); c.lineTo(12, 21.5); c.moveTo(16.5, 6.5); c.bezierCurveTo(15, 4.5, 7, 4.2, 7, 8.5); c.bezierCurveTo(7, 12.5, 17, 11, 17, 15.5); c.bezierCurveTo(17, 19.8, 9, 19.6, 7, 17.5); },
  clock: c => { c.arc(12, 12, 9, 0, 6.283); c.moveTo(12, 7); c.lineTo(12, 12); c.lineTo(15.5, 14); },
  lock: c => { c.rect(5, 11, 14, 10); c.moveTo(8, 11); c.lineTo(8, 7.5); c.bezierCurveTo(8, 2.5, 16, 2.5, 16, 7.5); c.lineTo(16, 11); },
  warning: c => { c.moveTo(12, 3); c.lineTo(22, 20.5); c.lineTo(2, 20.5); c.closePath(); c.moveTo(12, 9.5); c.lineTo(12, 14); c.moveTo(12, 17.2); c.lineTo(12, 17.4); },
  heart: c => { c.moveTo(12, 20); c.bezierCurveTo(2, 13, 2.5, 4.5, 8, 4.5); c.bezierCurveTo(10, 4.5, 11.5, 6, 12, 7.5); c.bezierCurveTo(12.5, 6, 14, 4.5, 16, 4.5); c.bezierCurveTo(21.5, 4.5, 22, 13, 12, 20); },
  star: c => { for (let i = 0; i < 10; i++) { const r = i % 2 ? 4.2 : 9.5, a = -Math.PI / 2 + (i * Math.PI) / 5; const x = 12 + r * Math.cos(a), y = 12.5 + r * Math.sin(a); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.closePath(); },
  chat: c => { c.moveTo(4, 5); c.lineTo(20, 5); c.lineTo(20, 16); c.lineTo(10, 16); c.lineTo(5.5, 20); c.lineTo(6, 16); c.lineTo(4, 16); c.closePath(); },
  fire: c => { c.moveTo(12, 21.5); c.bezierCurveTo(5.5, 21.5, 4.5, 15, 7.5, 11); c.bezierCurveTo(8, 13, 9, 14, 10, 14); c.bezierCurveTo(9, 9, 11, 5, 14, 2.5); c.bezierCurveTo(14, 7, 19.5, 10, 18.5, 15.5); c.bezierCurveTo(18, 19, 15.5, 21.5, 12, 21.5); },
  code: c => { c.moveTo(8, 7); c.lineTo(3, 12); c.lineTo(8, 17); c.moveTo(16, 7); c.lineTo(21, 12); c.lineTo(16, 17); c.moveTo(13.5, 4.5); c.lineTo(10.5, 19.5); },
  eye: c => { c.moveTo(2, 12); c.bezierCurveTo(6, 4.5, 18, 4.5, 22, 12); c.bezierCurveTo(18, 19.5, 6, 19.5, 2, 12); c.moveTo(15, 12); c.arc(12, 12, 3, 0, 6.283); },
  chart: c => { c.moveTo(4, 20); c.lineTo(20, 20); c.moveTo(7, 20); c.lineTo(7, 13); c.moveTo(12, 20); c.lineTo(12, 8); c.moveTo(17, 20); c.lineTo(17, 4); },
  globe: c => { c.arc(12, 12, 9, 0, 6.283); c.moveTo(3, 12); c.lineTo(21, 12); c.moveTo(12, 3); c.bezierCurveTo(7, 8, 7, 16, 12, 21); c.moveTo(12, 3); c.bezierCurveTo(17, 8, 17, 16, 12, 21); },
  bell: c => { c.moveTo(6, 17); c.lineTo(6, 11); c.bezierCurveTo(6, 4, 18, 4, 18, 11); c.lineTo(18, 17); c.lineTo(20, 18.5); c.lineTo(4, 18.5); c.lineTo(6, 17); c.moveTo(10, 21); c.lineTo(14, 21); },
  sparkle: c => { c.moveTo(12, 2.5); c.bezierCurveTo(12.5, 9, 15, 11.5, 21.5, 12); c.bezierCurveTo(15, 12.5, 12.5, 15, 12, 21.5); c.bezierCurveTo(11.5, 15, 9, 12.5, 2.5, 12); c.bezierCurveTo(9, 11.5, 11.5, 9, 12, 2.5); },
  phone: c => { c.rect(7, 2.5, 10, 19); c.moveTo(11, 18.5); c.lineTo(13, 18.5); },
  mail: c => { c.rect(3, 5.5, 18, 13); c.moveTo(3, 6); c.lineTo(12, 13); c.lineTo(21, 6); },
  gear: c => { c.arc(12, 12, 3.2, 0, 6.283); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; c.moveTo(12 + 6 * Math.cos(a), 12 + 6 * Math.sin(a)); c.lineTo(12 + 9 * Math.cos(a), 12 + 9 * Math.sin(a)); } c.moveTo(18, 12); c.arc(12, 12, 6, 0, 6.283); },
  rocket: c => { c.moveTo(12, 2.5); c.bezierCurveTo(17, 6, 17, 12, 15, 16); c.lineTo(9, 16); c.bezierCurveTo(7, 12, 7, 6, 12, 2.5); c.moveTo(9, 13); c.lineTo(5.5, 17); c.lineTo(8.5, 18); c.moveTo(15, 13); c.lineTo(18.5, 17); c.lineTo(15.5, 18); c.moveTo(10.5, 19); c.lineTo(12, 22); c.lineTo(13.5, 19); c.moveTo(13.5, 9); c.arc(12, 9, 1.5, 0, 6.283); },
  bot: c => { c.rect(5, 8, 14, 11); c.moveTo(12, 8); c.lineTo(12, 4); c.moveTo(13, 4); c.arc(12, 4, 1, 0, 6.283); c.moveTo(9.5, 13); c.lineTo(9.5, 13.2); c.moveTo(14.5, 13); c.lineTo(14.5, 13.2); c.moveTo(3, 12); c.lineTo(3, 15); c.moveTo(21, 12); c.lineTo(21, 15); },
  cart: c => { c.moveTo(2.5, 4); c.lineTo(5.5, 4); c.lineTo(8, 15.5); c.lineTo(18.5, 15.5); c.lineTo(20.5, 7.5); c.lineTo(6.5, 7.5); c.moveTo(10.5, 19.5); c.arc(9.5, 19.5, 1.2, 0, 6.283); c.moveTo(18, 19.5); c.arc(17, 19.5, 1.2, 0, 6.283); },
  coffee: c => { c.moveTo(4, 9); c.lineTo(16, 9); c.lineTo(15, 20); c.lineTo(5, 20); c.closePath(); c.moveTo(16, 11); c.bezierCurveTo(21, 11, 21, 16, 15.5, 16); c.moveTo(8, 6); c.lineTo(8, 3.5); c.moveTo(12, 6); c.lineTo(12, 3.5); },
  play: c => { c.moveTo(8, 5); c.lineTo(19, 12); c.lineTo(8, 19); c.closePath(); },
  search: c => { c.arc(10.5, 10.5, 6.5, 0, 6.283); c.moveTo(15.5, 15.5); c.lineTo(21, 21); },
};
export const ICON_NAMES = Object.keys(ICONS);
const FILLED = new Set(['bolt', 'star', 'heart', 'fire', 'play', 'sparkle']);

export function icon(ctx, name, cx, cy, size, color, { width = 2.2, fill = null, draw = 1 } = {}) {
  const f = ICONS[name] || ICONS.sparkle;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2); ctx.scale(size / 24, size / 24);
  ctx.beginPath(); f(ctx);
  const doFill = fill ?? FILLED.has(name);
  if (doFill) { ctx.fillStyle = color; ctx.globalAlpha *= clamp(draw * 1.5); ctx.fill(); }
  else {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = width; ctx.strokeStyle = color;
    if (draw < 1) { ctx.setLineDash([60 * draw, 60]); }
    ctx.stroke();
  }
  ctx.restore();
}

// ---------- backgrounds ----------
const cache = {};
function grainTiles(amount) {
  if (cache.grain) return cache.grain;
  const tiles = [];
  for (let k = 0; k < 6; k++) {
    const c = createCanvas(360, 640), x = c.getContext('2d');
    const img = x.createImageData(360, 640), r = rng(99 + k);
    for (let i = 0; i < img.data.length; i += 4) { const v = r() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    x.putImageData(img, 0, 0); tiles.push(c);
  }
  return (cache.grain = tiles);
}

export function background(ctx, S, T, { seed = 0, tint = null } = {}) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, tint ? tint : S.bg2); g.addColorStop(0.55, S.bg); g.addColorStop(1, S.bg);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (S.bgFx === 'grid') {
    ctx.strokeStyle = rgba(S.ink, 0.045); ctx.lineWidth = 2;
    const off = (T * 18) % 90;
    for (let x = -90 + off; x < W + 90; x += 90) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = -90 + off; y < H + 90; y += 90) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    const rg = ctx.createRadialGradient(W * 0.5 + 200 * noise1(T * 0.15, seed), 700, 0, W * 0.5, 700, 900);
    rg.addColorStop(0, rgba(S.accent, 0.10)); rg.addColorStop(1, rgba(S.accent, 0));
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
  } else if (S.bgFx === 'paper') {
    const r = rng(7);
    ctx.fillStyle = rgba(S.ink, 0.035);
    for (let i = 0; i < 900; i++) { ctx.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 3); }
    halftone(ctx, 0, H - 520, W, 520, rgba(S.ink, 0.05), { step: 22, size: 0.45 });
  } else if (S.bgFx === 'floor') {
    // perspective floor grid (pseudo-3D) scrolling toward camera
    const hor = 1180, vpX = W / 2;
    ctx.strokeStyle = rgba(S.accent, 0.28); ctx.lineWidth = 2;
    for (let i = -14; i <= 14; i++) { ctx.beginPath(); ctx.moveTo(vpX + i * 18, hor); ctx.lineTo(vpX + i * 260, H + 200); ctx.stroke(); }
    const sp = (T * 0.6) % 1;
    for (let k = 0; k < 14; k++) {
      const z = (k + sp) / 14, y = hor + Math.pow(z, 2.6) * (H - hor + 200);
      ctx.globalAlpha = clamp(z * 1.6); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const hg = ctx.createLinearGradient(0, hor - 300, 0, hor + 40);
    hg.addColorStop(0, rgba(S.accent2, 0)); hg.addColorStop(1, rgba(S.accent2, 0.22));
    ctx.fillStyle = hg; ctx.fillRect(0, hor - 300, W, 340);
  }
  ctx.restore();
}

export function grain(ctx, S, frame, scale = 1) {
  if (!S.grain) return;
  const tiles = grainTiles();
  ctx.save(); ctx.globalAlpha = S.grain; ctx.globalCompositeOperation = 'overlay';
  ctx.drawImage(tiles[frame % tiles.length], 0, 0, W * scale, H * scale);
  ctx.restore();
}

export function vignette(ctx, S, scale = 1) {
  if (!S.vignette) return;
  const g = ctx.createRadialGradient(W * scale / 2, H * scale * 0.45, H * scale * 0.25, W * scale / 2, H * scale * 0.45, H * scale * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${S.vignette})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W * scale, H * scale);
}

// Glow helper for neon (cheap bloom: draw blurred copy additively)
export function bloom(ctx, src, amount = 0.6, radius = 26) {
  if (!amount) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = amount; ctx.filter = `blur(${radius}px)`;
  ctx.drawImage(src, 0, 0); ctx.restore();
}
