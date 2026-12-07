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

  // ----- Базы (строим красную, синяя появляется зеркально) -----
  island(MX, 12, 7, B.GRASS, true);

  // площадка возрождения 3×3
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) setBoth(MX + dx, TOP, 10 + dz, B.BASE);
  // генераторы у дальнего края базы
  setBoth(MX - 2, TOP, 6, B.IRON_PAD);
  setBoth(MX + 2, TOP, 6, B.GOLD_PAD);
  // слева от возрождения стоит торговец (его рисует game.js), справа — сундук-хранилище
  setBoth(MX + 5, TOP + 1, 10, B.CHEST);
  // кровать — между возрождением и краем, который смотрит на центр
  setBoth(MX, TOP + 1, 14, B.BED_R_HEAD); // подушка — со стороны возрождения
  setBoth(MX, TOP + 1, 15, B.BED_R);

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
  MAP.shops = [
    { x: MX - 5 + 0.5, y: TOP + 1, z: 10.5 },
    { x: MX - 5 + 0.5, y: TOP + 1, z: mirrorZ(10) + 0.5 },
  ];
  MAP.chests = [
    { x: MX + 5, y: TOP + 1, z: 10 },
    { x: MX + 5, y: TOP + 1, z: mirrorZ(10) },
  ];
  MAP.gens = [
    { type: 'base_iron', team: 0, x: MX - 2, y: TOP + 1, z: 6 },
    { type: 'base_gold', team: 0, x: MX + 2, y: TOP + 1, z: 6 },
    { type: 'base_iron', team: 1, x: MX - 2, y: TOP + 1, z: mirrorZ(6) },
    { type: 'base_gold', team: 1, x: MX + 2, y: TOP + 1, z: mirrorZ(6) },
    { type: 'center_gold', team: -1, x: MX, y: TOP + 1, z: 48 },
  ];
}
