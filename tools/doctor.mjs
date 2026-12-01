// doctor.mjs — checks everything Reel Studio needs and explains fixes in plain words.
//   node tools/doctor.mjs
// Safe auto-fixes: installs the npm package and generates the SFX kit if they're missing.
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PY = process.platform === 'win32' ? 'python' : 'python3';
const plat = process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'win' : 'linux';
let ok = 0, bad = 0, warn = 0;
const pass = m => { ok++; console.log('  ✓ ' + m); };
const fail = (m, fix) => { bad++; console.log('  ✗ ' + m + '\n      → ' + fix); };
const note = (m, fix) => { warn++; console.log('  ! ' + m + (fix ? '\n      → ' + fix : '')); };
const run = (c, a, o = {}) => spawnSync(c, a, { encoding: 'utf8', cwd: ROOT, ...o });

console.log(`\nReel Studio check (${plat}, ${os.cpus().length} CPU cores, ${(os.totalmem() / 1e9).toFixed(0)} GB RAM)\n`);

// Node
const nv = Number(process.versions.node.split('.')[0]);
nv >= 18 ? pass(`Node.js ${process.versions.node}`) : fail(`Node.js ${process.versions.node} is too old`, 'Install the LTS version from https://nodejs.org (18 or newer).');

// ffmpeg
const ffv = run('ffmpeg', ['-version']);
if (ffv.status === 0) pass('ffmpeg ' + (ffv.stdout.match(/version (\S+)/) || [])[1]);
else fail('ffmpeg is not installed (it turns frames into video)', { mac: 'Run: brew install ffmpeg   (no Homebrew? see https://brew.sh)', win: 'Run: winget install Gyan.FFmpeg   then close and reopen the terminal.', linux: 'Run: sudo apt install ffmpeg' }[plat]);
if (ffv.status === 0 && !/enable-libx264/.test(ffv.stdout)) note('this ffmpeg may lack the H.264 encoder (libx264)', 'Install the full build of ffmpeg.');

// Python
const pv = run(PY, ['-c', 'import sys;print(sys.version.split()[0])']);
if (pv.status === 0) pass('Python ' + pv.stdout.trim());
else fail('Python 3 is not installed', { mac: 'Run: brew install python', win: 'Install from https://python.org and tick "Add python.exe to PATH".', linux: 'Run: sudo apt install python3 python3-pip' }[plat]);
if (pv.status === 0) {
  for (const mod of ['numpy', 'requests']) {
    const r = run(PY, ['-c', `import ${mod}`]);
    r.status === 0 ? pass(`Python package ${mod}`) : fail(`Python package ${mod} is missing`, `Run: ${PY} -m pip install ${mod}   (if that errors on Linux/mac, add --break-system-packages or use a venv)`);
  }
  const ko = run(PY, ['-c', 'import kokoro_onnx, onnx']);
  const key0 = process.env.ELEVENLABS_API_KEY || ((fs.existsSync(path.join(ROOT, '.env')) ? fs.readFileSync(path.join(ROOT, '.env'), 'utf8') : '').match(/ELEVENLABS_API_KEY\s*=\s*"?([^"\s#]+)/) || [])[1];
  if (ko.status === 0) pass('Kokoro free voice (natural neural TTS, runs locally)');
  else if (key0 && !/your-key/.test(key0)) note('Kokoro free voice not installed (optional: you have ElevenLabs)', `Run: ${PY} -m pip install kokoro-onnx onnx`);
  else fail('no realistic voice available yet (no ElevenLabs key and no Kokoro)', `Free option: ${PY} -m pip install kokoro-onnx onnx   — or add an ElevenLabs key (step 6 in SETUP.md)`);
  const fw = run(PY, ['-c', 'import faster_whisper']);
  fw.status === 0 ? pass('faster-whisper (own-voice recordings)') : note('faster-whisper not installed — only needed if you record your own voice', `Run: ${PY} -m pip install faster-whisper`);
}

// npm package
if (!fs.existsSync(path.join(ROOT, 'node_modules', '@napi-rs', 'canvas'))) {
  console.log('  … installing the drawing engine (npm install)');
  const r = run('npm', ['install', '--no-audit', '--no-fund'], { shell: process.platform === 'win32' });
  r.status === 0 ? pass('drawing engine installed') : fail('npm install failed', 'Run `npm install` in the reel-studio folder and send me the error.');
} else pass('drawing engine (@napi-rs/canvas)');

// fonts
const fonts = ['Inter.ttf', 'Anton-Regular.ttf', 'InstrumentSerif-Italic.ttf', 'JetBrainsMono.ttf'].filter(f => !fs.existsSync(path.join(ROOT, 'assets/fonts', f)));
fonts.length ? fail('missing fonts: ' + fonts.join(', '), 'Re-download the skill folder; assets/fonts must be complete.') : pass('fonts');

// SFX kit
const sfxDir = path.join(ROOT, 'assets/sfx');
if (!fs.existsSync(sfxDir) || fs.readdirSync(sfxDir).filter(f => f.endsWith('.wav')).length < 16) {
  if (pv.status === 0) { console.log('  … generating the sound-effect kit'); const r = run(PY, ['tools/sfx.py']); r.status === 0 ? pass('sound-effect kit generated') : fail('could not generate SFX', r.stderr.slice(-300)); }
} else pass('sound-effect kit (16 sounds)');

// ElevenLabs
const envFile = path.join(ROOT, '.env');
const envTxt = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '';
const key = process.env.ELEVENLABS_API_KEY || (envTxt.match(/ELEVENLABS_API_KEY\s*=\s*"?([^"\s#]+)/) || [])[1];
if (key && !/your-key/.test(key)) pass('ElevenLabs key found in .env');
else note('no ElevenLabs key — the free Kokoro voice will be used (ElevenLabs sounds more like a real creator)',
  'Make a free account at https://elevenlabs.io → Profile → API Keys → create a key → copy .env.example to .env and paste it after ELEVENLABS_API_KEY=');

// smoke render
if (fs.existsSync(path.join(ROOT, 'node_modules', '@napi-rs', 'canvas'))) {
  const r = run('node', ['--input-type=module', '-e', `
    import { createCanvas } from '@napi-rs/canvas';
    import { loadFonts, font } from './engine/draw.mjs';
    import { resolveStyle } from './engine/styles.mjs';
    loadFonts(); const c = createCanvas(200, 100), x = c.getContext('2d'); x.font = font(resolveStyle('classic'), 'sans', 40, 800);
    x.fillStyle = '#fff'; x.fillText('ok', 10, 60); const d = c.data(); let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 0; if (n < 50) process.exit(2);`]);
  r.status === 0 ? pass('test render') : fail('test render failed', (r.stderr || '').slice(-400) || 'Fonts did not draw.');
}

console.log(`\n${bad ? `✗ ${bad} thing(s) to fix` : '✓ ready to make reels'}${warn ? ` · ${warn} optional` : ''}\n`);
process.exit(bad ? 1 : 0);
