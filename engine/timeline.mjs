// timeline.mjs — turns reel.json + voice/words.json into timeline.json
//  • every scene cuts on the first spoken word of its line (minus a small lead)
//  • any param written as "word:sued" (or "word:sued+0.2", "word:sued#2") becomes scene-local seconds
//  • blocks report their own SFX/camera cues; transitions add whooshes
//  • captions are chunked from the word timings
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { BLOCKS, loadCustomBlocks } from './blocks/index.mjs';

const LEAD = 0.1;           // cut this long before the first word lands
const norm = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const TRANSITION_SFX = { whip: 'whoosh', zoom: 'zoom', halftone: 'swish', slide: 'swish', flash: 'impact', cut: null, glitch: 'glitch' };

export async function buildTimeline(reelDir, { fps = 30 } = {}) {
  const reel = JSON.parse(fs.readFileSync(path.join(reelDir, 'reel.json'), 'utf8'));
  const wpath = path.join(reelDir, 'voice', 'words.json');
  if (!fs.existsSync(wpath)) throw new Error('No voice/words.json — run: python3 tools/tts.py ' + reelDir);
  const voice = JSON.parse(fs.readFileSync(wpath, 'utf8'));
  await loadCustomBlocks(path.join(reelDir, 'blocks'));
  const warnings = [];
  const W = voice.words;
  const scenes = reel.scenes.map((sc, i) => ({ ...sc, idx: i, words: W.filter(w => w.scene === i) }));
  scenes.forEach((sc, i) => {
    if (!sc.words.length) throw new Error(`scene ${sc.id || i} has no voiced words (re-run tts.py after editing reel.json)`);
    sc.start = i === 0 ? 0 : Math.max(scenes[i - 1].words.at(-1).t0 + 0.2, sc.words[0].t0 - LEAD);
  });
  scenes.forEach((sc, i) => {
    sc.end = i < scenes.length - 1 ? scenes[i + 1].start : Math.max(sc.words.at(-1).t1 + (reel.outro ?? 1.4), voice.duration);
    sc.dur = sc.end - sc.start;
  });

  // ---- resolve "word:" references
  const resolveWord = (sc, ref) => {
    const m = String(ref).match(/^word:([^+#\-]+)(?:#(\d+))?([+-][\d.]+)?$/);
    if (!m) return ref;
    const target = norm(m[1]), nth = +(m[2] || 1), off = +(m[3] || 0);
    let count = 0;
    for (const w of sc.words) if (norm(w.w) === target && ++count === nth) return +(w.t0 - sc.start + off - 0.04).toFixed(3);
    count = 0;
    for (const w of W) if (norm(w.w) === target && ++count === nth) return +(w.t0 - sc.start + off - 0.04).toFixed(3);
    warnings.push(`scene ${sc.id}: "${m[1]}" is not in the voiceover — cue placed at 0`);
    return 0;
  };
  const walk = (sc, v) => {
    if (typeof v === 'string' && v.startsWith('word:')) return resolveWord(sc, v);
    if (Array.isArray(v)) return v.map(x => walk(sc, x));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(sc, x)]));
    return v;
  };

  const cues = [], outScenes = [];
  for (const sc of scenes) {
    const blocks = (sc.blocks || []).map(b => walk(sc, b));
    if (!blocks.length) warnings.push(`scene ${sc.id}: no visual block — the frame will be empty`);
    const cam = walk(sc, sc.camera || {});
    const kicks = [].concat(cam.kick || []).map(t => ({ t: typeof t === 'number' ? t : t.t, amt: t.amt ?? 1 }));
    const shakes = [].concat(cam.shake || []).map(t => ({ t: typeof t === 'number' ? t : t.t, amt: t.amt ?? 1 }));
    const inT = sc.in || (sc.idx === 0 ? 'cut' : 'cut');
    if (sc.idx > 0 && TRANSITION_SFX[inT]) cues.push({ t: sc.start, sfx: TRANSITION_SFX[inT], src: `${sc.id}:in` });
    for (const b of blocks) {
      const def = BLOCKS[b.type];
      if (!def) { warnings.push(`scene ${sc.id}: unknown block "${b.type}"`); continue; }
      if (b.sfx === false) continue;
      for (const c of (def.cues ? def.cues(b) : [])) {
        if (c.t > sc.dur + 0.05) { warnings.push(`scene ${sc.id}: ${b.type} cue at ${c.t.toFixed(2)}s is after the scene ends (${sc.dur.toFixed(2)}s)`); continue; }
        if (c.sfx) cues.push({ t: sc.start + c.t, sfx: typeof b.sfx === 'string' ? b.sfx : c.sfx, dur: c.dur, src: `${sc.id}:${b.type}` });
        if (c.kick) kicks.push({ t: c.t, amt: c.kick });
        if (c.shake) shakes.push({ t: c.t, amt: c.shake });
      }
    }
    for (const k of kicks) if (!cues.some(c => Math.abs(c.t - (sc.start + k.t)) < 0.08)) cues.push({ t: sc.start + k.t, sfx: 'hit', src: `${sc.id}:kick` });
    outScenes.push({
      id: sc.id || `s${sc.idx + 1}`, start: +sc.start.toFixed(3), end: +sc.end.toFixed(3), dur: +sc.dur.toFixed(3),
      in: inT, inDur: sc.inDur ?? (inT === 'whip' ? 0.28 : inT === 'halftone' ? 0.42 : 0.3),
      bg: sc.bg || null, captions: sc.captions !== false, say: sc.say,
      words: sc.words.map(w => ({ w: w.w, t0: +(w.t0 - sc.start).toFixed(3), t1: +(w.t1 - sc.start).toFixed(3), accent: w.accent })),
      camera: { punch: cam.punch !== false, drift: cam.drift ?? 0.035, kicks, shakes, focus: cam.focus ?? null, tilt: cam.tilt ?? 0 },
      blocks,
    });
  }

  // ---- captions: chunks of up to 3 words / 18 chars, broken at punctuation
  const captions = [];
  for (const sc of outScenes) {
    if (!sc.captions) continue;
    let cur = [];
    const flush = () => { if (cur.length) captions.push({ scene: sc.id, words: cur }); cur = []; };
    for (const w of sc.words) {
      const txt = w.w.replace(/[.,;:]+$/, '').replace(/^["“(]|["”)]$/g, '');
      const len = cur.reduce((s, x) => s + x.w.length + 1, 0) + txt.length;
      if (cur.length >= (reel.captionWords || 3) || (cur.length && len > 18) || (cur.length && w.accent && cur.some(x => x.accent))) flush();
      cur.push({ w: txt, t0: +(sc.start + w.t0).toFixed(3), t1: +(sc.start + w.t1).toFixed(3), accent: w.accent });
      if (/[.!?,;:]$/.test(w.w)) flush();
    }
    flush();
  }
  captions.forEach(c => { c.t0 = +(c.words[0].t0 - 0.05).toFixed(3); });   // all starts first: ends depend on the next start
  captions.forEach((c, i) => {
    const next = captions[i + 1];
    const sceneEnd = outScenes.find(s => s.id === c.scene).end;
    c.t1 = +Math.min(next ? next.t0 : Infinity, c.words.at(-1).t1 + 0.45, sceneEnd).toFixed(3);
  });

  for (const c of captions) if (!Number.isFinite(c.t0) || !Number.isFinite(c.t1) || c.t1 <= c.t0) throw new Error('caption timing broke at "' + c.words.map(w => w.w).join(' ') + '"');
  cues.sort((a, b) => a.t - b.t);
  const duration = +outScenes.at(-1).end.toFixed(3);
  const timeline = {
    fps, width: 1080, height: 1920, duration,
    style: reel.style || 'classic', palette: reel.palette || {}, captionStyle: reel.captionStyle || 'bold',
    voice: voice.has_audio ? 'voice/voice.wav' : null, voiceEngine: voice.engine, music: reel.music || null,
    scenes: outScenes, captions, cues, warnings,
  };
  fs.writeFileSync(path.join(reelDir, 'timeline.json'), JSON.stringify(timeline, null, 1));
  return timeline;
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const t = await buildTimeline(path.resolve(process.argv[2]));
  console.log(`timeline: ${t.scenes.length} scenes, ${t.duration.toFixed(1)}s, ${t.cues.length} sfx cues, ${t.captions.length} caption chunks`);
  t.warnings.forEach(w => console.log('  ⚠ ' + w));
}
