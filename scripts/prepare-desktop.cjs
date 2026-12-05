const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const windows = process.platform === 'win32';
if (!windows && process.platform !== 'darwin') {
  throw new Error('The keyboard pet currently supports Windows and macOS.');
}

for (const role of ['xiaofeiyu', 'doubao']) {
  if (!fs.existsSync(path.join(root, 'assets', role, 'idle.webm'))) {
    throw new Error(`Missing assets/${role}/idle.webm. Check out the character assets first.`);
  }
}

execFileSync(process.execPath, [path.join(__dirname, 'build-input.cjs')], { stdio: 'inherit' });
if (!windows) {
  const target = execFileSync('rustc', ['--print', 'host-tuple'], { encoding: 'utf8' }).trim();
  const binaries = path.join(root, 'src-tauri', 'binaries');
  fs.mkdirSync(binaries, { recursive: true });
  fs.copyFileSync(path.join(root, 'native', 'bin', 'macos-input'), path.join(binaries, `keyboard-input-${target}`));
}

const dist = path.join(root, 'dist');
if (fs.existsSync(dist)) {
  if (fs.realpathSync(dist) !== path.join(fs.realpathSync(root), 'dist')) {
    throw new Error('The dist directory must be inside the project.');
  }
  fs.rmSync(dist, { recursive: true });
}
fs.cpSync(path.join(root, 'renderer'), path.join(dist, 'renderer'), { recursive: true });
