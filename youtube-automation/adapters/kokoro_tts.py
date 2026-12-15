"""Synthesize each scene's narration with Kokoro (kokoro-onnx), one raw wav per scene.

usage: kokoro_tts.py <script.json> <out_dir>
env:   KOKORO_MODEL_DIR (kokoro-v1.0.onnx + voices-v1.0.bin), KOKORO_VOICE (default af_heart),
       KOKORO_SPEED (default 1.0)
"""
import json, os, sys
import soundfile as sf
from kokoro_onnx import Kokoro

script, out = sys.argv[1], sys.argv[2]
model_dir = os.environ.get("KOKORO_MODEL_DIR", "/home/user/kokoro")
voice = os.environ.get("KOKORO_VOICE", "af_heart")
speed = float(os.environ.get("KOKORO_SPEED", "1.0"))

kokoro = Kokoro(os.path.join(model_dir, "kokoro-v1.0.onnx"), os.path.join(model_dir, "voices-v1.0.bin"))
if voice not in kokoro.get_voices():
    sys.exit(f"Unknown Kokoro voice: {voice}")
for i, scene in enumerate(json.load(open(script))["scenes"]):
    samples, rate = kokoro.create(scene["narration"], voice=voice, speed=speed, lang="en-us")
    sf.write(os.path.join(out, f".raw-{i}.wav"), samples, rate)
