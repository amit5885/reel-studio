#!/usr/bin/env python3
"""motion.py — watches the QA render and scores it before you do.

  python3 tools/motion.py reels/<slug>

Reads qa/qa.mp4 (270x480 @10fps, no captions, made by `render.mjs --qa`) and timeline.json.
  • motion score every 0.1 s (mean frame difference)
  • flat moments: >= 0.8 s with almost no movement -> tells you which words are spoken there
  • frame-0 check: the very first frame must already show something (the hook)
  • pacing: scene lengths, words/sec, total length
  • craft score 0-100 (pass >= 80) -> qa/report.json
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np

FLAT = 0.25          # motion below this (0-100 scale) is "still" — idle camera drift measures ~0.08
FLAT_MIN = 1.0       # seconds of stillness that count as a flat moment
FPS = 10

def main():
    reel = Path(sys.argv[1]).resolve()
    tl = json.loads((reel / 'timeline.json').read_text())
    src = reel / 'qa' / 'qa.mp4'
    if not src.exists(): sys.exit('run `node engine/render.mjs ' + str(reel) + ' --qa` first')
    w, h = 90, 160
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(src), '-vf', f'fps={FPS},scale={w}:{h},format=gray', '-f', 'rawvideo', '-'],
                         capture_output=True).stdout
    fr = np.frombuffer(raw, np.uint8).reshape(-1, h, w).astype(np.float32)
    motion = np.concatenate([[0], np.abs(np.diff(fr, axis=0)).mean(axis=(1, 2)) / 255 * 100])
    times = np.arange(len(motion)) / FPS
    issues, score = [], 100

    # frame 0 must already show the hook
    f0 = fr[0]; bg = np.median(f0)
    ink = float((np.abs(f0 - bg) > 18).mean())
    if ink < 0.012:
        issues.append({'kind': 'empty_first_frame', 'fix': 'Frame 0 is almost blank. Start the hook block at a negative time (e.g. "at": -0.25) so the first frame already shows it — people decide in the first frame.'})
        score -= 15
    first_move = next((float(t) for t, m in zip(times[1:], motion[1:]) if m > FLAT), None)
    if first_move is None or first_move > 0.35:
        issues.append({'kind': 'slow_start', 'fix': f'First real movement at {first_move}s. Something must move inside the first 0.3 s.'}); score -= 10

    # flat moments: low pixel motion AND no timeline beat (block event, transition, kick) nearby.
    # Pixels alone miss small-but-real beats (a dot lighting up); beats alone miss beats that are invisible.
    beats = sorted({round(c['t'], 2) for c in tl['cues']} | {round(s['start'], 2) for s in tl['scenes']})
    near_beat = np.array([any(abs(t - b) <= 0.15 for b in beats) for t in times])
    still = (motion < FLAT) & ~near_beat
    flats, i = [], 1
    while i < len(still):
        if still[i]:
            j = i
            while j < len(still) and still[j]: j += 1
            if (j - i) / FPS >= FLAT_MIN and times[i] < tl['duration'] - 1.0:
                flats.append((float(times[i]), float(times[j - 1])))
            i = j
        else: i += 1
    for a, b in flats:
        sc = next((s for s in tl['scenes'] if s['start'] <= a < s['end']), tl['scenes'][-1])
        spoken = [x['w'] for x in sc['words'] if a - 0.2 <= sc['start'] + x['t0'] <= b + 0.1]
        issues.append({'kind': 'flat_moment', 'scene': sc['id'], 'from': round(a, 1), 'to': round(b, 1),
                       'spoken': ' '.join(spoken),
                       'fix': f'Nothing moves {a:.1f}–{b:.1f}s in "{sc["id"]}". Add a beat keyed to one of these words: "{" ".join(spoken)}" '
                              '(a second block, an item "at":"word:…", or a camera kick).'})
    score -= min(36, 12 * len(flats))

    # pacing
    durs = [s['dur'] for s in tl['scenes']]
    for s in tl['scenes']:
        n_beats = len({round(c['t'], 1) for c in tl['cues'] if s['start'] <= c['t'] < s['end']})
        if s['dur'] > 4.5 and n_beats < 3:
            issues.append({'kind': 'long_scene', 'scene': s['id'], 'fix': f'"{s["id"]}" holds {s["dur"]:.1f}s with only {n_beats} beats. Split the line or add beats every ~1.2 s.'}); score -= 8
    avg = float(np.mean(durs))
    if avg > 3.3: issues.append({'kind': 'slow_cuts', 'fix': f'Average scene is {avg:.1f}s. Aim for 1.6–3.0 s.'}); score -= 5
    nwords = sum(len(s['words']) for s in tl['scenes'])
    wps = nwords / max(1, tl['duration'])
    if tl.get('voice') and wps < 2.3: issues.append({'kind': 'slow_voice', 'fix': f'{wps:.2f} words/sec is slow. Tighten the script or raise --speed.'}); score -= 5
    if tl['duration'] > 60: issues.append({'kind': 'too_long', 'fix': f"{tl['duration']:.0f}s. Most of these formats peak at 20–45 s."}); score -= 10
    if tl['duration'] < 10: issues.append({'kind': 'too_short', 'fix': 'Under 10 s rarely builds enough payoff.'}); score -= 5
    for wmsg in tl.get('warnings', [])[:3]:
        issues.append({'kind': 'timeline_warning', 'fix': wmsg}); score -= 5

    moving = float((motion[1:] >= FLAT).mean())
    report = {'craft_score': max(0, int(score)), 'pass': score >= 80, 'moving_ratio': round(moving, 3),
              'avg_scene': round(avg, 2), 'words_per_sec': round(wps, 2), 'duration': tl['duration'],
              'first_frame_ink': round(ink, 4), 'issues': issues,
              'motion': [round(float(m), 2) for m in motion]}
    (reel / 'qa' / 'report.json').write_text(json.dumps(report, indent=1))

    # sparkline for the terminal
    bars = ' ▁▂▃▄▅▆▇█'
    sec = [float(np.mean(motion[i:i + 5])) for i in range(0, len(motion), 5)]
    spark = ''.join(bars[min(8, int(m / 0.35))] for m in sec)
    print(f"craft score {report['craft_score']}/100 {'PASS' if report['pass'] else 'NEEDS WORK'}  "
          f"(moving {moving:.0%} of the time, avg scene {avg:.1f}s, {wps:.1f} words/s, {tl['duration']:.1f}s)")
    print('motion |' + spark + '|  (each char = 0.5s)')
    for it in issues: print('  ✗', it['fix'])

if __name__ == '__main__':
    main()
