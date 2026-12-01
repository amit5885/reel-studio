// Text blocks — headline, slam, counter, hero
import { W, H, clamp, lerp, spring, interp, ease, rgba, fmtNum, noise1 } from '../core.mjs';
import { layoutRich, fitSize, font, rr, icon, stripRich } from '../draw.mjs';

const norm = s => String(s).toLowerCase().replace(/[^a-z0-9\u00c0-\uffff]/g, '');

// Find when each layout word is spoken (scene-local seconds), walking the scene's words in order.
function syncTimes(items, words, fallbackAt, stagger) {
  let ptr = 0;
  return items.map((it, i) => {
    const target = norm(it.w);
    for (let k = ptr; k < words.length; k++) {
      if (norm(words[k].w) === target) { ptr = k + 1; return words[k].t0 - 0.06; }
    }
    return fallbackAt + i * stagger;
  });
}

function drawWord(ctx, S, it, color, accentColor) {
  ctx.font = it.font;
  if (it.accent === 'color') {
    ctx.fillStyle = rgba(accentColor, 0.28);
    rr(ctx, it.x - 10, it.y - it.size * 0.78, it.width + 20, it.size * 0.98, 12); ctx.fill();
  }
  ctx.fillStyle = it.accent ? accentColor : color;
  ctx.fillText(it.w, it.x, it.y);
}

export const headline = {
  doc: 'Kinetic headline. Words spring in one by one (or exactly when spoken with sync:true). *word* = italic serif accent, _word_ = highlighter.',
  params: '{ text, at=0, y=760, size?(auto), kind:"sans"|"display", upper, sync:false, stagger=0.07, color?, sub?, subAt? }',
  draw(ctx, p, env) {
    const { S, t } = env;
    const kind = p.kind || 'sans';
    const maxW = p.maxW || 900;
    const size = p.size || fitSize(ctx, S, p.text, { maxW, max: kind === 'display' ? 170 : 124, maxLines: p.maxLines || 3, kind, upper: p.upper });
    const L = p._L && p._L.size === size ? p._L : (p._L = layoutRich(ctx, S, p.text, { maxW, size, kind, upper: p.upper || kind === 'display' }));
    L.items.forEach(it => (it.size = size));
    if (!p._times) {
      p._times = p.sync ? syncTimes(L.items, env.words, p.at || 0, p.stagger ?? 0.07) : L.items.map((_, i) => (p.at || 0) + i * (p.stagger ?? 0.07));
      // a negative "at" on a synced hook means: the first word is already on screen at frame 0
      if (p.sync && typeof p.at === 'number' && p.at < 0) p._times[0] = Math.min(p._times[0], p.at);
    }
    const times = p._times;
    const y0 = (p.y ?? 760) - L.height / 2 + size * 0.8;
    ctx.save(); ctx.translate(W / 2, y0);
    ctx.textBaseline = 'alphabetic';
    L.items.forEach((it, i) => {
      const s = spring(t - times[i], it.accent ? 'bouncy' : 'pop');
      if (s <= 0.001) return;
      ctx.save();
      const cx = it.x + it.width / 2, cy = it.y - size * 0.35;
      ctx.translate(cx, cy + (1 - s) * 70);
      const sc = lerp(0.55, 1, s) * (it.accent ? 1 + 0.06 * Math.max(0, Math.sin(clamp((t - times[i]) * 3) * Math.PI)) : 1);
      ctx.scale(sc, sc); ctx.rotate((1 - s) * (i % 2 ? 0.08 : -0.08));
      ctx.translate(-cx, -cy);
      ctx.globalAlpha = clamp(s * 2.2);
      drawWord(ctx, S, it, p.color || S.ink, p.accentColor || S.accent);
      ctx.restore();
    });
    ctx.restore();
    if (p.sub) {
      const at = p.subAt ?? (times.at(-1) + 0.25);
      const a = spring(t - at, 'snappy');
      if (a > 0) {
        ctx.save(); ctx.globalAlpha = clamp(a); ctx.font = font(S, 'sans', p.subSize || 44, 600); ctx.fillStyle = S.sub;
        ctx.textAlign = 'center'; ctx.fillText(stripRich(p.sub), W / 2, y0 + L.height - size * 0.2 + 30 + (1 - a) * 30); ctx.restore();
      }
    }
  },
  cues(p, env) {
    const L = (p.text.match(/\S+/g) || []).length;
    if (p.sync) return [{ t: p.at || 0, sfx: 'pop' }];
    const out = [{ t: p.at || 0, sfx: 'pop' }];
    (p.text.match(/\*[^*]+\*/g) || []).length && out.push({ t: (p.at || 0) + Math.max(0, L - 1) * (p.stagger ?? 0.07), sfx: 'pop2' });
    return out;
  },
};

export const slam = {
  doc: 'One to three words SLAM into the frame with an impact shake. marquee:true fills the background with a scrolling word wall.',
  params: '{ text, at=0, y=760, color?, size?, marquee:false, flash:true }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0;
    const txt = stripRich(p.text).toUpperCase();
    if (p.marquee && t > at - 0.05) {
      ctx.save();
      const rows = 9, rh = 205;
      ctx.font = font(S, 'display', 190);
      const unit = ctx.measureText(txt + '  •  ').width;
      const appear = clamp((t - at) / 0.25);
      for (let r = 0; r < rows; r++) {
        const dir = r % 2 ? 1 : -1, y = 120 + r * rh;
        const off = ((t * 240 * dir) % unit + unit) % unit;
        ctx.globalAlpha = 0.11 * appear;
        if (r % 3 === 1) { ctx.fillStyle = S.accent; ctx.globalAlpha = 0.18 * appear; }
        else ctx.fillStyle = S.ink;
        for (let x = -unit + off; x < W + unit; x += unit) ctx.fillText(txt + '  •  ', x, y);
      }
      ctx.restore();
    }
    const s = spring(t - at, 'slam');
    if (s <= 0) return;
    let size = p.size || 210;
    ctx.save(); ctx.font = font(S, 'display', size);
    while (ctx.measureText(txt).width > 920 && size > 80) { size -= 6; ctx.font = font(S, 'display', size); }
    ctx.translate(W / 2, p.y ?? 760);
    const sc = lerp(2.6, 1, s); ctx.scale(sc, sc);
    ctx.globalAlpha = clamp(s * 3);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (S.outline) { ctx.lineWidth = 14; ctx.strokeStyle = S.line; ctx.lineJoin = 'round'; ctx.strokeText(txt, 8, 10); ctx.fillStyle = S.line; ctx.fillText(txt, 8, 10); }
    if (S.glow) { ctx.shadowColor = p.color || S.accent; ctx.shadowBlur = 60; }
    ctx.fillStyle = p.color || S.accent; ctx.fillText(txt, 0, 0);
    ctx.restore();
    if (p.flash !== false) {
      const f = clamp(1 - (t - at - 0.06) / 0.18);
      if (t > at + 0.04 && f > 0) { ctx.save(); ctx.fillStyle = rgba(S.ink, 0.22 * f); ctx.fillRect(0, 0, W, H); ctx.restore(); }
    }
  },
  cues: p => [{ t: (p.at || 0) + 0.06, sfx: 'impact', shake: 1, kick: 0.7 }],
};

export const counter = {
  doc: 'Big number that rolls up and lands with a kick. Use for any stat: money, %, users, time.',
  params: '{ to, from=0, at=0, dur=1.1, prefix, suffix, decimals=0, compact:false, label?, y=720, size=230, color? }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0, dur = p.dur ?? 1.1;
    const appear = spring(t - at, 'pop');
    if (appear <= 0) return;
    const prog = ease.outExpo(clamp((t - at) / dur));
    const v = lerp(p.from || 0, p.to, prog);
    const txt = fmtNum(prog >= 1 ? p.to : v, { decimals: p.decimals || 0, compact: p.compact, prefix: p.prefix || '', suffix: p.suffix || '' });
    const land = spring(t - at - dur, 'bouncy');
    const kick = t > at + dur ? 1 + 0.12 * Math.exp(-6 * (t - at - dur)) * Math.cos(18 * (t - at - dur)) : 1;
    let size = p.size || 230;
    ctx.save(); ctx.font = font(S, 'display', size);
    const finalW = ctx.measureText(fmtNum(p.to, { decimals: p.decimals || 0, compact: p.compact, prefix: p.prefix || '', suffix: p.suffix || '' })).width;
    if (finalW > 940) { size = Math.floor(size * 940 / finalW); ctx.font = font(S, 'display', size); }
    ctx.translate(W / 2, p.y ?? 720); ctx.scale(lerp(0.4, 1, appear) * kick, lerp(0.4, 1, appear) * kick);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.globalAlpha = clamp(appear * 2);
    if (S.outline) { ctx.fillStyle = S.line; ctx.fillText(txt, 9, 11); }
    if (S.glow) { ctx.shadowColor = p.color || S.accent; ctx.shadowBlur = 50; }
    ctx.fillStyle = prog >= 1 ? (p.color || S.accent) : S.ink; ctx.fillText(txt, 0, 0);
    ctx.restore();
    if (p.label) {
      const a = spring(t - at - 0.15, 'snappy');
      if (a > 0) {
        ctx.save(); ctx.globalAlpha = clamp(a); ctx.textAlign = 'center';
        ctx.font = font(S, 'sans', p.labelSize || 52, 700); ctx.fillStyle = S.sub;
        ctx.fillText(stripRich(p.label), W / 2, (p.y ?? 720) + size * 0.62 + 50 + (1 - a) * 30); ctx.restore();
      }
    }
  },
  cues: p => [{ t: p.at || 0, sfx: 'roll', dur: p.dur ?? 1.1 }, { t: (p.at || 0) + (p.dur ?? 1.1), sfx: 'impact', kick: 0.5 }],
};

export const hero = {
  doc: 'A big icon badge that pops in with ripple rings. Great first frame for a hook or a reveal.',
  params: '{ icon, label?, at=0, y=700, color?, size=300 }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0, y = p.y ?? 700, R = (p.size || 300) / 2;
    const s = spring(t - at, 'bouncy'); if (s <= 0) return;
    const col = p.color || S.accent;
    ctx.save();
    for (let k = 0; k < 3; k++) {
      const ph = ((t - at) * 0.9 - k * 0.33); if (ph < 0) continue;
      const f = ph % 1; ctx.globalAlpha = (1 - f) * 0.35; ctx.strokeStyle = col; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(W / 2, y, R * (1 + f * 1.4), 0, 6.283); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.translate(W / 2, y); ctx.scale(s, s); ctx.rotate((1 - s) * -0.4);
    if (S.shadow === 'hard') { ctx.fillStyle = S.line; ctx.beginPath(); ctx.arc(10, 14, R, 0, 6.283); ctx.fill(); }
    if (S.glow) { ctx.shadowColor = col; ctx.shadowBlur = 70; }
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
    if (S.outline) { ctx.lineWidth = S.outline; ctx.strokeStyle = S.line; ctx.stroke(); }
    icon(ctx, p.icon || 'sparkle', 0, 0, R * 1.15, S.name === 'paper' ? S.card : '#ffffff', { width: 2.4, draw: clamp((t - at - 0.1) / 0.4) });
    ctx.restore();
    if (p.label) {
      const a = spring(t - at - 0.2, 'pop'); if (a <= 0) return;
      ctx.save(); ctx.globalAlpha = clamp(a * 2); ctx.textAlign = 'center';
      const size = fitSize(ctx, S, p.label, { maxW: 900, max: 96, maxLines: 2 });
      const L = layoutRich(ctx, S, p.label, { maxW: 900, size });
      ctx.translate(W / 2, y + R + 70 + size * 0.8 + (1 - a) * 40);
      L.items.forEach(it => { ctx.font = it.font; ctx.fillStyle = it.accent ? S.accent : S.ink; ctx.textAlign = 'left'; ctx.fillText(it.w, it.x, it.y); });
      ctx.restore();
    }
  },
  cues: p => [{ t: p.at || 0, sfx: 'pop', kick: 0.3 }],
};
