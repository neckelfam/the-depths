// Loads individual frame PNGs from DungeonTileset II and draws them.
const Sprites = (() => {
  const BASE = "dt2/0x72_DungeonTilesetII_v1.7/frames/";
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
  const SINGLE = new Set(["ice_zombie", "muddy", "swampy", "necromancer", "slug", "tiny_slug"]);

  function load(key, src) {
    if (!cache[key]) { const i = new Image(); i.src = src; cache[key] = i; }
    return cache[key];
  }
  function img(name) {
    const reg = REGIONS[name];
    if (reg) return load("sheet:" + reg[0], SHEETS[reg[0]]);
    return load(name, BASE + name + ".png");
  }

  // anim: "idle" | "run" | "hit". i: frame counter (wraps at 4).
  function frameName(key, anim, i) {
    if (SINGLE.has(key)) return `${key}_anim_f${i % 4}`;
    if (anim === "hit") return `${key}_hit_anim_f0`;
    return `${key}_${anim}_anim_f${i % 4}`;
  }

  function preload(names) {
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
  function draw(ctx, name, x, y, o = {}) {
    const im = img(name);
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
