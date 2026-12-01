# Direction

How to turn a script into scenes that feel edited by a person who cares. Read this before writing reel.json.

## Contents
1. Beat density (the rule that matters most)
2. Syncing to the voice
3. Motion grammar
4. Transitions
5. Camera
6. Composition and safe zones
7. Styles
8. Captions
9. Anti-slop list

---

## 1. Beat density

A **beat** is anything that visibly happens: a block entering, an item ticking, a number landing, a camera kick, a transition. The viewer's thumb is always one beat of boredom away from swiping.

- **There must be a new beat at least every 1.0–1.2 s.** `tools/motion.py` flags any stillness of 1 second or more.
- Scenes run 1.5–3.5 s. If a line is longer, split it or give the scene 2–3 beats keyed to words.
- The first beat lands at frame 0. The hook block starts at `"at": -0.25`, so it's already mid-pop on the first frame.
- The biggest beat goes on the accent word: slam, counter landing, scale tipping, camera kick.
- The last 1.5 s (the CTA) still moves. The `cta` block pulses, shimmers and points; don't add a static end card.

## 2. Syncing to the voice

Every scene cuts on the first word of its line, about 0.1 s early. That's automatic.

Inside a scene, key beats to words, never to guessed seconds:
```json
{ "type": "checklist", "items": [
  { "text": "Cookie banner", "at": "word:cookie" },
  { "text": "Privacy page",  "at": "word:privacy" } ] }
```
- `"word:delete"` is the first "delete" in this scene. If it isn't spoken in this scene, the first "delete" anywhere in the reel is used.
- `"word:the#2"` is the second occurrence. `"word:four+0.2"` is 0.2 s after "four".
- Things should land *on* the word, not after it. The engine already shifts cues 40 ms early, which reads as perfectly in sync.
- Use `headline` with `"sync": true` for the hook so each word appears as it's spoken, and set `"captions": false` on that scene.

## 3. Motion grammar

Everything moves on springs, not linear tweens. Linear motion is the number-one tell of template video.

| Spring | Feel | Used for |
|---|---|---|
| `pop` | one small overshoot | default entrances |
| `snappy` | quick, no wobble | captions, labels, UI |
| `bouncy` | two overshoots | reveals, icons, the accent word |
| `soft` | slow settle | camera punch-in, focus zooms |
| `slam` | hard, short | text slams, counters landing |

Physical moves that are built in:
- **Overshoot + settle** on every entrance.
- **Damped pendulum:** gauge needles and scales swing past and settle.
- **Gravity + squash:** `stack` cards fall, bounce and squash on landing.
- **Impact:** `slam` and counter landings trigger a camera kick, a shake and a flash frame, with a matching impact sound.
- **Stagger:** lists enter 0.12–0.5 s apart; crowds ripple out from the centre.
- **Idle life:** a slow camera drift and handheld wobble on every scene; the CTA pulses.

Restraint matters: one hero motion per beat. If three things spring at once, none of them reads.

## 4. Transitions (`"in"` on a scene)

| `in` | Meaning | Use |
|---|---|---|
| `cut` (default) | "and" | most scenes; the camera punch-in keeps cuts lively |
| `whip` | "next point" | between list items, topic shifts; motion-blurred pan |
| `zoom` | "go deeper" | into a number, a reveal, a "here's why" |
| `halftone` | "change of tone" | problem → solution, story → lesson |
| `slide` | "meanwhile / the other side" | showing the other party, the before → after |
| `flash` | "boom" | right after a shocking number; use once per reel at most |
| `glitch` | "something is broken" | bugs, hacks, scams; use once per reel at most |

Aim for about half cuts and never the same non-cut transition twice in a row. Leave `inDur` at its defaults (0.28–0.42 s).

## 5. Camera (`"camera"` on a scene)

```json
"camera": { "kick": ["word:sued"], "shake": [{ "t": "word:sued", "amt": 0.6 }], "drift": 0.04, "focus": true }
```
- `kick` is a quick zoom punch. Use it on the accent word if the block itself doesn't land there.
- `shake` is an impact shake. Use it only on genuinely heavy moments, about 1–2 per reel.
- `drift` is the slow push-in over the scene (default 0.035). Use 0 for calm scenes.
- `focus` racks from blurred to sharp as the scene enters, giving a depth-of-field feel. Good after a `zoom`.
- `punch: false` disables the entrance punch-in, for example when a scene continues the previous one.
- Blocks add their own kicks (slam, counter, scale), so don't double them up.

## 6. Composition and safe zones

The canvas is 1080×1920. Instagram's UI covers:
- **the top 220 px** (account name, audio)
- **the bottom 420 px** (caption, username, music)
- **the right rail, x 930–1080 and y 860–1500** (like, comment and share buttons)

Rules:
- Keep content inside x 60–930 and y 240–1300. Captions sit at y ≈ 1350–1420.
- Use `y` on a block to place its centre. Two blocks per scene: top one about y 420–520, bottom one about y 900–1050.
- Fill the frame. On a phone, a block that looks fine on a laptop is tiny. If a block's content spans less than about 40% of the safe height, raise its size or add a second element.
- One focal point per scene. The eye should know where to look within 0.2 s.

## 7. Styles

| `style` | Look | Topics |
|---|---|---|
| `classic` | near-black, moving grid, Inter + Anton, one hot orange accent | tech, AI, business, money, startups |
| `paper` | warm paper, ink outlines, hard offset shadows, halftone | food, lifestyle, education, health, "explain like I'm 5" |
| `neon` | deep violet-black, perspective floor, glow and bloom | future, gaming, crypto, sci-fi, "the next 5 years" |

Override colours per reel with `"palette": { "accent": "#00c27a" }`, for example to use the brand colour in a brand deal. Keep one accent; `accent2` is only for secondary UI such as "me" bubbles. Set `"bg": "bg2"` or any hex value on a scene to tint it, which is useful for marking a tone change.

## 8. Captions

- They're automatic from word timings: 1–3 words per chunk, and they break at punctuation.
- The active word lights up. `*accent*` words render in italic serif, in the accent colour, and pop in 0.12 s *before* they're said, so the eye arrives as the ear does.
- `"captionStyle"`: `bold` (default: uppercase, thick outline, best for busy visuals), `pill` (accent box behind the active word), or `clean` (sentence case with a shadow, for calm or premium topics).
- Turn captions off (`"captions": false`) on scenes where the same words are already on screen (synced headline, CTA, slam of the same word).
- Captions are drawn outside the camera, so they never shake or blur.

## 9. Anti-slop list

Avoid these; they make reels look generated:
- text cards that just repeat the voiceover
- everything centred and fading in at the same speed
- stock "AI" visuals (robots, brains, circuit boards) as the main image
- rainbow gradients, or more than one accent colour
- motion that doesn't relate to meaning (spinning for no reason)
- a static last 3 seconds
- the same transition everywhere
- captions that are always on, even over identical headlines
- sound effects on every single beat, which the mixer de-clutters but you shouldn't rely on

Do these instead:
- show the mechanism (the number, the trade-off, the route)
- key every beat to a word
- vary rhythm (fast, fast, hold, slam)
- invent one metaphor per reel
