import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { buildMacDmg } from './build-mac-dmg.mjs';

const execFileAsync = promisify(execFile);
const root = resolve(process.cwd());
const downloadsDir = join(root, 'website', 'downloads');
const tmpDir = join(root, '.tmp-pkg');

await rm(tmpDir, { recursive: true, force: true });
await rm(join(downloadsDir, 'OpenImageEditor-mac-arm64.zip'), { force: true });
await mkdir(downloadsDir, { recursive: true });
await mkdir(join(tmpDir, 'win'), { recursive: true });
await mkdir(join(tmpDir, 'web'), { recursive: true });

const sharedItems = ['bin', 'server', 'dist', 'package.json', 'package-lock.json', 'SKILL.md', 'README.md'];
for (const item of sharedItems) {
  await cp(join(root, item), join(tmpDir, 'win', item), { recursive: true });
}
await cp(join(root, 'start-windows.bat'), join(tmpDir, 'win', 'start-windows.bat'));
await cp(join(root, 'dist'), join(tmpDir, 'web'), { recursive: true });

const outputs = [];

// 1. Native macOS .dmg (Apple Silicon) when built on macOS
const macDmgPath = join(downloadsDir, 'OpenImageEditor-mac-arm64.dmg');
await buildMacDmg(root, macDmgPath);
outputs.push({ key: 'mac', path: macDmgPath, name: 'OpenImageEditor-mac-arm64.dmg' });

// 2. Portable Windows x64 zip
const winZipPath = join(downloadsDir, 'OpenImageEditor-win-x64.zip');
await rm(winZipPath, { force: true });
await execFileAsync('zip', ['-rq', winZipPath, '.'], { cwd: join(tmpDir, 'win') });
outputs.push({ key: 'win', path: winZipPath, name: 'OpenImageEditor-win-x64.zip' });

// 3. Offline web/mobile bundle zip
const webZipPath = join(downloadsDir, 'OpenImageEditor-offline-webapp.zip');
await rm(webZipPath, { force: true });
await execFileAsync('zip', ['-rq', webZipPath, '.'], { cwd: join(tmpDir, 'web') });
outputs.push({ key: 'web', path: webZipPath, name: 'OpenImageEditor-offline-webapp.zip' });

const shaMap = {};
const sums = [];
for (const item of outputs) {
  const bytes = await readFile(item.path);
  const sha = createHash('sha256').update(bytes).digest('hex');
  sums.push(`${sha}  ${item.name}`);
  shaMap[item.key] = sha;
}

await writeFile(join(downloadsDir, 'SHA256SUMS.txt'), sums.join('\n') + '\n', 'utf8');
await writeFile(
  join(root, 'website', 'config.js'),
  `window.OIE_CONFIG = {\n  // Update this one value if you move or fork the GitHub repo\n  githubRepo: 'Opbagya/OpenImageEditor',\n  appName: 'OpenImageEditor',\n  version: '1.0.0',\n  sha256: ${JSON.stringify(shaMap, null, 4).replace(/\n/g, '\n  ')}\n};\n`,
  'utf8'
);
await rm(tmpDir, { recursive: true, force: true });
console.log('Packaged OS installers & bundles with SHA-256 checksums:\n' + sums.join('\n'));
