# Reel Studio

A skill for Claude Code, Cursor or Codex. Type `/reel <topic>` and get a finished 1080×1920 animated reel: script, voice, motion graphics, kinetic captions, sound design and mastering. It checks its own work before you see it.

- **Setup:** `SETUP.md` (about 10 minutes, once)
- **How it works:** `SKILL.md`
- **Examples:** `examples/` (classic, paper and neon styles, plus a custom block)

```bash
node tools/doctor.mjs                         # check setup
node engine/make.mjs reels/<slug>             # silent draft + QA (craft score, contact sheet)
python3 tools/tts.py reels/<slug>             # voiceover (ElevenLabs or --audio your_take.m4a)
node engine/make.mjs reels/<slug> --final     # out/reel.mp4, cover.jpg, post.txt
node tools/versions.mjs reels/<slug>          # ElevenLabs + Kokoro versions -> out/<engine>/
```

Renders locally with Node + canvas + ffmpeg. There's no browser, no Remotion licence and no subscription beyond your own ElevenLabs plan.
