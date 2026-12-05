'use strict';

const inputState = (() => {
  const neutralInput = { keys: [], keyPulse: false, buttons: [false, false, false], mouse: [0, 0], scroll: 0, activity: false };

  function parseInput(line) {
    if (typeof line !== 'string' || line.length > 1024) return null;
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

  return { neutralInput, parseInput };
})();

if (typeof module !== 'undefined') module.exports = inputState;
