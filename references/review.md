# Review

Nothing ships until it has passed both checks: the **machine check** (`motion.py` craft score ≥ 80) and the **frame review** (you looking at `qa/stills.png`). The machine catches dead time; your eyes catch everything else.

## The contact sheet

`node engine/render.mjs reels/<slug> --stills` writes `qa/stills.png`: frame 0, then each scene at 12%, 55% and 95% of its length. Red areas are Instagram's UI (the top 220 px, the bottom 420 px, and the right rail from x 960, y 860–1500). The dashed box is the safe area. **Open it with the view tool every round.**

## 13-point frame review

Go through every point for every scene. Note the scene id and the fix.

1. **Frame 0 shows the hook.** Something big and specific is on screen at 0.00 s, not a blank background.
2. **The hook works muted.** From the frames alone you can tell what the reel is about and why it matters.
3. **Nothing important sits in red.** No text, numbers or key visuals under the UI zones. Background texture is fine.
4. **Readable on a phone.** In the quarter-size stills, every word you need is still legible. If not, raise the size or cut words.
5. **One focal point per frame.** It's obvious where to look. No two blocks compete at the same size.
6. **The frame is filled.** Content spans at least about 40% of the safe height. No small island in a big empty frame.
7. **No overlaps or collisions.** Blocks don't overlap each other or the captions (y ≈ 1340–1430).
8. **No duplicated text.** Captions aren't showing the same words as an on-screen headline or slam.
9. **The visual shows, not tells.** Each scene's block demonstrates its line (number, trade-off, route) rather than repeating it as text.
10. **Accent discipline.** There's at most one accent word or colour hit per scene, and it's on the word that matters.
11. **Scenes change.** Consecutive scenes don't look the same. Vary block type, position and transition.
12. **The 95% frame is complete.** Each scene has fully landed before it cuts, with nothing still mid-entrance and no item missing because its cue came after the scene ended.
13. **The CTA reads in one glance.** The keyword is huge, the offer is clear, and something still moves.

## Reading the machine report

`python3 tools/motion.py reels/<slug>` (also run by `make.mjs`) prints the craft score, a motion sparkline (one character per 0.5 s) and the issues it found.

| Issue | Fix |
|---|---|
| `empty_first_frame` | First block of scene 1: `"at": -0.25`. |
| `slow_start` | The hook block must already be moving: negative `at`, or a slam or counter at 0. |
| `flat_moment` | It lists the words spoken during the dead stretch. Key a new beat to one of them: a second block, another list item `"at": "word:…"`, a `camera.kick`, or split the scene. |
| `long_scene` | Split the line into two scenes, or add beats about every 1.2 s. |
| `slow_cuts` | The average scene is over 3.3 s. Split long lines. |
| `slow_voice` | Tighten the script, or raise `--speed` (up to 1.15) in tts.py. |
| `timeline_warning` | A cue word isn't spoken, or a cue lands after its scene ends. Fix the word or move the cue earlier. |

Score: start at 100.
- −12 per flat moment (max −36)
- −15 empty first frame
- −10 slow start
- −8 per long scene
- −5 for slow cuts, slow voice, or each timeline warning
- −10 if over 60 s

**80 or more passes.** Aim for 100. It's usually one or two edits away.

## The loop

1. Run `make` and read the report.
2. Open the stills and do the 13 points.
3. Edit `reel.json`. Visual edits don't need a new voice; edits to `say` do.
4. Repeat until it passes. Then `--final`.
5. After `--final`, view `out/cover.jpg`. It's the hook frame and it becomes the grid thumbnail.

If the user disagrees with a call the review made, the user wins. The review exists to protect quality the user wants, not to overrule their taste.
