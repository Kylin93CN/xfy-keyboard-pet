const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');

const assets = join(__dirname, '..', 'assets');
const idleActions = { xiaofeiyu: 'idle_rice', doubao: 'idle_coffee' };

test('both characters bundle the WebM clips used for dragging, entrance and exit', () => {
  for (const [role, idle] of Object.entries(idleActions)) {
    for (const action of ['idle', idle, 'grab', 'flight', 'drop', 'enter', 'exit', 'off_duty_dance']) {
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

test('the bundled sound cues are WAV files', () => {
  for (const cue of ['doubao/handoff_in', 'xiaofeiyu/ojj', 'xiaofeiyu/request_leave', 'xiaofeiyu/stomp', 'xiaofeiyu/off_duty_dance']) {
    const sound = readFileSync(join(assets, `${cue}.wav`));
    assert.equal(sound.toString('ascii', 0, 4), 'RIFF');
    assert.equal(sound.toString('ascii', 8, 12), 'WAVE');
  }
});
