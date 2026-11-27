import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

async function renderAppIconIcns(root, outIcnsPath, workDir) {
  const iconsetDir = join(workDir, 'AppIcon.iconset');
  await mkdir(iconsetDir, { recursive: true });
  const svg = await readFile(join(root, 'public', 'icon.svg'), 'utf8');
  const masterPng = join(workDir, 'icon-1024.png');

  // Prefer headless Chrome via Playwright if available to crisp-render public/icon.svg at 1024x1024
  const pwModulePath = '/Users/onkar/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs';
  const chromeExecPath = '/Users/onkar/Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell';

  let rendered = false;
  if (existsSync(pwModulePath) && existsSync(chromeExecPath)) {
    try {
      const { createRequire } = await import('node:module');
      const req = createRequire(import.meta.url);
      const pw = req(pwModulePath);
      const browser = await pw.chromium.launch({ executablePath: chromeExecPath, headless: true });
      const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
      await page.setContent(`<!doctype html><html><body style="margin:0;width:1024px;height:1024px;background:transparent;display:flex;align-items:center;justify-content:center">${svg.replace('<svg ', '<svg width="1024" height="1024" ')}</body></html>`);
      await page.screenshot({ path: masterPng, omitBackground: true });
      await browser.close();
      rendered = true;
    } catch {
      rendered = false;
    }
  }

  if (!rendered) {
    // Fallback to qlmanage thumbnailing if Chrome isn't cached in CI
    await execFileAsync('qlmanage', ['-t', '-s', '1024', '-o', workDir, join(root, 'public', 'icon.svg')]);
    const qlOut = join(workDir, 'icon.svg.png');
    if (existsSync(qlOut)) {
      await cp(qlOut, masterPng);
      rendered = true;
    }
  }

  if (!rendered) return false;

  const sizes = [
    ['icon_16x16.png', 16],
    ['icon_16x16@2x.png', 32],
    ['icon_32x32.png', 32],
    ['icon_32x32@2x.png', 64],
    ['icon_128x128.png', 128],
    ['icon_128x128@2x.png', 256],
    ['icon_256x256.png', 256],
    ['icon_256x256@2x.png', 512],
    ['icon_512x512.png', 512],
    ['icon_512x512@2x.png', 1024]
  ];
  for (const [name, px] of sizes) {
    await execFileAsync('sips', ['-z', String(px), String(px), masterPng, '--out', join(iconsetDir, name)]);
  }
  await execFileAsync('iconutil', ['-c', 'icns', iconsetDir, '-o', outIcnsPath]);
  return true;
}

export async function buildMacDmg(root, outDmgPath) {
  if (process.platform !== 'darwin') {
    throw new Error('DMG creation requires macOS (hdiutil & swiftc)');
  }

  const workDir = join(root, '.tmp-dmg');
  const dmgStage = join(workDir, 'stage');
  const appBundle = join(dmgStage, 'OpenImageEditor.app');
  const contentsDir = join(appBundle, 'Contents');
  const macosDir = join(contentsDir, 'MacOS');
  const resourcesDir = join(contentsDir, 'Resources');
  const studioDir = join(resourcesDir, 'studio');

  await rm(workDir, { recursive: true, force: true });
  await mkdir(macosDir, { recursive: true });
  await mkdir(studioDir, { recursive: true });

  // 1. Copy prebuilt runtime & frontend into Contents/Resources/studio
  for (const item of ['bin', 'server', 'dist', 'package.json', 'SKILL.md', 'README.md']) {
    await cp(join(root, item), join(studioDir, item), { recursive: true });
  }

  // 2. Render macOS .icns icon
  const icnsPath = join(resourcesDir, 'AppIcon.icns');
  const hasIcon = await renderAppIconIcns(root, icnsPath, workDir);

  // 3. Write Info.plist
  const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>OpenImageEditor</string>
  <key>CFBundleExecutable</key>
  <string>OpenImageEditor</string>
  <key>CFBundleIdentifier</key>
  <string>dev.openimageeditor.app</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>OpenImageEditor</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  ${hasIcon ? '<key>CFBundleIconFile</key>\n  <string>AppIcon</string>' : ''}
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
</dict>
</plist>
`;
  await writeFile(join(contentsDir, 'Info.plist'), infoPlist, 'utf8');

  // 4. Compile native arm64 macOS Swift app wrapper
  const swiftSrc = join(root, 'scripts', 'mac', 'OpenImageEditorApp.swift');
  const binOut = join(macosDir, 'OpenImageEditor');
  await execFileAsync('swiftc', [
    '-O',
    '-target',
    'arm64-apple-macosx13.0',
    '-framework',
    'Cocoa',
    '-framework',
    'WebKit',
    swiftSrc,
    '-o',
    binOut
  ]);

  // 5. Ad-hoc sign so Apple Silicon Mach-O validation succeeds cleanly
  await execFileAsync('codesign', ['--force', '--deep', '--sign', '-', appBundle]);

  // 6. Add Applications drop target symlink & create compressed .dmg
  await symlink('/Applications', join(dmgStage, 'Applications'));
  await rm(outDmgPath, { force: true });
  await execFileAsync('hdiutil', [
    'create',
    '-volname',
    'OpenImageEditor',
    '-srcfolder',
    dmgStage,
    '-ov',
    '-format',
    'UDZO',
    outDmgPath
  ]);

  await rm(workDir, { recursive: true, force: true });
}

// Allow direct invocation for standalone testing
if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const root = resolve(process.cwd());
  await buildMacDmg(root, join(root, 'website', 'downloads', 'OpenImageEditor-mac-arm64.dmg'));
}
