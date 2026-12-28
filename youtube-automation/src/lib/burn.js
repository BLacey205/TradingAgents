const { ffmpeg } = require('./ffmpeg');

// Escape a path for ffmpeg's subtitles= filter argument.
function filterPath(file) {
  return file.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

// Burn an SRT into a video. libass sizes fonts relative to a 288px-tall script, so the
// vertical layout uses a smaller number and a larger bottom margin.
function burn(input, srt, output, { vertical = false } = {}) {
  const style = vertical
    ? 'FontName=DejaVu Sans,Bold=1,FontSize=9,Outline=2,Shadow=0,MarginV=70,MarginL=30,MarginR=30,Alignment=2'
    : 'FontName=DejaVu Sans,Bold=1,FontSize=15,Outline=2,Shadow=0,MarginV=36,Alignment=2';
  return ffmpeg(['-i', input, '-vf', `subtitles='${filterPath(srt)}':force_style='${style}'`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'copy', output]);
}

module.exports = { burn, filterPath };
