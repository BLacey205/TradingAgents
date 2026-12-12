"""Title-card visuals: one image per scene heading (Pillow)."""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

d = os.environ["ARTIFACTS_DIR"]
profile = os.environ.get("PROFILE", "longform")
W, H = (1080, 1920) if profile == "shorts" else (1920, 1080)
scenes = json.load(open(os.path.join(d, "script.json")))["scenes"]
os.makedirs(os.path.join(d, "scenes"), exist_ok=True)
font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
colors = [(24, 32, 72), (20, 70, 80), (70, 40, 90), (30, 80, 50), (90, 50, 30), (30, 30, 30)]

def wrap(draw, text, font, width):
    lines, line = [], ""
    for word in text.split():
        trial = (line + " " + word).strip()
        if draw.textlength(trial, font=font) <= width:
            line = trial
        else:
            lines.append(line); line = word
    return lines + [line]

for i, scene in enumerate(scenes):
    img = Image.new("RGB", (W, H), colors[i % len(colors)])
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype(font_path, W // 16)
    lines = wrap(draw, scene["heading"], font, W * 0.8)
    height = len(lines) * font.size * 1.3
    y = (H - height) / 2
    for line in lines:
        w = draw.textlength(line, font=font)
        draw.text(((W - w) / 2, y), line, fill=(255, 255, 255), font=font)
        y += font.size * 1.3
    img.save(os.path.join(d, "scenes", f"s{i:02d}.png"))
