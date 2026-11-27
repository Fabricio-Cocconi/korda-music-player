import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { rcedit } from 'rcedit';

const rootDir = process.cwd();
execFileSync(process.execPath, [path.join(rootDir, 'scripts', 'generate-icon.mjs')], { stdio: 'inherit' });

const iconIco = path.join(rootDir, 'build', 'icon.ico');
const distDir = path.join(rootDir, 'dist');
const distElectronDir = path.join(rootDir, 'dist-electron');
const electronDistDir = path.join(rootDir, 'node_modules', 'electron', 'dist');

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error('Missing dist/index.html. Run npm run build first.');
}
if (!fs.existsSync(path.join(distElectronDir, 'main.mjs'))) {
  throw new Error('Missing dist-electron/main.mjs. Run npm run build first.');
}
if (!fs.existsSync(path.join(electronDistDir, 'electron.exe'))) {
  throw new Error('Missing node_modules/electron/dist/electron.exe.');
}

const releaseDir = path.join(rootDir, 'release', 'Korda-win32-x64');
if (fs.existsSync(releaseDir)) {
  try {
    fs.rmSync(releaseDir, { recursive: true, force: true });
  } catch (err) {
    throw new Error(
      `No se pudo limpiar "${releaseDir}". Si Korda.exe está abierto, ciérralo primero e intenta de nuevo. (${err instanceof Error ? err.message : String(err)})`,
    );
  }
}

fs.mkdirSync(path.dirname(releaseDir), { recursive: true });
fs.cpSync(electronDistDir, releaseDir, { recursive: true });

const oldExe = path.join(releaseDir, 'electron.exe');
const exePath = path.join(releaseDir, 'Korda.exe');
fs.renameSync(oldExe, exePath);

const defaultAsar = path.join(releaseDir, 'resources', 'default_app.asar');
if (fs.existsSync(defaultAsar)) {
  fs.rmSync(defaultAsar, { force: true });
}

const appDir = path.join(releaseDir, 'resources', 'app');
fs.mkdirSync(appDir, { recursive: true });
fs.cpSync(distDir, path.join(appDir, 'dist'), { recursive: true });
fs.cpSync(distElectronDir, path.join(appDir, 'dist-electron'), { recursive: true });

fs.writeFileSync(
  path.join(appDir, 'package.json'),
  JSON.stringify(
    {
      name: 'korda-music-player',
      version: '1.2.1',
      type: 'module',
      main: 'dist-electron/main.mjs',
    },
    null,
    2,
  ),
  'utf8',
);

await rcedit(exePath, {
  icon: iconIco,
  'file-version': '1.2.1',
  'product-version': '1.2.1',
  'version-string': {
    ProductName: 'Korda Music Player',
    FileDescription: 'Korda Music Player',
    CompanyName: 'Korda',
    OriginalFilename: 'Korda.exe',
    InternalName: 'Korda',
  },
});

console.log(`Packaged standalone app at: ${exePath}`);
