#!/usr/bin/env python3
"""tts.py — make the voiceover and word-level timings for a reel.

  python3 tools/tts.py reels/<slug>                      # ElevenLabs (default if a key is set)
  python3 tools/tts.py reels/<slug> --engine estimate    # no audio, estimated timings (draft previews)
  python3 tools/tts.py reels/<slug> --engine espeak      # free robotic voice (offline drafts only)
  python3 tools/tts.py reels/<slug> --engine say         # macOS built-in voice (offline drafts)
  python3 tools/tts.py reels/<slug> --audio my_take.wav  # your own recording (needs faster-whisper)

Writes <reel>/voice/voice.wav (unless estimate) and <reel>/voice/words.json:
  { engine, duration, words: [ { w, t0, t1, scene, accent } ] }

ElevenLabs results are cached by a hash of text + voice + settings, so re-running costs nothing.
Pauses longer than --max-gap are tightened (audio and timings together) for retention.
"""
import argparse, base64, hashlib, json, os, re, shutil, subprocess, sys, wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SR = 48000

# ---------------------------------------------------------------- helpers
def load_env():
    for p in [ROOT / '.env', Path.cwd() / '.env']:
        if p.exists():
            for line in p.read_text().splitlines():
                m = re.match(r'\s*([A-Z0-9_]+)\s*=\s*"?([^"#]*)"?', line)
                if m and m.group(1) not in os.environ:
                    os.environ[m.group(1)] = m.group(2).strip()

def ffmpeg(*args):
    r = subprocess.run(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', *args], capture_output=True, text=True)
    if r.returncode: sys.exit('ffmpeg failed: ' + r.stderr)

def read_wav(path):
    tmp = str(path) + '.48k.wav'
    ffmpeg('-i', str(path), '-ac', '1', '-ar', str(SR), '-sample_fmt', 's16', tmp)
    with wave.open(tmp) as w:
        a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    os.remove(tmp)
    return a

def write_wav(path, a):
    a = np.clip(a, -1, 1)
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())

def clean(s):  # strip markup for TTS / matching
    return re.sub(r'[*_]', '', s)

def norm(w):
    return re.sub(r'[^\w\u00c0-\uffff]', '', w.lower())

def tokenize(reel):
    """Script -> TTS text + word tokens with char spans, scene index and accent flag."""
    text, toks = '', []
    for si, sc in enumerate(reel['scenes']):
        say = (sc.get('say') or '').strip()
        if not say:
            sys.exit(f"scene {si} ({sc.get('id')}) has no 'say' text — every scene needs a line of voiceover")
        if not re.search(r'[.!?…]$', clean(say)): say += '.'
        accent_spans = []
        for m in re.finditer(r'\*([^*]+)\*', say): accent_spans += [norm(x) for x in m.group(1).split()]
        plain = clean(say)
        if text: text += ' '
        base = len(text)
        for m in re.finditer(r'\S+', plain):
            w = m.group(0); n = norm(w)
            acc = n in accent_spans
            if acc: accent_spans.remove(n)
            toks.append({'w': w, 'c0': base + m.start(), 'c1': base + m.end(), 'scene': si, 'accent': acc})
        text += plain
    return text, toks

# ---------------------------------------------------------------- engines
def eleven(text, toks, out_dir, a):
    import requests
    key = os.environ.get('ELEVENLABS_API_KEY')
    if not key: sys.exit('No ELEVENLABS_API_KEY. Put it in reel-studio/.env (see SETUP.md) or use --engine estimate for a silent draft.')
    voice = a.voice_id or os.environ.get('ELEVENLABS_VOICE_ID') or 'JBFqnCBsd6RMkjVDRZzb'
    settings = {'stability': a.stability, 'similarity_boost': a.similarity, 'style': a.style, 'use_speaker_boost': True, 'speed': a.speed}
    h = hashlib.sha1(json.dumps([text, voice, a.model, settings], sort_keys=True).encode()).hexdigest()[:12]
    cache = out_dir / f'el_{h}.json'
    if cache.exists():
        print('  using cached ElevenLabs take', cache.name); data = json.loads(cache.read_text())
    else:
        print(f'  ElevenLabs: {len(text)} chars, voice {voice}, model {a.model}')
        r = requests.post(f'https://api.elevenlabs.io/v1/text-to-speech/{voice}/with-timestamps',
                          params={'output_format': 'mp3_44100_128'},
                          headers={'xi-api-key': key, 'Content-Type': 'application/json'},
                          json={'text': text, 'model_id': a.model, 'voice_settings': settings}, timeout=180)
        if r.status_code != 200: sys.exit(f'ElevenLabs error {r.status_code}: {r.text[:400]}')
        data = r.json(); cache.write_text(json.dumps(data))
    mp3 = out_dir / 'raw.mp3'; mp3.write_bytes(base64.b64decode(data['audio_base64']))
    audio = read_wav(mp3)
    al = data.get('alignment') or data.get('normalized_alignment')
    chars, st, en = al['characters'], al['character_start_times_seconds'], al['character_end_times_seconds']
    # map our text indices -> alignment indices (usually 1:1; fall back to greedy char matching)
    if ''.join(chars) == text: idx = list(range(len(text)))
    else:
        idx, j = [], 0
        for ch in text:
            k = j
            while k < len(chars) and chars[k] != ch and k - j < 6: k += 1
            if k < len(chars) and chars[k] == ch: idx.append(k); j = k + 1
            else: idx.append(min(j, len(chars) - 1))
    for t in toks:
        t['t0'] = float(st[idx[t['c0']]]); t['t1'] = float(en[idx[t['c1'] - 1]])
    return audio

def per_scene_synth(text, toks, out_dir, cmd_builder, name):
    clips, cursor, gap = [], 0.0, 0.12
    scenes = sorted(set(t['scene'] for t in toks))
    for si in scenes:
        st = [t for t in toks if t['scene'] == si]
        line = ' '.join(t['w'] for t in st)
        f = out_dir / f'{name}_{si}.wav'
        subprocess.run(cmd_builder(line, f), check=True, capture_output=True)
        a = read_wav(f); f.unlink()
        nz = np.where(np.abs(a) > 0.01)[0]
        if len(nz): a = a[max(0, nz[0] - 480): nz[-1] + 960]
        dur = len(a) / SR
        weights = [len(norm(t['w'])) + 2 + (4 if re.search(r'[,.!?;:]$', t['w']) else 0) for t in st]
        tot, acc = sum(weights), 0
        for t, wgt in zip(st, weights):
            t['t0'] = cursor + dur * acc / tot; acc += wgt
            t['t1'] = cursor + dur * (acc - (4 if re.search(r'[,.!?;:]$', t['w']) else 0)) / tot
        clips.append(a); clips.append(np.zeros(int(gap * SR), np.float32)); cursor += dur + gap
    return np.concatenate(clips)

def espeak(text, toks, out_dir, a):
    exe = shutil.which('espeak-ng') or shutil.which('espeak')
    if not exe: sys.exit('espeak-ng not installed (apt install espeak-ng / brew install espeak-ng)')
    return per_scene_synth(text, toks, out_dir, lambda line, f: [exe, '-v', a.espeak_voice, '-s', '178', '-w', str(f), line], 'esp')

def mac_say(text, toks, out_dir, a):
    if not shutil.which('say'): sys.exit('`say` is macOS only')
    def build(line, f):
        aiff = str(f).replace('.wav', '.aiff')
        safe = line.replace('"', '')
        return ['sh', '-c', f'say -r 195 -o "{aiff}" "{safe}" && ffmpeg -y -loglevel error -i "{aiff}" "{f}" && rm "{aiff}"']
    return per_scene_synth(text, toks, out_dir, build, 'say')

# ---------------------------------------------------------------- Kokoro (free, local, neural)
KOKORO_URL = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/'
KOKORO_SR = 24000
FRAME = 600   # samples per duration frame (25 ms at 24 kHz)

def ensure_kokoro():
    """Download the Kokoro model once (~350 MB) and add a phoneme-duration output for exact word timing."""
    try:
        import kokoro_onnx, onnxruntime  # noqa
    except ImportError:
        sys.exit('Kokoro voice needs:  python3 -m pip install kokoro-onnx onnx   (add --break-system-packages on Linux/mac if pip refuses)')
    mdir = ROOT / 'models'; mdir.mkdir(exist_ok=True)
    base, voices, timed = mdir / 'kokoro-v1.0.onnx', mdir / 'voices-v1.0.bin', mdir / 'kokoro-v1.0-timed.onnx'
    import urllib.request
    for f in (base, voices):
        if not f.exists() and not (f == base and timed.exists()):
            print(f'  downloading {f.name} (one time)…'); tmp = f.with_suffix('.part')
            urllib.request.urlretrieve(KOKORO_URL + f.name, tmp); tmp.rename(f)
    if not timed.exists():
        try:
            import onnx
        except ImportError:
            print('  note: `pip install onnx` gives exact word timing; using estimated timing for now'); return base, voices, False
        m = onnx.load(str(base))
        m.graph.output.append(onnx.helper.make_tensor_value_info('/encoder/Gather_output_0', onnx.TensorProto.INT64, None))
        onnx.save(m, str(timed)); base.unlink()
    return timed, voices, True

def voice_style(k, spec, n_tokens):
    """'af_heart' or a blend like 'af_heart:0.7,af_bella:0.3'."""
    parts = [p.split(':') for p in spec.split(',')]
    tot = sum(float(p[1]) if len(p) > 1 else 1.0 for p in parts)
    return sum(k.get_voice_style(p[0].strip())[n_tokens] * (float(p[1]) if len(p) > 1 else 1.0) / tot for p in parts).astype(np.float32)

def kokoro(text, toks, out_dir, a):
    import onnxruntime as ort
    from kokoro_onnx import Kokoro
    model, voices, timed = ensure_kokoro()
    sess = ort.InferenceSession(str(model), providers=['CPUExecutionProvider'])
    k = Kokoro.from_session(sess, str(voices))
    lang = a.kokoro_lang
    voice = a.voice_id if (a.voice_id and '_' in a.voice_id) else os.environ.get('KOKORO_VOICE', 'af_heart')
    print(f'  Kokoro (local): voice {voice}, speed {a.speed}')
    cache_ph = {}
    def ph(s):
        if s not in cache_ph: cache_ph[s] = k.tokenizer.phonemize(s, lang)
        return cache_ph[s]
    clips, cursor, gap = [], 0.0, 0.14
    for si in sorted(set(t['scene'] for t in toks)):
        st = [t for t in toks if t['scene'] == si]
        line = ' '.join(t['w'] for t in st)
        # phonemize the whole line (keeps sentence prosody); split back into words if the counts line up,
        # otherwise build the line from per-word phonemes so every word's phonemes are known exactly
        full = ph(line); pw = full.split(' ')
        counts = [len(ph(t['w']).split(' ')) for t in st]
        if sum(counts) == len(pw):
            groups, i = [], 0
            for c in counts: groups.append(' '.join(pw[i:i + c])); i += c
        else:
            groups = [ph(t['w']) for t in st]
        phon = ' '.join(groups)
        ids = k.tokenizer.tokenize(phon)
        style = voice_style(k, voice, len(ids))
        outs = sess.run(None, {'tokens': np.array([[0, *ids, 0]], dtype=np.int64), 'style': style, 'speed': np.array([a.speed], dtype=np.float32)})
        audio = outs[0].ravel().astype(np.float32)
        if timed and len(outs) > 1:
            dur = outs[1].ravel()                       # frames per token incl. start/end pad
            starts = np.concatenate([[0], np.cumsum(dur)]) * FRAME / KOKORO_SR
            pos = 1                                     # token index (0 = start pad)
            for t, g in zip(st, groups):
                n = len(g); trail = len(g) - len(g.rstrip('.,!?;:…—-"\')“”'))   # trailing punctuation = pause, not speech
                t['t0'] = cursor + starts[pos]; t['t1'] = cursor + starts[pos + n - trail]
                pos += n + 1                            # + the space token
        else:
            d = len(audio) / KOKORO_SR; tot = sum(len(g) + 1 for g in groups); acc = 0
            for t, g in zip(st, groups):
                t['t0'] = cursor + d * acc / tot; acc += len(g) + 1; t['t1'] = cursor + d * (acc - 1) / tot
        # resample 24k -> 48k for the rest of the chain
        audio48 = np.interp(np.arange(0, len(audio), 0.5), np.arange(len(audio)), audio).astype(np.float32)
        clips += [audio48, np.zeros(int(gap * SR), np.float32)]
        cursor += len(audio) / KOKORO_SR + gap
    return np.concatenate(clips)

def estimate(text, toks, out_dir, a):
    t = 0.05
    for tk in toks:
        d = 0.09 + 0.046 * len(norm(tk['w']))   # calibrated to ~2.9 words/s, an ElevenLabs read at speed 1.06
        tk['t0'] = t; tk['t1'] = t + d; t += d + 0.03
        if re.search(r'[.!?]$', tk['w']): t += 0.18
        elif re.search(r'[,;:]$', tk['w']): t += 0.08
    return None

def own_audio(text, toks, out_dir, a):
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        sys.exit('Own-voice timing needs faster-whisper:  pip install faster-whisper')
    import difflib
    src = Path(a.audio).resolve()
    audio = read_wav(src)
    model = WhisperModel(a.whisper_model, compute_type='int8')
    segs, _ = model.transcribe(str(src), word_timestamps=True)
    heard = [{'n': norm(w.word), 't0': w.start, 't1': w.end} for s in segs for w in s.words]
    sm = difflib.SequenceMatcher(a=[norm(t['w']) for t in toks], b=[h['n'] for h in heard], autojunk=False)
    for blk in sm.get_matching_blocks():
        for k in range(blk.size):
            toks[blk.a + k]['t0'] = heard[blk.b + k]['t0']; toks[blk.a + k]['t1'] = heard[blk.b + k]['t1']
    # interpolate any script words whisper missed
    known = [i for i, t in enumerate(toks) if 't0' in t]
    if not known: sys.exit('Could not match the recording to the script. Is it the same text?')
    for i, t in enumerate(toks):
        if 't0' in t: continue
        prev = max([k for k in known if k < i], default=None); nxt = min([k for k in known if k > i], default=None)
        a0 = toks[prev]['t1'] if prev is not None else 0.0
        b0 = toks[nxt]['t0'] if nxt is not None else a0 + 0.4
        span = (nxt if nxt is not None else len(toks)) - (prev if prev is not None else -1)
        f = (i - (prev if prev is not None else -1)) / span
        t['t0'] = a0 + (b0 - a0) * f; t['t1'] = t['t0'] + 0.2
    return audio

# ---------------------------------------------------------------- pause tightening
def tighten(audio, toks, max_gap, lead=0.06, tail=0.25):
    """Shrink silences between words to max_gap. Moves audio and timings together."""
    if audio is None:
        return audio, toks
    xf = int(0.012 * SR)
    pieces, removed, out_toks = [], 0.0, []
    # leading silence
    start_cut = max(0.0, toks[0]['t0'] - lead)
    cursor = int(start_cut * SR); removed = start_cut
    for i, t in enumerate(toks):
        t = dict(t); t['t0'] -= removed; t['t1'] -= removed; out_toks.append(t)
        if i + 1 < len(toks):
            gap = toks[i + 1]['t0'] - toks[i]['t1']
            if gap > max_gap:
                keep_end = toks[i]['t1'] + max_gap * 0.5
                resume = toks[i + 1]['t0'] - max_gap * 0.5
                a_end, b_start = int(keep_end * SR), int(resume * SR)
                seg = audio[cursor:a_end].copy()
                if pieces and len(seg) > xf: seg[:xf] *= np.linspace(0, 1, xf)
                if len(seg) > xf: seg[-xf:] *= np.linspace(1, 0, xf)
                pieces.append(seg); removed += (b_start - a_end) / SR; cursor = b_start
    end = min(len(audio), int((toks[-1]['t1'] + tail) * SR))
    seg = audio[cursor:end].copy()
    if pieces and len(seg) > xf: seg[:xf] *= np.linspace(0, 1, xf)
    fade = int(0.08 * SR)
    if len(seg) > fade: seg[-fade:] *= np.linspace(1, 0, fade)
    pieces.append(seg)
    return np.concatenate(pieces), out_toks

# ---------------------------------------------------------------- main
def main():
    load_env()
    ap = argparse.ArgumentParser()
    ap.add_argument('reel')
    ap.add_argument('--engine', choices=['elevenlabs', 'kokoro', 'espeak', 'say', 'estimate'], default=None)
    ap.add_argument('--audio', help='your own recording of the script')
    ap.add_argument('--voice-id'); ap.add_argument('--model', default=os.environ.get('ELEVENLABS_MODEL', 'eleven_multilingual_v2'))
    ap.add_argument('--stability', type=float, default=float(os.environ.get('VOICE_STABILITY', 0.38)))
    ap.add_argument('--similarity', type=float, default=0.8)
    ap.add_argument('--style', type=float, default=float(os.environ.get('VOICE_STYLE', 0.3)))
    ap.add_argument('--speed', type=float, default=None, help='ElevenLabs default 1.06, Kokoro default 1.2')
    ap.add_argument('--max-gap', type=float, default=0.26, help='longest pause kept between words (s)')
    ap.add_argument('--no-tighten', action='store_true')
    ap.add_argument('--espeak-voice', default='en-us')
    ap.add_argument('--whisper-model', default='small')
    ap.add_argument('--kokoro-lang', default=os.environ.get('KOKORO_LANG', 'en-us'))
    a = ap.parse_args()

    reel_dir = Path(a.reel).resolve()
    reel = json.loads((reel_dir / 'reel.json').read_text())
    out = reel_dir / 'voice'; out.mkdir(exist_ok=True)
    text, toks = tokenize(reel)
    def has_kokoro():
        try:
            import kokoro_onnx  # noqa
            return True
        except ImportError:
            return False
    engine = 'audio' if a.audio else (a.engine or ('elevenlabs' if os.environ.get('ELEVENLABS_API_KEY') else 'kokoro' if has_kokoro() else 'estimate'))
    if a.speed is None:
        a.speed = float(os.environ.get('KOKORO_SPEED', 1.2)) if engine == 'kokoro' else float(os.environ.get('VOICE_SPEED', 1.06))
    if engine == 'estimate' and not a.engine:
        print('  no ElevenLabs key and no Kokoro installed: making a silent draft with estimated timings')
    print(f'voice: engine={engine}, {len(toks)} words')
    audio = {'elevenlabs': eleven, 'kokoro': kokoro, 'espeak': espeak, 'say': mac_say, 'estimate': estimate, 'audio': own_audio}[engine](text, toks, out, a)
    if audio is not None and not a.no_tighten:
        before = len(audio) / SR
        audio, toks = tighten(audio, toks, a.max_gap)
        print(f'  tightened pauses: {before:.2f}s -> {len(audio) / SR:.2f}s')
    if audio is not None:
        write_wav(out / 'voice.wav', audio); duration = len(audio) / SR
    else:
        (out / 'voice.wav').unlink(missing_ok=True); duration = toks[-1]['t1'] + 0.3
    words = [{'w': t['w'], 't0': round(t['t0'], 3), 't1': round(t['t1'], 3), 'scene': t['scene'], 'accent': t['accent']} for t in toks]
    (out / 'words.json').write_text(json.dumps({'engine': engine, 'duration': round(duration, 3), 'has_audio': audio is not None, 'words': words}, indent=1))
    wps = len(words) / max(0.1, duration)
    print(f'  {duration:.1f}s, {wps:.2f} words/sec -> {out / "words.json"}')
    if wps < 2.4: print('  note: pace is slow for short-form (aim 2.6–3.4 words/sec). Try --speed 1.1 or a tighter script.')

if __name__ == '__main__':
    main()
