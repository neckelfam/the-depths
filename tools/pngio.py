"""Tiny stdlib-only PNG reader/writer for 8-bit RGBA / RGB / palette PNGs
(non-interlaced). Images are dicts: {"w", "h", "px": list of rows of [r,g,b,a]}.
Used by tools/remix.py (no Pillow needed)."""
import struct, zlib


def read(path):
    data = open(path, "rb").read()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", path + " is not a PNG"
    pos, idat, plte, trns = 8, b"", None, None
    while pos < len(data):
        ln, typ = struct.unpack(">I4s", data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + ln]
        pos += 12 + ln
        if typ == b"IHDR":
            w, h, depth, ctype, _, _, interlace = struct.unpack(">IIBBBBB", body)
            assert depth == 8 and interlace == 0, path + ": only 8-bit non-interlaced PNGs"
        elif typ == b"PLTE": plte = body
        elif typ == b"tRNS": trns = body
        elif typ == b"IDAT": idat += body
        elif typ == b"IEND": break
    bpp = {6: 4, 2: 3, 3: 1, 4: 2, 0: 1}[ctype]
    raw = zlib.decompress(idat)
    stride = w * bpp
    rows, prev, i = [], bytearray(stride), 0
    for _ in range(h):
        f = raw[i]; line = bytearray(raw[i + 1:i + 1 + stride]); i += 1 + stride
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0
            b = prev[x]
            c = prev[x - bpp] if x >= bpp else 0
            if f == 1: line[x] = (line[x] + a) & 255
            elif f == 2: line[x] = (line[x] + b) & 255
            elif f == 3: line[x] = (line[x] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - c; pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(line); prev = line
    px = []
    for line in rows:
        row = []
        for x in range(w):
            if ctype == 6: row.append(list(line[x * 4:x * 4 + 4]))
            elif ctype == 2: row.append(list(line[x * 3:x * 3 + 3]) + [255])
            elif ctype == 4: g = line[x * 2]; row.append([g, g, g, line[x * 2 + 1]])
            elif ctype == 0: g = line[x]; row.append([g, g, g, 255])
            else:
                k = line[x]
                row.append(list(plte[k * 3:k * 3 + 3]) + [trns[k] if trns and k < len(trns) else 255])
        px.append(row)
    return {"w": w, "h": h, "px": px}


def write(path, img):
    w, h = img["w"], img["h"]
    raw = bytearray()
    for row in img["px"]:
        raw.append(0)
        for p in row: raw.extend(bytes(max(0, min(255, int(v))) for v in p))
    def chunk(t, b): return struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b) & 0xffffffff)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b""))


def blank(w, h, color=(0, 0, 0, 0)):
    return {"w": w, "h": h, "px": [[list(color) for _ in range(w)] for _ in range(h)]}


def crop(img, x, y, w, h):
    return {"w": w, "h": h, "px": [[list(img["px"][y + j][x + i]) for i in range(w)] for j in range(h)]}


def paste(dst, src, x, y):
    """Alpha-composite src onto dst at (x, y)."""
    for j in range(src["h"]):
        for i in range(src["w"]):
            X, Y = x + i, y + j
            if not (0 <= X < dst["w"] and 0 <= Y < dst["h"]): continue
            s = src["px"][j][i]
            if s[3] == 0: continue
            d = dst["px"][Y][X]
            a = s[3] / 255
            if a >= 1 or d[3] == 0: dst["px"][Y][X] = list(s); continue
            out_a = a + d[3] / 255 * (1 - a)
            dst["px"][Y][X] = [round((s[k] * a + d[k] * d[3] / 255 * (1 - a)) / out_a) for k in range(3)] + [round(out_a * 255)]


def scale_nearest(img, f):
    w, h = max(1, round(img["w"] * f)), max(1, round(img["h"] * f))
    return {"w": w, "h": h, "px": [[list(img["px"][min(img["h"] - 1, int(j / f))][min(img["w"] - 1, int(i / f))])
                                    for i in range(w)] for j in range(h)]}
