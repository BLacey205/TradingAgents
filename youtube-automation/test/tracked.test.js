// Guards against a gitignored module (the root .gitignore ignores any folder named lib/):
// every local file that source, adapters and tests require must be tracked by git.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['node_modules', 'runs', '.git'].includes(e.name) ? [] : walk(p);
    return /\.js$/.test(e.name) ? [p] : [];
  });
}

test('every locally required module is tracked by git', () => {
  const tracked = new Set(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '.'], { cwd: root })
    .toString().split('\n').filter(Boolean).map(f => path.join(root, f)));
  const missing = [];
  for (const file of walk(root)) {
    for (const [, spec] of fs.readFileSync(file, 'utf8').matchAll(/require\('(\.[^']+)'\)/g)) {
      const base = path.resolve(path.dirname(file), spec);
      const resolved = [base, `${base}.js`, `${base}.json`, path.join(base, 'index.js')].find(f => fs.existsSync(f) && fs.statSync(f).isFile());
      if (resolved && !tracked.has(resolved)) missing.push(`${path.relative(root, file)} requires untracked ${path.relative(root, resolved)}`);
    }
  }
  assert.deepStrictEqual(missing, []);
});
