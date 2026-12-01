// Prints the block catalog (name, what it's for, params) — includes custom blocks.
//   node tools/blocks.mjs [reels/<slug>]
import path from 'path';
import { BLOCKS, loadCustomBlocks } from '../engine/blocks/index.mjs';
await loadCustomBlocks(process.argv[2] ? path.resolve(process.argv[2], 'blocks') : null);
for (const [name, b] of Object.entries(BLOCKS)) console.log(`${name}\n  ${b.doc || ''}\n  ${b.params || ''}\n`);
