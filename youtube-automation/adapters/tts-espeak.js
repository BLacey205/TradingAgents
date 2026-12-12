// Narration via espeak-ng: one clip per scene with a short pause between, joined into narration.wav.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const dir = process.env.ARTIFACTS_DIR;
const { scenes } = JSON.parse(fs.readFileSync(path.join(dir, 'script.json'), 'utf8'));
const PAUSE = 0.4;
const duration = f => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]));
const parts = [];
const timings = [];
let clock = 0;
scenes.forEach((scene, i) => {
  const raw = path.join(dir, `.raw-${i}.wav`);
  const file = path.join(dir, `.narration-${i}.wav`);
  execFileSync('espeak-ng', ['-v', 'en-us', '-s', '150', '-w', raw, scene.narration]);
  // pad every scene with a short pause so scene boundaries (and captions) stay exact
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-ar', '44100', '-ac', '1', '-af', `apad=pad_dur=${PAUSE}`, file]);
  const speech = duration(raw);
  const length = duration(file);
  timings.push({ start: +clock.toFixed(3), end: +(clock + length).toFixed(3), speech: +speech.toFixed(3) });
  clock += length;
  parts.push(file);
});
fs.writeFileSync(path.join(dir, 'timings.json'), JSON.stringify(timings, null, 2));
const list = path.join(dir, '.narration.txt');
fs.writeFileSync(list, parts.map(p => `file '${p}'`).join('\n'));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
  '-ar', '44100', path.join(dir, 'narration.wav')]);
