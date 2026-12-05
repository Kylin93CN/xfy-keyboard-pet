const assert = require('node:assert/strict');
const { test } = require('node:test');
const { faceRubbing, formatShift, isHeadPoint, limitReach } = require('../renderer/interaction.js');

test('a new shift starts at zero and the clock counts across an hour', () => {
  assert.equal(formatShift(10000, 10000), '00:00');
  assert.equal(formatShift(10000, 74000), '01:04');
  assert.equal(formatShift(10000, 3676000), '01:01:06');
});

test('nearby controls can be touched and distant ones limit the reach', () => {
  const wrist = { x: 30, y: 20 };
  const nearby = { x: 42, y: 29 };
  assert.deepEqual(limitReach(wrist, nearby, 30), nearby);
  assert.deepEqual(limitReach(wrist, { x: 110, y: 80 }, 30), { x: 54, y: 38 });
  assert.deepEqual(limitReach(wrist, wrist, 30), wrist);
});

test('rubbing the face needs repeated reversals and cools down after a cue', () => {
  const gesture = faceRubbing();
  const box = { left: 0, top: 0, width: 280, height: 280 };
  const strokes = [110, 155, 111, 154, 110];
  const stroke = (x, n, start = 0) => gesture.move(x, 118, start + n * 90, box);
  assert.deepEqual(strokes.map((x, i) => stroke(x, i)), [false, false, false, false, true]);
  assert.ok(strokes.every((x, i) => !stroke(x, i, 700)));
  for (let i = 0; i < 10; i++) assert.equal(stroke(130 + i % 2, i, 5300), false);
  for (let i = 0; i < 8; i++) assert.equal(gesture.move(strokes[i % 5], 220, 7000 + 90 * i, box), false);
});

test('head clicks include the crown and face on an offset stage', () => {
  const box = { left: 13, top: 20, width: 280, height: 280 };
  assert.equal(isHeadPoint(153, 33, box), true);
  assert.equal(isHeadPoint(153, 138, box), true);
  assert.equal(isHeadPoint(153, 193, box), false);
  assert.equal(isHeadPoint(27, 90, box), false);
});
