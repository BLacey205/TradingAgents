// Shared by the narration adapters: pads each per-scene clip with a short pause, joins them
// into narration.wav and writes timings.json (per-scene start/end and spoken length), which
// drives scene timing and caption sync downstream.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const PAUSE = 0.4;
const probe = f => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]));

function joinScenes(dir, rawFiles) {
  const parts = [];
  const timings = [];
  let clock = 0;
  rawFiles.forEach((raw, i) => {
    const file = path.join(dir, `.narration-${i}.wav`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-ar', '44100', '-ac', '1', '-af', `apad=pad_dur=${PAUSE}`, file]);
    const speech = probe(raw);
    const length = probe(file);
    timings.push({ start: +clock.toFixed(3), end: +(clock + length).toFixed(3), speech: +speech.toFixed(3) });
    clock += length;
    parts.push(file);
  });
  fs.writeFileSync(path.join(dir, 'timings.json'), JSON.stringify(timings, null, 2));
  const list = path.join(dir, '.narration.txt');
  fs.writeFileSync(list, parts.map(p => `file '${p}'`).join('\n'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-ar', '44100', path.join(dir, 'narration.wav')]);
  return timings;
}

module.exports = { joinScenes, PAUSE };
