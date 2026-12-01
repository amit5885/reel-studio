# reel.json and the block library

`node tools/blocks.mjs` prints the live catalog, including any custom blocks. This file explains the format and gives a working example of every block.

## Contents
1. reel.json format
2. Timing: numbers and word cues
3. Block catalog with examples
4. Layout cheatsheet

---

## 1. reel.json format

```jsonc
{
  "title": "Why vibe-coded apps get sued",
  "style": "classic",                    // classic | paper | neon
  "palette": { "accent": "#ff5a1f" },    // optional: override any style colour or font family
  "captionStyle": "bold",                // bold | pill | clean
  "captionWords": 3,                     // optional: max words per caption chunk
  "outro": 1.4,                          // optional: seconds held after the last word
  "music": "music.mp3",                  // optional: track in the reel folder (user-supplied)
  "scenes": [
    {
      "id": "hook",                      // short, unique; shows up in QA reports
      "say": "Your vibe-coded app can get you *sued*.",   // voiceover; *word* = accent
      "in": "cut",                       // cut | whip | zoom | halftone | slide | flash | glitch
      "captions": false,                 // default true; false when the words are already on screen
      "bg": "bg2",                       // optional tint: a style key or hex
      "camera": { "kick": ["word:sued"], "shake": [{ "t": "word:sued", "amt": 0.6 }], "drift": 0.04, "focus": false },
      "blocks": [ { "type": "hero", "icon": "warning", "at": -0.25, "y": 520 } ]
    }
  ],
  "post": { "caption": "…", "hashtags": ["vibecoding", "gdpr"] }
}
```
- Every scene needs `say` text and at least one block.
- Blocks draw in order, so later blocks sit on top.
- Unknown keys are ignored.
- Markup works in `say` and in most block text: `*word*` is the italic serif accent; `_word_` is a highlighter (text only, not `say`).

## 2. Timing

All times are **seconds from the start of the scene**. Any time can be a word cue instead of a number:

| Write | Means |
|---|---|
| `"at": 0.4` | 0.4 s after the scene starts |
| `"at": -0.25` | already 0.25 s into its entrance on the first frame (hooks) |
| `"at": "word:sued"` | when "sued" is spoken (first match in this scene, else anywhere in the reel) |
| `"at": "word:the#2"` | the 2nd "the" |
| `"at": "word:four+0.3"` | 0.3 s after "four" |

Matching ignores case and punctuation. The timeline warns about a cue word that isn't spoken and a cue that lands after its scene ends. Fix both.

## 3. Block catalog

Icons available to `hero`, `card`, `scale`, `route`, `orbit` and `crowd`:
`check cross arrow up down bolt person dollar clock lock warning heart star chat fire code eye chart globe bell sparkle phone mail gear rocket bot cart coffee play search`

### headline — kinetic text
```json
{ "type": "headline", "text": "Your app can get you *sued*", "sync": true, "y": 1010, "size": 104 }
```
`sync: true` makes words appear exactly as spoken. Without it they stagger from `at`. Also accepts `kind: "display"` (Anton caps), `sub` for a smaller line underneath, and `maxLines`.

### slam — impact word(s)
```json
{ "type": "slam", "text": "Gone.", "at": "word:gone", "marquee": true }
```
Use 1–3 words. It brings a shake, a flash and an impact sound. `marquee` fills the background with a scrolling word wall (good for hooks).

### counter — the number
```json
{ "type": "counter", "to": 1642, "prefix": "$", "at": "word:costs", "dur": 1.0, "label": "per year" }
```
Also accepts `from`, `suffix`, `decimals`, `compact: true` (1.2M), `size`. It turns accent-coloured when it lands.

### hero — icon badge with ripples
```json
{ "type": "hero", "icon": "warning", "at": -0.25, "y": 520, "size": 260, "label": "In *Europe*" }
```

### card — the reveal
```json
{ "type": "card", "icon": "lock", "tag": "the fix", "title": "Use a *password* manager", "body": "One strong master password.", "at": "word:fix", "tone": "good" }
```

### checklist — requirements, mistakes, signs
```json
{ "type": "checklist", "title": "Before launch", "items": [
  { "text": "Cookie banner", "at": "word:cookie" },
  { "text": "Cookie consent", "ok": false, "at": "word:missing" } ] }
```
`ok: false` draws a red cross and strikes the text through. Keep each item to 22 characters or fewer.

### compare — before/after, bad/good
```json
{ "type": "compare", "at": 0, "rightAt": "word:home",
  "left":  { "title": "Cafe x7", "items": ["$31 a week", "15 min queue"] },
  "right": { "title": "Cafe x4", "items": ["$17 a week", "Same ritual"] } }
```
Tone defaults to bad on the left and good on the right. Use up to 4 items per side.

### bars — amounts side by side
```json
{ "type": "bars", "title": "$2,300 a year buys…", "prefix": "$", "items": [
  { "label": "Espresso machine", "value": 400, "at": "word:same" },
  { "label": "Left over", "value": 1380, "highlight": true, "at": "word:instead" } ] }
```
Use 2–5 bars. `display` overrides the shown value text.

### gauge — level, risk, health
```json
{ "type": "gauge", "value": 0.82, "valueText": "82%", "label": "of coffee runs are autopilot", "y": 640 }
```

### scale — the trade-off
```json
{ "type": "scale", "left": { "label": "10 min", "icon": "clock", "weight": 1 },
  "right": { "label": "Lawyer", "icon": "dollar", "weight": 5 }, "tipAt": "word:lawyer", "y": 640 }
```
It wobbles until `tipAt`, then tips toward the heavier side, and the heavy pan turns accent-coloured.

### crowd — share of people
```json
{ "type": "crowd", "total": 36, "highlight": 12, "cols": 6, "highlightAt": "word:three", "label": "1 in 3", "labelAt": "word:more" }
```

### tracker — stages over time
```json
{ "type": "tracker", "steps": [
  { "label": "Week 1", "sub": "feels strange", "at": "word:week" },
  { "label": "Month 2", "sub": "automatic", "at": "word:month" } ] }
```
Use 2–4 steps.

### stack — piling up
```json
{ "type": "stack", "base": 1260, "total": "$2,300", "items": [
  { "text": "Latte  $4.50", "at": 0 }, { "text": "Tip  $1.00", "at": "word:tip" } ] }
```
Cards land about 0.6 s after their `at`, so key them a word early and give the scene time for the `total` slam. Use up to 6 cards.

### route — a path or process
```json
{ "type": "route", "nodes": [
  { "label": "Phone", "icon": "phone", "at": "word:phone" },
  { "label": "Server", "icon": "gear", "at": "word:server" } ] }
```
Use 2–6 nodes. The line arrives at each node on its word.

### orbit — one thing touching many
```json
{ "type": "orbit", "center": { "label": "hunter2", "icon": "lock" }, "items": [
  { "label": "Bank", "at": "word:reused" }, { "label": "Email" }, { "label": "Netflix", "at": "word:nine" } ] }
```
Use 3–8 satellites. Items without `at` stagger by 0.35 s.

### phone — chats, DMs, AI replies
```json
{ "type": "phone", "title": "AI builder", "messages": [
  { "from": "me", "text": "build me a signup page", "at": 0.15 },
  { "from": "them", "text": "Done. It's live!", "at": "word:because" } ] }
```
"them" messages show a typing indicator for 0.6 s first. Use up to about 6 messages; older ones scroll up.

### terminal — code, commands, logs
```json
{ "type": "terminal", "title": "users.db", "lines": [
  { "text": "SELECT password FROM users;", "type": "cmd", "at": 0 },
  { "text": "hunter2", "type": "out", "color": "bad", "at": "word:plain" } ] }
```
`cmd` lines type out at `cps` characters per second. Keep each line to 32 characters or fewer.

### image — the user's screenshot or photo
```json
{ "type": "image", "src": "settings.png", "frame": "phone", "focus": { "x": 0.5, "y": 0.58, "scale": 1.7, "at": "word:right" } }
```
`src` is relative to the reel folder. `frame` is `phone | browser | card | none`. `focus` zooms toward a point given as 0–1 fractions of the image.

### cta — keyword call to action
```json
{ "type": "cta", "keyword": "LEGAL", "text": "Comment", "at": 0.05, "y": 700, "sub": "free launch checklist" }
```
Put it on the last scene with `captions: false`.

## 4. Layout cheatsheet

- Usable area: x 60–960, y 240–1300. Captions sit at y ≈ 1350–1420.
- One block per scene: `y` 700–800.
- Two blocks per scene: top `y` ≈ 420–520, bottom `y` ≈ 950–1180. Size the top one down (`size` 200–260 for hero, 78–96 for headline).
- Hook: `hero`, `slam` or `counter` up top, with a synced `headline` below, and `captions: false`.
