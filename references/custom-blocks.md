# Writing a custom block

When no block can *show* an idea, write one. One invented visual metaphor per reel is what makes it memorable. Writing a block takes about 40 lines and 10 minutes.

## Where it goes
- **Just this reel:** `reels/<slug>/blocks/<name>.mjs`
- **Every reel:** `engine/blocks/custom/<name>.mjs`

The file name is the block type: `waterline.mjs` → `{ "type": "waterline" }`. Both folders load automatically, and `node tools/blocks.mjs reels/<slug>` lists your block.

## The contract

```js
import { W, clamp, lerp, spring, pendulum, gravity, ease, rgba } from '../../../engine/core.mjs'; // from reels/<slug>/blocks/
import { font, rr, card, icon, layoutRich } from '../../../engine/draw.mjs';
// from engine/blocks/custom/ the paths are '../../core.mjs' and '../../draw.mjs'

export default {
  doc: 'One line: what it shows and when to use it.',
  params: '{ level:0..1, label?, at=0, y=760 }',
  draw(ctx, p, env) {
    // p   = this block's params from reel.json, with every "word:…" already turned into seconds
    // env = { S (style colours/fonts), t (seconds since scene start), dur, words (scene words with t0/t1), images, frame }
    const { S, t } = env;
    const a = spring(t - (p.at || 0), 'pop'); if (a <= 0) return;   // not on screen yet
    // draw in 1080x1920 coordinates; the engine handles scale, camera, transitions and captions
  },
  cues: p => [{ t: p.at || 0, sfx: 'pop' }],   // sounds/camera; optional kick:0..1, shake:0..1, dur (for roll/type)
};
```

## Rules that keep custom blocks on-brand

1. **Pure function of time.** Draw everything from `t`, with no state between frames. Any frame can be rendered alone, in any order. Use `rng(seed)` from core.mjs for "random" layouts so they're the same every frame.
2. **Springs, not linear tweens.** Use `spring(t - at, 'pop' | 'snappy' | 'bouncy' | 'soft' | 'slam')`, `pendulum()` for swinging and `gravity()` + `squash()` for falling.
3. **Use style tokens, never hard-coded colours.** `S.bg`, `S.ink`, `S.sub`, `S.accent`, `S.accent2`, `S.good`, `S.bad`, `S.card`, `S.line`. Use `card()` for panels so paper gets ink outlines, neon gets glow and classic gets soft shadows. Use `font(S, 'sans'|'display'|'serif'|'mono', size, weight)` with weights in hundreds.
4. **Stay inside x 60–960, y 240–1300.** Centre on x ≈ 520 for wide things.
5. **Give every beat a cue** in `cues()`, so it gets a sound and the QA knows a beat happens there.
6. **Leave something moving** after the entrance: a slosh, a pulse, a slow rotate. That is idle life, not a new beat.
7. **Wrap draw in `ctx.save()/restore()`** if you change alpha, transforms or clip. The engine also does this around each block.

## Worked example

`examples/custom-block/blocks/waterline.mjs` is a tank that fills with sloshing water, for "debt is rising" or "you're 86% full". It's about 35 lines and is used by `examples/custom-block/reel.json`, which scores 100/100.

## Test it

```bash
node engine/make.mjs reels/<slug>          # renders QA + stills; errors in a block are printed once with the block name
```
Open `qa/stills.png` and check the new block at its 12%, 55% and 95% frames.
