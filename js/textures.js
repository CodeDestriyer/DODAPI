// ============================================================
// textures.js — РИСУЕМ ПИКСЕЛЬНЫЕ ТЕКСТУРЫ КОДОМ
// Никаких картинок из чужих игр: каждая плитка 16×16 рисуется
// случайным «шумом» вокруг своего цвета. Все плитки — в одной
// длинной картинке (атласе), чтобы видеокарте было проще.
// ============================================================

const TILE = 16;

// Случайные числа «с зерном»: одинаковое зерно — одинаковая картинка у всех игроков
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Слегка осветлить/затемнить цвет [r,g,b]
function shade(rgb, k) {
  return `rgb(${Math.min(255, rgb[0] * k) | 0},${Math.min(255, rgb[1] * k) | 0},${Math.min(255, rgb[2] * k) | 0})`;
}

// Описание каждой плитки: функция, которая рисует её в квадрат 16×16
const TILE_PAINTERS = {
  grass_top:  (p) => p.noise([86, 168, 62], 0.18),
  grass_side: (p) => { p.noise([134, 96, 67], 0.2); p.noiseRect(0, 0, 16, 4, [86, 168, 62], 0.18); p.drips([86, 168, 62], 4); },
  dirt:       (p) => p.noise([134, 96, 67], 0.22),
  stone:      (p) => { p.noise([122, 122, 126], 0.16); p.blobs([98, 98, 102], 7); },
  wool_r:     (p) => { p.noise([200, 52, 52], 0.1); p.weave(); },
  wool_b:     (p) => { p.noise([52, 90, 200], 0.1); p.weave(); },
  planks:     (p) => p.planks([168, 128, 78]),
  hard:       (p) => { p.noise([222, 216, 160], 0.12); p.blobs([196, 190, 132], 6); },
  bed_r_top:  (p) => { p.noise([200, 45, 45], 0.08); p.noiseRect(0, 0, 16, 5, [240, 240, 240], 0.05); },
  bed_r_side: (p) => { p.planks([150, 110, 66]); p.noiseRect(0, 0, 16, 9, [200, 45, 45], 0.08); },
  bed_b_top:  (p) => { p.noise([45, 85, 200], 0.08); p.noiseRect(0, 0, 16, 5, [240, 240, 240], 0.05); },
  bed_b_side: (p) => { p.planks([150, 110, 66]); p.noiseRect(0, 0, 16, 9, [45, 85, 200], 0.08); },
  iron_pad:   (p) => { p.noise([200, 200, 205], 0.08); p.frame([150, 150, 156]); },
  gold_pad:   (p) => { p.noise([235, 196, 60], 0.1); p.frame([190, 150, 30]); },
  shop_top:   (p) => { p.planks([150, 110, 66]); p.frame([100, 70, 40]); },
  shop_side:  (p) => { p.planks([150, 110, 66]); p.noiseRect(6, 5, 4, 5, [240, 200, 60], 0.05); p.frame([100, 70, 40]); },
  base:       (p) => { p.noise([90, 90, 96], 0.1); p.frame([60, 60, 66]); },
};
const TILE_NAMES = Object.keys(TILE_PAINTERS);
const TILE_INDEX = {};
TILE_NAMES.forEach((n, i) => (TILE_INDEX[n] = i));

// Создаёт атлас и возвращает { canvas, texture }
function buildAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE * TILE_NAMES.length;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d');

  TILE_NAMES.forEach((name, i) => {
    const rnd = mulberry32(1000 + i * 77);
    const ox = i * TILE;
    const px = (x, y, color) => { ctx.fillStyle = color; ctx.fillRect(ox + x, y, 1, 1); };
    // Набор «кисточек» для рисования плитки
    const p = {
      noise(rgb, amount) { p.noiseRect(0, 0, 16, 16, rgb, amount); },
      noiseRect(x0, y0, w, h, rgb, amount) {
        for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++)
          px(x, y, shade(rgb, 1 - amount + rnd() * amount * 2));
      },
      drips(rgb, y0) { // травинки, свисающие на бок блока
        for (let x = 0; x < 16; x++) if (rnd() < 0.45) px(x, y0, shade(rgb, 0.9 + rnd() * 0.2));
      },
      blobs(rgb, count) {
        for (let i = 0; i < count; i++) {
          const bx = (rnd() * 15) | 0, by = (rnd() * 15) | 0;
          px(bx, by, shade(rgb, 1)); px(bx + 1, by, shade(rgb, 0.95)); px(bx, by + 1, shade(rgb, 1.05));
        }
      },
      weave() { // лёгкий узор «ткани»
        for (let y = 0; y < 16; y += 4) for (let x = 0; x < 16; x++)
          if ((x + y / 4) % 3 === 0) { ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(ox + x, y, 1, 1); }
      },
      planks(rgb) {
        p.noise(rgb, 0.08);
        for (let y = 3; y < 16; y += 4) for (let x = 0; x < 16; x++) px(x, y, shade(rgb, 0.68));
        for (let row = 0; row < 4; row++) { // стыки досок
          const x = ((rnd() * 16) | 0);
          for (let y = row * 4; y < row * 4 + 3; y++) px(x, y, shade(rgb, 0.75));
        }
      },
      frame(rgb) {
        for (let i = 0; i < 16; i++) { px(i, 0, shade(rgb, 1)); px(i, 15, shade(rgb, 1)); px(0, i, shade(rgb, 1)); px(15, i, shade(rgb, 1)); }
      },
    };
    TILE_PAINTERS[name](p);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return { canvas, texture };
}

// Картинка одной плитки (для иконок в интерфейсе)
function tileDataURL(atlasCanvas, tileName) {
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  c.getContext('2d').drawImage(atlasCanvas, TILE_INDEX[tileName] * TILE, 0, TILE, TILE, 0, 0, TILE, TILE);
  return c.toDataURL();
}
