"""Vidéo de test : ballon orange sur trajectoire analytique + images-clés de surimpression."""
import json, math, subprocess, sys, os
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
W, H, FPS, DUR = 960, 540, 30, 8.0
def ball(t):  # coordonnées normalisées
    return 0.5 + 0.36*math.cos(2*math.pi*t/DUR), 0.5 + 0.30*math.sin(4*math.pi*t/DUR)
def runner(t):  # second joueur, trajectoire en zigzag
    return 0.1 + 0.8*t/DUR, 0.8 - 0.1*abs(math.sin(math.pi*t/2))
font = ImageFont.load_default(size=22)
p = subprocess.Popen(["ffmpeg","-y","-loglevel","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-",
    "-c:v","libx264","-pix_fmt","yuv420p","-preset","slow","-crf","26","-g","15","-movflags","+faststart",f"{out}/demo.mp4"], stdin=subprocess.PIPE)
frames=int(DUR*FPS)
for f in range(frames):
    t = f/FPS
    im = Image.new("RGB",(W,H),(24,24,27)); d = ImageDraw.Draw(im)
    for gx in range(0,W,60): d.line([(gx,0),(gx,H)],fill=(40,40,44))
    for gy in range(0,H,60): d.line([(0,gy),(W,gy)],fill=(40,40,44))
    d.ellipse([W/2-90,H/2-90,W/2+90,H/2+90],outline=(230,230,230),width=3); d.line([(W/2,0),(W/2,H)],fill=(230,230,230),width=3)
    rx, ry = runner(t); d.rectangle([rx*W-14,ry*H-14,rx*W+14,ry*H+14],fill=(220,220,220))
    bx, by = ball(t); r=16; d.ellipse([bx*W-r,by*H-r,bx*W+r,by*H+r],fill=(255,122,0))
    d.text((16,12),f"t = {t:5.2f} s   image {f:03d}",fill=(255,255,255),font=font)
    p.stdin.write(im.tobytes())
p.stdin.close(); p.wait()
subprocess.run(["ffmpeg","-y","-loglevel","error","-i",f"{out}/demo.mp4","-c:v","libvpx-vp9","-b:v","400k","-row-mt","1",f"{out}/demo.webm"],check=True)
# Images-clés : ballon dense (référence de synchro) et clés espacées (cas réaliste d'annotation)
dense=[{"x":round(ball(f/FPS)[0],5),"y":round(ball(f/FPS)[1],5),"t":round(f/FPS,5)} for f in range(frames)]
sparse=[{"x":round(runner(k*0.5)[0],5),"y":round(runner(k*0.5)[1],5),"t":k*0.5} for k in range(int(DUR/0.5)+1) if k*0.5<=(frames-1)/FPS]
json.dump({"fps":FPS,"overlays":[
  {"id":"ball","type":"point","color":"#00E5FF","size":22,"label":"Ballon","reveal":"full","keyframes":dense},
  {"id":"ball-trail","type":"curve","color":"#FF3D7F","size":3,"style":"dashed","kind":"dribble","reveal":"progressive","keyframes":dense},
  {"id":"runner","type":"point","color":"#FFFFFF","size":14,"label":"Joueur 4","reveal":"full","keyframes":sparse},
  {"id":"runner-path","type":"curve","color":"#FFFFFF","size":3,"style":"arrow","kind":"run","reveal":"progressive","keyframes":sparse}
]},open(f"{out}/demo-overlays.json","w"))
print("ok", frames)
