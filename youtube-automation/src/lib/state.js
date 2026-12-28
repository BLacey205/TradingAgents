const fs = require('fs');
const path = require('path');

function runDir(config, runId, root) {
  return path.resolve(root, config.runsDir, runId);
}

function statePath(dir) {
  return path.join(dir, 'state.json');
}

function load(dir) {
  return JSON.parse(fs.readFileSync(statePath(dir), 'utf8'));
}

// Write-then-rename so an interrupted run never leaves a half-written checkpoint.
function save(dir, state) {
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${statePath(dir)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, statePath(dir));
}

function exists(dir) {
  return fs.existsSync(statePath(dir));
}

module.exports = { runDir, load, save, exists };
