// Custom block example: a tank whose water rises to a level — for "it's leaking", "debt is rising", "you're X% full".
// Usage in reel.json: { "type": "waterline", "level": 0.8, "label": "tech debt", "at": 0, "riseAt": "word:rising" }
import { W, clamp, lerp, spring, rgba } from '../../../engine/core.mjs';
import { font, rr, card } from '../../../engine/draw.mjs';

export default {
  doc: 'A glass tank whose water rises (with sloshing waves) to a level. Leaks, rising costs, capacity.',
  params: '{ level:0..1, label?, at=0, riseAt?, y=760 }',
  draw(ctx, p, env) {
    const { S, t } = env; const at = p.at || 0, riseAt = p.riseAt ?? at + 0.4, cy = p.y ?? 760;
    const a = spring(t - at, 'pop'); if (a <= 0) return;
    const w = 520, h = 760, x = 520 - w / 2, y = cy - h / 2;
    ctx.save(); ctx.globalAlpha = clamp(a * 2); ctx.translate(520, cy); ctx.scale(lerp(0.85, 1, a), lerp(0.85, 1, a)); ctx.translate(-520, -cy);
    card(ctx, S, x, y, w, h, { fill: rgba(S.ink, 0.04), r: 40 });
    // water: rises with an overshooting spring, surface is two travelling sine waves
    const lvl = clamp(p.level ?? 0.7) * spring(t - riseAt, 'bouncy');
    const surface = y + h - (h - 30) * lvl;
    ctx.save(); rr(ctx, x + 8, y + 8, w - 16, h - 16, 34); ctx.clip();
    ctx.beginPath(); ctx.moveTo(x, y + h);
    const slosh = 18 * Math.exp(-1.5 * Math.max(0, t - riseAt)) + 5;
    for (let k = 0; k <= 40; k++) { const px = x + (k / 40) * w; ctx.lineTo(px, surface + Math.sin(k * 0.5 + t * 5) * slosh * 0.6 + Math.sin(k * 0.23 - t * 3) * slosh * 0.4); }
    ctx.lineTo(x + w, y + h); ctx.closePath();
    ctx.fillStyle = rgba(S.accent2, 0.85); ctx.fill();
    ctx.restore();
    ctx.textAlign = 'center'; ctx.font = font(S, 'display', 140); ctx.fillStyle = S.ink;
    ctx.fillText(Math.round(lvl * 100) + '%', 520, cy + 40);
    if (p.label) { ctx.font = font(S, 'sans', 50, 800); ctx.fillStyle = S.sub; ctx.fillText(p.label, 520, y + h + 80); }
    ctx.restore();
  },
  cues: p => [{ t: p.at || 0, sfx: 'pop' }, { t: typeof p.riseAt === 'number' ? p.riseAt : (p.at || 0) + 0.4, sfx: 'riser' }],
};
