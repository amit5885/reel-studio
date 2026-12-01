# Setup (about 10 minutes, once)

Claude: walk the user through this **one step at a time**. After each step, run `node tools/doctor.mjs` and move on only when that item is ✓. Use plain words; assume they have never used a terminal.

## 1. An AI coding agent
Use one of Claude Code, Cursor or Codex. Put this `reel-studio` folder where the agent can see it:
- **Claude Code:** copy it into `~/.claude/skills/reel-studio`, or into `.claude/skills/` inside a project. You can also upload the `.skill` file in Claude's settings → Skills.
- **Cursor / Codex:** put the folder in your project and tell the agent "read reel-studio/SKILL.md and follow it". `AGENTS.md` points there too.

## 2. Node.js (runs the animation engine)
Download the **LTS** version from https://nodejs.org and install it with the defaults. Check: `node -v` shows v18 or higher.

## 3. ffmpeg (turns frames into video)
- **Mac:** install Homebrew from https://brew.sh, then run `brew install ffmpeg`.
- **Windows:** run `winget install Gyan.FFmpeg`, then close and reopen the terminal.
- **Linux:** run `sudo apt install ffmpeg`.

## 4. Python 3 + two packages (voice and sound)
- **Mac:** `brew install python`
- **Windows:** install from https://python.org and **tick "Add python.exe to PATH"**.
- **Linux:** it's usually already there.

Then run `python3 -m pip install numpy requests` (use `python` instead of `python3` on Windows). If it complains about an "externally managed environment", add `--break-system-packages`.

## 5. The drawing engine and the sound kit
From inside `reel-studio/`, run `node tools/doctor.mjs`. It installs the drawing engine (`npm install`) and generates the 16 sound effects by itself.

## 6. A voice

Reel Studio renders **one version per voice** (ElevenLabs and Kokoro) so you can compare them. Set up both for two versions, or just one; it skips whichever is missing.

**Free option, works right away:** run `python3 -m pip install kokoro-onnx onnx`. The first reel downloads a natural-sounding voice model (~350 MB) once. There's no account and no key.

**Most realistic, creator-style option:** ElevenLabs (the free plan works).
1. Sign up at https://elevenlabs.io.
2. Click your profile → **API Keys** → **Create**, and copy the key.
3. In `reel-studio/`, copy `.env.example` to a new file named `.env`, and paste the key after `ELEVENLABS_API_KEY=`.
4. Optional: pick a voice in the Voice Library, copy its ID, and paste it after `ELEVENLABS_VOICE_ID=`.

The free plan's monthly characters cover roughly 25–30 reels. Re-renders of the same script are cached and don't spend credits.

**Prefer your own voice?** Run `python3 -m pip install faster-whisper`. Then record the script on your phone and run `python3 tools/tts.py reels/<slug> --audio yourtake.m4a`.

## 7. First reel
Tell the agent: **`/reel <your topic>`**, for example `/reel why most free trials don't convert`.

The first full render takes about 1–3 minutes, depending on the computer.

## If something breaks
Run `node tools/doctor.mjs` and paste the output to the agent. It will tell you exactly what to fix.
