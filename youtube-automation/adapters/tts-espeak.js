// Narration via espeak-ng: one clip per scene with a short pause between, joined into narration.wav.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const dir = process.env.ARTIFACTS_DIR;
const { scenes } = JSON.parse(fs.readFileSync(path.join(dir, 'script.json'), 'utf8'));
const parts = [];
scenes.forEach((scene, i) => {
  const file = path.join(dir, `.narration-${i}.wav`);
  execFileSync('espeak-ng', ['-v', 'en-us', '-s', '150', '-w', file, scene.narration]);
  parts.push(file);
});
const list = path.join(dir, '.narration.txt');
fs.writeFileSync(list, parts.map(p => `file '${p}'`).join('\n'));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
  '-af', 'apad=pad_dur=0.6', '-ar', '44100', path.join(dir, 'narration.wav')]);
