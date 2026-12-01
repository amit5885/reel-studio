---
name: reel-studio
description: Makes finished, faceless, AI-animated short-form videos (Instagram Reels, TikTok, YouTube Shorts, 1080x1920) from one line of input — writes the script with proven hook patterns, generates the voiceover (ElevenLabs or the user's own recording), animates every scene with motion graphics and kinetic captions, adds sound design, scores its own motion and fixes weak moments, then renders a ready-to-post MP4. Use this skill whenever the user asks for a reel, short, TikTok, short-form video, animated explainer, faceless video, motion-graphics video, "/reel" followed by a topic, or wants to turn a topic, script, product, tweet or idea into a vertical video, even if they don't say "skill" or name a tool.
---

# Reel Studio

One prompt in, a finished 1080×1920 reel out. Nothing is filmed and nothing is edited by hand. The engine is plain Node + canvas + ffmpeg, so there's no browser, no Remotion licence and no subscription.

**The point of this skill isn't "make a video".** Claude can already make a video. The point is to make one that holds attention, with the same quality on the fiftieth reel as on the first. That comes from four things this skill enforces: a hook in the first frame, a visual beat roughly every second, sound on every beat, and a review pass before anyone sees it. Follow the workflow. Don't skip the review loop.

## Folder map

```
reel-studio/
  SKILL.md              ← you are here (workflow)
  SETUP.md              ← first-time setup, written for non-coders
  references/
    scripting.md        ← hooks, structures, banned words, CTA, metaphor method   (read for every script)
    direction.md        ← motion grammar, pacing, transitions, styles, captions    (read for every scene plan)
    blocks.md           ← every block + reel.json format + word cues               (read when writing reel.json)
    review.md           ← 13-point frame review, safe zones, fixing QA issues      (read at review time)
    audio.md            ← voices, ElevenLabs settings, own voice, SFX, music       (read when voicing)
    custom-blocks.md    ← how to write a new visual when no block fits
  engine/               ← renderer (make.mjs is the one command you need)
  tools/                ← tts.py (voice), versions.mjs (one render per voice), mix.py (sound), motion.py (QA), sfx.py, doctor.mjs
  assets/               ← fonts (OFL) and the generated SFX kit
  examples/             ← working reel.json files in all three styles; copy patterns from them
  reels/<slug>/         ← one folder per reel: reel.json in, out/<engine>/reel.mp4 out
  reels/<slug>--<engine>/ ← per-voice working copies made by versions.mjs (don't edit)
```

All commands run from the `reel-studio/` folder.

## First run in a new environment

Run `node tools/doctor.mjs`. It checks Node, ffmpeg, Python and numpy, the canvas package, fonts, the SFX kit and the ElevenLabs key, and tells the user in plain words how to fix anything missing. If the user has never set this up, walk them through `SETUP.md` one step at a time. Don't dump the whole file on them.

## The workflow

### 1. Brief (no interrogation)
From the user's line, decide these yourself:
- topic and angle
- audience
- format (see scripting.md, "Formats")
- style: `classic` for tech, business, money or AI; `paper` for lifestyle, food, education or anything warm; `neon` for future, gaming or crypto
- CTA keyword
- language

Only ask a question if something is truly unknowable *and* would change the reel, such as the product's real price or which of their offers the CTA should point to. If they pasted a script, keep their words. Tighten them only where they break the rules, and tell them what you changed.

### 2. Script (read `references/scripting.md` first)
- Aim for 55–110 words, 20–40 seconds. Keep the hook to 12 words or fewer; it must work with the sound off.
- Shape: hook → tension (why this matters / what's wrong) → payoff beats (the concrete stuff) → keyword CTA.
- Split it into scenes: one sentence or clause per scene, about 1.5–3.5 seconds of speech each.
- Mark at most one `*accent*` word per scene. That's the word you'd punch if you said it out loud.

### 3. Scene plan (read `references/direction.md` and `references/blocks.md`)
For every scene, pick the block that *shows* the line, using the metaphor method in scripting.md. Never use a block that just repeats the line as text, unless it's the hook headline.
- Key every beat to a spoken word: `"at": "word:missing"`. This is what makes it feel edited.
- In any scene longer than about 2.5s, add a second beat, such as a second item, a camera kick or a sub-label.
- Vary transitions. Use `whip` for "next point", `zoom` for "deeper / the reveal", `halftone` for a tone change, `slide` for "meanwhile", and `cut` most of the time.
- The hook scene's first block gets `"at": -0.25`, so frame 0 already shows it.

### 4. Write `reels/<slug>/reel.json`
Use the format in blocks.md. Copy patterns from `examples/`. Also add `"post": {"caption", "hashtags"}`.

### 5. Silent draft + review loop
```bash
node engine/make.mjs reels/<slug>
```
With no voice yet, this makes estimated timings and then runs:
1. the script check
2. the timeline build
3. a QA render
4. a motion score
5. a contact sheet

Then:
- **Fix every ✗ the script check prints.** Banned openers and words are errors, not suggestions.
- **Read the motion report.** Each flat moment names the words spoken during it. Add a beat on one of those words.
- **Open `qa/stills.png` with the view tool and do the 13-point review in `references/review.md`.** Look at it. The contact sheet is how you catch overlaps, empty frames, text in the red safe zones, and blocks that are too small to read on a phone.
- Repeat until the craft score is 80 or higher and the review passes. Usually 1–3 rounds.

### 6. Voice (read `references/audio.md`)
```bash
python3 tools/tts.py reels/<slug>                    # ElevenLabs if a key is set (cached), else Kokoro (free, local)
python3 tools/tts.py reels/<slug> --audio take.m4a   # the user's own recording
```
The voice must sound like a real person. Use ElevenLabs (best), the user's own recording, or Kokoro (free, natural, a little calmer). **Never deliver a reel voiced with `espeak` or `say`**; they're robotic and exist only for debugging. If the user wants a more human, creator-style voice than Kokoro gives, point them to the ElevenLabs voice tips in audio.md.

Then run `node engine/make.mjs reels/<slug>` again. Real timings move every beat, so re-check the motion report and stills. Re-run `tts.py` only when `say` text changes. Visual edits don't need a new voice.

### 7. Final: one version per voice
By default, deliver **two versions**, one voiced by ElevenLabs and one by Kokoro, so the user can compare and pick:
```bash
node tools/versions.mjs reels/<slug>                     # add --music track.mp3 if the user supplies one
```
For each voice it syncs a copy of the reel into `reels/<slug>--<engine>/`, voices it, runs the QA check, renders the final and collects it in `reels/<slug>/out/<engine>/`:
- `reel.mp4` (1080×1920, 30fps, H.264, AAC, mastered to -14 LUFS)
- `cover.jpg`
- `post.txt` (caption, hashtags and transcript)

Each voice has its own timing, so **open each version's `qa/stills.png`** (the script prints the paths) and check that every beat still lands. A version that scores under 80 isn't rendered; fix `reel.json` in `reels/<slug>/` and run it again. Always edit the main folder, never the `--<engine>` copies: they're overwritten on every run.

- If there's no ElevenLabs key, or Kokoro isn't installed, that version is skipped with a note. Deliver the one that rendered and tell the user how to enable the other (SETUP.md step 6).
- If the user asks for one voice only, use `--engines kokoro` or `--engines elevenlabs`, or run `make --final` on the main folder.
- If the user supplied their own recording (`--audio`), skip this step and run `node engine/make.mjs reels/<slug> --final`.

Render time is roughly 2–5× the reel length per version on a laptop. Use `make --preview` for a quick half-resolution version with sound.

### 8. Hand-off
Give the user:
- both files (ElevenLabs and Kokoro), with each one's length
- each version's craft score
- one line on what the reel does in the first second
- the post caption

Don't narrate the pipeline. When they ask for changes, edit `reel.json` and run only the steps that need it:

| What changed | Re-run |
|---|---|
| visuals only | `versions.mjs` (ElevenLabs takes are cached, so no credits) |
| words | `versions.mjs` (re-voices both; ElevenLabs spends credits for the new text) |
| one voice only | `versions.mjs --engines <engine>` |
| sound balance | `mix.py`, then remux via `make --final --skip-qa` |

## Non-negotiables
- Never deliver a reel that scored under 80 or that you haven't looked at as a contact sheet.
- Nothing important goes in the red zones: the top 220px, the bottom 420px, and the right rail from x 930 and y 860–1500. Instagram's UI covers them.
- Captions and an identical on-screen headline must never show at the same time. Set `"captions": false` on that scene.
- Use one accent colour and one accent word per scene. Restraint is what makes the accent hit.
- Don't use stock "AI" imagery, robots, glowing brains or generic gradients as the main visual. Show the actual mechanism: the number, the trade-off, the route, the pile-up.
- If no block can show an idea, write a custom block (`references/custom-blocks.md`) instead of falling back to a text card.

## Languages
The script, voice and captions can be in any language ElevenLabs supports (use the `eleven_multilingual_v2` model). The bundled Inter font covers Latin, Cyrillic and Greek. For Japanese, Chinese, Korean, Arabic, Hindi and similar scripts, drop a matching `.ttf` (for example from Google Fonts' Noto family) into `reels/<slug>/fonts/`. Then set `"palette": {"sans": "<Font Family Name>", "display": "<Font Family Name>"}` in reel.json, and keep `*accent*` words off scripts the serif can't draw.

## What this skill does not do
It doesn't generate AI footage or images. Reels are motion graphics drawn from code, which is why they don't look like "AI slop". It can place the user's own screenshots and photos with the `image` block. It doesn't post to Instagram.
