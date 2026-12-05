const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');

const assets = join(__dirname, '..', 'assets');
const idleActions = { xiaofeiyu: 'idle_rice', doubao: 'idle_coffee' };

test('both characters have WebM clips for idle, dragging, handoff and exit', () => {
  for (const [role, idle] of Object.entries(idleActions)) {
    for (const action of ['idle', idle, 'grab', 'drop', 'handoff_in', 'handoff_out', 'off_duty_dance', 'off_duty']) {
      const clip = readFileSync(join(assets, role, `${action}.webm`));
      assert.equal(clip.readUInt32BE(0), 0x1a45dfa3, `${role}/${action}.webm`);
      assert.ok(clip.includes('V_VP8') || clip.includes('V_VP9'), `${role}/${action}.webm must use VP8 or VP9`);
    }
  }
});

test('Xiaofeiyu has dedicated joy and refusal clips', () => {
  for (const action of ['ojj', 'stomp', 'idle_upset']) {
    const clip = readFileSync(join(assets, 'xiaofeiyu', `${action}.webm`));
    assert.equal(clip.readUInt32BE(0), 0x1a45dfa3);
  }
});

test('the handoff cue and the bundled face-rub cue are WAV files', () => {
  const handoff = join(assets, 'doubao', 'handoff_in.wav');
  const joy = join(assets, 'xiaofeiyu', 'ojj.wav');
  for (const cue of [handoff, joy]) {
    const sound = readFileSync(cue);
    assert.equal(sound.toString('ascii', 0, 4), 'RIFF');
    assert.equal(sound.toString('ascii', 8, 12), 'WAVE');
  }
});
