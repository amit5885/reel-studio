// versions.mjs — render the same reel once per voice engine, so the user can pick (default: ElevenLabs + Kokoro).
//   node tools/versions.mjs reels/<slug>                          both voices, QA + final for each
//   node tools/versions.mjs reels/<slug> --engines kokoro         just one
//   node tools/versions.mjs reels/<slug> --music track.mp3        passed through to make --final
//   node tools/versions.mjs reels/<slug> --force                  render finals even if a version scores under 80
// Each version is a sibling folder reels/<slug>--<engine>/ (same depth, so custom blocks still import),
// re-synced from reels/<slug>/ on every run. Finished files are collected in reels/<slug>/out/<engine>/.
// ElevenLabs takes are cached per text + voice + settings, so re-running only spends credits when `say` changes.
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PY = process.platform === 'win32' ? 'python' : 'python3';
const args = process.argv.slice(2);
const val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const src = path.resolve(args.find((a, i) => !a.startsWith('--') && !['--engines', '--music'].includes(args[i - 1])) || '');
const engines = (val('--engines') || 'elevenlabs,kokoro').split(',').map(s => s.trim()).filter(Boolean);
const SKIP = new Set(['voice', 'qa', 'out', 'timeline.json']);

if (!fs.existsSync(path.join(src, 'reel.json'))) { console.error('usage: node tools/versions.mjs reels/<slug> [--engines elevenlabs,kokoro] [--music track.mp3] [--force]'); process.exit(1); }

function hasKey() {
  if (process.env.ELEVENLABS_API_KEY) return true;
  const f = path.join(ROOT, '.env');
  const k = fs.existsSync(f) && (fs.readFileSync(f, 'utf8').match(/ELEVENLABS_API_KEY\s*=\s*"?([^"\s#]+)/) || [])[1];
  return !!k && !/your-key/.test(k);
}
const available = {
  elevenlabs: () => hasKey() || 'no ElevenLabs key in .env (SETUP.md step 6)',
  kokoro: () => spawnSync(PY, ['-c', 'import kokoro_onnx'], { cwd: ROOT }).status === 0 || `Kokoro not installed (${PY} -m pip install kokoro-onnx onnx)`,
};

// copy the reel folder (script, custom blocks, images, music) but keep the version's own voice/ cache
function sync(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(to)) if (!SKIP.has(e)) fs.rmSync(path.join(to, e), { recursive: true, force: true });
  for (const e of fs.readdirSync(from)) if (!SKIP.has(e)) fs.cpSync(path.join(from, e), path.join(to, e), { recursive: true });
  // reuse any ElevenLabs takes already paid for in the main folder
  const v = path.join(from, 'voice');
  if (fs.existsSync(v)) {
    fs.mkdirSync(path.join(to, 'voice'), { recursive: true });
    for (const f of fs.readdirSync(v)) if (/^el_.*\.json$/.test(f) && !fs.existsSync(path.join(to, 'voice', f))) fs.copyFileSync(path.join(v, f), path.join(to, 'voice', f));
  }
}

function run(cmd, cmdArgs) {
  const r = spawnSync(cmd, cmdArgs, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
  process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');
  return r;
}

const results = [];
for (const eng of engines) {
  console.log(`\n━━━ ${eng} ━━━`);
  const ok = available[eng] ? available[eng]() : `unknown engine "${eng}" (use elevenlabs or kokoro)`;
  if (ok !== true) { console.log('  skipped: ' + ok); results.push({ eng, status: 'skipped', note: ok }); continue; }
  const dir = `${src}--${eng}`;
  sync(src, dir);
  if (run(PY, ['tools/tts.py', dir, '--engine', eng]).status) { results.push({ eng, status: 'failed', note: 'voice step failed' }); continue; }
  const qa = run('node', ['engine/make.mjs', dir]);
  if (qa.status) { results.push({ eng, status: 'failed', note: 'QA step failed' }); continue; }
  const score = Number((qa.stdout.match(/craft score (\d+)/) || [])[1] ?? NaN);
  const stills = path.join(dir, 'qa', 'stills.png');
  if (!(score >= 80) && !args.includes('--force')) { results.push({ eng, status: 'needs work', score, stills, note: 'scored under 80; fix reel.json and run again' }); continue; }
  const fin = run('node', ['engine/make.mjs', dir, '--final', '--skip-qa', ...(val('--music') ? ['--music', val('--music')] : [])]);
  if (fin.status) { results.push({ eng, status: 'failed', score, stills, note: 'final render failed' }); continue; }
  const dest = path.join(src, 'out', eng);
  fs.mkdirSync(dest, { recursive: true });
  for (const f of ['reel.mp4', 'cover.jpg', 'post.txt']) fs.copyFileSync(path.join(dir, 'out', f), path.join(dest, f));
  const dur = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(dest, 'reel.mp4')], { encoding: 'utf8' }).stdout.trim();
  results.push({ eng, status: 'done', score, stills, file: path.join(dest, 'reel.mp4'), dur: Number(dur).toFixed(1) + 's' });
}

console.log('\n━━━ versions ━━━');
for (const r of results) {
  console.log(`  ${r.status === 'done' ? '✓' : r.status === 'skipped' ? '–' : '✗'} ${r.eng.padEnd(11)} ${r.status}${Number.isFinite(r.score) ? ` · craft ${r.score}/100` : ''}${r.dur ? ' · ' + r.dur : ''}`);
  if (r.file) console.log(`      ${r.file}`);
  if (r.stills) console.log(`      review: ${r.stills}`);
  if (r.note) console.log(`      ${r.note}`);
}
process.exit(results.some(r => r.status === 'done') ? 0 : 1);
