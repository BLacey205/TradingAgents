const fs = require('fs');
const path = require('path');
const { ffmpeg, duration } = require('../lib/ffmpeg');

// Slideshow: spreads the scene images evenly across the narration and muxes the audio.
module.exports = async function assemble(ctx) {
  const audio = path.join(ctx.artifacts, 'narration.wav');
  const scenesDir = path.join(ctx.artifacts, 'scenes');
  const images = fs.existsSync(scenesDir)
    ? fs.readdirSync(scenesDir).filter(f => /\.(png|jpe?g)$/i.test(f)).sort()
    : [];
  if (!fs.existsSync(audio)) throw new Error('narration.wav is missing');
  if (!images.length) throw new Error('No scene images in artifacts/scenes');

  const { width, height, fps } = ctx.profile.video;
  const per = (await duration(audio)) / images.length;
  const list = path.join(ctx.artifacts, 'scenes.ffconcat');
  fs.writeFileSync(list, images
    .map(f => `file '${path.join(scenesDir, f).replace(/'/g, "'\\''")}'\nduration ${per.toFixed(3)}`)
    .join('\n') + `\nfile '${path.join(scenesDir, images[images.length - 1]).replace(/'/g, "'\\''")}'\n`);

  const scale = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps},format=yuv420p`;
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-i', audio, '-vf', scale,
    '-c:v', 'libx264', '-c:a', 'aac', '-shortest', path.join(ctx.artifacts, 'video.mp4')]);
  return { scenes: images.length, seconds: per * images.length };
};
