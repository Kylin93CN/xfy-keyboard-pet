const assert = require('node:assert/strict');
const { test } = require('node:test');
const { neutralInput, parseInput } = require('../renderer/input-state.js');

test('forwards just the live input state used by the desk', () => {
  const state = {
    ...neutralInput,
    keys: [31, 62],
    buttons: [true, false, true],
    mouse: [-0.4, 1],
    scroll: -0.2,
    activity: true,
  };
  assert.deepEqual(parseInput(JSON.stringify({ ...state, extra: 'ignored' })), state);
});

test('rejects invalid positions and malformed input', () => {
  assert.equal(parseInput(JSON.stringify({ ...neutralInput, keys: [68] })), null);
  assert.equal(parseInput(JSON.stringify({ ...neutralInput, buttons: [1, 0, 0] })), null);
  assert.equal(parseInput(JSON.stringify({ ...neutralInput, mouse: [2, 0] })), null);
  assert.equal(parseInput('{'), null);
});
