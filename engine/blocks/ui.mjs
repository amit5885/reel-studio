// UI blocks — checklist, compare, phone, terminal, card, cta, image
import { W, H, clamp, lerp, spring, ease, rgba } from '../core.mjs';
import { font, rr, card as drawCard, icon, stripRich, layoutRich, fitSize } from '../draw.mjs';

function wrap(ctx, text, maxW) {
  const words = stripRich(text).split(/\s+/); const lines = ['']; 
  for (const w of words) { const test = lines.at(-1) ? lines.at(-1) + ' ' + w : w; if (ctx.measureText(test).width > maxW && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = test; }
  return lines;
}

export const checklist = {
  doc: 'Rows that tick (ok:true) or cross out (ok:false) one by one. Use for "3 signs…", mistakes, requirements.',
  params: '{ items:[{text, at?, ok=true}], at=0, stagger=0.45, title?, y=760, strike:true }',
  draw(ctx, p, env) {
    const { S, t } = env; const items = p.items || [];
    const rowH = 196, top = (p.y ?? 760) - (rowH * items.length) / 2 + (p.title ? 60 : 0);
    if (p.title) {
      const a = spring(t - (p.at || 0), 'pop');
      if (a > 0) { ctx.save(); ctx.globalAlpha = clamp(a * 2); ctx.font = font(S, 'display', 110); ctx.fillStyle = S.ink; ctx.textAlign = 'center'; ctx.fillText(stripRich(p.title).toUpperCase(), W / 2, top - 60); ctx.restore(); }
    }
    items.forEach((it, i) => {
      const at = it.at ?? (p.at || 0) + 0.2 + i * (p.stagger ?? 0.45);
      const s = spring(t - at, 'pop'); if (s <= 0) return;
      const y = top + i * rowH, ok = it.ok !== false;
      ctx.save(); ctx.globalAlpha = clamp(s * 2); ctx.translate((1 - s) * -120, 0);
      drawCard(ctx, S, 80, y, 880, rowH - 32, { r: 30 });
      const col = ok ? S.good : S.bad;
      ctx.fillStyle = rgba(col, 0.18); rr(ctx, 100, y + 26, 112, 112, 26); ctx.fill();
      icon(ctx, ok ? 'check' : 'cross', 156, y + 82, 80, col, { width: 3.4, draw: clamp((t - at - 0.1) / 0.25) });
      ctx.font = font(S, 'sans', 60, 800); ctx.fillStyle = S.cardInk; ctx.textAlign = 'left';
      let txt = stripRich(it.text); while (ctx.measureText(txt).width > 680 && txt.length > 4) txt = txt.slice(0, -2) + '…'; ctx.fillText(txt, 246, y + 103);
      if (!ok && p.strike !== false) {
        const sp = clamp((t - at - 0.25) / 0.25), tw = ctx.measureText(txt).width;
        ctx.strokeStyle = S.bad; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(240, y + 82); ctx.lineTo(240 + tw * sp + 12, y + 82); ctx.stroke();
      }
      ctx.restore();
    });
  },
  cues: p => (p.items || []).map((it, i) => ({ t: it.at ?? (p.at || 0) + 0.2 + i * (p.stagger ?? 0.45), sfx: it.ok === false ? 'error' : 'tick' })),
};

export const compare = {
  doc: 'Side-by-side before/after or bad/good cards with a VS badge.',
  params: '{ left:{title, items:[], tone:"bad"}, right:{title, items:[], tone:"good"}, at=0, rightAt?, y=760 }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0, rAt = p.rightAt ?? at + 0.6, cy = p.y ?? 760;
    const nItems = Math.max(p.left?.items?.length || 0, p.right?.items?.length || 0);
    const ch = Math.max(520, 230 + nItems * 150), cw = 420, top = cy - ch / 2;
    [[p.left, at, 80, -1], [p.right, rAt, 540, 1]].forEach(([d, a0, x, dir]) => {
      if (!d) return; const s = spring(t - a0, 'pop'); if (s <= 0) return;
      const tone = d.tone || (dir < 0 ? 'bad' : 'good'), col = S[tone] || S.accent;
      ctx.save(); ctx.globalAlpha = clamp(s * 2); ctx.translate(dir * (1 - s) * 200, 0);
      ctx.translate(x + cw / 2, cy); ctx.rotate((1 - s) * dir * 0.1); ctx.translate(-(x + cw / 2), -cy);
      drawCard(ctx, S, x, top, cw, ch, { glowColor: col });
      ctx.fillStyle = col; rr(ctx, x + 30, top + 30, cw - 60, 90, 20); ctx.fill();
      ctx.font = font(S, 'sans', 46, 900); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(stripRich(d.title || ''), x + cw / 2, top + 90);
      (d.items || []).forEach((txt, i) => {
        const ia = spring(t - a0 - 0.15 - i * 0.12, 'snappy'); if (ia <= 0) return;
        ctx.globalAlpha = clamp(ia * 2);
        const iy = top + 200 + i * 150;
        icon(ctx, tone === 'bad' ? 'cross' : 'check', x + 70, iy, 52, col, { width: 3.4 });
        ctx.font = font(S, 'sans', 46, 700); ctx.fillStyle = S.cardInk; ctx.textAlign = 'left';
        wrap(ctx, txt, cw - 140).slice(0, 2).forEach((ln, k) => ctx.fillText(ln, x + 110, iy + 15 + k * 52));
      });
      ctx.restore();
    });
    const v = spring(t - rAt + 0.1, 'bouncy');
    if (v > 0) {
      ctx.save(); ctx.translate(520, cy); ctx.scale(v, v); ctx.rotate((1 - v) * 0.6);
      ctx.fillStyle = S.ink; ctx.beginPath(); ctx.arc(0, 0, 66, 0, 6.283); ctx.fill();
      ctx.fillStyle = S.bg; ctx.font = font(S, 'display', 64); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('VS', 0, 4);
      ctx.restore();
    }
  },
  cues: p => [{ t: p.at || 0, sfx: 'swish' }, { t: p.rightAt ?? (p.at || 0) + 0.6, sfx: 'swish' }, { t: (p.rightAt ?? (p.at || 0) + 0.6) - 0.05, sfx: 'pop2' }],
};

export const phone = {
  doc: 'Phone with a chat thread. "them" messages show a typing indicator first. Use for DMs, customer messages, AI chats.',
  params: '{ title="Chat", messages:[{from:"them"|"me", text, at?}], at=0, stagger=0.9, y=760 }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0, cy = p.y ?? 760;
    const pw = 700, ph = 1120, px = W / 2 - pw / 2, py = cy - ph / 2;
    const a = spring(t - at, 'pop'); if (a <= 0) return;
    ctx.save(); ctx.globalAlpha = clamp(a * 2); ctx.translate(0, (1 - a) * 300);
    drawCard(ctx, S, px - 18, py - 18, pw + 36, ph + 36, { fill: S.name === 'paper' ? S.ink : '#05070a', r: 80 });
    ctx.fillStyle = S.name === 'paper' ? S.card : '#0f1319'; rr(ctx, px, py, pw, ph, 64); ctx.fill();
    ctx.save(); rr(ctx, px, py, pw, ph, 64); ctx.clip();
    ctx.fillStyle = rgba(S.ink, 0.06); ctx.fillRect(px, py, pw, 150);
    ctx.fillStyle = S.name === 'paper' ? S.ink : '#05070a'; rr(ctx, W / 2 - 80, py + 18, 160, 36, 18); ctx.fill();
    ctx.fillStyle = S.accent; ctx.beginPath(); ctx.arc(px + 70, py + 98, 26, 0, 6.283); ctx.fill();
    ctx.font = font(S, 'sans', 40, 800); ctx.fillStyle = S.name === 'paper' ? S.ink : '#fff'; ctx.textAlign = 'left'; ctx.fillText(stripRich(p.title || 'Chat'), px + 112, py + 112);
    const msgs = p.messages || []; let y = py + 200;
    const bubbles = [];
    msgs.forEach((m, i) => {
      const mt = m.at ?? at + 0.5 + i * (p.stagger ?? 0.9);
      ctx.font = font(S, 'sans', 46, 600);
      const lines = wrap(ctx, m.text, pw - 190), bw = Math.max(...lines.map(l => ctx.measureText(l).width)) + 64, bh = lines.length * 58 + 40;
      const me = m.from === 'me';
      if (!me && t > mt - 0.6 && t < mt) bubbles.push({ typing: true, y, me });
      if (t >= mt) bubbles.push({ y, lines, bw, bh, me, s: spring(t - mt, 'pop') });
      if (t >= mt - 0.6) y += (t >= mt ? bh : 80) + 24;
    });
    const overflow = Math.max(0, y - (py + ph - 40));
    for (const b of bubbles) {
      const by = b.y - overflow;
      if (b.typing) {
        ctx.fillStyle = rgba(S.ink, 0.12); rr(ctx, px + 30, by, 150, 76, 38); ctx.fill();
        for (let k = 0; k < 3; k++) { ctx.fillStyle = rgba(S.ink, 0.35 + 0.5 * Math.max(0, Math.sin(t * 10 - k))); ctx.beginPath(); ctx.arc(px + 72 + k * 34, by + 38, 11, 0, 6.283); ctx.fill(); }
        continue;
      }
      const bx = b.me ? px + pw - 30 - b.bw : px + 30;
      ctx.save(); ctx.translate(bx + (b.me ? b.bw : 0), by + b.bh); ctx.scale(b.s, b.s); ctx.translate(-(bx + (b.me ? b.bw : 0)), -(by + b.bh));
      ctx.fillStyle = b.me ? S.accent2 : rgba(S.ink, 0.14); rr(ctx, bx, by, b.bw, b.bh, 34); ctx.fill();
      ctx.fillStyle = b.me ? '#fff' : (S.name === 'paper' ? S.ink : '#fff'); ctx.font = font(S, 'sans', 46, 600);
      b.lines.forEach((ln, k) => ctx.fillText(ln, bx + 32, by + 62 + k * 58));
      ctx.restore();
    }
    ctx.restore(); ctx.restore();
  },
  cues: p => [{ t: p.at || 0, sfx: 'swish' }, ...(p.messages || []).map((m, i) => ({ t: m.at ?? (p.at || 0) + 0.5 + i * (p.stagger ?? 0.9), sfx: 'bubble' }))],
};

export const terminal = {
  doc: 'Code/terminal window. "cmd" lines type out with a cursor, "out" lines appear instantly.',
  params: '{ title="terminal", lines:[{text, at?, type:"cmd"|"out", color?:"good"|"bad"|"accent"}], at=0, cps=38, y=740 }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0, cy = p.y ?? 740, ww = 860, wh = Math.max(420, 170 + (p.lines || []).length * 58 + 60), wx = 100, wy = cy - wh / 2;
    const a = spring(t - at, 'pop'); if (a <= 0) return;
    ctx.save(); ctx.globalAlpha = clamp(a * 2); ctx.translate(W / 2, cy); ctx.scale(lerp(0.85, 1, a), lerp(0.85, 1, a)); ctx.translate(-W / 2, -cy);
    drawCard(ctx, S, wx, wy, ww, wh, { fill: S.name === 'paper' ? '#1c1a17' : '#0a0d12', r: 28 });
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(wx + 50 + i * 40, wy + 46, 12, 0, 6.283); ctx.fill(); });
    ctx.font = font(S, 'mono', 28, 500); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.textAlign = 'center'; ctx.fillText(p.title || 'terminal', wx + ww / 2, wy + 56);
    ctx.textAlign = 'left'; let y = wy + 140; const cps = p.cps || 38;
    let cursor = null;
    (p.lines || []).forEach((ln, i) => {
      const lt = ln.at ?? at + 0.3 + i * 0.7; if (t < lt) return;
      const cmd = (ln.type || (i === 0 ? 'cmd' : 'out')) === 'cmd';
      const full = (cmd ? '$ ' : '') + ln.text;
      const shown = cmd ? full.slice(0, 2 + Math.floor((t - lt) * cps)) : full;
      ctx.font = font(S, 'mono', 38, cmd ? 700 : 500);
      ctx.fillStyle = ln.color ? (S[ln.color] || ln.color) : cmd ? '#ffffff' : 'rgba(255,255,255,0.72)';
      ctx.fillText(shown, wx + 44, y);
      if (cmd && shown.length < full.length) cursor = { x: wx + 44 + ctx.measureText(shown).width + 4, y };
      else cursor = { x: wx + 44 + ctx.measureText(shown).width + 4, y };
      y += 58;
    });
    if (cursor && Math.floor(t * 2.4) % 2 === 0) { ctx.fillStyle = S.accent; ctx.fillRect(cursor.x, cursor.y - 34, 20, 42); }
    ctx.restore();
  },
  cues: p => (p.lines || []).map((ln, i) => ({ t: ln.at ?? (p.at || 0) + 0.3 + i * 0.7, sfx: (ln.type || (i === 0 ? 'cmd' : 'out')) === 'cmd' ? 'type' : 'tick', dur: ((ln.text || '').length + 2) / (p.cps || 38) })),
};

export const card = {
  doc: 'Hero card with optional icon, tag chip, title and body. The default "reveal" block.',
  params: '{ title, body?, tag?, icon?, at=0, y=760, tone?:"accent"|"good"|"bad" }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0, cy = p.y ?? 760;
    const s = spring(t - at, 'pop'); if (s <= 0) return;
    const tone = S[p.tone] || S.accent;
    ctx.save();
    const size = fitSize(ctx, S, p.title, { maxW: 740, max: 84, min: 48, maxLines: 3 });
    const L = layoutRich(ctx, S, p.title, { maxW: 740, size, align: 'left' });
    ctx.font = font(S, 'sans', 40, 500);
    const body = p.body ? wrap(ctx, p.body, 740) : [];
    const ch = 70 + (p.icon ? 140 : 0) + (p.tag ? 80 : 0) + L.height + (body.length ? 30 + body.length * 54 : 0) + 50;
    const cx = 80, cw = 880, top = cy - ch / 2;
    ctx.globalAlpha = clamp(s * 2); ctx.translate(W / 2, cy); ctx.scale(lerp(0.6, 1, s), lerp(0.6, 1, s)); ctx.rotate((1 - s) * -0.12); ctx.translate(-W / 2, -cy);
    drawCard(ctx, S, cx, top, cw, ch, { glowColor: tone });
    let y = top + 70;
    if (p.icon) { ctx.fillStyle = rgba(tone, 0.16); rr(ctx, cx + 70, y - 10, 120, 120, 30); ctx.fill(); icon(ctx, p.icon, cx + 130, y + 50, 72, tone, { width: 2.6 }); y += 140; }
    if (p.tag) { ctx.font = font(S, 'sans', 32, 800); const tw = ctx.measureText(p.tag.toUpperCase()).width; ctx.fillStyle = tone; rr(ctx, cx + 70, y - 8, tw + 44, 56, 28); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(p.tag.toUpperCase(), cx + 92, y + 31); y += 80; }
    ctx.textAlign = 'left';
    L.items.forEach(it => { ctx.font = it.font; ctx.fillStyle = it.accent ? tone : S.cardInk; ctx.fillText(it.w, cx + 70 + it.x, y + size * 0.8 + it.y); });
    y += L.height + 30;
    ctx.font = font(S, 'sans', 40, 500); ctx.fillStyle = S.sub;
    body.forEach((ln, k) => { const ba = clamp((t - at - 0.25 - k * 0.08) / 0.25); ctx.globalAlpha = ba; ctx.fillText(ln, cx + 70, y + 40 + k * 54); });
    ctx.restore();
  },
  cues: p => [{ t: p.at || 0, sfx: 'pop', kick: 0.25 }],
};

export const cta = {
  doc: 'Keyword CTA: "Comment KEYWORD" with a comment box that types the word and an arrow toward the comment button.',
  params: '{ keyword, text?, at=0, y=720, sub? }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0, cy = p.y ?? 720, kw = (p.keyword || 'GUIDE').toUpperCase();
    const a = spring(t - at, 'pop'); if (a <= 0) return;
    ctx.save(); ctx.textAlign = 'center';
    ctx.globalAlpha = clamp(a * 2); ctx.font = font(S, 'sans', 72, 900); ctx.fillStyle = S.ink;
    ctx.fillText(stripRich(p.text || 'Comment'), W / 2, cy - 190 + (1 - a) * 40);
    const ks = spring(t - at - 0.2, 'slam');
    if (ks > 0) {
      const pulse = 1 + 0.045 * Math.sin(Math.max(0, t - at - 0.6) * 5.5) * clamp((t - at - 0.6) * 2);
      ctx.save(); ctx.translate(W / 2, cy - 40); ctx.scale(lerp(2, 1, ks) * pulse, lerp(2, 1, ks) * pulse); ctx.rotate(0.03 * Math.sin(Math.max(0, t - at - 0.6) * 2.7)); ctx.globalAlpha = clamp(ks * 3);
      ctx.font = font(S, 'display', 170); const kwW = ctx.measureText(kw).width;
      if (S.shadow === 'hard') { ctx.fillStyle = S.line; rr(ctx, -kwW / 2 - 40 + 12, -110 + 14, kwW + 80, 200, 30); ctx.fill(); }
      if (S.glow) { ctx.shadowColor = S.accent; ctx.shadowBlur = 60; }
      ctx.fillStyle = S.accent; rr(ctx, -kwW / 2 - 40, -110, kwW + 80, 200, 30); ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(kw, 0, 0);
      const sh = ((t - at) % 1.6) / 1.6;
      ctx.save(); rr(ctx, -kwW / 2 - 40, -110, kwW + 80, 200, 30); ctx.clip();
      const gx = lerp(-kwW, kwW, sh), gr = ctx.createLinearGradient(gx - 120, 0, gx + 120, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr; ctx.fillRect(-kwW, -120, kwW * 2, 240); ctx.restore();
      ctx.restore();
    }
    // comment box typing the keyword
    const bt = at + 0.55, b = spring(t - bt, 'pop');
    if (b > 0) {
      ctx.save(); ctx.globalAlpha = clamp(b * 2); ctx.translate(0, (1 - b) * 80);
      const bx = 100, by = cy + 150, bw = 840, bh = 120;
      drawCard(ctx, S, bx, by, bw, bh, { r: 60 });
      ctx.fillStyle = S.accent2; ctx.beginPath(); ctx.arc(bx + 62, by + 60, 34, 0, 6.283); ctx.fill();
      const typed = kw.slice(0, Math.floor(clamp((t - bt - 0.2) / 0.5) * kw.length));
      ctx.font = font(S, 'sans', 46, 700); ctx.fillStyle = typed ? S.cardInk : S.sub; ctx.textAlign = 'left';
      ctx.fillText(typed || 'Add a comment…', bx + 120, by + 76);
      if (Math.floor(t * 2.4) % 2 === 0) { ctx.fillStyle = S.accent; ctx.fillRect(bx + 124 + ctx.measureText(typed).width, by + 34, 5, 54); }
      const sendOn = typed.length === kw.length;
      ctx.fillStyle = sendOn ? S.accent : rgba(S.ink, 0.15); ctx.beginPath(); ctx.arc(bx + bw - 62, by + 60, 40, 0, 6.283); ctx.fill();
      icon(ctx, 'up', bx + bw - 62, by + 60, 44, '#fff', { width: 3 });
      ctx.restore();
    }
    if (p.sub) { const sa = clamp((t - at - 1.2) / 0.3); ctx.globalAlpha = sa; ctx.font = font(S, 'sans', 42, 600); ctx.fillStyle = S.sub; ctx.textAlign = 'center'; ctx.fillText(stripRich(p.sub), W / 2, cy + 360); }
    // bouncing arrow toward the comment button on the right edge
    const ar = clamp((t - at - 1.0) / 0.3);
    if (ar > 0) { ctx.globalAlpha = ar; ctx.save(); const bob = Math.abs(Math.sin(t * 6)) * 34; ctx.translate(880 + bob, cy + 450 + bob); ctx.rotate(Math.PI / 4); icon(ctx, 'arrow', 0, 0, 140, S.accent, { width: 3.4 }); ctx.restore(); }
    ctx.restore();
  },
  cues: p => [{ t: p.at || 0, sfx: 'pop' }, { t: (p.at || 0) + 0.26, sfx: 'impact', kick: 0.4 }, { t: (p.at || 0) + 0.75, sfx: 'type', dur: 0.5 }, { t: (p.at || 0) + 1.3, sfx: 'ding' }],
};

export const image = {
  doc: 'Your screenshot or photo (path relative to the reel folder) in a phone/browser/card frame with a slow push-in. focus zooms toward a point.',
  params: '{ src, at=0, frame:"card"|"phone"|"browser"|"none", y=760, w=900, zoom=0.06, focus?:{x:0..1, y:0..1, scale=1.6, at} }',
  draw(ctx, p, env) {
    const { S, t } = env; const img = env.images?.[p.src]; const at = p.at || 0;
    const s = spring(t - at, 'pop'); if (s <= 0) return;
    const cy = p.y ?? 760; let w = p.frame === 'phone' ? 560 : (p.w || 840);
    const h = img ? Math.min(1100, (w * img.height) / img.width) : w * 0.6; if (img && (w * img.height) / img.width > 1100) w = (1100 * img.width) / img.height;
    const x = W / 2 - w / 2, y = cy - h / 2;
    ctx.save(); ctx.globalAlpha = clamp(s * 2); ctx.translate(W / 2, cy); ctx.scale(lerp(0.75, 1, s), lerp(0.75, 1, s)); ctx.translate(-W / 2, -cy + (1 - s) * 120);
    const pad = p.frame === 'none' ? 0 : p.frame === 'phone' ? 22 : 14;
    if (p.frame !== 'none') drawCard(ctx, S, x - pad, y - pad - (p.frame === 'browser' ? 56 : 0), w + pad * 2, h + pad * 2 + (p.frame === 'browser' ? 56 : 0), { fill: p.frame === 'phone' ? '#05070a' : S.card, r: p.frame === 'phone' ? 70 : 28 });
    if (p.frame === 'browser') ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x + 26 + i * 32, y - 36, 10, 0, 6.283); ctx.fill(); });
    ctx.save(); rr(ctx, x, y, w, h, p.frame === 'phone' ? 52 : 16); ctx.clip();
    if (img) {
      let z = 1 + (p.zoom ?? 0.06) * clamp((t - at) / 4);
      let fx = 0.5, fy = 0.5;
      if (p.focus) { const f = spring(t - (p.focus.at ?? at + 1), 'soft'); z *= lerp(1, p.focus.scale || 1.6, clamp(f)); fx = lerp(0.5, p.focus.x ?? 0.5, clamp(f)); fy = lerp(0.5, p.focus.y ?? 0.5, clamp(f)); }
      ctx.translate(x + w * fx, y + h * fy); ctx.scale(z, z); ctx.drawImage(img, -w * fx, -h * fy, w, h);
    } else { ctx.fillStyle = rgba(S.ink, 0.1); ctx.fillRect(x, y, w, h); ctx.fillStyle = S.sub; ctx.font = font(S, 'sans', 36, 600); ctx.textAlign = 'center'; ctx.fillText('missing: ' + p.src, W / 2, cy); }
    ctx.restore(); ctx.restore();
  },
  cues: p => [{ t: p.at || 0, sfx: 'swish' }, ...(p.focus ? [{ t: p.focus.at ?? (p.at || 0) + 1, sfx: 'zoom' }] : [])],
};
