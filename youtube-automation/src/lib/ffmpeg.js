const { execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);

const ffmpegPath = () => process.env.FFMPEG_PATH || 'ffmpeg';
const ffprobePath = () => process.env.FFPROBE_PATH || 'ffprobe';

function ffmpeg(args) {
  return execFileAsync(ffmpegPath(), ['-y', '-loglevel', 'error', ...args], { maxBuffer: 32 * 1024 * 1024 });
}

async function duration(file) {
  const { stdout } = await execFileAsync(ffprobePath(), [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file
  ]);
  const value = parseFloat(stdout);
  if (!Number.isFinite(value)) throw new Error(`Could not read duration of ${file}`);
  return value;
}

module.exports = { ffmpeg, duration };
