import { cp, mkdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(process.cwd());
const studioOut = join(root, 'website', 'studio');

await rm(studioOut, { recursive: true, force: true });
await mkdir(studioOut, { recursive: true });
await cp(join(root, 'dist'), studioOut, { recursive: true });
console.log('Copied built Studio app into website/studio/ for GitHub Pages deployment.');
