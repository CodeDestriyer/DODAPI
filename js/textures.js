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

// То же, но возвращает массив [r,g,b] (чтобы передать в другую кисточку)
function shade3(rgb, k) { return rgb.map((c) => Math.min(255, c * k)); }

// Описание каждой плитки: функция, которая рисует её в квадрат 16×16
const TILE_PAINTERS = {
  grass_top:  (p) => p.noise([86, 168, 62], 0.18),
  grass_side: (p) => { p.noise([134, 96, 67], 0.2); p.noiseRect(0, 0, 16, 4, [86, 168, 62], 0.18); p.drips([86, 168, 62], 4); },
  dirt:       (p) => p.noise([134, 96, 67], 0.22),
  // Тропинка: притоптанная светло-коричневая земля с камешками. Бок блока ниже на 1/16,
  // поэтому видны ряды 1–15: полоска тропинки — в рядах 1–3, дальше обычная земля.
  path_top:   (p) => { p.noise([150, 116, 70], 0.12); p.blobs([122, 92, 56], 6); p.blobs([170, 140, 96], 4); },
  path_side:  (p) => { p.noise([134, 96, 67], 0.2); p.noiseRect(0, 1, 16, 3, [150, 116, 70], 0.12); p.drips([150, 116, 70], 4); },
  stone:      (p) => { p.noise([122, 122, 126], 0.16); p.blobs([98, 98, 102], 7); },
  bedrock:    (p) => { p.noise([70, 70, 74], 0.3); p.blobs([32, 32, 34], 14); p.blobs([118, 118, 122], 6); },
  wool_r:     (p) => { p.noise([200, 52, 52], 0.1); p.weave(); },
  wool_b:     (p) => { p.noise([52, 90, 200], 0.1); p.weave(); },
  planks:     (p) => p.planks([168, 128, 78]),
  hard:       (p) => p.bricks([138, 138, 142], [92, 92, 96]), // каменные кирпичики (v0.34)
  // Кровать — половинка блока. Верх: изголовье с подушкой и изножье с отворотом одеяла.
  // У красной подушка сверху картинки, у синей (она зеркальная) — снизу.
  bed_r_head: (p) => p.bedTop([200, 45, 45], 'top'),
  bed_r_foot: (p) => p.bedTop([200, 45, 45], null),
  bed_b_head: (p) => p.bedTop([45, 85, 200], 'bottom'),
  bed_b_foot: (p) => p.bedTop([45, 85, 200], null),
  // Бок: видна нижняя часть картинки (ряды 7–15): одеяло, под ним деревянная рама с ножками
  bed_r_side: (p) => p.bedSide([200, 45, 45]),
  bed_b_side: (p) => p.bedSide([45, 85, 200]),
  gold_pad:   (p) => { p.noise([235, 196, 60], 0.1); p.frame([190, 150, 30]); },
  // Армейский сундук: оливковый металл, тёмные оковки по углам, защёлка, трафаретная надпись
  chest_top:    (p) => { p.noise([92, 106, 60], 0.07); p.frame([54, 60, 40]); p.noiseRect(5, 7, 6, 2, [44, 46, 40], 0.1); p.rivets([150, 150, 140]); },
  chest_side:   (p) => p.armyBox([92, 106, 60]),
  chest_bottom: (p) => p.noise([60, 68, 42], 0.08),
  base:       (p) => { p.noise([90, 90, 96], 0.1); p.frame([60, 60, 66]); },
  // Ангар: рифлёный металл (светлые и тёмные полосы) с заклёпками сверху и снизу
  metal:      (p) => p.metal([150, 158, 166]),
  trim_r:     (p) => { p.noise([176, 52, 46], 0.08); p.frame([120, 34, 30]); p.rivets([232, 200, 190]); },
  trim_b:     (p) => { p.noise([50, 86, 176], 0.08); p.frame([32, 56, 120]); p.rivets([190, 205, 236]); },
  log_top:    (p) => p.rings([170, 128, 80], [110, 76, 44]),
  log_side:   (p) => p.bark([104, 74, 46]),
  leaves:     (p) => { p.noise([66, 132, 50], 0.22); p.blobs([40, 92, 34], 10); p.blobs([96, 168, 70], 5); },
  crate:      (p) => p.crate([176, 132, 80]),
  lamp:       (p) => { p.noise([255, 222, 120], 0.06); p.noiseRect(4, 4, 8, 8, [255, 246, 200], 0.03); p.frame([70, 70, 76]); },
  // Заброшенная многоэтажка: бетонные панели со швами, копоть, асфальт с трещинами, мешки, бочки
  concrete:   (p) => { p.noise([164, 162, 154], 0.05); p.blobs([150, 148, 140], 4); p.seams([128, 126, 120]); p.streaks([146, 142, 132], 2); },
  concrete_d: (p) => { p.noise([86, 84, 80], 0.2); p.blobs([52, 50, 48], 9); p.streaks([40, 38, 36], 5); p.cracks([30, 28, 26], 2); },
  asphalt:    (p) => { p.noise([64, 64, 68], 0.22); p.blobs([84, 84, 88], 6); p.cracks([34, 34, 36], 2); },
  sandbag:    (p) => p.sandbags([178, 158, 112]),
  sandbag_top:(p) => { p.noise([178, 158, 112], 0.12); p.cracks([132, 114, 76], 2); },
  barrel:     (p) => p.drum([84, 98, 58]),
  barrel_top: (p) => p.lid([84, 98, 58]),
  floor:      (p) => p.tilesFloor([150, 140, 122]),
  // «Окопы» (v0.64): сухая бурая трава, грязь с лужицами, мёртвое серое дерево, колючая проволока
  dead_grass_top:  (p) => { p.noise([118, 104, 66], 0.2); p.blobs([92, 78, 50], 7); p.blobs([140, 126, 84], 4); },
  dead_grass_side: (p) => { p.noise([104, 80, 58], 0.2); p.noiseRect(0, 0, 16, 3, [118, 104, 66], 0.2); p.drips([118, 104, 66], 3); },
  mud:             (p) => { p.noise([84, 66, 48], 0.16); p.blobs([60, 46, 34], 9); p.blobs([70, 74, 76], 3); },
  deadlog_top:     (p) => p.rings([132, 124, 110], [86, 80, 72]),
  deadlog_side:    (p) => { p.bark([96, 90, 82]); p.cracks([52, 48, 44], 2); },
  // проволока: фон прозрачный (атлас пустой, рисуем только саму проволоку) — блок рисуется крестом
  wire:            (p) => p.wire([72, 68, 64], [120, 70, 44]),
  // фланги «Большой Токмачки» (v1.17). Новые плитки — только в конец (зерно плитки зависит от её номера)
  ballast:   (p) => { p.noise([118, 114, 108], 0.25); p.blobs([84, 80, 76], 8); p.blobs([150, 146, 140], 5); },
  // рельсы: щебень, поперёк — две шпалы, вдоль по середине — рельс (два блока рядом — колея)
  rail_top:  (p) => {
    p.noise([112, 106, 98], 0.25); p.blobs([84, 80, 76], 5);
    p.noiseRect(0, 2, 16, 3, [92, 70, 52], 0.15); p.noiseRect(0, 10, 16, 3, [92, 70, 52], 0.15);
    p.noiseRect(7, 0, 2, 16, [150, 150, 152], 0.08); p.noiseRect(9, 0, 1, 16, [96, 74, 60], 0.1);
  },
  // шифер: серые волны вдоль ската
  slate:     (p) => { p.noise([138, 140, 136], 0.08); for (let x = 1; x < 16; x += 4) p.noiseRect(x, 0, 1, 16, [104, 106, 104], 0.08); p.blobs([96, 110, 84], 3); },
  // пашня: борозды
  farm_top:  (p) => { p.noise([108, 80, 56], 0.18); for (let y = 1; y < 16; y += 4) p.noiseRect(0, y, 16, 2, [82, 60, 42], 0.15); p.blobs([92, 128, 64], 4); },
  // город (v1.57): фасады — белый силикатный кирпич (хрущёвки), красный кирпич (старые дома, школа), жёлтая штукатурка (сталинки)
  brick_w:   (p) => { p.bricks([226, 220, 200], [146, 140, 128]); p.streaks([176, 170, 156], 2); },
  brick_r:   (p) => { p.bricks([152, 74, 54], [176, 168, 156]); p.streaks([112, 58, 44], 1); },
  // штукатурка: ровная охра, потёки, трещины и обвалившийся кусок, под ним кирпич
  plaster:   (p) => { p.noise([208, 180, 116], 0.05); p.blobs([222, 198, 140], 4); p.streaks([176, 150, 96], 3); p.cracks([150, 128, 84], 1);
                      if (p.chance() < 0.6) { const x = 2 + ((p.chance() * 9) | 0), y = 4 + ((p.chance() * 8) | 0); p.noiseRect(x, y, 4, 3, [150, 76, 56], 0.12); } },
  // обои: выцветшие вертикальные полосы с ромбиками, снизу грязнее
  wallpaper: (p) => { // бледно-зелёные с цветочком, внизу тёмная панель, местами ободраны до штукатурки
    p.noise([156, 178, 160], 0.04);
    for (let y = 1; y < 12; y += 5) for (let x = (y % 2) * 3 + 1; x < 16; x += 6) {
      p.noiseRect(x, y, 2, 2, [118, 140, 150], 0.05); p.noiseRect(x + 1, y + 2, 1, 1, [96, 128, 96], 0.05);
    }
    p.noiseRect(0, 12, 16, 4, [104, 96, 80], 0.08); p.noiseRect(0, 12, 16, 1, [78, 70, 58], 0.05);
    if (p.chance() < 0.7) p.noiseRect(1 + ((p.chance() * 10) | 0), 2 + ((p.chance() * 6) | 0), 4, 3, [196, 190, 172], 0.06);
  },
  // труба теплотрассы в обмотке: серебристая, по бокам темнее (круглая), стыки обмотки, ржавые пятна и клочья жёлтой стекловаты
  pipe:      (p) => {
    for (let y = 0; y < 16; y++) p.noiseRect(0, y, 16, 1, [176, 178, 170].map((c) => c * (0.72 + 0.32 * Math.sin((y + 0.5) / 16 * Math.PI))), 0.06);
    for (const x of [3, 11]) p.noiseRect(x, 0, 1, 16, [118, 120, 114], 0.08);
    p.blobs([136, 92, 60], 3); p.blobs([206, 176, 96], 2);
  },
  pipe_top:  (p) => { p.noise([184, 186, 178], 0.07); for (const x of [3, 11]) p.noiseRect(x, 0, 1, 16, [124, 126, 120], 0.08); p.blobs([136, 92, 60], 2); },
  // лавочка (половинка блока): сверху — рейки, сбоку видны ряды 8–15: рейка сиденья и чугунные ножки по краям
  bench_top: (p) => { p.noise([150, 110, 66], 0.06); for (const y of [3, 7, 11, 15]) p.noiseRect(0, y, 16, 1, [72, 52, 34], 0.1); },
  bench_side:(p) => { p.noise([150, 110, 66], 0.06); p.noiseRect(0, 11, 16, 5, [44, 40, 36], 0.1); for (const x of [1, 2, 13, 14]) p.noiseRect(x, 11, 1, 5, [86, 86, 90], 0.1); },
  // мусорный бак: зелёный крашеный металл с рёбрами и ржавчиной, крышка темнее
  trash:     (p) => { p.noise([66, 102, 68], 0.08); for (let x = 1; x < 16; x += 5) p.noiseRect(x, 0, 1, 16, [46, 74, 50], 0.08); p.noiseRect(0, 0, 16, 2, [44, 70, 48], 0.08); p.blobs([128, 84, 54], 4); },
  trash_top: (p) => { p.noise([50, 80, 54], 0.08); p.noiseRect(2, 7, 12, 2, [36, 56, 40], 0.08); p.blobs([128, 84, 54], 2); },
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
      wire(steel, rust) { // спираль колючей проволоки: витки-петли, две нитки и колючки; между ними — пусто (прозрачно)
        const c = (k) => (rnd() < 0.35 ? shade(rust, 0.8 + rnd() * 0.4) : shade(steel, k * (0.85 + rnd() * 0.3)));
        for (const cx of [3, 8, 13]) for (let a = 0; a < 28; a++) { // витки
          const t = a / 28 * Math.PI * 2, x = Math.round(cx + Math.cos(t) * 3.2), y = Math.round(8 + Math.sin(t) * 5.5);
          if (x >= 0 && x < 16 && y >= 0 && y < 16) px(x, y, c(1));
        }
        for (const y0 of [4, 12]) for (let x = 0; x < 16; x++) { // нитки вдоль
          const y = y0 + (x % 5 === 0 ? 1 : 0);
          px(x, y, c(0.8));
          if (x % 4 === 1) { px(x, y - 1, c(1.2)); px(x, y + 1, c(1.2)); } // колючки
        }
      },
      bricks(rgb, mortar) { // каменные кирпичики: 4 ряда по 4 пикселя, ряды сдвинуты на полкирпича, между ними шов
        p.noise(rgb, 0.1);
        for (let row = 0; row < 4; row++) {
          const y0 = row * 4, off = row % 2 ? 4 : 0;
          for (let k = 0; k < 2; k++) { // каждый кирпич чуть своего оттенка
            const bx = (off + k * 8) % 16, tone = 0.9 + rnd() * 0.2;
            for (let y = y0; y < y0 + 3; y++) for (let x = bx; x < bx + 7; x++) px(x % 16, y, shade(rgb, tone * (0.94 + rnd() * 0.12)));
            for (let x = bx; x < bx + 7; x++) px(x % 16, y0, shade(rgb, tone * 1.12)); // светлая верхняя кромка
          }
          for (let x = 0; x < 16; x++) px(x, y0 + 3, shade(mortar, 0.95 + rnd() * 0.1));      // горизонтальный шов
          for (const x of [(off + 7) % 16, (off + 15) % 16]) for (let y = y0; y < y0 + 3; y++) px(x, y, shade(mortar, 0.95 + rnd() * 0.1)); // вертикальные
        }
        for (let i = 0; i < 3; i++) { const x = (rnd() * 16) | 0, y = (rnd() * 16) | 0; px(x, y, shade(rgb, 0.7)); } // щербинки
      },
      planks(rgb) {
        p.noise(rgb, 0.08);
        for (let y = 3; y < 16; y += 4) for (let x = 0; x < 16; x++) px(x, y, shade(rgb, 0.68));
        for (let row = 0; row < 4; row++) { // стыки досок
          const x = ((rnd() * 16) | 0);
          for (let y = row * 4; y < row * 4 + 3; y++) px(x, y, shade(rgb, 0.75));
        }
      },
      bedTop(rgb, pillow) {
        p.noise(rgb, 0.07);
        for (let i = 0; i < 16; i++) { px(0, i, shade(rgb, 0.7)); px(15, i, shade(rgb, 0.7)); } // края одеяла
        if (pillow) {
          const y0 = pillow === 'top' ? 1 : 9;
          p.noiseRect(2, y0, 12, 6, [238, 238, 232], 0.04);
          for (let x = 2; x < 14; x++) px(x, pillow === 'top' ? y0 + 6 : y0 - 1, shade(rgb, 0.75)); // складка у подушки
        }
      },
      bedSide(rgb) {
        p.noise(rgb, 0.07);
        for (let x = 0; x < 16; x++) px(x, 7, shade(rgb, 1.15));            // верхний край одеяла
        p.noiseRect(0, 12, 16, 2, [120, 84, 48], 0.08);                     // рама
        p.noiseRect(0, 14, 3, 2, [96, 66, 36], 0.08);                        // ножки
        p.noiseRect(13, 14, 3, 2, [96, 66, 36], 0.08);
        ctx.clearRect(ox + 3, 14, 10, 2); p.noiseRect(3, 14, 10, 2, [70, 50, 30], 0.05); // тень под кроватью
      },
      metal(rgb) {
        p.noise(rgb, 0.05);
        for (let x = 0; x < 16; x++) {
          const k = x % 4 === 0 ? 1.22 : x % 4 === 1 ? 1.08 : x % 4 === 3 ? 0.78 : 1; // волна профлиста
          for (let y = 0; y < 16; y++) px(x, y, shade(rgb, k * (0.96 + rnd() * 0.08)));
        }
        for (let x = 2; x < 16; x += 4) { px(x, 1, shade(rgb, 0.55)); px(x, 14, shade(rgb, 0.55)); } // заклёпки
        px((rnd() * 16) | 0, (rnd() * 16) | 0, 'rgb(150,104,78)'); // пятнышко ржавчины
      },
      armyBox(rgb) { // бок армейского сундука (видно ряды 2–15: он чуть ниже блока)
        p.noise(rgb, 0.06);
        p.noiseRect(0, 2, 16, 2, shade3(rgb, 0.8), 0.05);              // кромка крышки
        for (let x = 0; x < 16; x++) { px(x, 5, shade(rgb, 0.55)); px(x, 4, shade(rgb, 1.15)); } // щель между крышкой и коробом
        p.noiseRect(0, 14, 16, 2, shade3(rgb, 0.6), 0.05);             // низ
        p.noiseRect(0, 2, 2, 14, [58, 60, 54], 0.08);                   // оковки по краям
        p.noiseRect(14, 2, 2, 14, [58, 60, 54], 0.08);
        p.noiseRect(6, 4, 4, 4, [160, 162, 152], 0.06);                 // защёлка
        for (let y = 4; y < 8; y++) { px(6, y, 'rgb(70,70,66)'); px(9, y, 'rgb(70,70,66)'); }
        for (let x = 3; x < 13; x++) if (x % 3 !== 2) { px(x, 10, 'rgb(206,196,150)'); if (rnd() < 0.6) px(x, 11, 'rgb(206,196,150)'); } // трафарет
      },
      rivets(rgb) { for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) px(x, y, shade(rgb, 1)); },
      rings(light, dark) { // спил бревна — годовые кольца
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const d = Math.hypot(x - 7.5, y - 7.5);
          const ring = Math.floor(d * 0.9) % 2 === 0;
          px(x, y, d > 7 ? shade(dark, 0.9 + rnd() * 0.2) : shade(ring ? light : shade3(light, 0.82), 0.95 + rnd() * 0.1));
        }
      },
      bark(rgb) { // кора — вертикальные бороздки
        p.noise(rgb, 0.12);
        for (let i = 0; i < 6; i++) {
          const x = (rnd() * 16) | 0, y0 = (rnd() * 10) | 0, len = 4 + ((rnd() * 8) | 0);
          for (let y = y0; y < Math.min(16, y0 + len); y++) px(x, y, shade(rgb, 0.62));
        }
      },
      crate(rgb) { // ящик: доски, тёмная рамка и диагональная планка
        p.planks(rgb);
        for (let i = 0; i < 16; i++) { px(i, i, shade(rgb, 0.72)); if (i < 15) px(i + 1, i, shade(rgb, 0.85)); }
        for (let i = 0; i < 16; i++) for (const j of [0, 1, 14, 15]) { px(i, j, shade(rgb, 0.6)); px(j, i, shade(rgb, 0.6)); }
        for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]]) px(x, y, 'rgb(70,70,74)'); // гвозди
      },
      seams(rgb) { // шов бетонной панели по нижнему и правому краю
        for (let i = 0; i < 16; i++) { px(i, 15, shade(rgb, 0.95 + rnd() * 0.1)); px(15, i, shade(rgb, 0.95 + rnd() * 0.1)); }
      },
      streaks(rgb, n) { // потёки сверху вниз (дождь, копоть)
        for (let i = 0; i < n; i++) {
          const x = (rnd() * 15) | 0, len = 3 + ((rnd() * 9) | 0);
          for (let y = 0; y < len; y++) px(x, y, shade(rgb, 0.9 + rnd() * 0.2));
        }
      },
      cracks(rgb, n) { // ломаные трещины
        for (let i = 0; i < n; i++) {
          let x = (rnd() * 16) | 0, y = (rnd() * 16) | 0;
          for (let k = 0; k < 9; k++) {
            px(x, y, shade(rgb, 1));
            x = Math.max(0, Math.min(15, x + ((rnd() * 3) | 0) - 1));
            y = Math.max(0, Math.min(15, y + (rnd() < 0.7 ? 1 : 0)));
          }
        }
      },
      sandbags(rgb) { // два ряда мешков, нижний сдвинут на полмешка
        p.noise(shade3(rgb, 0.55), 0.1);
        for (let row = 0; row < 2; row++) {
          const y0 = row * 8, off = row ? 4 : 0;
          for (let b = -1; b < 2; b++) {
            const x0 = b * 8 + off;
            for (let y = y0 + 1; y < y0 + 7; y++) for (let x = x0 + 1; x < x0 + 8; x++) {
              if (x < 0 || x > 15) continue;
              const corner = (y === y0 + 1 || y === y0 + 6) && (x === x0 + 1 || x === x0 + 7); // скруглённые углы
              if (!corner) px(x, y, shade(rgb, (y === y0 + 1 ? 1.12 : y === y0 + 6 ? 0.8 : 1) * (0.92 + rnd() * 0.12)));
            }
          }
        }
      },
      drum(rgb) { // бочка: краска, два обруча, ржавчина
        p.noise(rgb, 0.08);
        for (let x = 0; x < 16; x++) {
          const k = x < 3 ? 0.75 : x > 12 ? 0.8 : x < 6 ? 1.12 : 1; // круглый бок
          for (let y = 0; y < 16; y++) px(x, y, shade(rgb, k * (0.94 + rnd() * 0.12)));
          for (const y of [0, 4, 11, 15]) px(x, y, shade(rgb, 0.62));
        }
        for (let i = 0; i < 9; i++) px((rnd() * 16) | 0, (rnd() * 16) | 0, shade([150, 82, 44], 0.9 + rnd() * 0.3));
      },
      lid(rgb) {
        p.noise(shade3(rgb, 0.7), 0.1);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const d = Math.hypot(x - 7.5, y - 7.5);
          if (d < 7.2) px(x, y, shade(rgb, (d > 6 ? 0.7 : 1) * (0.94 + rnd() * 0.12)));
        }
        p.noiseRect(10, 4, 2, 2, [40, 40, 40], 0.1); // пробка
      },
      tilesFloor(rgb) { // грязная плитка 4×4 с отбитыми кусками
        for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
          const broken = rnd() < 0.15, k = 0.9 + rnd() * 0.2;
          for (let y = ty * 4; y < ty * 4 + 4; y++) for (let x = tx * 4; x < tx * 4 + 4; x++) {
            const grout = x % 4 === 3 || y % 4 === 3;
            px(x, y, broken ? shade([96, 94, 90], 0.85 + rnd() * 0.3) : shade(rgb, (grout ? 0.7 : k) * (0.95 + rnd() * 0.1)));
          }
        }
      },
      chance() { return rnd(); }, // случайное число плитки (для «иногда»)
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

// Пиксельные иконки предметов для хотбара (того же цвета, что и 3D-модель в руке)
const _iconCache = {};
function itemIconURL(kind, tier) {
  const key = kind + tier;
  if (_iconCache[key]) return _iconCache[key];
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const ctx = c.getContext('2d');
  const px = (x, y, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, 1, 1); };
  const hex = (n, k = 1) => { const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return shade([r, g, b], k); };
  if (kind === 'gun') {
    // пистолет боком: ствол вправо, рукоять вниз-влево, тёмный контур
    const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c); };
    fill(3, 4, 14, 6, '#4a4d54');   // затвор
    fill(3, 4, 14, 4, '#6a6e76');   // блик сверху
    fill(13, 3, 13, 3, '#2a2c30');  // мушка
    fill(3, 7, 12, 7, '#34363b');   // рамка
    fill(3, 8, 6, 13, '#5a3b26');   // рукоять
    fill(4, 9, 5, 12, '#7a5236');   // накладка
    fill(7, 8, 8, 9, '#34363b');    // скоба
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'ak') {
    // автомат боком: приклад слева, дуло справа, изогнутый рыжий магазин вниз-вперёд, тёмный контур
    const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c); };
    const dots = (list, c) => list.forEach(([x, y]) => px(x, y, c));
    fill(0, 6, 3, 8, '#9a5428'); fill(0, 9, 1, 9, '#9a5428');   // деревянный приклад, затыльник чуть ниже
    fill(0, 6, 3, 6, '#b8693a');                                // блик на прикладе
    fill(4, 5, 9, 7, '#3a3c41');                                // ствольная коробка
    fill(4, 5, 9, 5, '#5a5d65');                                // крышка сверху
    px(9, 4, '#2a2c30');                                        // целик
    fill(10, 6, 12, 7, '#9a5428'); fill(10, 5, 12, 5, '#6e3818'); // цевьё снизу и сверху
    fill(13, 6, 15, 6, '#2a2c30'); px(13, 5, '#3a3c41');        // ствол и газовая трубка
    fill(14, 4, 14, 5, '#2a2c30');                              // мушка
    dots([[7, 8], [8, 8], [7, 9], [8, 9], [8, 10], [9, 10], [9, 11], [10, 11]], '#7a3518'); // магазин
    dots([[8, 8], [8, 10], [9, 11]], '#94481f');                // рёбрышки магазина
    dots([[5, 8], [4, 9], [5, 9], [4, 10]], '#6e3818');        // пистолетная рукоять
    px(6, 8, '#2a2c30');                                        // спусковая скоба
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'rpg') {
    // РПГ боком: оливковая труба по диагонали-горизонтали, слева раструб, справа тёмная боеголовка, снизу рукояти
    const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c); };
    fill(0, 5, 1, 9, '#3f4823');    // раструб сзади
    fill(2, 6, 10, 8, '#55602f');   // труба
    fill(2, 6, 10, 6, '#6b7840');   // блик
    fill(5, 6, 5, 8, '#3f4823');    // хомут
    fill(11, 5, 13, 9, '#2a2c30');  // боеголовка
    fill(11, 5, 13, 5, '#41444b');
    fill(14, 6, 14, 8, '#2a2c30');
    px(15, 7, '#18191b');           // носик
    fill(6, 4, 8, 5, '#2a2c30');    // прицел
    fill(4, 9, 5, 11, '#6e3818');   // рукоять
    fill(8, 9, 8, 10, '#6e3818');   // передняя рукоять
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'shahed') {
    // шахед сверху (v1.16): треугольное крыло носом вверх, кили на концах, тёмный нос и винт сзади
    for (let y = 2; y <= 13; y++) {
      const half = Math.round((y - 2) * 6.5 / 11);           // к хвосту крыло шире
      for (let x = 8 - half - 1; x <= 7 + half + 1; x++) if (x >= 0 && x < 16) px(x, y, (x + y) % 2 ? '#b9bab2' : '#adaea6');
    }
    for (let y = 1; y <= 13; y++) { px(7, y, '#8e8f88'); px(8, y, '#8e8f88'); } // корпус
    px(7, 0, '#55564f'); px(8, 0, '#55564f'); px(7, 1, '#55564f'); px(8, 1, '#55564f'); // нос
    for (const x of [0, 1, 14, 15]) { px(x, 12, '#7a7b74'); px(x, 13, '#7a7b74'); }   // кили
    for (let x = 5; x <= 10; x++) px(x, 14, '#2a2b28');                               // винт
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'fpv') {
    // FPV-дрон сверху: рама крестом, 4 круглых пропеллера по углам, в середине корпус, снизу торчит оливковая боеголовка
    const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c); };
    for (let i = 3; i <= 12; i++) { px(i, i, '#2a2c30'); px(15 - i, i, '#2a2c30'); } // лучи рамы
    for (const [cx, cy] of [[3, 3], [12, 3], [3, 12], [12, 12]]) {               // пропеллеры
      fill(cx - 2, cy - 1, cx + 2, cy + 1, '#8a8e96'); fill(cx - 1, cy - 2, cx + 1, cy + 2, '#8a8e96');
      fill(cx - 1, cy - 1, cx + 1, cy + 1, '#5a5e66'); px(cx, cy, '#1e2024');
    }
    fill(6, 5, 9, 10, '#3a3d44');   // корпус
    fill(6, 5, 9, 5, '#d0a020');    // жёлтая стяжка батареи
    fill(7, 1, 8, 5, '#55602f');    // боеголовка вперёд (вверх на иконке)
    fill(7, 0, 8, 0, '#2a2c30');
    px(7, 9, '#c84030'); px(8, 9, '#c84030'); // огонёк сзади
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'binoc' || kind === 'smoke') {
    // v0.84: бинокль — две трубы с линзами; дымовая граната — серо-зелёный цилиндр с белой полосой, рычагом и кольцом
    const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c); };
    if (kind === 'binoc') {
      fill(1, 5, 6, 13, '#2e3329'); fill(9, 5, 14, 13, '#2e3329');  // трубы
      fill(1, 5, 6, 6, '#454b3c'); fill(9, 5, 14, 6, '#454b3c');    // блик сверху
      fill(2, 10, 5, 12, '#3d6a8a'); fill(10, 10, 13, 12, '#3d6a8a'); // линзы
      px(2, 10, '#8fc0e0'); px(10, 10, '#8fc0e0');
      fill(7, 7, 8, 9, '#1c1e1a');                                    // перемычка
      fill(2, 3, 5, 4, '#151714'); fill(10, 3, 13, 4, '#151714');    // окуляры
    } else {
      fill(4, 4, 11, 14, '#5b6048');  // корпус
      fill(4, 4, 5, 14, '#6d735a');   // блик слева
      fill(4, 8, 11, 9, '#e8e8e0');   // белая полоса
      fill(6, 1, 9, 3, '#2a2c30');    // крышка-запал
      fill(12, 3, 12, 11, '#8a8c88'); // рычаг
      px(3, 1, '#b0b2ae'); px(4, 0, '#b0b2ae'); px(5, 1, '#b0b2ae'); px(4, 2, '#b0b2ae'); // кольцо
    }
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'frag') {
    // осколочная граната (v1.58): тёмно-оливковое яйцо в клетку насечек, сверху запал, рычаг и кольцо, тёмный контур
    for (let y = 3; y < 16; y++) for (let x = 0; x < 16; x++) {
      const dx = (x - 7.5) / 4.6, dy = (y - 9.5) / 5.8, r = dx * dx + dy * dy;
      if (r > 1) continue;
      const groove = (y === 7 || y === 11) || x === 6 || x === 9;
      px(x, y, groove ? '#2c321c' : x < 6 ? '#5a6638' : '#48522c');
    }
    for (let y = 1; y <= 3; y++) for (let x = 6; x <= 9; x++) px(x, y, '#5c5e58'); // запал
    for (let y = 2; y <= 10; y++) px(12, y, '#8a8c88');                            // рычаг
    px(3, 1, '#b0b2ae'); px(4, 0, '#b0b2ae'); px(5, 1, '#b0b2ae'); px(4, 2, '#b0b2ae'); // кольцо
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'mine') {
    // мина (v1.35): оливковый круглый «блин» сбоку-сверху, тёмный взрыватель посередине, тёмный контур
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const dx = (x - 7.5) / 7, dy = (y - 8.5) / 4.6, r = dx * dx + dy * dy;
      if (r <= 1) px(x, y, y < 8 ? '#5a6038' : y < 11 ? '#4a4f2e' : '#3a3e24');
    }
    for (let x = 2; x <= 13; x++) px(x, 8, '#33361f');                         // кант
    for (let y = 5; y <= 7; y++) for (let x = 6; x <= 9; x++) px(x, y, '#24261f'); // взрыватель
    px(6, 5, '#55584f');
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'medkit') {
    // аптечка: оливковая сумка с белым крестом, ручка сверху, тёмный контур
    const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c); };
    fill(5, 2, 10, 2, '#22261a');   // ручка дугой
    px(5, 3, '#22261a'); px(10, 3, '#22261a');
    fill(1, 4, 14, 13, '#4f5a2c');  // корпус
    fill(1, 4, 14, 5, '#3c4522');   // крышка
    fill(1, 4, 14, 4, '#66733a');   // блик
    fill(1, 13, 14, 13, '#3c4522'); // дно в тени
    fill(6, 6, 9, 12, '#f0f0ea');   // крест: стойка
    fill(4, 8, 11, 10, '#f0f0ea');  //   перекладина
    px(2, 5, '#8a8a80'); px(13, 5, '#8a8a80'); // застёжки
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'ammo') {
    // три латунных патрона стоймя: медная пуля сверху, латунная гильза, тёмное донце, контур
    const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c); };
    [[2, 4], [7, 2], [12, 5]].forEach(([x, top]) => {
      fill(x, top, x + 1, top, '#b0603a');            // кончик пули
      fill(x - 1, top + 1, x + 2, top + 3, '#c8784a'); // пуля
      px(x - 1, top + 1, '#e0a07a');                  // блик на пуле
      fill(x - 1, top + 4, x + 2, 12, '#d8b040');      // гильза
      fill(x - 1, top + 4, x - 1, 12, '#f2d870');      // блик на гильзе
      fill(x + 2, top + 4, x + 2, 12, '#a88420');      // тень на гильзе
      fill(x - 1, 13, x + 2, 13, '#8a6a18');           // донце
    });
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'soldier' || kind === 'medic' || kind === 'uav') {
    // рядовой по пояс: каска с полосой команды (tier — номер команды), лицо, камуфляж, автомат поперёк груди.
    // Медик (v0.80) — то же, но на каске белый круг с красным крестом и белые повязки на рукавах
    const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c); };
    const team = '#' + TEAMS[tier].color.toString(16).padStart(6, '0');
    const look = CAMO[tier], camo = '#' + look.base.toString(16).padStart(6, '0');
    const spot = (i) => '#' + look.spots[i].toString(16).padStart(6, '0');
    fill(4, 1, 11, 2, '#4a5230'); fill(3, 3, 12, 4, '#4a5230');   // каска
    fill(3, 4, 12, 4, team);                                       // полоса команды
    fill(2, 5, 13, 5, '#3a4024');                                  // поля каски
    fill(4, 6, 11, 9, '#e0b48a');                                  // лицо
    px(5, 7, '#2a2018'); px(10, 7, '#2a2018');                     // глаза
    fill(7, 8, 8, 8, '#c08a64');                                   // нос
    fill(6, 9, 9, 9, '#b07050');                                   // рот
    fill(1, 10, 14, 15, camo);                                     // плечи и грудь в камуфляже
    [[2, 11], [5, 13], [11, 11], [13, 14], [8, 15], [3, 14]].forEach(([x, y], i) => { px(x, y, spot(i % 3)); px(x + 1, y, spot(i % 3)); });
    fill(1, 11, 2, 12, team); fill(13, 11, 14, 12, team);          // повязки на рукавах
    fill(3, 12, 13, 13, '#2a2c30');                                // автомат поперёк груди
    fill(2, 12, 4, 13, '#9a5428');                                 // приклад
    fill(9, 14, 10, 15, '#7a3518');                                // магазин
    if (kind === 'uav') { // оператор БПЛА: FPV-очки на глазах и антенна рации над плечом
      fill(4, 6, 11, 8, '#18191c');
      fill(5, 7, 6, 7, '#5a7ab0'); fill(9, 7, 10, 7, '#5a7ab0');
      fill(13, 1, 13, 9, '#1a1a1a'); px(13, 0, '#8ac04a');
    }
    if (kind === 'medic') {
      fill(6, 1, 9, 4, '#f2f2ee');                                 // белый круг на каске…
      fill(7, 1, 8, 4, '#d02020'); fill(6, 2, 9, 3, '#d02020');    // …и красный крест
      fill(1, 10, 2, 12, '#f2f2ee'); fill(13, 10, 14, 12, '#f2f2ee'); // белые повязки
      px(1, 11, '#d02020'); px(14, 11, '#d02020');
    }
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'car' || kind === 'pickup' || kind === 'moto') {
    const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c); };
    if (kind === 'moto') {
      // мотоцикл сбоку (v1.64): руль и фара слева, бак, седло, за ним коляска, два колеса
      for (const cx of [3, 12]) { fill(cx - 2, 9, cx + 1, 14, '#1a1a1a'); fill(cx - 3, 10, cx + 2, 13, '#1a1a1a'); fill(cx - 1, 11, cx, 12, '#7a7a72'); }
      fill(4, 5, 4, 9, '#8a8a82');     // вилка
      fill(4, 3, 6, 3, '#8a8a82');     // руль
      fill(2, 5, 3, 6, '#f0e0a0');     // фара
      fill(5, 5, 8, 7, '#6a763a');     // бак
      fill(9, 6, 12, 6, '#3a3024');    // седло
      fill(6, 8, 13, 11, '#56602f');   // коляска
      fill(6, 8, 13, 8, '#3e4622');    // её кант
      fill(6, 11, 13, 11, '#3a4020');
    } else if (kind === 'pickup') {
      // пикап сбоку (v1.09; до этого — вездеход без крыши): капот слева, кабина с крышей, открытый кузов с ящиком, два колеса
      fill(0, 7, 15, 11, '#56602f');   // низ кузова на всю длину
      fill(0, 7, 4, 7, '#6a763a');     // капот светлее
      fill(5, 2, 9, 6, '#56602f');     // кабина
      fill(6, 3, 8, 5, '#9ab8c8');     // окно двери
      fill(5, 3, 5, 6, '#2a2c26');     // стойка лобового стекла
      fill(11, 5, 13, 6, '#4f5a2c');   // ящик в кузове торчит над бортом
      fill(11, 6, 13, 6, '#d8b030');   // жёлтая полоса на ящике
      fill(10, 7, 15, 7, '#3e4622');   // кант кузова
      fill(0, 9, 0, 9, '#f0e0a0');     // фара
      fill(15, 8, 15, 9, '#a01818');   // задний фонарь
      fill(7, 8, 7, 10, '#3e4622');    // щель двери
      fill(0, 11, 15, 11, '#3a4020');  // низ темнее
      for (const cx of [3, 12]) { fill(cx - 2, 11, cx + 1, 14, '#1a1a1a'); fill(cx - 1, 12, cx, 13, '#7a7a72'); } // колёса с дисками
    } else {
      // вездеход: квадратный внедорожник без крыши (v0.81) сбоку: капот слева, рама стекла, запаска сзади, два колеса
      fill(1, 7, 14, 11, '#56602f');   // кузов
      fill(1, 7, 5, 7, '#6a763a');     // капот светлее
      fill(6, 3, 6, 6, '#2a2c26');     // рама лобового стекла
      fill(7, 3, 7, 3, '#2a2c26');
      fill(7, 4, 7, 6, '#9ab8c8');     // стекло
      fill(9, 5, 10, 6, '#3a3024');    // спинка сиденья
      fill(15, 7, 15, 10, '#1a1a1a');  // запаска на задней двери
      fill(1, 9, 1, 9, '#f0e0a0');     // фара
      fill(7, 8, 7, 10, '#3e4622');    // щель двери
      fill(1, 11, 14, 11, '#3a4020');  // низ кузова темнее
      for (const cx of [4, 12]) { fill(cx - 2, 11, cx + 1, 14, '#1a1a1a'); fill(cx - 1, 12, cx, 13, '#7a7a72'); } // колёса с дисками
    }
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'heli') {
    // Ми-8 сбоку (v1.56): нос с остеклением слева, проём без двери, иллюминаторы, бак, хвостовая балка с килем, винт сверху
    const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c); };
    fill(0, 2, 15, 2, '#2a2c26');    // лопасти несущего винта
    fill(7, 3, 8, 3, '#1c1c1a');     // вал
    fill(4, 4, 10, 4, '#5b6537');    // капот двигателей
    fill(1, 5, 10, 9, '#5b6537');    // фюзеляж
    fill(0, 7, 0, 9, '#5b6537');     // нос
    fill(1, 5, 2, 6, '#9ab8c8');     // остекление кабины
    fill(0, 7, 0, 7, '#9ab8c8');
    fill(4, 6, 5, 9, '#1e2218');     // проём без двери
    fill(7, 6, 7, 6, '#24343e'); fill(9, 6, 9, 6, '#24343e'); // иллюминаторы
    fill(6, 8, 10, 8, '#66703e');    // подвесной бак
    fill(1, 9, 10, 9, '#76806a');    // светлое брюхо
    fill(11, 5, 14, 6, '#5b6537');   // хвостовая балка
    fill(12, 5, 12, 6, '#a83020');   // полоса на балке
    fill(14, 2, 15, 4, '#5b6537');   // киль
    fill(15, 0, 15, 1, '#2a2c26');   // рулевой винт
    fill(2, 10, 3, 11, '#1a1a1a'); fill(8, 10, 9, 11, '#1a1a1a'); // колёса
    const img = ctx.getImageData(0, 0, 16, 16), d = img.data;
    const filled = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && d[(y * 16 + x) * 4 + 3] > 0;
    const outline = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
      if (!filled(x, y) && (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1))) outline.push([x, y]);
    for (const [x, y] of outline) px(x, y, 'rgb(20,18,16)');
  } else if (kind === 'coin') {
    // золотая монетка с ободком и бликом
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x + 0.5 - 8, y + 0.5 - 8);
      if (d < 7.4) px(x, y, d > 6.2 ? '#9a6a10' : d > 5 ? '#e0a820' : '#f6cc3a');
    }
    for (let y = 5; y < 11; y++) { px(7, y, '#c48a14'); px(8, y, '#c48a14'); }  // насечка в центре
    px(5, 4, '#fff3b0'); px(4, 5, '#fff3b0'); px(4, 6, '#fff3b0');              // блик
  }
  return (_iconCache[key] = c.toDataURL());
}

// Иконка блока «кубиком» (видно верх и два бока) — для лавки
function blockIconURL(topTile, sideTile) {
  const key = 'cube:' + topTile + sideTile;
  if (_iconCache[key]) return _iconCache[key];
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const atlas = App.atlas.canvas, k = 1 / 16;
  // рисуем плитку 16×16, перекошенную матрицей (a,b,c,d,e,f), и затемняем её на dark
  const face = (tile, a, b, cc, d, e, f, dark) => {
    ctx.setTransform(a, b, cc, d, e, f);
    ctx.drawImage(atlas, TILE_INDEX[tile] * TILE, 0, TILE, TILE, 0, 0, 16, 16);
    if (dark) { ctx.fillStyle = `rgba(0,0,0,${dark})`; ctx.fillRect(0, 0, 16, 16); }
  };
  face(topTile, 14 * k, -7 * k, 14 * k, 7 * k, 2, 8, 0);      // верх
  face(sideTile, 14 * k, 7 * k, 0, 1, 2, 8, 0.18);              // левый бок
  face(sideTile, 14 * k, -7 * k, 0, 1, 16, 15, 0.38);           // правый бок
  return (_iconCache[key] = c.toDataURL());
}

// Трещины для ломаемого блока: несколько картинок, на каждой следующей трещин больше
function crackTextures(stages = 8) {
  const rnd = mulberry32(777);
  // рисуем «ветвящиеся» трещины случайными шагами от центра; запоминаем порядок пикселей
  const order = [], seen = new Set();
  for (let branch = 0; branch < 7; branch++) {
    let x = 6 + ((rnd() * 4) | 0), y = 6 + ((rnd() * 4) | 0);
    const dx = rnd() < 0.5 ? -1 : 1, dy = rnd() < 0.5 ? -1 : 1;
    for (let k = 0; k < 11; k++) {
      if (!seen.has(x + ',' + y)) { seen.add(x + ',' + y); order.push([x, y, branch]); }
      if (rnd() < 0.55) x += dx; else y += dy;
      if (rnd() < 0.2) x -= dx;
      if (x < 0 || y < 0 || x > 15 || y > 15) break;
    }
  }
  order.sort((a, b) => Math.hypot(a[0] - 7.5, a[1] - 7.5) - Math.hypot(b[0] - 7.5, b[1] - 7.5)); // растут от центра
  const list = [];
  for (let s = 0; s < stages; s++) {
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const ctx = c.getContext('2d');
    ctx.fillStyle = `rgba(0,0,0,${0.04 + s * 0.025})`; // блок слегка темнеет
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = 'rgba(20,16,12,0.8)';
    const n = Math.ceil(order.length * (s + 1) / stages);
    for (let i = 0; i < n; i++) ctx.fillRect(order[i][0], order[i][1], 1, 1);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    list.push(tex);
  }
  return list;
}

// ---------- Камуфляж для формы бойцов ----------
// Пиксельный рисунок 32×32 из пятен (бесшовный: пятна «переносятся» через край).
const _camoCache = [];
function camoTexture(team) {
  if (_camoCache[team]) return _camoCache[team];
  const look = CAMO[team], N = 32;
  const rnd = mulberry32(900 + team * 77);
  const hex = (c) => '#' + c.toString(16).padStart(6, '0');
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  ctx.fillStyle = hex(look.base);
  ctx.fillRect(0, 0, N, N);
  // каждое пятно растёт случайными шагами из точки; тёмных — поменьше
  look.spots.forEach((col, k) => {
    ctx.fillStyle = hex(col);
    const blobs = k === look.spots.length - 1 ? 5 : 8;
    for (let b = 0; b < blobs; b++) {
      let x = (rnd() * N) | 0, y = (rnd() * N) | 0;
      const steps = 18 + ((rnd() * 22) | 0);
      for (let i = 0; i < steps; i++) {
        const px = ((x % N) + N) % N, py = ((y % N) + N) % N;
        ctx.fillRect(px, py, 2, 2);
        if (px + 2 > N) ctx.fillRect(px - N, py, 2, 2);
        if (py + 2 > N) ctx.fillRect(px, py - N, 2, 2);
        const r = rnd();
        if (r < 0.35) x += 1; else if (r < 0.55) x -= 1; else if (r < 0.8) y += 1; else y -= 1;
      }
    }
  });
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  _camoCache[team] = tex;
  return tex;
}

// Коробка, на которой рисунок камуфляжа одного масштаба (не растягивается на длинных деталях).
// shift — сдвиг рисунка, чтобы соседние детали не были одинаковыми.
function camoBox(w, h, d, shift) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // грани BoxGeometry: +x, −x, +y, −y, +z, −z — по 4 вершины; размеры грани (по u, по v)
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const sh = shift || 0;
  for (let f = 0; f < 6; f++) {
    for (let i = f * 4; i < f * 4 + 4; i++) {
      uv.setXY(i, uv.getX(i) * dims[f][0] / CAMO_SIZE + sh * 0.37 + f * 0.21, uv.getY(i) * dims[f][1] / CAMO_SIZE + sh * 0.61 + f * 0.13);
    }
  }
  uv.needsUpdate = true;
  return g;
}
