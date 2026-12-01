// core.mjs — motion math, easing, colour and text utilities.
// Everything is a pure function of time so any frame can be rendered in any order.

export const W = 1080, H = 1920;

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));

export const ease = {
  linear: t => t,
  inQuad: t => t * t,
  outQuad: t => 1 - (1 - t) * (1 - t),
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuint: t => 1 - Math.pow(1 - t, 5),
  outExpo: t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inExpo: t => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  outBack: (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
};

// Map time t through [a,b] -> [c,d] with easing, clamped.
export function interp(t, a, b, c = 0, d = 1, e = ease.outCubic) {
  return lerp(c, d, e(clamp(inv(a, b, t))));
}

// Spring presets: stiffness k, damping c (mass 1).
export const SPRINGS = {
  pop: { k: 320, c: 17 },      // fast, one visible overshoot — default for entrances
  snappy: { k: 520, c: 34 },   // no wobble, very quick — UI, captions
  bouncy: { k: 220, c: 9 },    // two overshoots — playful reveals
  soft: { k: 120, c: 19 },     // slow settle — camera, big objects
  slam: { k: 900, c: 30 },     // hard impact — text slams, counters landing
};

// Analytic damped spring from 0 -> 1 (returns overshooting progress). t in seconds since start.
export function spring(t, preset = 'pop') {
  if (t <= 0) return 0;
  const { k, c } = typeof preset === 'string' ? SPRINGS[preset] || SPRINGS.pop : preset;
  const w0 = Math.sqrt(k), z = c / (2 * Math.sqrt(k));
  if (z < 1) {
    const wd = w0 * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
  }
  // critically/over damped
  return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
}

// Damped pendulum: angle offset that swings around 0 and decays. Use for needles, signs, scales.
export function pendulum(t, amp = 1, freq = 1.6, decay = 2.6) {
  if (t <= 0) return amp;
  return amp * Math.exp(-decay * t) * Math.cos(2 * Math.PI * freq * t);
}

// Gravity fall with bounces. Returns y offset (0 = rest, negative = above). drop = start height in px.
export function gravity(t, drop = 600, g = 5200, restitution = 0.32, minV = 120) {
  if (t <= 0) return -drop;
  let v0 = 0, y = drop, tt = t;
  // first fall
  const tFall = Math.sqrt((2 * drop) / g);
  if (tt < tFall) return -(drop - 0.5 * g * tt * tt);
  tt -= tFall;
  let v = g * tFall * restitution;
  while (v > minV) {
    const tUp = (2 * v) / g;
    if (tt < tUp) return -(v * tt - 0.5 * g * tt * tt);
    tt -= tUp;
    v *= restitution;
  }
  return 0;
}

// Squash factor right after a landing (1 = none). Pairs with gravity().
export function squash(t, landT, amount = 0.18) {
  const d = t - landT;
  if (d < 0 || d > 0.35) return 1;
  return 1 - amount * Math.exp(-14 * d) * Math.cos(30 * d);
}

// Deterministic RNG (mulberry32)
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hashStr = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

// Smooth value noise in 1D (for drift, handheld camera)
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i;
  const h = n => { const r = rng(hashStr(seed + ':' + n)); return r() * 2 - 1; };
  const u = f * f * (3 - 2 * f);
  return lerp(h(i), h(i + 1), u);
}

// Colours
export function hex(c) {
  if (c.startsWith('rgb')) { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2] }; }
  let h = c.replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join('');
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}
export function rgba(c, a = 1) { const { r, g, b } = hex(c); return `rgba(${r},${g},${b},${a})`; }
export function mix(c1, c2, t) {
  const a = hex(c1), b = hex(c2);
  return `rgb(${Math.round(lerp(a.r, b.r, t))},${Math.round(lerp(a.g, b.g, t))},${Math.round(lerp(a.b, b.b, t))})`;
}

// Timing helper: progress of an entrance at time `at`, using a spring.
export const popAt = (t, at = 0, preset = 'pop') => spring(t - at, preset);
export const fadeAt = (t, at = 0, d = 0.25) => clamp((t - at) / d);

// Format numbers for counters
export function fmtNum(v, { decimals = 0, compact = false, prefix = '', suffix = '' } = {}) {
  let s;
  if (compact) {
    const abs = Math.abs(v);
    const [div, unit] = abs >= 1e9 ? [1e9, 'B'] : abs >= 1e6 ? [1e6, 'M'] : abs >= 1e3 ? [1e3, 'K'] : [1, ''];
    s = (v / div).toFixed(unit ? Math.max(decimals, v / div < 10 ? 1 : 0) : decimals).replace(/\.0$/, '') + unit;
  } else {
    s = v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }
  return prefix + s + suffix;
}
