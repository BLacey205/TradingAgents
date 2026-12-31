const fs = require('fs');
const path = require('path');
const { ffmpeg, duration } = require('../lib/ffmpeg');
const { buildCues, toSrt } = require('../lib/captions');
const { burn } = require('../lib/burn');
const { groupScenes, videoSceneClip } = require('../lib/sceneclips');

// Motion: every scene becomes a short clip with a slow Ken Burns move (zoom in, zoom out, pan),
// timed to its narration, then the clips are joined, muxed with the narration and captioned.
// Scenes are normalized to same-size PNGs first: the concat demuxer decodes every file with
// the first file's codec, so mixed PNG/JPEG scenes would silently truncate the video.
function motion(index, frames, width, height) {
  const z = 0.14;
  const kind = index % 3;
  const base = `zoompan=d=${frames}:s=${width}x${height}:fps=`;
  if (kind === 0) return { z: `1+${z}*on/${frames}`, x: 'iw/2-(iw/zoom/2)', y: 'ih/2-(ih/zoom/2)', base };
  if (kind === 1) return { z: `1+${z}-${z}*on/${frames}`, x: 'iw/2-(iw/zoom/2)', y: 'ih/2-(ih/zoom/2)', base };
  return { z: `1+${z * 0.8}`, x: `(iw-iw/zoom)*on/${frames}`, y: 'ih/2-(ih/zoom/2)', base };
}

module.exports = async function assemble(ctx) {
  const audio = path.join(ctx.artifacts, 'narration.wav');
  const scenesDir = path.join(ctx.artifacts, 'scenes');
  const groups = fs.existsSync(scenesDir) ? groupScenes(fs.readdirSync(scenesDir)) : [];
  const images = groups; // one entry per scene
  if (!fs.existsSync(audio)) throw new Error('narration.wav is missing');
  if (!groups.length) throw new Error('No scene images or clips in artifacts/scenes');

  const { width, height, fps } = ctx.profile.video;
  const total = await duration(audio);

  // Per-scene windows from the narration adapter; equal split when it gave none.
  const timingsFile = path.join(ctx.artifacts, 'timings.json');
  let timings = fs.existsSync(timingsFile) ? JSON.parse(fs.readFileSync(timingsFile, 'utf8')) : null;
  if (timings && timings.length !== images.length) {
    throw new Error(`${images.length} scenes in scenes/ but ${timings.length} narration timings`);
  }
  if (!timings) {
    const per = total / images.length;
    timings = images.map((_, i) => ({ start: i * per, end: (i + 1) * per, speech: per * 0.9 }));
  }

  const work = path.join(ctx.artifacts, '.clips');
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work);
  const entries = [];
  for (let i = 0; i < images.length; i++) {
    const seconds = timings[i].end - timings[i].start;
    const frames = Math.max(1, Math.round(seconds * fps));
    const m = motion(i, frames, width, height);
    const clip = path.join(work, `c${String(i).padStart(3, '0')}.mp4`);
    if (groups[i].kind === 'video') {
      // real motion clips: used as they are, fitted to the scene's narration length
      await videoSceneClip(groups[i].files.map(f => path.join(scenesDir, f)), seconds, { width, height, fps }, work, clip);
    } else {
      // still picture: slow Ken Burns move. Upscale first so the zoom does not shimmer.
      const filter = `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,crop=${width * 2}:${height * 2},` +
        `${m.base}${fps}:z='${m.z}':x='${m.x}':y='${m.y}',format=yuv420p`;
      await ffmpeg(['-i', path.join(scenesDir, groups[i].files[0]), '-vf', filter, '-frames:v', String(frames),
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', clip]);
    }
    entries.push(`file '${clip.replace(/'/g, "'\\''")}'`);
  }
  const list = path.join(work, 'clips.txt');
  fs.writeFileSync(list, entries.join('\n'));

  const plain = path.join(ctx.artifacts, 'video_nocaps.mp4');
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-i', audio, '-c:v', 'copy', '-c:a', 'aac', '-shortest', plain]);

  // Captions from the script narration, timed within each scene's spoken window.
  let captioned = false;
  const scriptFile = path.join(ctx.artifacts, 'script.json');
  const scenes = fs.existsSync(scriptFile) ? (JSON.parse(fs.readFileSync(scriptFile, 'utf8')).scenes || []) : [];
  const cues = buildCues(scenes, timings);
  const video = path.join(ctx.artifacts, 'video.mp4');
  if (cues.length) {
    const srt = path.join(ctx.artifacts, 'captions.srt');
    fs.writeFileSync(srt, toSrt(cues));
    fs.writeFileSync(path.join(ctx.artifacts, 'captions.json'), JSON.stringify(cues));
    await burn(plain, srt, video, { vertical: height > width });
    captioned = true;
  } else {
    fs.copyFileSync(plain, video);
  }

  const made = await duration(video);
  if (Math.abs(made - total) > 1) {
    throw new Error(`Assembled video is ${made.toFixed(1)}s but narration is ${total.toFixed(1)}s`);
  }
  fs.rmSync(work, { recursive: true, force: true });
  return { scenes: images.length, seconds: made, captioned, cues: cues.length };
};
