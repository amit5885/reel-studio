# Audio

Raw text-to-speech sounds like a robot reading. The audio chain here fixes that in four steps:
1. a voice tuned for retention
2. tightened pauses
3. a broadcast-style voice chain
4. sound design on every beat, without clutter, mastered for Instagram

## Voice options

| Command | Realism | When |
|---|---|---|
| `python3 tools/tts.py reels/<slug>` with an ElevenLabs key | ★★★★★ | **default when a key is set** — the most human, creator-style delivery; also the user's cloned voice |
| `python3 tools/tts.py reels/<slug> --audio take.m4a` | ★★★★★ | the user's own recording (needs `pip install faster-whisper` for word timing) |
| `--engine kokoro` (default when there's no key) | ★★★★ | free, runs locally, no account; natural neural voice with exact word timing |
| `--engine estimate` | silent | silent drafts; make.mjs does this automatically before any voice exists |
| `--engine espeak` / `--engine say` | ★ robotic | debugging timing only; **never deliver a reel with these** |

Never hand the user a reel voiced with espeak/say. If neither ElevenLabs nor Kokoro is available, deliver a silent draft and explain how to add a voice.

ElevenLabs takes are **cached** by text + voice + settings, so re-running after visual edits costs no credits. Credits are spent only when `say` text or voice settings change.

## Kokoro (free, local)

Kokoro is an open neural TTS model (82M parameters, Apache-2.0), far more natural than system voices. On first use `tts.py` downloads it (~350 MB, into `reel-studio/models/`) and adds a timing output to the model, so every word's start/end comes straight from the model's own phoneme durations (accurate to about 25 ms, no guessing).

- Install once: `python3 -m pip install kokoro-onnx onnx` (doctor checks it).
- Voice: `--voice-id af_heart` (default, highest-rated), or `KOKORO_VOICE` in `.env`.
  - Best US English: `af_heart`, `af_bella` (female); `am_michael`, `am_fenrir`, `am_puck` (male).
  - British: `bf_emma`, `bm_george`, `bm_fable`.
  - Blend voices for a unique sound: `--voice-id "am_michael:0.6,am_fenrir:0.4"`.
- Speed: default 1.2 (creator pace, about 2.9–3.2 words/sec). Above 1.3 it starts to sound clipped.
- Other languages: set `--kokoro-lang` (`en-gb`, `es`, `fr-fr`, `hi`, `it`, `pt-br`, `ja`, `cmn`) and pick a matching voice (`ef_`, `ff_`, `hf_`, `if_`, `pf_`, `jf_`, `zf_` …).
- Honest limit: Kokoro is clean and natural but calmer than a real creator. For the energetic, slightly-smiling "talking to a friend" read, ElevenLabs or the user's own voice is better. Suggest it when the user cares about voice realism.

## ElevenLabs settings (tuned defaults)

| Setting | Default | Why |
|---|---|---|
| model | `eleven_multilingual_v2` | best prosody, any language |
| `--speed` | 1.06 | slightly fast reads as energetic; up to about 1.15 before it sounds rushed |
| `--stability` | 0.38 | more variation in intonation; below 0.3 gets erratic |
| `--style` | 0.30 | some performance; above 0.5 overacts |
| similarity | 0.80 | |
| `--max-gap` | 0.26 s | pauses longer than this are cut (audio and timings together) |

**Choosing a voice that sounds like a real creator:** in the ElevenLabs Voice Library, filter by use case **"Social Media"** or **"Conversational"** and listen for:
- a fast, mid-pitch read with a slight smile
- natural breaths
- no "announcer" polish

Avoid "Narrative & Story", "Audiobook" and "News" voices; they sound like a documentary.

Put the chosen voice's ID in `.env` as `ELEVENLABS_VOICE_ID`, or pass `--voice-id`. For maximum realism, have the user make an **Instant Voice Clone** of their own voice (one minute of clean audio) and use its ID: the reels then sound like them without recording each one.

For extra energy, use `--stability 0.3 --style 0.45` (more expressive), or try the `eleven_v3` model (`--model eleven_v3`), which performs more but varies more between takes.

**Script tweaks for better reads:**
- Write numbers how they should be spoken ("four percent", "two thousand three hundred dollars"). The digits go on screen via blocks.
- Use commas to place micro-pauses and full stops to land a line.
- A line ending in "?" rises. Use that on purpose.
- If a word is mispronounced, respell it in `say` ("GDPR" → "G D P R") and keep the correct spelling in the blocks.

**Pace target:** 2.6–3.4 words per second. `tts.py` reports the pace; `motion.py` flags under 2.3.

## Own voice

1. The user records the script in one take on their phone (quiet room, phone about 20 cm away). Small stumbles are fine.
2. `pip install faster-whisper` (once; the first run downloads a speech model of about 500 MB).
3. `python3 tools/tts.py reels/<slug> --audio path/to/take.m4a`

Whisper finds when each word was said and matches it to the script. Pauses are still tightened.

## Sound design (automatic)

Every block reports its own sound cues, and transitions add whooshes. You rarely need to touch this.

| Sound | Triggered by |
|---|---|
| `whoosh` | whip transitions |
| `zoom` | zoom transitions, image focus |
| `swish` | halftone and slide transitions, compare, route segments, gauge |
| `pop` / `pop2` | block entrances, accent words |
| `impact` | slam, counter landing, CTA keyword, stack total |
| `hit` | camera kicks |
| `thud` | stack cards landing, scale tipping |
| `tick` | list items, tracker steps, orbit satellites |
| `ding` | crowd highlight, CTA |
| `error` | `ok: false` checklist items |
| `bubble` | chat messages |
| `roll` | counters and crowd ripples (trimmed to the animation length) |
| `type` | terminal commands, CTA keyword typing |
| `glitch`, `riser` | glitch transitions; available for custom blocks |

- **Anti-clutter:** the mixer keeps higher-priority sounds, drops anything within 0.12 s of a kept cue, and caps density at 4 per second. `qa/mix.json` lists what was kept and dropped.
- **Variation:** each placement gets a random ±4% pitch shift, so repeats don't sound like a machine gun.
- **Overrides:** on any block, `"sfx": false` silences it and `"sfx": "impact"` forces a sound. To replace a sound, drop your own WAV with the same name into `assets/sfx/`.
- **Levels:** use `--sfx-level -3` (quieter) or `+2` (louder) in `tools/mix.py`. Default levels sit SFX well under the voice and duck them another 3 dB while the voice is speaking.

## Music

There's no bundled music, because trending audio and licensed tracks are the user's call.
- If the user gives a track: `node engine/make.mjs reels/<slug> --final --music path/track.mp3`. You can also set `"music"` in reel.json.
- The track is looped or trimmed to length, set at -19 dB, ducked a further 9 dB whenever the voice speaks (sidechain), faded in over 0.3 s and out over 1.5 s.
- For Instagram trending audio: export without music and add the sound in the Instagram app. That's often better for reach.

## Mastering

The final mix is two-pass `loudnorm` to **-14 LUFS integrated, -1 dBTP true peak**, encoded as AAC 192 kbps at 48 kHz. That matches what Instagram, TikTok and YouTube Shorts normalise to, so the reel won't be turned down or sound quiet next to others. `qa/mix.json` records the measured final loudness.
