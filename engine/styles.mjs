// styles.mjs — three looks. Override any key from reel.json: { "style": "classic", "palette": { "accent": "#00d27a" } }

export const STYLES = {
  // Dark, editorial, bold sans with one hot accent. Default for tech, business, money, AI.
  classic: {
    name: 'classic',
    bg: '#0b0e13', bg2: '#121722',
    ink: '#f5f3ee', sub: '#8b93a1', faint: '#232a36',
    accent: '#ff5a1f', accent2: '#4da3ff', good: '#3ddc84', bad: '#ff4d4d', warn: '#ffc53d',
    card: '#151a22', cardInk: '#f5f3ee', line: '#2a3240',
    sans: 'Inter', display: 'Anton', serif: 'Instrument Serif', mono: 'JetBrains Mono', condensed: 'Barlow Condensed',
    bgFx: 'grid', grain: 0.06, vignette: 0.55,
    shadow: 'soft', outline: 0, glow: 0, radius: 34,
  },
  // Warm paper, ink outlines, hard offset shadows, halftone. Feels hand-made, not "AI".
  paper: {
    name: 'paper',
    bg: '#f2ebdd', bg2: '#e9e0cd',
    ink: '#1c1a17', sub: '#6d665b', faint: '#d8ceb9',
    accent: '#e8452c', accent2: '#2f6fde', good: '#2e9e5b', bad: '#e8452c', warn: '#f2b630',
    card: '#fffaf0', cardInk: '#1c1a17', line: '#1c1a17',
    sans: 'Inter', display: 'Anton', serif: 'Instrument Serif', mono: 'JetBrains Mono', condensed: 'Barlow Condensed',
    bgFx: 'paper', grain: 0.09, vignette: 0.25,
    shadow: 'hard', outline: 5, glow: 0, radius: 26,
  },
  // Near-black with glow, perspective floor and bloom. Futuristic, gaming, crypto, "the future of X".
  neon: {
    name: 'neon',
    bg: '#07060f', bg2: '#110d24',
    ink: '#ffffff', sub: '#9a94c4', faint: '#1d1838',
    accent: '#b14dff', accent2: '#20e3ff', good: '#38ffa0', bad: '#ff3d71', warn: '#ffd23d',
    card: '#120f26', cardInk: '#ffffff', line: '#2e2758',
    sans: 'Inter', display: 'Anton', serif: 'Instrument Serif', mono: 'JetBrains Mono', condensed: 'Barlow Condensed',
    bgFx: 'floor', grain: 0.05, vignette: 0.7,
    shadow: 'glow', outline: 0, glow: 1, radius: 30,
  },
};

export function resolveStyle(name = 'classic', palette = {}) {
  const base = STYLES[name] || STYLES.classic;
  return { ...base, ...palette };
}
