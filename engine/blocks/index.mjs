// Block registry. Custom blocks: drop a .mjs file exporting { draw, cues?, doc?, params? } as default
// into <reel>/blocks/ or engine/blocks/custom/ and reference it by file name.
import fs from 'fs';
import path from 'path';
import { pathToFileURL, fileURLToPath } from 'url';
import * as text from './text.mjs';
import * as data from './data.mjs';
import * as ui from './ui.mjs';
import * as diagram from './diagram.mjs';

export const BLOCKS = { ...text, ...data, ...ui, ...diagram };

export async function loadCustomBlocks(...dirs) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const d of [path.join(here, 'custom'), ...dirs]) {
    if (!d || !fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).filter(f => f.endsWith('.mjs'))) {
      const mod = await import(pathToFileURL(path.join(d, f)).href);
      BLOCKS[path.basename(f, '.mjs')] = mod.default || mod;
    }
  }
  return BLOCKS;
}
