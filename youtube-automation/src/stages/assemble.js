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
  const total = await duration(audio);
  const per = total / images.length;

  // The concat demuxer decodes every file with the first file's codec, so mixed PNG/JPEG
  // scenes (or different sizes) silently truncate the video. Normalize each scene first.
  const normDir = path.join(ctx.artifacts, '.scenes-normalized');
  fs.rmSync(normDir, { recursive: true, force: true });
  fs.mkdirSync(normDir);
  const fit = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},format=rgb24`;
  const quote = file => `'${file.replace(/'/g, "'\\''")}'`;
  const entries = [];
  for (let i = 0; i < images.length; i++) {
    const out = path.join(normDir, `n${String(i).padStart(3, '0')}.png`);
    await ffmpeg(['-i', path.join(scenesDir, images[i]), '-vf', fit, '-frames:v', '1', out]);
    entries.push(`file ${quote(out)}\nduration ${per.toFixed(3)}`);
  }
  const lastFile = path.join(normDir, `n${String(images.length - 1).padStart(3, '0')}.png`);
  const list = path.join(ctx.artifacts, 'scenes.ffconcat');
  fs.writeFileSync(list, `${entries.join('\n')}\nfile ${quote(lastFile)}\n`);

  const video = path.join(ctx.artifacts, 'video.mp4');
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-i', audio, '-vf', `fps=${fps},format=yuv420p`,
    '-c:v', 'libx264', '-c:a', 'aac', '-shortest', video]);

  const made = await duration(video);
  if (Math.abs(made - total) > 1) {
    throw new Error(`Assembled video is ${made.toFixed(1)}s but narration is ${total.toFixed(1)}s`);
  }
  return { scenes: images.length, seconds: made };
};
