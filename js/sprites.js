// Loads individual frame PNGs from DungeonTileset II and draws them.
const Sprites = (() => {
  const BASE = "dt2/0x72_DungeonTilesetII_v1.7/frames/";
  // Remixed creatures made by tools/remix.py live in chars/ (same naming as the pack).
  const CHARS = ["splitter_slime_", "mimic_", "powder_goblin_", "powder_bomb_", "wraith_", "gulper_", "phantom_", "worm_", "spider_"];
  const fileOf = name => (CHARS.some(c => name.startsWith(c)) ? "chars/" : BASE) + name + ".png";
  const cache = {};

  // Named regions on sprite sheets (Dungeon Tileset II Extended).
  const SHEETS = { dtx: "dtx/v1.1/dungeontileset-extended.png" };
  const REGIONS = {
    arch_door_closed: ["dtx", 239, 224, 34, 32],
    arch_door_open:   ["dtx", 190, 224, 34, 32],
    side_door_closed: ["dtx", 142, 256, 21, 32],
    side_door_open:   ["dtx", 142, 288, 21, 32],
    gold_bag:         ["dtx", 320, 304, 16, 16]
  };
  for (let i = 0; i < 8; i++) {
    REGIONS["torch_f" + i]   = ["dtx", 128 + 16 * i, 352, 16, 24];
    REGIONS["brazier_f" + i] = ["dtx", 128 + 16 * i, 400, 16, 24];
  }
  // Creatures whose files are named "<key>_anim_fN" (one animation only).
  const SINGLE = new Set(["ice_zombie", "muddy", "swampy", "necromancer", "slug", "tiny_slug", "necromancer_frost", "splitter_slime", "gulper", "phantom", "worm", "worm_mound", "spider", "spider_egg"]);
  // Recolored creatures: key -> [base key, tint color]. Frames are tinted copies.
  const TINTED = { necromancer_frost: ["necromancer", "rgba(70,160,255,0.6)"] };
  const tintedBase = name => { for (const k in TINTED) if (name.startsWith(k + "_")) return [TINTED[k][0] + name.slice(k.length), TINTED[k][1]]; return null; };

  function load(key, src) {
    if (!cache[key]) { const i = new Image(); i.src = src; cache[key] = i; }
    return cache[key];
  }
  // Cached recolored copy of a frame: color "source-atop" over the sprite
  // (tint), or a solid silhouette (for outlines). Returns null until loaded.
  const variants = {};
  function variant(name, color, solid) {
    const key = name + "|" + color + "|" + (solid ? 1 : 0);
    if (variants[key]) return variants[key];
    const base = img(name);
    if (!base.complete || !base.naturalWidth || REGIONS[name] || typeof document === "undefined") return null;
    const c = document.createElement("canvas"), w = base.naturalWidth, h = base.naturalHeight;
    c.width = w; c.height = h;
    const x = c.getContext("2d");
    if (!x) return null;
    x.drawImage(base, 0, 0);
    x.globalCompositeOperation = "source-atop"; x.fillStyle = color; x.fillRect(0, 0, w, h);
    if (solid) { x.globalAlpha = 1; x.fillRect(0, 0, w, h); }
    c.complete = true; c.naturalWidth = w; c.naturalHeight = h;
    return (variants[key] = c);
  }

  function img(name) {
    const tb = tintedBase(name);
    if (tb) return variant(tb[0], tb[1]) || load(tb[0], fileOf(tb[0]));
    const reg = REGIONS[name];
    if (reg) return load("sheet:" + reg[0], SHEETS[reg[0]]);
    return load(name, fileOf(name));
  }

  // anim: "idle" | "run" | "hit". i: frame counter (wraps at 4).
  function frameName(key, anim, i) {
    if (SINGLE.has(key)) return `${key}_anim_f${i % 4}`;
    if (anim === "hit") return `${key}_hit_anim_f0`;
    return `${key}_${anim}_anim_f${i % 4}`;
  }

  function preload(names) {
    names = names.map(n => { const tb = tintedBase(n); return tb ? tb[0] : n; });
    const uniq = [...new Set(names.map(n => REGIONS[n] ? "sheet:" + REGIONS[n][0] : n))];
    const byKey = Object.fromEntries(names.map(n => [REGIONS[n] ? "sheet:" + REGIONS[n][0] : n, n]));
    return Promise.all(uniq.map(k => byKey[k]).map(n => new Promise(res => {
      const i = img(n);
      if (i.complete && i.naturalWidth) return res();
      i.onload = res;
      i.onerror = () => { console.warn("Missing sprite:", n); res(); };
    })));
  }

  // Draw a sprite anchored at (x, y). ax/ay: anchor (0..1), default bottom-center.
  // tint: color laid over the sprite. outline: 1 px outline in that color.
  function draw(ctx, name, x, y, o = {}) {
    if (o.outline) {
      const sil = variant(name, o.outline, true);
      if (sil) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]])
        drawImg(ctx, sil, name, x + dx, y + dy, Object.assign({}, o, { outline: null, tint: null }));
    }
    const im = (o.tint && variant(name, o.tint)) || img(name);
    drawImg(ctx, im, name, x, y, o);
  }
  function drawImg(ctx, im, name, x, y, o) {
    if (!im.complete || !im.naturalWidth) return;
    const { flip = false, rot = 0, ax = 0.5, ay = 1, alpha = 1, scale = 1 } = o;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(x), Math.round(y));
    if (rot) ctx.rotate(rot);
    if (scale !== 1) ctx.scale(scale, scale);
    if (flip) ctx.scale(-1, 1);
    const reg = REGIONS[name];
    if (reg) {
      const [, sx, sy, w, h] = reg;
      ctx.drawImage(im, sx, sy, w, h, -Math.round(w * ax), -Math.round(h * ay), w, h);
    } else {
      ctx.drawImage(im, -Math.round(im.naturalWidth * ax), -Math.round(im.naturalHeight * ay));
    }
    ctx.restore();
  }

  return { frameName, preload, draw };
})();
