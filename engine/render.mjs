// render.mjs — renders timeline.json to video frames (no browser, no Remotion licence needed).
//   node engine/render.mjs reels/<slug>              final 1080x1920 30fps -> out/video.mp4 (silent; make.mjs adds audio)
//   node engine/render.mjs reels/<slug> --preview    540x960, fast look
//   node engine/render.mjs reels/<slug> --qa         270x480 @10fps, no captions -> qa/qa.mp4 (for motion scoring)
//   node engine/render.mjs reels/<slug> --stills     contact sheet with safe zones -> qa/stills.png
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { W, H, clamp, lerp, spring, ease, noise1, rgba, hashStr } from './core.mjs';
import { resolveStyle } from './styles.mjs';
import { loadFonts, background, grain, vignette, bloom, font, rr } from './draw.mjs';
import { BLOCKS, loadCustomBlocks } from './blocks/index.mjs';

export async function createRenderer(reelDir, { scale = 1, captions = true, film = true } = {}) {
  const tl = JSON.parse(fs.readFileSync(path.join(reelDir, 'timeline.json'), 'utf8'));
  loadFonts(path.join(reelDir, 'fonts'));
  await loadCustomBlocks(path.join(reelDir, 'blocks'));
  const S = resolveStyle(tl.style, tl.palette);
  const images = {};
  for (const sc of tl.scenes) for (const b of sc.blocks) if (b.src && !images[b.src]) {
    const p = path.resolve(reelDir, b.src);
    if (fs.existsSync(p)) images[b.src] = await loadImage(p);
  }
  const cw = Math.round(W * scale), ch = Math.round(H * scale);
  const main = createCanvas(cw, ch), mctx = main.getContext('2d');
  const bufA = createCanvas(cw, ch), bufB = createCanvas(cw, ch);

  function camera(sc, t) {
    const c = sc.camera; let s = 1, dx = 0, dy = 0, rot = c.tilt || 0;
    if (c.punch) s += 0.07 * (1 - spring(t, 'soft'));
    s += (c.drift || 0) * clamp(t / Math.max(1, sc.dur));
    dx += 6 * noise1(t * 0.6, sc.id); dy += 6 * noise1(t * 0.5 + 9, sc.id);
    for (const k of c.kicks) { const d = t - k.t; if (d >= 0 && d < 1) s += 0.055 * k.amt * Math.exp(-7 * d) * Math.cos(9 * d); }
    for (const k of c.shakes) { const d = t - k.t; if (d >= 0 && d < 0.6) { const a = 30 * k.amt * Math.exp(-9 * d); dx += a * noise1(d * 40, 1); dy += a * noise1(d * 40, 2); rot += 0.012 * k.amt * Math.exp(-9 * d) * noise1(d * 30, 3); } }
    return { s, dx, dy, rot };
  }

  function drawScene(canvas, sc, t, frame, T) {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    background(ctx, S, T, { seed: hashStr(sc.id), tint: sc.bg ? (S[sc.bg] || sc.bg) : null });
    const cam = camera(sc, t);
    ctx.save();
    ctx.translate(W / 2 + cam.dx, H / 2 + cam.dy); ctx.rotate(cam.rot); ctx.scale(cam.s, cam.s); ctx.translate(-W / 2, -H / 2);
    const env = { S, t, dur: sc.dur, words: sc.words, images, frame, scene: sc };
    for (const b of sc.blocks) {
      const def = BLOCKS[b.type]; if (!def) continue;
      ctx.save();
      try { def.draw(ctx, b, env); } catch (e) { if (!drawScene.warned) { console.error(`block ${b.type} in ${sc.id}: ${e.message}`); drawScene.warned = true; } }
      ctx.restore();
    }
    ctx.restore();
  }

  function blit(src, { x = 0, y = 0, s = 1, alpha = 1, blur = 0 } = {}) {
    mctx.save(); mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.globalAlpha = alpha;
    if (blur > 0.3) mctx.filter = `blur(${blur * scale}px)`;
    mctx.translate(cw / 2 + x * scale, ch / 2 + y * scale); mctx.scale(s, s); mctx.drawImage(src, -cw / 2, -ch / 2);
    mctx.restore();
  }
  // motion-blurred blit: accumulate N offset copies (running average)
  function blitBlur(src, x, y, vx, vy, n = 7) {
    for (let k = 0; k < n; k++) { const f = k / (n - 1) - 0.5; blit(src, { x: x + vx * f, y: y + vy * f, alpha: 1 / (k + 1) }); }
  }

  function transition(type, p, prev, cur, dir = 1) {
    const e = ease.inOutCubic(p);
    if (type === 'whip') {
      const v = Math.sin(p * Math.PI) * 260; // blur length peaks mid-whip
      blitBlur(prev, -e * W * dir, 0, v * dir, 0);
      blitBlur(cur, (1 - e) * W * dir, 0, v * dir, 0);
    } else if (type === 'zoom') {
      blit(prev, { s: lerp(1, 1.9, e), alpha: 1 - e, blur: 18 * e });
      blit(cur, { s: lerp(0.65, 1, ease.outCubic(p)), alpha: clamp(p * 2), blur: 14 * (1 - p) });
    } else if (type === 'halftone') {
      blit(prev);
      mctx.save(); mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.beginPath();
      const step = 64 * scale;
      for (let y = 0; y < ch + step; y += step) for (let x = 0; x < cw + step; x += step) {
        const d = (x / cw) * 0.35 + (y / ch) * 0.65, r = step * 0.76 * clamp(p * 2.2 - d * 1.2);
        if (r > 0.5) { mctx.moveTo(x + r, y); mctx.arc(x, y, r, 0, 6.283); }
      }
      mctx.clip(); mctx.drawImage(cur, 0, 0); mctx.restore();
    } else if (type === 'slide') {
      blit(prev, { y: -e * 220, alpha: 1 }); 
      mctx.save(); mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.fillStyle = `rgba(0,0,0,${0.5 * e})`; mctx.fillRect(0, 0, cw, ch); mctx.restore();
      blitBlur(cur, 0, (1 - e) * H, 0, Math.sin(p * Math.PI) * 180, 5);
    } else if (type === 'flash') {
      blit(cur);
      mctx.save(); mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.fillStyle = rgba(S.ink, 0.85 * (1 - p)); mctx.fillRect(0, 0, cw, ch); mctx.restore();
    } else if (type === 'glitch') {
      const src = p < 0.5 ? prev : cur, slices = 14;
      for (let i = 0; i < slices; i++) {
        const y0 = (i / slices) * ch, h0 = ch / slices, off = (noise1(i * 3.1 + p * 20, 7) * 120 * Math.sin(p * Math.PI)) * scale;
        mctx.save(); mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.drawImage(src, 0, y0, cw, h0, off, y0, cw, h0); mctx.restore();
      }
      mctx.save(); mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.globalCompositeOperation = 'lighter'; mctx.globalAlpha = 0.25 * Math.sin(p * Math.PI);
      mctx.drawImage(src, 14 * scale, 0); mctx.restore();
    } else blit(cur);
  }

  // ---- kinetic captions
  function drawCaptions(T) {
    const chunk = tl.captions.find(c => T >= c.t0 && T < c.t1);
    if (!chunk) return;
    const ctx = mctx; ctx.save(); ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const y = tl.captionY || 1410, style = tl.captionStyle;
    const base = style === 'clean' ? 62 : 74;
    const items = chunk.words.map(w => {
      const acc = w.accent;
      const f = acc ? font(S, 'serif', Math.round(base * 1.3)) : font(S, 'sans', base, 900);
      ctx.font = f; const txt = acc ? w.w : (style === 'clean' ? w.w : w.w.toUpperCase());
      const pad = acc ? base * 0.22 : 0;   // italic serif overhangs its measured box
      return { ...w, txt, f, pad, width: ctx.measureText(txt).width + pad * 2 };
    });
    const gap = base * 0.3, total = items.reduce((s, i) => s + i.width, 0) + gap * (items.length - 1);
    let x = W / 2 - total / 2;
    const pop = spring(T - chunk.t0, 'snappy');
    const fit = Math.min(1, 880 / total);   // long words / languages: shrink to the safe width
    ctx.translate(W / 2, y); ctx.scale(lerp(0.85, 1, pop) * fit, lerp(0.85, 1, pop) * fit); ctx.translate(-W / 2, -y);
    ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
    for (const it of items) {
      const lead = it.accent ? 0.12 : 0.02;                 // accent words land a beat before they are said
      const shown = T >= it.t0 - lead;
      const active = T >= it.t0 - lead && T < it.t1 + 0.05;
      const ws = it.accent ? spring(T - (it.t0 - lead), 'bouncy') : 1;
      if (it.accent && !shown) { x += it.width + gap; continue; }   // accent words stay hidden until they pop
      ctx.save();
      ctx.translate(x + it.width / 2, y); ctx.scale(ws * (active && !it.accent ? 1.06 : 1), ws * (active && !it.accent ? 1.06 : 1)); ctx.translate(-(x + it.width / 2), -y);
      ctx.globalAlpha = shown ? 1 : 0.45; ctx.font = it.f;
      if (style === 'pill' && active) { ctx.fillStyle = S.accent; rr(ctx, x - 14, y - base * 0.88, it.width + 28, base * 1.12, 16); ctx.fill(); }
      const fill = it.accent ? S.accent : (active && style !== 'pill' ? (style === 'clean' ? S.ink : S.warn) : (S.name === 'paper' ? S.ink : '#ffffff'));
      ctx.strokeStyle = S.name === 'paper' ? S.card : 'rgba(0,0,0,0.92)'; ctx.lineWidth = style === 'clean' ? 0 : 15;
      const tx = x + it.pad;
      if (ctx.lineWidth) ctx.strokeText(it.txt, tx, y);
      if (style === 'clean') { ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 18; }
      ctx.fillStyle = style === 'pill' && active ? '#fff' : fill; ctx.fillText(it.txt, tx, y);
      ctx.restore();
      x += it.width + gap;
    }
    ctx.restore();
  }

  function sceneAt(T) {
    let i = tl.scenes.findIndex(s => T >= s.start && T < s.end);
    if (i < 0) i = T < 0 ? 0 : tl.scenes.length - 1;
    return i;
  }

  function renderFrame(T, frame, { withCaptions = captions } = {}) {
    const i = sceneAt(T), sc = tl.scenes[i], t = T - sc.start;
    drawScene(bufA, sc, t, frame, T);
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    if (i > 0 && sc.in !== 'cut' && t < sc.inDur) {
      const prev = tl.scenes[i - 1];
      drawScene(bufB, prev, T - prev.start, frame, T);
      transition(sc.in, clamp(t / sc.inDur), bufB, bufA, i % 2 ? 1 : -1);
    } else {
      const f = sc.camera.focus ? 16 * (1 - ease.outCubic(clamp(t / 0.4))) : 0;
      blit(bufA, { blur: f });
    }
    if (S.glow) { mctx.setTransform(1, 0, 0, 1, 0, 0); bloom(mctx, main, 0.35, 22 * scale); }
    mctx.setTransform(scale, 0, 0, scale, 0, 0);
    if (withCaptions) drawCaptions(T);
    if (film) grain(mctx, S, frame);
    vignette(mctx, S);
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    return main;
  }

  return { tl, S, main, cw, ch, renderFrame };
}

export function safeZones(ctx, scale = 1) {
  ctx.save(); ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = 'rgba(255,40,40,0.20)';
  ctx.fillRect(0, 0, W, 220);            // top: account name / audio row
  ctx.fillRect(0, 1500, W, 420);         // bottom: caption, username, music
  ctx.fillRect(960, 860, 120, 640);      // right rail: like / comment / share
  ctx.strokeStyle = 'rgba(255,40,40,0.8)'; ctx.lineWidth = 4; ctx.setLineDash([16, 12]);
  ctx.strokeRect(60, 220, 900, 1280);
  ctx.restore();
}

async function main() {
  const args = process.argv.slice(2);
  const reelDir = path.resolve(args.find(a => !a.startsWith('--')));
  const has = f => args.includes(f);
  const val = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };
  const qa = has('--qa'), preview = has('--preview'), stills = has('--stills');
  const scale = qa ? 0.25 : preview ? 0.5 : stills ? 0.25 : 1;
  const r = await createRenderer(reelDir, { scale, captions: !qa, film: !qa });
  const { tl } = r;

  if (stills) {
    const shots = [];
    for (const sc of tl.scenes) for (const f of [0.12, 0.55, 0.95]) shots.push({ sc, T: sc.start + Math.min(sc.dur - 0.04, Math.max(0.02, sc.dur * f)) });
    shots.unshift({ sc: tl.scenes[0], T: 0 });
    const cols = 4, tw = r.cw, th = r.ch, pad = 12, labelH = 34;
    const rows = Math.ceil(shots.length / cols);
    const sheet = createCanvas(cols * (tw + pad) + pad, rows * (th + pad + labelH) + pad), sx = sheet.getContext('2d');
    sx.fillStyle = '#222'; sx.fillRect(0, 0, sheet.width, sheet.height);
    shots.forEach((s, i) => {
      const fr = r.renderFrame(s.T, Math.round(s.T * 30)); fr.data();
      safeZones(fr.getContext('2d'), scale);
      const x = pad + (i % cols) * (tw + pad), y = pad + Math.floor(i / cols) * (th + pad + labelH);
      sx.drawImage(fr, x, y + labelH);
      sx.fillStyle = '#fff'; sx.font = '600 20px "Inter"'; sx.fillText(`${i === 0 ? 'FRAME 0 · ' : ''}${s.sc.id} @ ${s.T.toFixed(2)}s`, x + 4, y + 24);
    });
    fs.mkdirSync(path.join(reelDir, 'qa'), { recursive: true });
    const out = path.join(reelDir, 'qa', 'stills.png');
    fs.writeFileSync(out, sheet.toBuffer('image/png'));
    // full-size hook frame for the cover
    console.log('stills ->', out);
    return;
  }

  const fps = qa ? 10 : Number(val('--fps', tl.fps || 30));
  const from = Number(val('--from', 0)), to = Number(val('--to', tl.duration));
  const outFile = path.resolve(reelDir, val('--out', qa ? 'qa/qa.mp4' : preview ? 'out/preview_silent.mp4' : 'out/video.mp4'));
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const ff = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${r.cw}x${r.ch}`, '-r', String(fps), '-i', '-',
    '-c:v', 'libx264', '-preset', qa ? 'ultrafast' : has('--hq') ? 'slow' : 'veryfast', '-crf', qa ? '28' : '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outFile], { stdio: ['pipe', 'inherit', 'inherit'] });
  const n = Math.round((to - from) * fps), t0 = Date.now();
  for (let f = 0; f < n; f++) {
    const T = from + f / fps;
    const c = r.renderFrame(T, f);
    // data() flushes skia's recorded commands (getImageData leaks ~10MB/frame) but is a live view: copy it
    const buf = Buffer.from(c.data());
    if (!ff.stdin.write(buf)) await new Promise(res => ff.stdin.once('drain', res));
    if (!qa && f % 30 === 0) process.stdout.write(`\r  frame ${f}/${n}  (${((Date.now() - t0) / (f + 1)).toFixed(0)} ms/frame)   `);
  }
  ff.stdin.end();
  await new Promise(res => ff.on('close', res));
  if (!qa) process.stdout.write('\n');
  console.log(`${qa ? 'qa' : preview ? 'preview' : 'video'} -> ${outFile}  (${n} frames, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(e => { console.error(e); process.exit(1); });
