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

// Copy all runtime items inside OpenImageEditor.app/Contents/Resources so it is 100% self-contained when moved to /Applications
for (const item of sharedItems) {
  await cp(join(root, item), join(macAppDir, 'Resources', item), { recursive: true });
}
await cp(join(root, 'start-mac-linux.command'), join(macAppDir, 'Resources', 'start-mac-linux.command'));
await cp(join(root, 'resources', 'AppIcon.icns'), join(macAppDir, 'Resources', 'AppIcon.icns'));
await cp(join(root, 'resources', 'AppIcon.ico'), join(tmpDir, 'win', 'AppIcon.ico'));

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
    <key>CFBundleDisplayName</key>
    <string>OpenImageEditor</string>
    <key>CFBundleIconFile</key>
    <string>AppIcon</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>1.0.0</string>
    <key>CFBundleVersion</key>
    <string>1.0.0</string>
    <key>LSMinimumSystemVersion</key>
    <string>11.0</string>
    <key>NSHighResolutionCapable</key>
    <true/>
</dict>
</plist>
`;
await writeFile(join(macAppDir, 'Info.plist'), plist, 'utf8');

const appScript = `#!/usr/bin/env bash
DIR="$( cd "$( dirname "\${BASH_SOURCE[0]}" )" && pwd )"
RESOURCES_DIR="$(dirname "$DIR")/Resources"
cd "$RESOURCES_DIR"

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1)/bin:$HOME/.volta/bin:$HOME/.fnm/aliases/default/bin:$PATH"

# If Studio server is already running on 4319, open immediately and exit cleanly
if curl -sf http://127.0.0.1:4319/api/health >/dev/null 2>&1; then
  open "http://127.0.0.1:4319"
  exit 0
fi

NODE_BIN="$(command -v node || true)"
if [ -n "$NODE_BIN" ]; then
  PLIST_DIR="$HOME/Library/LaunchAgents"
  PLIST="$PLIST_DIR/org.openimageeditor.server.plist"
  mkdir -p "$PLIST_DIR"
  cat > "$PLIST" <<PLISTEOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>org.openimageeditor.server</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE_BIN</string>
    <string>$RESOURCES_DIR/bin/openimageeditor.mjs</string>
    <string>open</string>
    <string>$HOME</string>
    <string>--no-browser</string>
  </array>
  <key>WorkingDirectory</key>
  <string>$RESOURCES_DIR</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>$PATH</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>/tmp/openimageeditor.log</string>
  <key>StandardErrorPath</key>
  <string>/tmp/openimageeditor.log</string>
</dict>
</plist>
PLISTEOF

  launchctl unload "$PLIST" >/dev/null 2>&1 || true
  launchctl load "$PLIST" >/dev/null 2>&1 || true

  for _ in $(seq 1 30); do
    if curl -sf http://127.0.0.1:4319/api/health >/dev/null 2>&1; then
      break
    fi
    sleep 0.1
  done
  open "http://127.0.0.1:4319"
elif [ -f "dist/index.html" ]; then
  open "dist/index.html"
else
  open "https://openimageeditor.onkars.workers.dev/studio/"
fi
exit 0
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

// Build Mac DMG containing OpenImageEditor.app and Applications symlink
const dmgSourceDir = join(tmpDir, 'dmg-source');
await mkdir(dmgSourceDir, { recursive: true });
await cp(join(tmpDir, 'mac', 'OpenImageEditor.app'), join(dmgSourceDir, 'OpenImageEditor.app'), { recursive: true });
try {
  await execFileAsync('ln', ['-s', '/Applications', join(dmgSourceDir, 'Applications')]);
} catch {}

const dmgOut = join(downloadsDir, 'OpenImageEditor-mac-arm64.dmg');
await rm(dmgOut, { force: true });
try {
  await execFileAsync('hdiutil', [
    'create',
    '-volname', 'OpenImageEditor',
    '-srcfolder', dmgSourceDir,
    '-ov',
    '-format', 'UDZO',
    dmgOut
  ]);
  const dmgBytes = await readFile(dmgOut);
  const dmgSha = createHash('sha256').update(dmgBytes).digest('hex');
  sums.push(`${dmgSha}  OpenImageEditor-mac-arm64.dmg`);
  shaMap['mac_dmg'] = dmgSha;
  console.log(`Generated Mac DMG (${Math.round(dmgBytes.byteLength / 1024)} KB)`);
} catch (err) {
  console.warn('Could not generate DMG with hdiutil:', err.message);
}

await writeFile(join(downloadsDir, 'SHA256SUMS.txt'), sums.join('\n') + '\n', 'utf8');
await writeFile(
  join(root, 'website', 'config.js'),
  `window.OIE_CONFIG = {\n  // Update this one value if you move or fork the GitHub repo\n  githubRepo: 'Opbagya/OpenImageEditor',\n  linkedinUrl: 'https://www.linkedin.com/in/onkar-bagimani',\n  driveVideoPreviewUrl: 'https://drive.google.com/file/d/1ti9osFCuXefCXGUpxscp34KAHbnd20B1/preview',\n  googleClientId: '',\n  appName: 'OpenImageEditor',\n  version: '1.0.0',\n  sha256: ${JSON.stringify(shaMap, null, 4).replace(/\n/g, '\n  ')}\n};\n`,
  'utf8'
);
await rm(tmpDir, { recursive: true, force: true });
console.log('Packaged OS bundles with SHA-256 checksums:\n' + sums.join('\n'));
