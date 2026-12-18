const test = require('node:test');
const assert = require('node:assert');
const { validateYouTubeMetadata } = require('../src/lib/youtube-metadata-validator');

test('descriptions keep paragraph breaks; titles and tags stay single-line', () => {
  const r = validateYouTubeMetadata({ title: 'A\nB', description: 'one\n\ntwo\r\nthree', tags: ['x\ny', 'b', 'c'] });
  assert.strictEqual(r.value.description, 'one\n\ntwo\nthree');
  assert.ok(!r.value.title.includes('\n'));
  assert.ok(r.value.tags.every(t => !t.includes('\n')));
});
