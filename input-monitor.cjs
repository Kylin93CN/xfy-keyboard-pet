const { spawn } = require('node:child_process');
const { join } = require('node:path');
const { createInterface } = require('node:readline');

const binaries = { darwin: 'macos-input', win32: 'windows-input.exe' };
const neutralInput = { keys: [], keyPulse: false, buttons: [false, false, false], mouse: [0, 0], scroll: 0, activity: false };

function parseInput(line) {
  if (line.length > 1024) return null;
  let input;
  try {
    input = JSON.parse(line);
  } catch {
    return null;
  }
  const { keys, keyPulse, buttons, mouse, scroll, activity } = input ?? {};
  const isDirection = value => Number.isFinite(value) && Math.abs(value) <= 1;
  if (!Array.isArray(keys) || keys.length > 68 || keys.some(key => !Number.isInteger(key) || key < 0 || key >= 68)
      || !Array.isArray(buttons) || buttons.length !== 3 || buttons.some(button => typeof button !== 'boolean')
      || !Array.isArray(mouse) || mouse.length !== 2 || !mouse.every(isDirection) || !isDirection(scroll)
      || typeof keyPulse !== 'boolean' || typeof activity !== 'boolean') return null;
  return { keys, keyPulse, buttons, mouse, scroll, activity };
}

function monitorInput(onInput, onStop) {
  const binary = binaries[process.platform];
  if (!binary) return undefined;
  const helper = spawn(join(__dirname, 'native', 'bin', binary), [], {
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
  });
  const lines = createInterface({ input: helper.stdout });
  lines.on('line', line => {
    const input = parseInput(line);
    if (input) onInput(input);
  });
  helper.once('error', error => console.warn('键鼠同步启动失败', error.code));
  helper.once('close', onStop);
  return () => {
    lines.close();
    helper.kill();
  };
}

module.exports = { monitorInput, neutralInput, parseInput };
