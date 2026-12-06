#!/usr/bin/env python3
"""Draw the app icons (icons/icon-512.png, icon-192.png, apple-touch-icon.png) with the stdlib only.

The icon is a simplified version of the title emblem: a gold arch on a dark purple dungeon wall
with a big gold "D" (the game's title letters are gold on dark, in the same chunky style) and a
warm torch glow behind it. Full-bleed with everything inside the safe zone, so it also works as
a maskable icon (rounded or circular masks cut only the corners).

Usage (from the crawler folder):  python3 tools/icon.py
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pngio as P

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")


def mix(a, b, t): return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
def hexc(s): return tuple(int(s[i:i + 2], 16) for i in (1, 3, 5))


def arch(x, y, hw, cy, bottom):
    """Inside an arch: a rectangle with a half-disc on top."""
    if y > bottom: return False
    if y >= cy: return abs(x - 0.5) <= hw
    return math.hypot(x - 0.5, y - cy) <= hw


def letter_d(x, y, t):
    """The letter D, every part grown by t (t > 0 is the outline)."""
    sx, top, bot, cx, cy, R, r, sw = 0.345, 0.33, 0.71, 0.47, 0.52, 0.19, 0.095, 0.085
    outer = (sx - t <= x <= cx and top - t <= y <= bot + t) or (x > cx and math.hypot(x - cx, y - cy) <= R + t)
    counter = (sx + sw + t <= x <= cx and cy - r + t <= y <= cy + r - t) or (x > cx and math.hypot(x - cx, y - cy) < r - t)
    return outer and not counter


def pixel(x, y):
    # Background wall: dark purple, lighter toward the middle.
    d = math.hypot(x - 0.5, y - 0.5)
    c = mix(hexc("#2d2138"), hexc("#120d16"), min(1, d / 0.75))
    # Warm glow behind the arch.
    g = max(0, 1 - math.hypot(x - 0.5, (y - 0.5) * 1.1) / 0.42)
    c = mix(c, hexc("#ff9a3d"), g * g * 0.35)
    # Everything below is drawn at 80% size around the middle so it stays inside the maskable safe zone.
    x = (x - 0.5) / 0.8 + 0.5; y = (y - 0.5) / 0.8 + 0.5
    # Arch: dark outline, gold ring, dark inside.
    if arch(x, y, 0.335, 0.42, 0.86):
        c = hexc("#0b0710")
        if arch(x, y, 0.315, 0.42, 0.855):
            k = (y - 0.12) / 0.74
            c = mix(hexc("#ffe58a"), hexc("#c98a1a"), min(1, max(0, k)))
            if arch(x, y, 0.245, 0.42, 0.855):
                c = mix(hexc("#3a2a4a"), hexc("#150f1c"), min(1, max(0, (y - 0.2) / 0.6)))
    # The D: dark outline, then gold with a lighter top and a darker bottom.
    if letter_d(x, y, 0.016):
        c = hexc("#0b0710")
        if letter_d(x, y, 0.0):
            k = (y - 0.33) / 0.38
            c = mix(hexc("#fff0a8"), hexc("#d9951c"), min(1, max(0, k)))
            if k < 0.12 or (x < 0.375 and k < 0.9): c = mix(c, hexc("#ffffff"), 0.22)    # shine along the top and left edge
    return c


def render(size, ss):
    img = P.blank(size, size)
    n = ss * ss
    for j in range(size):
        for i in range(size):
            r = g = b = 0.0
            for sj in range(ss):
                for si in range(ss):
                    c = pixel((i + (si + 0.5) / ss) / size, (j + (sj + 0.5) / ss) / size)
                    r += c[0]; g += c[1]; b += c[2]
            img["px"][j][i] = [round(r / n), round(g / n), round(b / n), 255]
    return img


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, size, ss in (("icon-512.png", 512, 2), ("icon-192.png", 192, 3), ("apple-touch-icon.png", 180, 3)):
        P.write(os.path.join(OUT, name), render(size, ss))
        print("wrote icons/" + name)
