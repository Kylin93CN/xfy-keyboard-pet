const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const native = path.join(__dirname, '..', 'native');
const directory = path.join(native, 'bin');
const mac = process.platform === 'darwin';
if (!mac && process.platform !== 'win32') process.exit(0);

const source = path.join(native, mac ? 'macos/input.swift' : 'windows/raw-input.cpp');
const name = mac ? 'macos-input' : 'windows-input.exe';
const binary = path.join(directory, name);
if (fs.existsSync(binary) && fs.statSync(binary).mtimeMs >= fs.statSync(source).mtimeMs) process.exit(0);

fs.mkdirSync(directory, { recursive: true });
const temporary = fs.mkdtempSync(path.join(directory, 'compile-'));
try {
  const output = path.join(temporary, name);
  const build = mac
    ? ['xcrun', 'swiftc', '-O', source, '-o', output]
    : ['cl', '/nologo', '/std:c++17', '/O2', '/EHsc', source, 'user32.lib', `/Fe:${output}`];
  const result = spawnSync(build[0], build.slice(1), { cwd: temporary, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
  else fs.renameSync(output, binary);
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
