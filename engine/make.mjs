// make.mjs — one command for the whole pipeline.
//   node engine/make.mjs reels/<slug>            draft check: lint → timeline → QA render → motion score → stills
//   node engine/make.mjs reels/<slug> --preview  + half-res preview with sound (out/preview.mp4)
//   node engine/make.mjs reels/<slug> --final    + full render → mix → master → out/reel.mp4, cover.jpg, post.txt
// Options: --music path/to/track.mp3   --skip-qa   --no-sfx
// (Voice is a separate step because it costs credits: python3 tools/tts.py reels/<slug>)
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { lint } from './lint.mjs';
import { buildTimeline } from './timeline.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PY = process.platform === 'win32' ? 'python' : 'python3';
const args = process.argv.slice(2);
const reelDir = path.resolve(args.find(a => !a.startsWith('--')) || '');
const has = f => args.includes(f);
const val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };

function run(cmd, cmdArgs, label) {
  const r = spawnSync(cmd, cmdArgs, { stdio: 'inherit', cwd: ROOT });
  if (r.status !== 0) { console.error(`\n✗ ${label} failed`); process.exit(1); }
}
const step = s => console.log(`\n▸ ${s}`);

if (!fs.existsSync(path.join(reelDir, 'reel.json'))) { console.error('usage: node engine/make.mjs reels/<slug> [--preview|--final]'); process.exit(1); }

step('script check');
const L = await lint(reelDir);
L.errs.forEach(e => console.log('  ✗ ' + e)); L.warns.forEach(w => console.log('  ⚠ ' + w));
if (L.errs.length) { console.log('\nFix the errors above in reel.json, then run again.'); process.exit(1); }
if (!L.errs.length && !L.warns.length) console.log('  ✓ passes');

if (!fs.existsSync(path.join(reelDir, 'voice', 'words.json'))) {
  step('no voice yet — making estimated timings for a silent draft');
  run(PY, ['tools/tts.py', reelDir, '--engine', 'estimate'], 'timing estimate');
} else {
  const rj = fs.statSync(path.join(reelDir, 'reel.json')).mtimeMs, wj = fs.statSync(path.join(reelDir, 'voice', 'words.json')).mtimeMs;
  const voiced = JSON.parse(fs.readFileSync(path.join(reelDir, 'voice', 'words.json'), 'utf8'));
  const reel = JSON.parse(fs.readFileSync(path.join(reelDir, 'reel.json'), 'utf8'));
  const sayNow = reel.scenes.map(s => (s.say || '').replace(/[*_]/g, '').trim()).join(' ').split(/\s+/).length;
  if (rj > wj && sayNow !== voiced.words.length) console.log('  ⚠ the script changed since the voice was made — re-run tts.py or the words will drift.');
}

step('timeline');
const tl = await buildTimeline(reelDir, { fps: Number(val('--fps') || 30) });
if (val('--music')) { tl.music = path.resolve(val('--music')); fs.writeFileSync(path.join(reelDir, 'timeline.json'), JSON.stringify(tl, null, 1)); }
console.log(`  ${tl.scenes.length} scenes · ${tl.duration.toFixed(1)}s · ${tl.cues.length} sound cues · voice: ${tl.voiceEngine}`);
tl.warnings.forEach(w => console.log('  ⚠ ' + w));

if (!has('--skip-qa')) {
  step('QA render + motion score');
  run('node', ['engine/render.mjs', reelDir, '--qa'], 'QA render');
  run(PY, ['tools/motion.py', reelDir], 'motion check');
  step('contact sheet');
  run('node', ['engine/render.mjs', reelDir, '--stills'], 'stills');
}

const mixArgs = ['tools/mix.py', reelDir, ...(has('--no-sfx') ? ['--no-sfx'] : [])];
const mux = (video, out) => {
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', video, '-i', path.join(reelDir, 'out', 'audio.m4a'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'copy', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
  if (r.status) process.exit(1);
};

if (has('--preview')) {
  step('preview render (540x960)');
  run('node', ['engine/render.mjs', reelDir, '--preview'], 'preview render');
  run(PY, mixArgs, 'mix');
  mux(path.join(reelDir, 'out', 'preview_silent.mp4'), path.join(reelDir, 'out', 'preview.mp4'));
  fs.rmSync(path.join(reelDir, 'out', 'preview_silent.mp4'));
  console.log('  preview -> ' + path.join(reelDir, 'out', 'preview.mp4'));
}

if (has('--final')) {
  step('final render (1080x1920, 30fps)');
  run('node', ['engine/render.mjs', reelDir], 'final render');
  step('sound: voice chain + sfx + master');
  run(PY, mixArgs, 'mix');
  const out = path.join(reelDir, 'out', 'reel.mp4');
  mux(path.join(reelDir, 'out', 'video.mp4'), out);
  fs.rmSync(path.join(reelDir, 'out', 'video.mp4'));
  const coverT = Math.max(0.3, tl.scenes[0].end - 0.15).toFixed(2);
  spawnSync('ffmpeg', ['-y', '-v', 'error', '-ss', coverT, '-i', out, '-frames:v', '1', '-q:v', '2', path.join(reelDir, 'out', 'cover.jpg')]);
  const reel = JSON.parse(fs.readFileSync(path.join(reelDir, 'reel.json'), 'utf8'));
  const post = [reel.post?.caption || reel.title || '', '', ...(reel.post?.hashtags ? [reel.post.hashtags.map(h => '#' + h.replace(/^#/, '')).join(' '), ''] : []),
    '--- voiceover ---', ...reel.scenes.map(s => (s.say || '').replace(/[*_]/g, ''))].join('\n');
  fs.writeFileSync(path.join(reelDir, 'out', 'post.txt'), post);
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,r_frame_rate:format=duration', '-of', 'compact', out], { encoding: 'utf8' }).stdout.trim();
  console.log(`\n✓ ${out}\n  ${probe.replace(/\n/g, '\n  ')}\n  cover -> out/cover.jpg · caption -> out/post.txt`);
  if (tl.voiceEngine === 'estimate') console.log('  ⚠ this is a silent draft (no voiceover yet). Run tools/tts.py, then --final again.');
  if (['espeak', 'say'].includes(tl.voiceEngine)) console.log('  ⚠ ROBOTIC DEBUG VOICE — do not post this. Re-voice with ElevenLabs, Kokoro (free) or --audio, then --final again.');
}
