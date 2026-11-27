import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

fs.mkdirSync('dist-electron', { recursive: true });

await esbuild.build({
  entryPoints: ['electron/main.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: 'dist-electron/main.mjs',
  external: ['electron'],
  banner: {
    js: `import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);`,
  },
  sourcemap: false,
});

await esbuild.build({
  entryPoints: ['electron/preload.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: 'dist-electron/preload.cjs',
  external: ['electron'],
  sourcemap: false,
});

const ejsSrc = path.resolve('electron/vendor/ejs');
const ejsDst = path.resolve('dist-electron/ejs');
if (fs.existsSync(ejsSrc)) {
  fs.mkdirSync(ejsDst, { recursive: true });
  for (const file of fs.readdirSync(ejsSrc)) {
    fs.copyFileSync(path.join(ejsSrc, file), path.join(ejsDst, file));
  }
}

const iconSrc = path.resolve('build/icon.png');
if (fs.existsSync(iconSrc)) {
  fs.copyFileSync(iconSrc, path.resolve('dist-electron/icon.png'));
}

console.log('Electron build complete.');
