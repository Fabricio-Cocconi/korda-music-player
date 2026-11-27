import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const wwwDir = path.join(androidDir, 'app', 'src', 'main', 'assets', 'www');

// 1. Generate icons (including Android mipmaps) and build Vite renderer
execFileSync(process.execPath, [path.join(rootDir, 'scripts', 'generate-icon.mjs')], { stdio: 'inherit' });
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
execFileSync(npmCmd, ['run', 'build:renderer'], { stdio: 'inherit', shell: process.platform === 'win32' });

// 2. Sync dist/ -> android/app/src/main/assets/www/
const distDir = path.join(rootDir, 'dist');
if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error('Missing dist/index.html after Vite build.');
}
if (fs.existsSync(wwwDir)) fs.rmSync(wwwDir, { recursive: true, force: true });
fs.mkdirSync(wwwDir, { recursive: true });
fs.cpSync(distDir, wwwDir, { recursive: true });

// 3. Resolve JDK 17+ / Java 21 (Android Studio JBR takes priority over legacy Java 8 on Windows)
let javaHome = process.env.JAVA_HOME || '';
const winJbr = 'C:\\Program Files\\Android\\Android Studio\\jbr';
if (process.platform === 'win32' && fs.existsSync(path.join(winJbr, 'bin', 'java.exe'))) {
  javaHome = winJbr;
}

const androidHome =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  (process.platform === 'win32' ? path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk') : '');

if (!androidHome || !fs.existsSync(androidHome)) {
  throw new Error('Android SDK not found. Set ANDROID_HOME or ANDROID_SDK_ROOT.');
}

// 4. Ensure dedicated local signing keystore (~/.android/korda-release.jks) when keytool is available
const keystorePath = path.join(os.homedir(), '.android', 'korda-release.jks');
const keytoolExe = javaHome
  ? path.join(javaHome, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool')
  : 'keytool';

if (!fs.existsSync(keystorePath) && fs.existsSync(keytoolExe)) {
  fs.mkdirSync(path.dirname(keystorePath), { recursive: true });
  execFileSync(
    keytoolExe,
    [
      '-genkeypair',
      '-v',
      '-keystore',
      keystorePath,
      '-storepass',
      'korda2026',
      '-alias',
      'korda',
      '-keypass',
      'korda2026',
      '-keyalg',
      'RSA',
      '-keysize',
      '2048',
      '-validity',
      '10000',
      '-dname',
      'CN=Fabricio Cocconi, O=Korda, C=AR',
    ],
    { stdio: 'inherit' },
  );
}

// 5. Run Gradle assembleRelease
const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const gradleArgs = ['assembleRelease', '--no-daemon'];
if (fs.existsSync(keystorePath)) {
  gradleArgs.push(`-PkordaKeystore=${keystorePath}`);
}

const env = {
  ...process.env,
  ...(javaHome ? { JAVA_HOME: javaHome, PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH || ''}` } : {}),
  ANDROID_HOME: androidHome,
  ANDROID_SDK_ROOT: androidHome,
};

execFileSync(gradlew, gradleArgs, {
  cwd: androidDir,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

// 6. Export release APK to release/Korda-Android.apk (+ Desktop copy if present on Windows)
const apkOutDir = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'release');
const apkFile = fs.readdirSync(apkOutDir).find((f) => f.endsWith('.apk') && !f.includes('unsigned'));
if (!apkFile) {
  throw new Error(`No signed release APK found in ${apkOutDir}`);
}

const releaseDir = path.join(rootDir, 'release');
fs.mkdirSync(releaseDir, { recursive: true });
const finalApk = path.join(releaseDir, 'Korda-Android.apk');
fs.copyFileSync(path.join(apkOutDir, apkFile), finalApk);
console.log(`Built signed Android APK: ${finalApk}`);

if (process.platform === 'win32') {
  const desktopCopyDir = path.join(os.homedir(), 'OneDrive', 'Desktop');
  const fallbackDesktop = path.join(os.homedir(), 'Desktop');
  const destDesktop = fs.existsSync(desktopCopyDir) ? desktopCopyDir : fallbackDesktop;
  if (fs.existsSync(destDesktop)) {
    const desktopApk = path.join(destDesktop, 'Korda-Android.apk');
    fs.copyFileSync(finalApk, desktopApk);
    console.log(`Copied Desktop APK: ${desktopApk}`);
  }
}
