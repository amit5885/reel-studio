#!/usr/bin/env python3
"""sfx.py — synthesises the sound-effect kit into assets/sfx/*.wav (48 kHz mono).

Everything is generated from noise and sine waves, so there is nothing to license.
Run once (doctor does it for you):  python3 tools/sfx.py
Drop your own .wav with the same name into assets/sfx/ to replace any sound.
"""
import wave
from pathlib import Path
import numpy as np

SR = 48000
OUT = Path(__file__).resolve().parent.parent / 'assets' / 'sfx'
rng = np.random.default_rng(7)

def t(d): return np.arange(int(d * SR)) / SR
def noise(d): return rng.standard_normal(int(d * SR)).astype(np.float64)

def onepole_lp(x, fc):
    """Lowpass with a per-sample (array) or fixed cutoff."""
    fc = np.broadcast_to(np.asarray(fc, dtype=np.float64), x.shape)
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.empty_like(x); s = 0.0
    for i in range(len(x)):
        s = (1 - a[i]) * x[i] + a[i] * s; y[i] = s
    return y

def hp(x, fc): return x - onepole_lp(x, fc)
def bp(x, lo, hi): return hp(onepole_lp(onepole_lp(x, hi), hi), lo)

def env(d, attack=0.005, decay=0.1, shape=1.0):
    n = t(d); a = np.clip(n / max(attack, 1e-4), 0, 1)
    return a * np.exp(-np.maximum(n - attack, 0) / decay) ** shape

def sweep_sine(d, f0, f1, curve=3.0):
    n = t(d); f = f1 + (f0 - f1) * np.exp(-n * curve / d * 3)
    return np.sin(2 * np.pi * np.cumsum(f) / SR)

def norm(x, peak_db=-3):
    x = x - np.mean(x)
    m = np.max(np.abs(x)) or 1
    return x / m * 10 ** (peak_db / 20)

def save(name, x):
    OUT.mkdir(parents=True, exist_ok=True)
    fade = min(len(x) // 4, int(0.004 * SR)); x = x.copy(); x[-fade:] *= np.linspace(1, 0, fade)
    with wave.open(str(OUT / f'{name}.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())

def whoosh(d=0.42, lo=350, hi=3200, peak=0.6):
    n = t(d); u = n / d
    shape = np.where(u < peak, (u / peak) ** 2, ((1 - u) / (1 - peak)) ** 1.6)
    cutoff = lo + (hi - lo) * np.sin(np.pi * np.clip(u / (peak * 1.4), 0, 1))
    x = onepole_lp(onepole_lp(noise(d), cutoff), cutoff)
    return hp(x, 120) * shape

def main():
    # transitions
    save('whoosh', norm(whoosh(0.42)))
    save('swish', norm(whoosh(0.22, 800, 5000, 0.45)))
    z = whoosh(0.5, 300, 2500, 0.75) + 0.25 * sweep_sine(0.5, 900, 180) * np.linspace(0, 1, int(0.5 * SR)) ** 2
    save('zoom', norm(z))
    # pops and ticks
    save('pop', norm(sweep_sine(0.09, 320, 1000, 2.5) * env(0.09, 0.002, 0.025) + 0.3 * hp(noise(0.09), 3000) * env(0.09, 0.0005, 0.003)))
    save('pop2', norm(sweep_sine(0.1, 520, 1500, 2.5) * env(0.1, 0.002, 0.03) + 0.25 * hp(noise(0.1), 3000) * env(0.1, 0.0005, 0.003)))
    save('tick', norm(np.sin(2 * np.pi * 2600 * t(0.04)) * env(0.04, 0.0005, 0.008) + 0.5 * hp(noise(0.04), 4000) * env(0.04, 0.0003, 0.002), -6))
    save('bubble', norm(sweep_sine(0.11, 900, 380, 1.5) * env(0.11, 0.004, 0.04)))
    # impacts
    d = 0.75; sub = sweep_sine(d, 48, 120, 2.0) * env(d, 0.002, 0.22)
    crack = onepole_lp(noise(d), 2500) * env(d, 0.0005, 0.03)
    save('impact', norm(np.tanh(2.2 * (sub + 0.6 * crack))))
    d = 0.3; save('hit', norm(np.tanh(1.8 * (sweep_sine(d, 70, 160, 2) * env(d, 0.002, 0.08) + 0.4 * onepole_lp(noise(d), 3000) * env(d, 0.0005, 0.015)))))
    d = 0.25; save('thud', norm(sweep_sine(d, 70, 130, 2) * env(d, 0.002, 0.06) + 0.5 * onepole_lp(noise(d), 600) * env(d, 0.001, 0.03)))
    # bell / feedback
    d = 1.4; n = t(d)
    bell = sum(a * np.sin(2 * np.pi * f * n) * np.exp(-n / dec) for f, a, dec in [(1320, 1, 0.5), (1320 * 2.76, 0.4, 0.22), (1320 * 5.4, 0.18, 0.1), (660, 0.25, 0.7)])
    save('ding', norm(bell * np.clip(n / 0.003, 0, 1), -4))
    d = 0.32; n = t(d); sq = np.sign(np.sin(2 * np.pi * 196 * n)) * ((n < 0.12) | (n > 0.17))
    save('error', norm(onepole_lp(sq, 1400) * env(d, 0.003, 0.2), -6))
    # textures with variable length (mix.py trims them to the cue's duration)
    d = 2.5; x = np.zeros(int(d * SR)); pos, gap = 0.0, 0.03
    while pos < d - 0.05:
        i = int(pos * SR); k = np.sin(2 * np.pi * (2200 + rng.uniform(-200, 200)) * t(0.025)) * env(0.025, 0.0005, 0.006)
        x[i:i + len(k)] += k[: len(x) - i]; pos += gap; gap = min(0.16, gap * 1.07)
    save('roll', norm(x, -6))
    d = 2.5; x = np.zeros(int(d * SR)); pos = 0.0
    while pos < d - 0.05:
        i = int(pos * SR); c = hp(noise(0.03), 1800) * env(0.03, 0.0005, 0.004) * rng.uniform(0.6, 1)
        c += 0.4 * np.sin(2 * np.pi * rng.uniform(300, 420) * t(0.03)) * env(0.03, 0.0005, 0.006)
        x[i:i + len(c)] += c[: len(x) - i]; pos += rng.uniform(0.055, 0.11)
    save('type', norm(x, -6))
    d = 0.3; g = noise(d); g = np.round(g * 4) / 4; g *= (np.sin(2 * np.pi * 23 * t(d)) > 0)
    save('glitch', norm(onepole_lp(g, 6000) * env(d, 0.001, 0.12), -5))
    d = 1.2; n = t(d)
    r = whoosh(d, 200, 6000, 0.97) + 0.3 * np.sin(2 * np.pi * np.cumsum(200 + 900 * (n / d) ** 2) / SR) * (n / d) ** 2
    save('riser', norm(r))
    print('sfx kit ->', OUT, '(' + ', '.join(sorted(p.stem for p in OUT.glob('*.wav'))) + ')')

if __name__ == '__main__':
    main()
