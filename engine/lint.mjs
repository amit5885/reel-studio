// lint.mjs — checks the script in reel.json against the writing rules in references/scripting.md.
//   node engine/lint.mjs reels/<slug>
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { BLOCKS, loadCustomBlocks } from './blocks/index.mjs';

export const BANNED_OPENERS = [
  /^(hey|hi|hello)\b/i, /^so,?\s/i, /^in today'?s (video|reel|post)/i, /^today (i|we)('m| am| are)? /i, /^did you know/i,
  /^have you ever (wondered|thought)/i, /^let'?s (talk|dive|discuss)/i, /^welcome (back|to)/i, /^in a world where/i,
  /^here'?s the thing/i, /^let me tell you/i, /^(okay|ok),? so/i, /^i want to talk about/i, /^this is (a|the) (video|reel)/i,
  /^as (a|an) [a-z]+,/i, /^picture this/i, /^fun fact/i, /^quick (tip|question)/i,
];
export const BANNED_WORDS = [
  'leverage', 'synergy', 'synergies', 'unlock', 'unlocks', 'unleash', 'empower', 'empowers', 'seamless', 'seamlessly', 'game-changer', 'game changer',
  'revolutionize', 'revolutionary', 'cutting-edge', 'state-of-the-art', 'robust', 'utilize', 'utilise', 'delve', 'landscape', 'elevate',
  'harness', 'streamline', 'innovative', 'transformative', 'journey', 'holistic', 'paradigm', 'next-level', 'supercharge', 'supercharged',
  'in conclusion', 'furthermore', 'moreover', 'additionally', 'it is important to note', 'navigate the', 'tapestry', 'realm', 'embark',
  'best-in-class', 'world-class', 'solutions', 'stakeholders', 'optimize', 'optimise', 'ecosystem', 'dive deep', 'deep dive', 'crucial',
];

const words = s => (s || '').replace(/[*_]/g, '').match(/[\p{L}\p{N}'’-]+/gu) || [];

export async function lint(reelDir) {
  const reel = JSON.parse(fs.readFileSync(path.join(reelDir, 'reel.json'), 'utf8'));
  await loadCustomBlocks(path.join(reelDir, 'blocks'));
  const errs = [], warns = [];
  const scenes = reel.scenes || [];
  if (!scenes.length) errs.push('no scenes');
  const all = scenes.map(s => s.say || '').join(' ');
  const total = words(all).length;
  const hook = (scenes[0]?.say || '').replace(/[*_]/g, '').trim();

  for (const re of BANNED_OPENERS) if (re.test(hook)) errs.push(`hook opens with a banned opener (${re.source}). Start with the claim, the number or the conflict.`);
  if (words(hook).length > 12) warns.push(`hook is ${words(hook).length} words — keep the first line to 12 or fewer.`);
  if (/\?$/.test(hook) && words(hook).length > 9) warns.push('long question hooks are weak; make it a statement or a short sharp question.');
  const low = ' ' + all.toLowerCase().replace(/[*_]/g, '') + ' ';
  for (const w of BANNED_WORDS) if (low.includes(' ' + w + ' ') || low.includes(' ' + w + '.') || low.includes(' ' + w + ',')) errs.push(`banned word: "${w}" — say the concrete thing instead.`);
  if (total < 35) warns.push(`script is ${total} words (~${(total / 2.9).toFixed(0)}s). Most formats need 55–120 words.`);
  if (total > 150) warns.push(`script is ${total} words (~${(total / 2.9).toFixed(0)}s). Cut to 120 or fewer.`);
  scenes.forEach((s, i) => {
    const n = words(s.say).length, id = s.id || `s${i + 1}`;
    if (!s.say) errs.push(`${id}: missing "say"`);
    if (n > 16) warns.push(`${id}: ${n} words in one scene — split it (one visual idea per 1.5–3.5 s).`);
    for (const sent of (s.say || '').split(/(?<=[.!?])\s+/)) if (words(sent).length > 14) warns.push(`${id}: sentence over 14 words: "${sent.slice(0, 50)}…"`);
    const acc = (s.say || '').match(/\*[^*]+\*/g) || [];
    if (acc.length > 1) warns.push(`${id}: ${acc.length} accent words — one per scene, or none, keeps them special.`);
    if (!(s.blocks || []).length) errs.push(`${id}: no blocks — every scene needs a visual.`);
    for (const b of s.blocks || []) if (!BLOCKS[b.type]) errs.push(`${id}: unknown block type "${b.type}". Available: ${Object.keys(BLOCKS).join(', ')}`);
    const hl = (s.blocks || []).find(b => b.type === 'headline');
    if (hl && s.captions !== false && words(hl.text).join(' ').toLowerCase() === words(s.say).join(' ').toLowerCase())
      warns.push(`${id}: headline repeats the voiceover word for word and captions are on — set "captions": false for this scene.`);
  });
  const last = scenes.at(-1);
  if (last && !(last.blocks || []).some(b => b.type === 'cta') && !/comment|follow|save|share|link/i.test(last.say || ''))
    warns.push('no CTA in the last scene. A keyword CTA ("Comment X and I\'ll send…") turns views into followers.');
  if (scenes[0] && !(scenes[0].blocks || []).some(b => (typeof b.at === 'number' ? b.at : 0) <= 0))
    warns.push('first scene: nothing is on screen at 0s. Give the hook block "at": -0.25.');
  return { errs, warns, total };
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = await lint(path.resolve(process.argv[2]));
  console.log(`script: ${r.total} words (~${(r.total / 2.9).toFixed(0)}s)`);
  r.errs.forEach(e => console.log('  ✗ ' + e)); r.warns.forEach(w => console.log('  ⚠ ' + w));
  if (!r.errs.length && !r.warns.length) console.log('  ✓ script passes');
  process.exit(r.errs.length ? 1 : 0);
}
