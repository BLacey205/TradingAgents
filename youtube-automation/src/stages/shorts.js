const fs = require('fs');
const path = require('path');
const { ffmpeg, duration } = require('../lib/ffmpeg');
const { toSrt, window } = require('../lib/captions');
const { burn } = require('../lib/burn');
const { planWindows } = require('../lib/windows');
const { validateYouTubeMetadata } = require('../lib/youtube-metadata-validator');

// Cuts vertical Shorts from the caption-free long video and burns captions back in for the
// vertical layout. With narration timings each Short is a run of whole scenes; otherwise it
// falls back to evenly spaced windows. Layout "fit" (default) shows the whole 16:9 picture over
// a blurred copy of itself; "crop" center-crops. Each Short gets its own metadata: no link in
// the description (Shorts links are not clickable), pointing to the related-video link instead.
const FIT = '[0:v]split[a][b];[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=32:6[bg];' +
  '[b]scale=1080:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,format=yuv420p[v]';
const CROP = '[0:v]crop=ih*9/16:ih,scale=1080:1920,format=yuv420p[v]';

function readJson(file, fallback) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;
}

module.exports = async function shorts(ctx) {
  const plain = path.join(ctx.artifacts, 'video_nocaps.mp4');
  const video = fs.existsSync(plain) ? plain : path.join(ctx.artifacts, 'video.mp4');
  if (!fs.existsSync(video)) throw new Error('video.mp4 is missing');
  const cues = readJson(path.join(ctx.artifacts, 'captions.json'), []);
  const timings = readJson(path.join(ctx.artifacts, 'timings.json'), null);
  const script = readJson(path.join(ctx.artifacts, 'script.json'), {});
  const longMeta = readJson(path.join(ctx.artifacts, 'metadata.json'), {});
  const scenes = script.scenes || [];

  const opts = ctx.profile.shorts || {};
  const count = opts.count || 3;
  const maxSeconds = opts.maxSeconds || 58;
  const layout = opts.layout === 'crop' ? CROP : FIT;
  const total = await duration(video);

  const overrides = readJson(path.join(ctx.artifacts, 'overrides.json'), null);
  const planned = overrides?.shorts;

  let windows;
  if (planned && timings && timings.length) {
    // explicit scene groups (1-based, inclusive): each Short is exactly those scenes
    windows = planned.map(g => {
      const [a, b] = g.scenes;
      if (!(a >= 1 && b >= a && b <= timings.length)) throw new Error(`Bad Short scene group ${g.scenes}`);
      const w = { from: a - 1, to: b, start: timings[a - 1].start, end: Math.min(timings[b - 1].end, total) };
      if (w.end - w.start > 60) throw new Error(`Short covering scenes ${a}-${b} is ${(w.end - w.start).toFixed(1)}s (limit 60s)`);
      return w;
    });
  } else if (timings && timings.length) {
    windows = planWindows(timings, count, maxSeconds).map(w => ({ ...w, end: Math.min(w.end, total) }));
  } else {
    const length = Math.min(opts.seconds || 45, total);
    windows = Array.from({ length: count }, (_, i) => {
      const start = count === 1 ? 0 : ((total - length) * i) / (count - 1);
      return { start, end: start + length };
    });
  }
  if (!windows.length) throw new Error('No scene grouping fits inside a Short; check maxSeconds');

  const out = path.join(ctx.artifacts, 'shorts');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const clips = [];
  for (const [i, w] of windows.entries()) {
    const file = path.join(out, `short-${i + 1}.mp4`);
    const raw = path.join(out, `.raw-${i + 1}.mp4`);
    const length = w.end - w.start;
    await ffmpeg(['-ss', w.start.toFixed(3), '-t', length.toFixed(3), '-i', video, '-filter_complex', layout,
      '-map', '[v]', '-map', '0:a', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', raw]);
    const inside = window(cues, w.start, w.end);
    if (inside.length) {
      const srt = path.join(out, `.short-${i + 1}.srt`);
      fs.writeFileSync(srt, toSrt(inside));
      await burn(raw, srt, file, { vertical: true });
      fs.rmSync(srt);
    } else {
      fs.renameSync(raw, file);
    }
    fs.rmSync(raw, { force: true });

    // Per-Short metadata, validated like the long video's.
    const first = scenes[w.from]?.heading;
    const exact = planned?.[i];
    const metadata = exact ? {
      title: exact.title,
      description: exact.description,
      tags: [...new Set([...(longMeta.tags || []), 'shorts'])],
      categoryId: longMeta.categoryId || '22',
      defaultLanguage: longMeta.defaultLanguage || 'en'
    } : {
      title: first ? `${first} #Shorts` : `${longMeta.title || 'Brand story'} #Shorts`,
      description: [
        `Part ${i + 1} of ${windows.length}: ${longMeta.title || ''}`.trim(),
        (script.fictional || []).length ? `Characters in this video (${script.fictional.join(', ')}) are fictional.` : '',
        'Watch the full video for the whole story: use the related video link on this Short.'
      ].filter(Boolean).join('\n\n'),
      tags: [...new Set([...(longMeta.tags || []), 'shorts'])],
      categoryId: longMeta.categoryId || '22',
      defaultLanguage: longMeta.defaultLanguage || 'en'
    };
    const checked = validateYouTubeMetadata(metadata);
    if (!checked.valid) throw new Error(`Short ${i + 1} metadata invalid: ${checked.errors.join(' ')}`);
    fs.writeFileSync(path.join(out, `short-${i + 1}.metadata.json`), JSON.stringify(checked.value, null, 2));
    clips.push({
      file: path.relative(ctx.artifacts, file), start: +w.start.toFixed(2), seconds: +length.toFixed(2),
      scenes: w.from === undefined ? null : [w.from + 1, w.to], captions: inside.length, title: checked.value.title
    });
  }
  fs.writeFileSync(path.join(out, 'clips.json'), JSON.stringify(clips, null, 2));
  return { clips: clips.length };
};
