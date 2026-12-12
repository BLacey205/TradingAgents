const test = require('node:test');
const assert = require('node:assert');
const { chunkWords, buildCues, toSrt, window } = require('../src/lib/captions');

test('chunkWords keeps chunks short', () => {
  const chunks = chunkWords('one two three four five six seven eight nine ten');
  assert.ok(chunks.every(c => c.split(' ').length <= 6 && c.length <= 36));
  assert.strictEqual(chunks.join(' '), 'one two three four five six seven eight nine ten');
  assert.deepStrictEqual(chunkWords('   '), []);
});

test('buildCues fills each scene speech window without overlap', () => {
  const cues = buildCues([{ narration: 'aaa bbb ccc ddd eee fff ggg' }, { narration: 'hi there' }],
    [{ start: 0, speech: 3 }, { start: 5, speech: 1 }]);
  assert.ok(Math.abs(cues[0].start - 0) < 1e-9);
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].start >= cues[i - 1].end - 1e-9);
  const last = cues[cues.length - 1];
  assert.ok(Math.abs(last.end - 6) < 1e-9);
});

test('toSrt formats timestamps and window re-bases cues', () => {
  const srt = toSrt([{ start: 3661.5, end: 3662, text: 'x' }]);
  assert.match(srt, /01:01:01,500 --> 01:01:02,000/);
  const w = window([{ start: 1, end: 3, text: 'a' }, { start: 5, end: 6, text: 'b' }], 2, 5.5);
  assert.deepStrictEqual(w.map(c => [c.start, c.end, c.text]), [[0, 1, 'a'], [3, 3.5, 'b']]);
});
