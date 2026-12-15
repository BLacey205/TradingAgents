// Narration via espeak-ng (fallback voice): one clip per scene.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { joinScenes } = require('./lib/join-narration');

const dir = process.env.ARTIFACTS_DIR;
const { scenes } = JSON.parse(fs.readFileSync(path.join(dir, 'script.json'), 'utf8'));
const raws = scenes.map((scene, i) => {
  const raw = path.join(dir, `.raw-${i}.wav`);
  execFileSync('espeak-ng', ['-v', 'en-us', '-s', '150', '-w', raw, scene.narration]);
  return raw;
});
joinScenes(dir, raws);
