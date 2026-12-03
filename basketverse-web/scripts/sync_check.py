"""
Contrôle J0 de la synchronisation vidéo / surimpressions (préfigure R-01 et R-02).

Sur la vidéo de démonstration, le ballon orange suit une trajectoire connue et la
surimpression « Ballon » (anneau cyan) reprend cette trajectoire. On capture l'écran
dans plusieurs situations et on mesure l'écart entre le centre du ballon (pixels de la
vidéo décodée) et le centre de l'anneau (pixels du canvas), après composition par Chromium.

Usage :
  navigateur : python3 scripts/sync_check.py http://localhost:4173/  [chemin_chrome]
  desktop    : lancer l'application avec -Dbasketverse.devTools=true puis
               python3 scripts/sync_check.py --cdp http://127.0.0.1:9222
"""
import io, json, math, sys
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

CDP = sys.argv[2] if len(sys.argv) > 2 and sys.argv[1] == "--cdp" else None
URL = None if CDP else (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/")
CHROME = None if CDP else (sys.argv[2] if len(sys.argv) > 2 else None)
FPS, VIDEO_W, D = 30, 960, 8.0


def centroid(mask):
    ys, xs = np.nonzero(mask)
    return (float(xs.mean()), float(ys.mean()), int(xs.size)) if xs.size else None


def measure(page, label):
    png = page.locator(".stage").screenshot()
    st = page.evaluate("() => window.__bvVideo.state()")
    img = np.asarray(Image.open(io.BytesIO(png)).convert("RGB")).astype(int)
    # Le contour de focus du lecteur est orange comme le ballon : on ignore une bordure de 6 px.
    img[:6, :] = 0; img[-6:, :] = 0; img[:, :6] = 0; img[:, -6:] = 0
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    ball = centroid((r > 200) & (g > 80) & (g < 170) & (b < 70))
    if not ball:
        return {"cas": label, "erreur": "ballon non visible"}
    bx, by, _ = ball
    win = 26
    y0, x0 = max(0, int(by) - win), max(0, int(bx) - win)
    sub = img[y0:int(by) + win, x0:int(bx) + win]
    ring = centroid((sub[..., 0] < 90) & (sub[..., 1] > 190) & (sub[..., 2] > 190))
    if not ring:
        return {"cas": label, "t": round(st["t"], 3), "erreur": "anneau absent autour du ballon (> 26 px)"}
    rx, ry = ring[0] + x0, ring[1] + y0
    err_screen = math.hypot(rx - bx, ry - by)
    px_per_video_px = st["vp"]["scale"] * st["content"]["width"] / VIDEO_W
    err_video = err_screen / px_per_video_px
    t = st["t"]
    vx = -0.36 * 2 * math.pi / D * math.sin(2 * math.pi * t / D) * 960
    vy = 0.30 * 4 * math.pi / D * math.cos(4 * math.pi * t / D) * 540
    per_frame = math.hypot(vx, vy) / FPS
    return {"cas": label, "t": round(t, 3), "zoom": round(st["vp"]["scale"], 2),
            "ecart_ecran_px": round(err_screen, 2), "ecart_video_px": round(err_video, 2),
            "deplacement_par_image_px": round(per_frame, 2),
            "ecart_en_images": round(err_video / per_frame, 2) if per_frame > 0.5 else 0.0}


with sync_playwright() as p:
    if CDP:
        # Chromium embarqué de l'application desktop (JCEF), page déjà ouverte
        browser = p.chromium.connect_over_cdp(CDP)
        page = next(pg for c in browser.contexts for pg in c.pages if "#video" in pg.url or pg.url.startswith("http"))
        page.evaluate("() => { location.hash = '#video'; }")
    else:
        browser = p.chromium.launch(executable_path=CHROME, args=["--autoplay-policy=no-user-gesture-required"])
        page = browser.new_page(viewport={"width": 1280, "height": 800})
        page.goto(URL + "#video")
    page.wait_for_function("() => window.__bvVideo && window.__bvVideo.video.readyState >= 3")
    page.wait_for_timeout(400)
    v = "window.__bvVideo.video"
    results = []

    def seek(t):
        page.evaluate(f"t => {{ {v}.pause(); {v}.currentTime = t; }}", t)
        page.wait_for_function(f"() => !{v}.seeking")
        page.wait_for_timeout(250)

    # 1. Pause après seek à plusieurs instants
    for t in (0.5, 2.37, 4.1, 6.66):
        seek(t)
        results.append(measure(page, f"pause après seek {t}s"))

    # 2. Image par image (touche « . »)
    seek(3.0)
    page.locator(".stage").focus()
    for i in range(3):
        page.keyboard.press(".")
        page.wait_for_timeout(250)
        results.append(measure(page, f"image suivante #{i + 1}"))

    # 3. Lecture au ralenti, vitesse normale et accélérée
    for rate in (0.25, 1.0, 2.0):
        page.evaluate(f"r => {{ {v}.playbackRate = r; {v}.play(); }}", rate)
        page.wait_for_timeout(700)
        for _ in range(3):
            results.append(measure(page, f"lecture {rate}×"))
            page.wait_for_timeout(180)
        page.evaluate(f"() => {v}.pause()")

    # 4. Zoom molette centré sur le ballon, en pause puis en lecture (R-02)
    seek(1.0)
    st = page.evaluate("() => window.__bvVideo.state()")
    c, t = st["content"], st["t"]
    nx = 0.5 + 0.36 * math.cos(2 * math.pi * t / D)
    ny = 0.5 + 0.30 * math.sin(4 * math.pi * t / D)
    box = page.locator(".stage").bounding_box()
    page.mouse.move(box["x"] + c["x"] + nx * c["width"], box["y"] + c["y"] + ny * c["height"])
    for _ in range(6):
        page.mouse.wheel(0, -160)
        page.wait_for_timeout(60)
    page.wait_for_timeout(300)
    results.append(measure(page, "zoom molette, pause"))
    page.evaluate(f"() => {{ {v}.playbackRate = 0.25; {v}.play(); }}")
    page.wait_for_timeout(300)
    for _ in range(4):
        results.append(measure(page, "zoom, lecture 0.25×"))
        page.wait_for_timeout(200)
    playing = page.evaluate(f"() => !{v}.paused")
    dropped = page.evaluate(f"() => {v}.getVideoPlaybackQuality().droppedVideoFrames")
    page.evaluate(f"() => {v}.pause()")
    page.screenshot(path="sync_check_last.png")
    if not CDP:
        browser.close()

ok = [r for r in results if "ecart_en_images" in r]
worst = max((r["ecart_en_images"] for r in ok), default=None)
print(json.dumps({"mesures": results, "lecture_continue_pendant_zoom": playing, "images_perdues": dropped,
                  "pire_ecart_en_images": worst, "mesures_valides": f"{len(ok)}/{len(results)}"},
                 ensure_ascii=False, indent=1))
