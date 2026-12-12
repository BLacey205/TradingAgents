const fs = require('fs');
const path = require('path');
const { ffmpeg, duration } = require('../lib/ffmpeg');

// Cuts evenly spaced vertical 9:16 clips from the long-form video. Clip files are
// drafts: they still go through review before anything is published.
module.exports = async function shorts(ctx) {
  const video = path.join(ctx.artifacts, 'video.mp4');
  if (!fs.existsSync(video)) throw new Error('video.mp4 is missing');
  const { count = 3, seconds = 45 } = ctx.profile.shorts || {};
  const total = await duration(video);
  const length = Math.min(seconds, total);
  const out = path.join(ctx.artifacts, 'shorts');
  fs.mkdirSync(out, { recursive: true });
  const clips = [];
  for (let i = 0; i < count; i++) {
    const start = count === 1 ? 0 : ((total - length) * i) / (count - 1);
    const file = path.join(out, `short-${i + 1}.mp4`);
    await ffmpeg(['-ss', start.toFixed(2), '-t', length.toFixed(2), '-i', video,
      '-vf', 'crop=ih*9/16:ih,scale=1080:1920,format=yuv420p', '-c:v', 'libx264', '-c:a', 'aac', file]);
    clips.push({ file: path.relative(ctx.artifacts, file), start: +start.toFixed(2), seconds: +length.toFixed(2) });
  }
  fs.writeFileSync(path.join(out, 'clips.json'), JSON.stringify(clips, null, 2));
  return { clips: clips.length };
};
