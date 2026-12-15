// Narration via local Kokoro (free, offline after the one-time model download).
// Env: KOKORO_PYTHON (python with kokoro-onnx; default /home/user/kokoro/venv/bin/python),
//      KOKORO_MODEL_DIR, KOKORO_VOICE, KOKORO_SPEED
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { joinScenes } = require('./lib/join-narration');

const dir = process.env.ARTIFACTS_DIR;
const python = process.env.KOKORO_PYTHON || '/home/user/kokoro/venv/bin/python';
if (!fs.existsSync(python)) throw new Error(`Kokoro python not found at ${python}: set KOKORO_PYTHON`);
const script = path.join(dir, 'script.json');
const { scenes } = JSON.parse(fs.readFileSync(script, 'utf8'));
execFileSync(python, [path.join(__dirname, 'kokoro_tts.py'), script, dir], { stdio: ['ignore', 'inherit', 'inherit'] });
joinScenes(dir, scenes.map((_, i) => path.join(dir, `.raw-${i}.wav`)));
