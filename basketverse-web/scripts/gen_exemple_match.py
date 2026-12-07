"""Vidéo d'exemple pour essayer l'import (phase 5) : MP4 H.264 + AAC, comme une vidéo de téléphone.

Vue de dessus d'un demi-terrain : 5 attaquants (orange), 5 défenseurs (blanc) et le ballon jouent
une séquence « pick and roll ». Le H.264 n'est pas lu par le Chromium embarqué : l'import desktop
déclenche donc la conversion en WebM.

  python3 scripts/gen_exemple_match.py <dossier_de_sortie>
"""
import math, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

out = sys.argv[1] if len(sys.argv) > 1 else "."
os.makedirs(out, exist_ok=True)
W, H, FPS, DUR = 1280, 720, 30, 24.0
WOOD, LINE = (196, 140, 86), (250, 245, 235)
font = ImageFont.load_default(size=24)
small = ImageFont.load_default(size=18)

def lerp(a, b, u):
    u = max(0.0, min(1.0, u)); u = u * u * (3 - 2 * u)
    return a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u

def path(points, t):
    """points : [(instant, (x, y)), ...] en coordonnées normalisées."""
    for (t0, p0), (t1, p1) in zip(points, points[1:]):
        if t <= t1:
            return lerp(p0, p1, (t - t0) / (t1 - t0) if t1 > t0 else 1)
    return points[-1][1]

# Attaque : meneur 1, arrière 2, ailier 3, ailier fort 4, pivot 5 (panier en haut, x=0.5 y=0.12)
attack = {
    1: [(0, (0.50, 0.85)), (4, (0.50, 0.70)), (8, (0.62, 0.62)), (12, (0.70, 0.45)), (24, (0.70, 0.45))],
    2: [(0, (0.15, 0.55)), (10, (0.12, 0.40)), (24, (0.10, 0.30))],
    3: [(0, (0.85, 0.55)), (10, (0.88, 0.40)), (24, (0.90, 0.30))],
    4: [(0, (0.30, 0.30)), (12, (0.25, 0.25)), (24, (0.25, 0.25))],
    5: [(0, (0.62, 0.25)), (5, (0.58, 0.62)), (9, (0.58, 0.62)), (14, (0.52, 0.22)), (24, (0.52, 0.18))],
}
defense = {k: [(t, (x + (0.5 - x) * 0.12, y - 0.06)) for t, (x, y) in v] for k, v in attack.items()}

def ball(t):
    if t < 13:
        x, y = path(attack[1], t)
        return x + 0.02, y + 0.012 * math.sin(t * 9)  # dribble
    if t < 14.5:
        return lerp(path(attack[1], 13), path(attack[5], 14.5), (t - 13) / 1.5)  # passe au pivot
    if t < 16:
        return path(attack[5], t)
    return lerp(path(attack[5], 16), (0.5, 0.12), (t - 16) / 1.2)  # tir

def court(d):
    d.rectangle([0, 0, W, H], fill=WOOD)
    m = 40
    d.rectangle([m, m, W - m, H - m], outline=LINE, width=4)
    d.rectangle([W / 2 - 150, m, W / 2 + 150, m + 300], outline=LINE, width=4)
    d.ellipse([W / 2 - 110, m + 190, W / 2 + 110, m + 410], outline=LINE, width=4)
    d.arc([W / 2 - 520, m - 390, W / 2 + 520, m + 520], 0, 180, fill=LINE, width=4)
    d.ellipse([W / 2 - 18, m + 52, W / 2 + 18, m + 88], outline=(255, 90, 0), width=4)

p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
    "-f", "lavfi", "-i", f"anoisesrc=color=pink:amplitude=0.05:duration={DUR}",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "medium", "-crf", "23",
    "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart",
    os.path.join(out, "exemple-match-pick-and-roll.mp4")], stdin=subprocess.PIPE)
for f in range(int(DUR * FPS)):
    t = f / FPS
    im = Image.new("RGB", (W, H)); d = ImageDraw.Draw(im)
    court(d)
    for k, pts in defense.items():
        x, y = path(pts, t); d.ellipse([x * W - 20, y * H - 20, x * W + 20, y * H + 20], fill=(245, 245, 245), outline=(40, 40, 40), width=3)
    for k, pts in attack.items():
        x, y = path(pts, t); d.ellipse([x * W - 20, y * H - 20, x * W + 20, y * H + 20], fill=(255, 107, 10), outline=(40, 40, 40), width=3)
        d.text((x * W - 6, y * H - 11), str(k), fill=(20, 20, 20), font=small)
    bx, by = ball(t); d.ellipse([bx * W - 10, by * H - 10, bx * W + 10, by * H + 10], fill=(150, 60, 10), outline=(30, 15, 5), width=2)
    d.rectangle([0, H - 44, W, H], fill=(18, 18, 20))
    d.text((16, H - 36), f"BASKETVERSE · exemple · pick and roll   {int(t // 60)}:{t % 60:05.2f}", fill=(255, 255, 255), font=font)
    p.stdin.write(im.tobytes())
p.stdin.close()
sys.exit(p.wait())
