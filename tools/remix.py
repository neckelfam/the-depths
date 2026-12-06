#!/usr/bin/env python3
"""Make the new enemy frames by remixing CC0 frames from dt2/ and dtx/.

Usage (from the crawler folder):
  python3 tools/remix.py              writes chars/*.png
  python3 tools/remix.py preview OUT  also writes a 4x preview sheet to OUT
  python3 tools/remix.py gulper OUT   also writes a 4x Gulper preview (frames, sizes, swallowed goblin)

Output names follow the pack: <name>_idle_anim_fN / <name>_run_anim_fN, or
<name>_anim_fN for one-animation creatures (like swampy).
  splitter_slime_anim_f0-3        swampy, acid green, eyes and bubbles
  mimic_idle_anim_f0-3 / run      chest_mimic frames, red eyes and a tongue
  powder_goblin_idle/run_f0-3     goblin, red cap, dtx bomb in hand, fuse spark
  powder_bomb_f0-1                dtx bomb; f1 = blink (lit)
  wraith_idle/run_anim_f0-3       chort, pale blue-white, glowing eyes, fading tail
  gulper_anim_f0-3                muddy, translucent magenta jelly, glassy eyes, bubbles
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pngio as P

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DT2 = os.path.join(ROOT, "dt2/0x72_DungeonTilesetII_v1.7/frames/")
DTX = os.path.join(ROOT, "dtx/v1.1/dungeontileset-extended.png")
OUT = os.path.join(ROOT, "chars/")


def hexc(s, a=255): return [int(s[1:3], 16), int(s[3:5], 16), int(s[5:7], 16), a]
def key(px): return "#%02x%02x%02x" % tuple(px[:3])
def frame(name): return P.read(DT2 + name + ".png")


def opaque(img, x, y):
    return 0 <= x < img["w"] and 0 <= y < img["h"] and img["px"][y][x][3] > 0


def edge(img, x, y):
    """An opaque pixel with a transparent (or off-image) 4-neighbour."""
    return any(not opaque(img, x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))


def recolor(img, mapping, inner=None):
    """Swap colors by hex key. inner: color for dark #222222 pixels that are not
    on the silhouette edge (turns a black body into a colored one)."""
    out = P.blank(img["w"], img["h"])
    for y in range(img["h"]):
        for x in range(img["w"]):
            p = img["px"][y][x]
            if not p[3]: continue
            k = key(p)
            if inner and k == "#222222" and not edge(img, x, y): out["px"][y][x] = hexc(inner, p[3])
            else: out["px"][y][x] = hexc(mapping[k], p[3]) if k in mapping else list(p)
    return out


def put(img, x, y, color):
    if 0 <= x < img["w"] and 0 <= y < img["h"]: img["px"][y][x] = hexc(color) if isinstance(color, str) else list(color)


def stamp(img, x0, y0, rows, palette):
    """Draw a small pixel pattern. '.' leaves the pixel alone."""
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != ".": put(img, x0 + i, y0 + j, palette[ch])


def pad(img, left, top, right=None):
    right = left if right is None else right
    out = P.blank(img["w"] + left + right, img["h"] + top)
    P.paste(out, img, left, top)
    return out


def top_row(img):
    return next(y for y in range(img["h"]) if any(p[3] for p in img["px"][y]))


def save(img, name):
    os.makedirs(OUT, exist_ok=True)
    P.write(OUT + name + ".png", img)
    return name


# ---------------------------------------------------------------- Splitter Slime
def splitter_slime():
    names = []
    cmap = {"#97da3f": "#c8f53c", "#49a790": "#74d12a", "#417089": "#3c7d22", "#222222": "#14200d"}
    bubbles = [[(5, 11), (11, 12)], [(9, 11), (4, 13)], [(6, 12), (11, 10)], [(10, 12), (5, 10)]]
    for f in range(4):
        src = frame("swampy_anim_f%d" % f)
        img = recolor(src, cmap, inner="#2f5a1a")
        ty = top_row(src)
        # Eyes: two bright pixels with a dark pupil, in the dark body under the drips.
        for ex in (6, 9):
            put(img, ex, ty + 7, "#f4ffd8"); put(img, ex, ty + 8, "#0b1407")
        # Rising bubbles in the body (light acid).
        for bx, by in bubbles[f]:
            if opaque(img, bx, by) and not edge(img, bx, by): put(img, bx, by, "#e8ff9a")
        names.append(save(img, "splitter_slime_anim_f%d" % f))
    return names


# ---------------------------------------------------------------- Mimic
def mimic():
    names = []
    def awake(n, tongue):
        img = frame("chest_mimic_open_anim_f%d" % n)
        # Glowing red eyes on the lid.
        for ex in (4, 11): put(img, ex, 2, "#ff3b30")
        put(img, 4, 1, "#ffd23f"); put(img, 11, 1, "#ffd23f")
        if tongue:   # tongue hanging over the bottom teeth, with a drop of drool
            stamp(img, 6, 8, ["hhhh", ".hH.", "..w."], {"h": "#dc4a7b", "H": "#f07aa0", "w": "#cfe8ff"})
        return img
    idle = [(1, False), (2, True), (2, True), (1, False)]
    run = [(2, True), (2, True), (1, False), (1, False)]
    for f, (n, t) in enumerate(idle): names.append(save(awake(n, t), "mimic_idle_anim_f%d" % f))
    for f, (n, t) in enumerate(run): names.append(save(awake(n, t), "mimic_run_anim_f%d" % f))
    return names


# ---------------------------------------------------------------- Powder Goblin
def bomb_small():
    """The dtx bomb (14x13) halved to 7x7: dark if most of the 2x2 block is set."""
    b = P.crop(P.read(DTX), 353, 338, 14, 13)
    out = P.blank(7, 7)
    for y in range(7):
        for x in range(7):
            cells = [b["px"][y * 2 + j][x * 2 + i] for j in (0, 1) for i in (0, 1) if y * 2 + j < 13 and x * 2 + i < 14]
            cells = [c for c in cells if c[3]]
            if len(cells) >= 2:
                out["px"][y][x] = max(cells, key=lambda c: sum(c[:3]) if (x + y) % 3 == 0 else -sum(c[:3]))
    # Re-outline and a highlight so it reads at this size.
    for y in range(7):
        for x in range(7):
            if out["px"][y][x][3] and edge(out, x, y): out["px"][y][x] = hexc("#1c1117")
    put(out, 3, 2, "#4a505a"); put(out, 2, 3, "#3a3f48")
    return out


def powder_goblin():
    names = []
    cap = {"o": "#222222", "r": "#c8282c", "R": "#ee5a4a", "d": "#7c1820"}
    bomb = bomb_small()
    sparks = ["#ffe08a", "#ff9a3c", "#fff6c8", "#ff6a2a"]
    for anim in ("idle", "run"):
        for f in range(4):
            src = frame("goblin_%s_anim_f%d" % (anim, f))
            img = pad(src, 2, 4)                 # 20 x 20, same bottom-center
            ty = top_row(img)
            # Red cap: brim over the top of the head, floppy tip leaning back.
            stamp(img, 6, ty - 3, [
                "..ooo.....",
                ".oRrro....",
                "oRrrrroo..",
                "oddddddddo"], cap)
            stamp(img, 5, ty - 1, ["o"], cap)
            # Bomb held in front, at the hand.
            P.paste(img, bomb, 12, ty + 4)
            # Fuse: a dark wick and a spark that flickers.
            put(img, 16, ty + 3, "#1c1117"); put(img, 17, ty + 2, sparks[f])
            if f % 2 == 0: put(img, 18, ty + 1, "#ffe08a")
            names.append(save(img, "powder_goblin_%s_anim_f%d" % (anim, f)))
    # The thrown bomb (full size from the dtx sheet), and a lit blink frame.
    b = P.crop(P.read(DTX), 352, 336, 16, 16)
    names.append(save(b, "powder_bomb_f0"))
    lit = recolor(b, {})
    for y in range(16):
        for x in range(16):
            p = lit["px"][y][x]
            if p[3] and not edge(lit, x, y): lit["px"][y][x] = [min(255, p[0] * 3 + 150), min(255, p[1] * 2 + 40), p[2], 255]
    put(lit, 2, 0, "#fff6c8"); put(lit, 1, 1, "#ffe08a")
    names.append(save(lit, "powder_bomb_f1"))
    return names


# ---------------------------------------------------------------- Wraith
def wraith():
    names = []
    cmap = {"#222222": "#2a3552", "#fdf7ed": "#ffffff", "#da4e38": "#dfeaff", "#9f294e": "#a9c3e8", "#5f2d56": "#6f8fc0"}
    for anim in ("idle", "run"):
        for f in range(4):
            src = frame("chort_%s_anim_f%d" % (anim, f))
            img = recolor(src, cmap, inner="#8fa9d6")
            ty = top_row(src)
            # Glowing cyan eyes (the chort's white eyes sit 7-8 rows under the horns).
            for y in (ty + 7, ty + 8):
                for x in range(img["w"]):
                    if key(src["px"][y][x]) == "#fdf7ed" and src["px"][y][x][3]: put(img, x, y, "#7ff6ff")
            # Ghostly tail: the legs fade out downwards and waver per frame.
            fade_from = ty + 11
            for y in range(fade_from, img["h"]):
                k = (y - fade_from + 1) / (img["h"] - fade_from + 1)
                for x in range(img["w"]):
                    p = img["px"][y][x]
                    if p[3]:
                        wobble = 1 if (x + y + f) % 3 == 0 else 0
                        p[3] = max(0, int(255 * (1 - k)) - wobble * 40)
            names.append(save(img, "wraith_%s_anim_f%d" % (anim, f)))
    return names


# ---------------------------------------------------------------- Gulper
def gulper():
    """Translucent magenta jelly from the muddy frames: dark rim, glassy body, eyes, bubbles, a shine."""
    names = []
    body = {"#775c55": ("#d95ee6", 150), "#483b3a": ("#a63cc4", 165), "#5f2d56": ("#ff9ff2", 190)}
    bubbles = [[(8, 8), (11, 11)], [(7, 10), (10, 7)], [(9, 9), (6, 12)], [(8, 11), (11, 8)]]
    for f in range(4):
        src = frame("muddy_anim_f%d" % f)
        img = P.blank(16, 16)
        for y in range(16):
            for x in range(16):
                p = src["px"][y][x]
                if not p[3]: continue
                k = key(p)
                if k == "#222222":
                    # Silhouette edge = solid dark-purple rim; inner dark = deep, see-through magenta.
                    img["px"][y][x] = hexc("#4b1060", 235) if edge(src, x, y) else hexc("#7a1f8f", 120)
                else:
                    c, a = body[k]; img["px"][y][x] = hexc(c, a)
        ty = top_row(src)
        # Eyes: two glassy white dots with dark pupils (opaque, so they read through the jelly).
        for ex in (5, 9):
            put(img, ex, ty + 3, "#fff3ff"); put(img, ex + 1, ty + 3, "#fff3ff")
            put(img, ex + 1, ty + 4, "#2a0a35")
        # Shine on the upper left and a few drifting bubbles.
        put(img, 4, ty + 1, "#ffffff"); put(img, 5, ty + 1, "#ffe6fb")
        for bx, by in bubbles[f]:
            if opaque(src, bx, by) and not edge(src, bx, by): put(img, bx, by, "#ffd6fa")
        names.append(save(img, "gulper_anim_f%d" % f))
    return names


def gulper_preview(path, names):
    """4x sheet: the 4 frames over a floor tile, then 3 sizes, then a one with a swallowed goblin inside."""
    cell = 40
    sheet = P.blank(cell * 4 + 2, cell * 2 + 2, hexc("#2a2230"))
    floor = frame("floor_1")
    for r in range(2):
        for c in range(4):
            P.paste(sheet, floor, 1 + c * cell + 12, 1 + r * cell + 24)
            P.paste(sheet, floor, 1 + c * cell + 12 + 16 - 16, 1 + r * cell + 8)
    for i, n in enumerate(names):
        im = P.read(OUT + n + ".png")
        P.paste(sheet, im, 1 + i * cell + 12, 1 + cell - 17)
    # Row 2: sizes 1x, 1.5x, 2x, and the 1x one with a swallowed goblin drawn faint inside.
    base = P.read(OUT + names[0] + ".png")
    for i, k in enumerate((1, 1.5, 2)):
        im = P.scale_nearest(base, k)
        P.paste(sheet, im, 1 + i * cell + (cell - im["w"]) // 2, 1 + cell + cell - im["h"] - 1)
    inner = P.scale_nearest(frame("goblin_idle_anim_f0"), 0.5)
    for row in inner["px"]:
        for px in row:
            if px[3]: px[3] = 90
    x0 = 1 + 3 * cell + 12
    P.paste(sheet, base, x0, 1 + cell + cell - 17)
    P.paste(sheet, inner, x0 + 4, 1 + cell + cell - 13)
    P.write(path, P.scale_nearest(sheet, 4))


def preview(path, groups):
    """Sheet: one row per enemy, frames at 1x, drawn 4x, on a dark floor color."""
    cell = 26
    rows = [g for g in groups]
    width = max(len(g[1]) for g in rows) * cell + 2
    sheet = P.blank(width, len(rows) * cell + 2 + cell, hexc("#2a2230"))
    for r, (label, names, scale) in enumerate(rows):
        for i, n in enumerate(names):
            im = P.read(OUT + n + ".png")
            if scale != 1: im = P.scale_nearest(im, scale)
            P.paste(sheet, im, 1 + i * cell + (cell - im["w"]) // 2, 1 + r * cell + cell - im["h"] - 1)
    # Extra row: slime sizes 1.5x / 1x / 0.6x and the closed (disguised) mimic.
    y = len(rows) * cell + 1
    x = 1
    for s in (1.5, 1, 0.6):
        im = P.scale_nearest(P.read(OUT + "splitter_slime_anim_f0.png"), s)
        P.paste(sheet, im, x + (cell - im["w"]) // 2, y + cell - im["h"] - 1); x += cell
    P.paste(sheet, frame("chest_full_open_anim_f0"), x + 5, y + cell - 17)
    P.write(path, P.scale_nearest(sheet, 4))


if __name__ == "__main__":
    slime, mim, gob, wr, gul = splitter_slime(), mimic(), powder_goblin(), wraith(), gulper()
    print("Wrote %d frames to chars/" % len(slime + mim + gob + wr + gul))
    if len(sys.argv) > 2 and sys.argv[1] == "preview":
        preview(sys.argv[2], [("slime", slime, 1), ("mimic", mim, 1), ("goblin", gob, 1), ("wraith", wr, 1), ("gulper", gul, 1)])
        print("Preview:", sys.argv[2])
    if len(sys.argv) > 2 and sys.argv[1] == "gulper":
        gulper_preview(sys.argv[2], gul)
        print("Gulper preview:", sys.argv[2])
