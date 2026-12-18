const test = require('node:test');
const assert = require('node:assert');
const { planWindows } = require('../src/lib/windows');

const t = lens => { let c = 0; return lens.map(l => ({ start: c, end: (c += l) })); };

test('groups whole scenes, balanced, each within the limit', () => {
  const w = planWindows(t([18, 18, 18, 18, 18, 18, 18]), 3, 58);
  assert.strictEqual(w.length, 3);
  assert.deepStrictEqual(w.map(x => x.to - x.from).reduce((a, b) => a + b), 7);
  assert.ok(w.every(x => x.end - x.start <= 58));
  // contiguous, in order, starting and ending on scene boundaries
  assert.strictEqual(w[0].from, 0);
  assert.strictEqual(w[1].from, w[0].to);
  assert.strictEqual(w[2].from, w[1].to);
});

test('trims scenes that cannot fit and never exceeds the limit', () => {
  const w = planWindows(t([30, 30, 30, 30]), 2, 40);
  assert.strictEqual(w.length, 2);
  assert.ok(w.every(x => x.end - x.start <= 40));
});

test('returns nothing when a single scene is longer than a Short', () => {
  assert.deepStrictEqual(planWindows(t([90]), 1, 58), []);
});

test('fewer scenes than Shorts gives one Short per scene', () => {
  assert.strictEqual(planWindows(t([10, 10]), 5, 58).length, 2);
});
