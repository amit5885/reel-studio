#!/usr/bin/env python3
"""mix.py — builds the reel's soundtrack from timeline.json.

  python3 tools/mix.py reels/<slug> [--music path] [--no-sfx] [--sfx-level -2]

1. Voice chain (ffmpeg): rumble cut, mud cut, presence lift, de-ess, gentle compression.
2. SFX bus: every cue from the timeline, de-cluttered (priority + spacing + density cap),
   with ±4% random pitch so repeats don't sound robotic.
3. Music (optional): looped/trimmed, sidechain-ducked under the voice, faded out.
4. Master: two-pass loudnorm to -14 LUFS integrated, -1 dBTP (Instagram/TikTok/Shorts target).
Writes <reel>/out/audio.m4a and <reel>/qa/mix.json (which cues were kept/dropped).
"""
import argparse, json, re, subprocess, sys, wave
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SR = 48000
SFX_DIR = ROOT / 'assets' / 'sfx'

# dB gain under the voice, and priority for de-cluttering (higher wins)
SFX = {
    'impact': (-7, 5), 'whoosh': (-11, 4), 'zoom': (-11, 4), 'riser': (-13, 4), 'ding': (-15, 4),
    'hit': (-11, 3), 'thud': (-11, 3), 'glitch': (-14, 3), 'error': (-17, 3), 'swish': (-14, 2),
    'pop': (-14, 2), 'pop2': (-13, 2), 'bubble': (-14, 2), 'roll': (-21, 1), 'type': (-21, 1), 'tick': (-19, 1),
}
MIN_GAP = 0.12       # seconds between two kept cues
MAX_PER_SEC = 4      # density cap in any 1s window

def ff(*args, capture=False):
    r = subprocess.run(['ffmpeg', '-y', '-hide_banner', *args], capture_output=True, text=True)
    if r.returncode: sys.exit('ffmpeg failed:\n' + r.stderr[-1500:])
    return r.stderr

def load(path):
    tmp = Path(str(path) + '.tmp.wav')
    ff('-loglevel', 'error', '-i', str(path), '-ac', '1', '-ar', str(SR), '-sample_fmt', 's16', str(tmp))
    with wave.open(str(tmp)) as w:
        a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    tmp.unlink(); return a

def save(path, a):
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(a, -1, 1) * 32767).astype(np.int16).tobytes())

def db(x): return 10 ** (x / 20)

def place(bus, clip, t, gain):
    i = int(t * SR)
    if i >= len(bus): return
    if i < 0: clip = clip[-i:]; i = 0
    n = min(len(clip), len(bus) - i); bus[i:i + n] += clip[:n] * gain

def declutter(cues):
    kept, dropped = [], []
    for c in sorted(cues, key=lambda c: (-SFX.get(c['sfx'], (0, 0))[1], c['t'])):
        near = [k for k in kept if abs(k['t'] - c['t']) < MIN_GAP]
        window = [k for k in kept if abs(k['t'] - c['t']) < 0.5]
        if near or len(window) >= MAX_PER_SEC: dropped.append(c); continue
        kept.append(c)
    return sorted(kept, key=lambda c: c['t']), dropped

def envelope(x, attack=0.01, release=0.25, win=0.02):
    hop = int(win * SR); n = len(x) // hop + 1
    rms = np.array([np.sqrt(np.mean(x[i * hop:(i + 1) * hop] ** 2) + 1e-12) for i in range(n)])
    out = np.zeros_like(rms); s = 0.0
    a_c, r_c = np.exp(-win / attack), np.exp(-win / release)
    for i, v in enumerate(rms):
        c = a_c if v > s else r_c; s = c * s + (1 - c) * v; out[i] = s
    return np.repeat(out, hop)[: len(x)]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('reel'); ap.add_argument('--music'); ap.add_argument('--music-level', type=float, default=-19)
    ap.add_argument('--no-sfx', action='store_true'); ap.add_argument('--sfx-level', type=float, default=0)
    ap.add_argument('--lufs', type=float, default=-14)
    a = ap.parse_args()
    reel = Path(a.reel).resolve(); tl = json.loads((reel / 'timeline.json').read_text())
    (reel / 'out').mkdir(exist_ok=True); (reel / 'qa').mkdir(exist_ok=True)
    dur = tl['duration']; N = int(dur * SR) + SR // 2
    rng = np.random.default_rng(3)

    # ---- voice
    voice = np.zeros(N, np.float32)
    if tl.get('voice') and (reel / tl['voice']).exists():
        proc = reel / 'voice' / 'voice_proc.wav'
        chain = ('highpass=f=85,equalizer=f=250:t=q:w=1.1:g=-2.5,equalizer=f=3400:t=q:w=1.3:g=2.5,'
                 'equalizer=f=11000:t=h:w=0.7:g=1.5,deesser=i=0.35,'
                 'acompressor=threshold=-21dB:ratio=3:attack=6:release=80:makeup=2.5')
        ff('-loglevel', 'error', '-i', str(reel / tl['voice']), '-af', chain, '-ar', str(SR), '-ac', '1', str(proc))
        v = load(proc); voice[: min(N, len(v))] = v[:N]
    has_voice = np.max(np.abs(voice)) > 0.01

    # ---- sfx
    sfx_bus = np.zeros(N, np.float32); report = {'kept': [], 'dropped': []}
    if not a.no_sfx:
        cues = [c for c in tl['cues'] if c['sfx'] in SFX]
        kept, dropped = declutter(cues)
        cache = {}
        for c in kept:
            name = c['sfx']; f = SFX_DIR / f'{name}.wav'
            if not f.exists(): continue
            if name not in cache: cache[name] = load(f)
            clip = cache[name]
            if c.get('dur') and name in ('roll', 'type'):
                n = int(min(len(clip), c['dur'] * SR)); clip = clip[:n].copy(); fd = min(n, int(0.06 * SR)); clip[-fd:] *= np.linspace(1, 0, fd)
            rate = rng.uniform(0.96, 1.04)
            idx = np.arange(0, len(clip) - 1, rate); clip = np.interp(idx, np.arange(len(clip)), clip).astype(np.float32)
            place(sfx_bus, clip, c['t'] - (0.012 if name in ('impact', 'hit', 'thud') else 0), db(SFX[name][0] + a.sfx_level))
        report = {'kept': [(round(c['t'], 2), c['sfx']) for c in kept], 'dropped': [(round(c['t'], 2), c['sfx']) for c in dropped]}

    # ---- music with sidechain ducking
    music_bus = np.zeros(N, np.float32)
    mpath = a.music or tl.get('music')
    if mpath:
        mp = Path(mpath) if Path(mpath).is_absolute() else (reel / mpath)
        if mp.exists():
            m = load(mp); reps = int(np.ceil(N / len(m))); m = np.tile(m, reps)[:N]
            g = np.full(N, db(a.music_level), np.float32)
            if has_voice:
                e = envelope(voice); duck = np.clip(e / 0.05, 0, 1)
                g *= db(-9 * duck)
            fo = int(1.5 * SR); g[-fo:] *= np.linspace(1, 0, fo)
            fi = int(0.3 * SR); g[:fi] *= np.linspace(0, 1, fi)
            music_bus = m * g
        else: print('  music file not found:', mp)

    # SFX sit slightly under the voice when it is speaking
    if has_voice:
        sfx_bus *= db(-3 * np.clip(envelope(voice, 0.005, 0.12) / 0.06, 0, 1))
    mix = voice + sfx_bus + music_bus
    pre = reel / 'qa' / 'mix_pre.wav'; save(pre, mix * 0.9)
    out = reel / 'out' / 'audio.m4a'

    if has_voice:
        measure = lambda f: json.loads(re.search(r'\{[^{}]*"input_i"[^{}]*\}', ff('-i', str(f), '-af', f'loudnorm=I={a.lufs}:TP=-1.0:LRA=11:print_format=json', '-f', 'null', '-'), re.S).group(0))
        js = measure(pre)
        # adaptive peak limiting: only the peaks that would pass -1.5 dBFS after gain-to-target get limited,
        # so linear loudnorm can actually reach the target (otherwise it falls short on dynamic voices)
        gain = a.lufs - float(js['input_i'])
        if float(js['input_tp']) + gain > -1.5:
            limit = max(0.0625, min(1.0, db(-1.5 - gain)))
            lim = reel / 'qa' / 'mix_lim.wav'
            ff('-loglevel', 'error', '-i', str(pre), '-af', f'alimiter=limit={limit:.4f}:attack=3:release=60:level=false', str(lim))
            pre = lim; js = measure(pre)
        af = (f"loudnorm=I={a.lufs}:TP=-1.0:LRA=11:measured_I={js['input_i']}:measured_TP={js['input_tp']}:"
              f"measured_LRA={js['input_lra']}:measured_thresh={js['input_thresh']}:offset={js['target_offset']}:linear=true")
        ff('-loglevel', 'error', '-i', str(pre), '-af', af + ',aresample=48000', '-c:a', 'aac', '-b:a', '192k', str(out))
        report['input_lufs'] = js['input_i']
    else:
        # silent draft: just SFX/music, peak-normalised (loudnorm would blow up sparse SFX)
        ff('-loglevel', 'error', '-i', str(pre), '-af', 'volume=-3dB', '-c:a', 'aac', '-b:a', '160k', str(out))
    log = ff('-i', str(out), '-af', 'ebur128=peak=true', '-f', 'null', '-')
    m = re.findall(r'I:\s+(-?[\d.]+) LUFS', log); p = re.findall(r'Peak:\s+(-?[\d.]+) dBFS', log)
    report['final_lufs'] = float(m[-1]) if m else None; report['true_peak'] = float(p[-1]) if p else None
    (reel / 'qa' / 'mix.json').write_text(json.dumps(report, indent=1))
    print(f"audio -> {out}  ({len(report['kept'])} sfx kept, {len(report['dropped'])} dropped as clutter; "
          f"{report['final_lufs']} LUFS, peak {report['true_peak']} dBTP)")

if __name__ == '__main__':
    main()
