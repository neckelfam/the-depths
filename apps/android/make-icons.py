#!/usr/bin/env python3
"""Makes the Android launcher icons and splash screens from icons/icon-512.png (stdlib only, uses tools/pngio.py).
Run once after `npx cap add android`:  python3 apps/android/make-icons.py"""
import os, sys, shutil
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
import pngio

RES = os.path.join(HERE, "android", "app", "src", "main", "res")
SRC = pngio.read(os.path.join(HERE, "..", "..", "icons", "icon-512.png"))
BG = [0x1d, 0x16, 0x22, 255]

def shrink(img, size):
    """Area-average resize (the icon is square)."""
    f = img["w"] / size
    out = []
    for j in range(size):
        row = []
        for i in range(size):
            x0, x1, y0, y1 = int(i * f), max(int(i * f) + 1, int((i + 1) * f)), int(j * f), max(int(j * f) + 1, int((j + 1) * f))
            n = (x1 - x0) * (y1 - y0)
            acc = [0, 0, 0, 0]
            for y in range(y0, y1):
                for x in range(x0, x1):
                    p = img["px"][y][x]
                    for k in range(4): acc[k] += p[k] * (p[3] if k < 3 else 1)
            a = acc[3] / n
            row.append([round(acc[k] / (acc[3] or 1)) for k in range(3)] + [round(a)])
        out.append(row)
    return {"w": size, "h": size, "px": out}

for folder, size in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
    icon = shrink(SRC, size)
    for name in ("ic_launcher.png", "ic_launcher_round.png"):
        pngio.write(os.path.join(RES, "mipmap-" + folder, name), icon)
# Plain (non-adaptive) icons are used, so the adaptive ones go.
for d in ("mipmap-anydpi-v26",):
    shutil.rmtree(os.path.join(RES, d), ignore_errors=True)
# Splash: dark background with the emblem in the middle, for every size Capacitor made.
icon = shrink(SRC, 192)
for d in sorted(os.listdir(RES)):
    p = os.path.join(RES, d, "splash.png")
    if not os.path.exists(p): continue
    old = pngio.read(p)
    img = pngio.blank(old["w"], old["h"], BG)
    pngio.paste(img, icon, (old["w"] - 192) // 2, (old["h"] - 192) // 2)
    pngio.write(p, img)
print("Android icons and splash screens written")
