// ============================================================
// map.js — КАРТА: два острова-базы и центральный остров
// Карта строится кодом с одним и тем же «зерном», поэтому у обоих
// игроков она получается одинаковой без пересылки по сети.
// Синий остров — зеркальная копия красного (честно для обоих).
// ============================================================

const MAP_SEED = 20261207;

// Описание карты (заполняется в buildMap)
const MAP = {
  spawns: [],   // [команда] → {x,y,z,yaw}
  beds: [],     // [команда] → [[x,y,z],[x,y,z]]
  shops: [],    // [команда] → {x,y,z} где стоит торговец (ноги)
  chests: [],   // [команда] → {x,y,z} клетка сундука
  gens: [],     // {type, team(-1 = общий), x,y,z}
};

function buildMap(world) {
  world.clear();
  const rnd = mulberry32(MAP_SEED);
  const MX = 24, TOP = 20;               // центр карты по x и высота поверхности
  const mirrorZ = (z) => WORLD.Z - 1 - z; // отражение для синей стороны

  // Поставить блок на красной стороне и зеркально на синей
  const setBoth = (x, y, z, type) => {
    world.set(x, y, z, type);
    let t2 = type;
    if (type === B.WOOL_R) t2 = B.WOOL_B;
    if (type === B.BED_R) t2 = B.BED_B;
    if (type === B.BED_R_HEAD) t2 = B.BED_B_HEAD;
    if (type === B.TRIM_R) t2 = B.TRIM_B;
    world.set(x, y, mirrorZ(z), t2);
  };

  // Остров: круглый «пирог» травы, снизу сужающийся конус из земли и скалы
  function island(cx, cz, r, topBlock, both) {
    const put = both ? setBoth : (x, y, z, t) => world.set(x, y, z, t);
    for (let dz = -r - 1; dz <= r + 1; dz++)
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        const d = Math.sqrt(dx * dx + dz * dz) + rnd() * 0.9;
        if (d > r) continue;
        const depth = Math.floor((r - d) * 1.3) + 2;
        for (let k = 0; k < depth; k++) {
          const y = TOP - k;
          const t = k === 0 ? topBlock : k < 3 ? B.DIRT : B.STONE;
          put(cx + dx, y, cz + dz, t);
        }
      }
  }

  // Дерево: ствол из брёвен и шапка листвы
  function tree(x, y, z) {
    const h = 4;
    for (let k = 0; k < h; k++) setBoth(x, y + k, z, B.LOG);
    for (let dy = h - 2; dy <= h + 1; dy++) {
      const r = dy >= h ? 1 : 2;
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        if (dx === 0 && dz === 0 && dy < h) continue;           // там ствол
        if (Math.abs(dx) === r && Math.abs(dz) === r && rnd() < 0.7) continue; // скруглить углы
        if (world.get(x + dx, y + dy, z + dz) === B.AIR) setBoth(x + dx, y + dy, z + dz, B.LEAVES);
      }
    }
  }

  // Ангар. Поперечное сечение — арка: для каждого |dx| от центра — с какой по какую высоту металл
  function hangar() {
    const Z0 = 2, Z1 = 8;                  // задняя стена и открытый вход
    const ARCH = [[6, 6], [6, 6], [5, 6], [4, 5], [3, 4], [1, 3]]; // |dx| = 0..5 → [от, до] над полом
    // фундамент: чтобы ангар не висел над пустотой
    for (let x = MX - 6; x <= MX + 6; x++) for (let z = Z0 - 1; z <= Z1; z++) {
      const edge = Math.min(x - (MX - 6), MX + 6 - x, z - (Z0 - 1));
      for (let k = 0; k < 3 + edge; k++) if (world.get(x, TOP - k, z) === B.AIR) setBoth(x, TOP - k, z, k < 2 ? B.DIRT : B.STONE);
      if (world.get(x, TOP, z) !== B.BASE) setBoth(x, TOP, z, x >= MX - 5 && x <= MX + 5 && z >= Z0 && z <= Z1 ? B.BASE : B.GRASS);
    }
    for (let dx = -5; dx <= 5; dx++) {
      const [a, b] = ARCH[Math.abs(dx)];
      for (let z = Z0; z <= Z1; z++)
        for (let k = a; k <= b; k++) setBoth(MX + dx, TOP + k, z, z === Z1 ? B.TRIM_R : B.METAL); // спереди — окантовка цвета команды
      for (let k = 1; k < a; k++) setBoth(MX + dx, TOP + k, Z0, B.METAL);                       // задняя стена
    }
    // лампа под потолком, ящики с товаром у торговца
    setBoth(MX, TOP + 5, 5, B.LAMP);
    setBoth(MX - 4, TOP + 1, Z0 + 1, B.CRATE); setBoth(MX - 4, TOP + 2, Z0 + 1, B.CRATE); setBoth(MX - 4, TOP + 1, Z0 + 2, B.CRATE);
    setBoth(MX + 4, TOP + 1, Z0 + 1, B.CRATE);
    setBoth(MX, TOP, 4, B.GOLD_PAD);       // генератор монеток
    setBoth(MX + 3, TOP + 1, 3, B.CHEST);  // сундук-хранилище
  }

  // ----- Базы (строим красную, синяя появляется зеркально) -----
  island(MX, 12, 8, B.GRASS, true);

  // Рельеф, чтобы остров не был плоским: холмик справа от кровати…
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    const x = MX + 5 + dx, z = 15 + dz, d = Math.hypot(dx, dz * 1.2) + rnd() * 0.6;
    if (world.get(x, TOP, z) !== B.GRASS) continue;
    const h = d < 1.3 ? 2 : d < 2.8 ? 1 : 0;
    for (let k = 0; k < h; k++) { setBoth(x, TOP + k, z, B.DIRT); setBoth(x, TOP + k + 1, z, B.GRASS); }
  }
  // …и дерево слева
  tree(MX - 5, TOP + 1, 15);

  // площадка возрождения 3×3
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) setBoth(MX + dx, TOP, 10 + dz, B.BASE);
  // кровать — между возрождением и краем, который смотрит на центр
  setBoth(MX, TOP + 1, 14, B.BED_R_HEAD); // подушка — со стороны возрождения
  setBoth(MX, TOP + 1, 15, B.BED_R);

  // Ангар у дальнего края: полукруглая металлическая крыша, вход смотрит на возрождение.
  // Внутри: генератор монеток у задней стены, торговец слева, сундук справа.
  hangar();

  // Тропинки — «протоптанные» дорожки по траве, как будто тут часто ходят.
  // Ведём ломаную по точкам; кое-где дорожка шире на клетку, чтобы не была как по линейке.
  const tread = (x, z) => {
    if (world.get(x, TOP, z) === B.GRASS && world.get(x, TOP + 1, z) === B.AIR) setBoth(x, TOP, z, B.PATH);
  };
  function path(points) {
    for (let i = 0; i + 1 < points.length; i++) {
      let [x, z] = points[i];
      const [x1, z1] = points[i + 1];
      tread(x, z);
      while (x !== x1 || z !== z1) {
        // шаг по той оси, где осталось идти дальше (дорожка без «дыр» по диагонали)
        if (Math.abs(x1 - x) >= Math.abs(z1 - z)) x += Math.sign(x1 - x); else z += Math.sign(z1 - z);
        tread(x, z);
        if (rnd() < 0.3) { const s = rnd() < 0.5 ? 1 : -1; if (rnd() < 0.5) tread(x + s, z); else tread(x, z + s); }
      }
    }
  }
  path([[MX, 12], [MX - 1, 13], [MX - 1, 17], [MX, 19], [MX, 21]]);   // от возрождения мимо кровати к краю (к мосту)
  path([[MX - 2, 10], [MX - 4, 11], [MX - 5, 13]]);                   // к дереву
  path([[MX + 2, 10], [MX + 3, 11]]);                                 // к холмику
  path([[MX - 2, 9], [MX - 6, 9]]);                                   // вдоль входа в ангар
  path([[MX + 2, 9], [MX + 6, 9]]);

  // ----- Центр -----
  island(MX, 48, 6, B.STONE, false);
  world.set(MX, TOP, 48, B.GOLD_PAD);
  // пара скалистых укрытий на центре
  for (const [x, z] of [[MX - 3, 45], [MX + 3, 51]])
    for (let y = TOP + 1; y <= TOP + 2; y++) { world.set(x, y, z, B.STONE); world.set(x + 1, y, z, B.STONE); }

  // ----- Описание карты для правил игры -----
  MAP.spawns = [
    { x: MX + 0.5, y: TOP + 1, z: 10.5, yaw: Math.PI },             // красные смотрят на +z (к центру)
    { x: MX + 0.5, y: TOP + 1, z: mirrorZ(10) + 0.5, yaw: 0 },      // синие смотрят на -z
  ];
  MAP.beds = [
    [[MX, TOP + 1, 14], [MX, TOP + 1, 15]],
    [[MX, TOP + 1, mirrorZ(14)], [MX, TOP + 1, mirrorZ(15)]],
  ];
  // торговец стоит в ангаре слева и смотрит на вход (face — куда он смотрит, когда никого нет)
  MAP.shops = [
    { x: MX - 3 + 0.5, y: TOP + 1, z: 3.5, face: { x: MX + 0.5, z: 10.5 } },
    { x: MX - 3 + 0.5, y: TOP + 1, z: mirrorZ(3) + 0.5, face: { x: MX + 0.5, z: mirrorZ(10) + 0.5 } },
  ];
  MAP.chests = [
    { x: MX + 3, y: TOP + 1, z: 3 },
    { x: MX + 3, y: TOP + 1, z: mirrorZ(3) },
  ];
  MAP.gens = [
    { type: 'base_coin', team: 0, x: MX, y: TOP + 1, z: 4 },
    { type: 'base_coin', team: 1, x: MX, y: TOP + 1, z: mirrorZ(4) },
    { type: 'center_coin', team: -1, x: MX, y: TOP + 1, z: 48 },
  ];

  // живая трава на травяных блоках (grass.js)
  Grass.build(world);
}
