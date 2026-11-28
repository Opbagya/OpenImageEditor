import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const root = resolve(process.cwd());
const downloadsDir = join(root, 'website', 'downloads');
const tmpDir = join(root, '.tmp-pkg');

await rm(tmpDir, { recursive: true, force: true });
await rm(join(downloadsDir, 'OpenImageEditor-mac-arm64.dmg'), { force: true });
await mkdir(downloadsDir, { recursive: true });
await mkdir(join(tmpDir, 'mac'), { recursive: true });
await mkdir(join(tmpDir, 'win'), { recursive: true });
await mkdir(join(tmpDir, 'web'), { recursive: true });

const sharedItems = ['bin', 'server', 'dist', 'package.json', 'package-lock.json', 'SKILL.md', 'README.md'];
for (const item of sharedItems) {
  await cp(join(root, item), join(tmpDir, 'mac', item), { recursive: true });
  await cp(join(root, item), join(tmpDir, 'win', item), { recursive: true });
}
await cp(join(root, 'start-mac-linux.command'), join(tmpDir, 'mac', 'start-mac-linux.command'));
await cp(join(root, 'start-windows.bat'), join(tmpDir, 'win', 'start-windows.bat'));
await cp(join(root, 'dist'), join(tmpDir, 'web'), { recursive: true });

// Create native double-clickable OpenImageEditor.app bundle for macOS
const macAppDir = join(tmpDir, 'mac', 'OpenImageEditor.app', 'Contents');
await mkdir(join(macAppDir, 'MacOS'), { recursive: true });
await mkdir(join(macAppDir, 'Resources'), { recursive: true });
const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleExecutable</key>
    <string>OpenImageEditor</string>
    <key>CFBundleIdentifier</key>
    <string>org.openimageeditor.app</string>
    <key>CFBundleName</key>
    <string>OpenImageEditor</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>1.0.0</string>
</dict>
</plist>
`;
await writeFile(join(macAppDir, 'Info.plist'), plist, 'utf8');

const appScript = `#!/usr/bin/env bash
DIR="$( cd "$( dirname "\${BASH_SOURCE[0]}" )" && pwd )"
ROOT_DIR="$(dirname "$(dirname "$(dirname "$DIR")")")"
cd "$ROOT_DIR" || cd "$DIR"
exec ./start-mac-linux.command
`;
await writeFile(join(macAppDir, 'MacOS', 'OpenImageEditor'), appScript, 'utf8');
await execFileAsync('chmod', ['+x', join(macAppDir, 'MacOS', 'OpenImageEditor')]);
await execFileAsync('chmod', ['+x', join(tmpDir, 'mac', 'start-mac-linux.command')]);

const bundles = [
  { key: 'mac', dir: join(tmpDir, 'mac'), out: join(downloadsDir, 'OpenImageEditor-mac-arm64.zip'), name: 'OpenImageEditor-mac-arm64.zip' },
  { key: 'win', dir: join(tmpDir, 'win'), out: join(downloadsDir, 'OpenImageEditor-win-x64.zip'), name: 'OpenImageEditor-win-x64.zip' },
  { key: 'web', dir: join(tmpDir, 'web'), out: join(downloadsDir, 'OpenImageEditor-offline-webapp.zip'), name: 'OpenImageEditor-offline-webapp.zip' }
];

const shaMap = {};
const sums = [];
for (const b of bundles) {
  await rm(b.out, { force: true });
  await execFileAsync('zip', ['-rq', b.out, '.'], { cwd: b.dir });
  const bytes = await readFile(b.out);
  const sha = createHash('sha256').update(bytes).digest('hex');
  sums.push(`${sha}  ${b.name}`);
  shaMap[b.key] = sha;
}

await writeFile(join(downloadsDir, 'SHA256SUMS.txt'), sums.join('\n') + '\n', 'utf8');
await writeFile(
  join(root, 'website', 'config.js'),
  `window.OIE_CONFIG = {\n  // Update this one value if you move or fork the GitHub repo\n  githubRepo: 'Opbagya/OpenImageEditor',\n  appName: 'OpenImageEditor',\n  version: '1.0.0',\n  sha256: ${JSON.stringify(shaMap, null, 4).replace(/\n/g, '\n  ')}\n};\n`,
  'utf8'
);
await rm(tmpDir, { recursive: true, force: true });
console.log('Packaged OS bundles with SHA-256 checksums:\n' + sums.join('\n'));
