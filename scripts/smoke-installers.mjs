import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const DIST = join(process.cwd(), 'dist');

/** @param {string} message @returns {never} */
function fail(message) {
  console.error(`installer smoke: ${message}`);
  process.exit(1);
}

/** @param {RegExp} pattern @returns {string | null} */
function find(pattern) {
  if (!existsSync(DIST)) fail('dist/ does not exist');
  const name = readdirSync(DIST).find((entry) => pattern.test(entry));
  return name ? join(DIST, name) : null;
}

/** @param {RegExp} pattern @param {string} label @returns {string} */
function requireInstaller(pattern, label) {
  const file = find(pattern);
  if (!file) fail(`missing ${label}`);
  return file;
}

/** @param {string} file @param {number} minimumMb @param {string} label */
function checkSize(file, minimumMb, label) {
  const mb = statSync(file).size / (1024 * 1024);
  if (mb < minimumMb) fail(`${label} is suspiciously small (${mb.toFixed(1)} MB)`);
}

/**
 * @param {string} command
 * @param {string[]} args
 * @param {import('node:child_process').SpawnSyncOptions} [options]
 */
function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    timeout: 180_000,
    ...options
  });
  if (result.error) fail(`${command} failed: ${result.error.message}`);
  return result;
}

/** @param {number} ms @returns {Promise<void>} */
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function smokeWindows() {
  const installer = requireInstaller(/^onda-.*-setup\.exe$/i, 'NSIS installer');
  checkSize(installer, 20, 'NSIS installer');

  const installDir = join(tmpdir(), `onda-installer-smoke-${process.pid}`);
  rmSync(installDir, { recursive: true, force: true });
  const installed = run(installer, ['/S', `/D=${installDir}`]);
  if (installed.status !== 0) fail(`NSIS installer exited with ${installed.status}`);

  const exe = join(installDir, 'onda.exe');
  if (!existsSync(exe)) fail('installed onda.exe was not found');
  checkSize(exe, 20, 'installed onda.exe');

  const uninstaller = readdirSync(installDir).find((name) => /^Uninstall.*\.exe$/i.test(name));
  if (uninstaller) {
    const removed = run(join(installDir, uninstaller), ['/S']);
    if (removed.status !== 0) fail(`uninstaller exited with ${removed.status}`);
    for (let i = 0; i < 60 && existsSync(exe); i++) await delay(500);
    if (existsSync(exe)) fail('uninstaller left onda.exe behind');
  } else {
    console.warn('installer smoke: uninstaller not found, skipping uninstall check');
  }
  rmSync(installDir, { recursive: true, force: true });
}

async function smokeMac() {
  const dmg = requireInstaller(/\.dmg$/i, 'DMG');
  checkSize(dmg, 20, 'DMG');
  const mount = join(tmpdir(), `onda-dmg-smoke-${process.pid}`);
  mkdirSync(mount, { recursive: true });
  const attach = run(
    'hdiutil',
    ['attach', '-nobrowse', '-readonly', '-noverify', '-mountpoint', mount, dmg],
    { input: 'Y\n' }
  );
  if (attach.status !== 0) fail(`hdiutil attach exited with ${attach.status}`);
  try {
    const app = join(mount, 'Onda.app');
    const exe = join(app, 'Contents', 'MacOS', 'Onda');
    if (!existsSync(exe)) fail('Onda.app executable is missing from the DMG');
    const verify = run('codesign', ['--verify', '--deep', '--strict', app]);
    if (verify.status !== 0) fail('Onda.app in the DMG has an invalid signature');
    const archs = run('lipo', ['-archs', exe]);
    if (archs.status !== 0 || !archs.stdout.includes('x86_64') || !archs.stdout.includes('arm64')) {
      fail(`Onda.app in the DMG is not universal: ${String(archs.stdout).trim()}`);
    }
  } finally {
    run('hdiutil', ['detach', '-force', mount]);
    rmSync(mount, { recursive: true, force: true });
  }

  const pkg = find(/\.pkg$/i);
  if (pkg) {
    checkSize(pkg, 20, 'PKG');
    const payload = run('pkgutil', ['--payload-files', pkg]);
    if (payload.status !== 0 || !payload.stdout.includes('Onda.app/Contents/MacOS/Onda')) {
      fail('PKG payload does not contain Onda.app');
    }
  }
}

async function smokeLinux() {
  const appImage = requireInstaller(/\.AppImage$/i, 'AppImage');
  checkSize(appImage, 20, 'AppImage');
  chmodSync(appImage, 0o755);
  const extractDir = join(tmpdir(), `onda-appimage-smoke-${process.pid}`);
  rmSync(extractDir, { recursive: true, force: true });
  mkdirSync(extractDir, { recursive: true });
  const extracted = run(appImage, ['--appimage-extract'], { cwd: extractDir });
  if (extracted.status !== 0) fail(`AppImage extraction exited with ${extracted.status}`);
  const root = join(extractDir, 'squashfs-root');
  if (!existsSync(join(root, 'onda')) && !existsSync(join(root, 'AppRun'))) {
    fail('AppImage does not contain an Onda launcher');
  }
  rmSync(extractDir, { recursive: true, force: true });

  const deb = requireInstaller(/\.deb$/i, 'DEB');
  checkSize(deb, 20, 'DEB');
  const debList = run('dpkg-deb', ['-c', deb]);
  if (debList.status !== 0 || !debList.stdout.includes('/onda')) {
    fail('DEB payload does not contain an Onda executable');
  }

  const rpm = find(/\.rpm$/i);
  if (rpm) {
    checkSize(rpm, 20, 'RPM');
    const rpmList = spawnSync('rpm', ['-qlp', rpm], { encoding: 'utf8', timeout: 180_000 });
    if (!rpmList.error && rpmList.status === 0 && !rpmList.stdout.includes('/onda')) {
      fail('RPM payload does not contain an Onda executable');
    }
  }
}

if (process.platform === 'win32') await smokeWindows();
else if (process.platform === 'darwin') await smokeMac();
else await smokeLinux();

console.log('installer smoke: ok');
