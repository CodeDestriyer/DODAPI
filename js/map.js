// ============================================================
// map.js — КАРТА: огороженное поле, на концах две базы, в центре заброшенная многоэтажка
// Карта строится кодом с одним и тем же «зерном», поэтому у обоих
// игроков она получается одинаковой без пересылки по сети.
// Синяя база — зеркальная копия красной (честно для обоих).
// ============================================================

const MAP_SEED = 20261207;

// Описание карты (заполняется в buildMap)
const MAP = {
  spawns: [],   // [команда] → {x,y,z,yaw}
  beds: [],     // [команда] → [[x,y,z],[x,y,z]]
  shops: [],    // [команда] → {x,y,z} где стоит торговец (ноги)
  chests: [],   // [команда] → {x,y,z, cells: [[x,y,z]]} — клетка сундука
  gens: [],     // {type, team(-1 = общий), x,y,z}
  mobs: [],     // посты боевиков {x,y,z,yaw, dx,dz,len}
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

  // Земля на всю карту: сверху трава, под ней земля и скала. Пустоты больше нет (v0.14).
  function ground() {
    for (let x = 0; x < WORLD.X; x++) for (let z = 0; z < WORLD.Z; z++)
      for (let k = 0; k <= GROUND_DEPTH; k++)
        world.set(x, TOP - k, z, k === 0 ? B.GRASS : k < 3 ? B.DIRT : B.STONE);
  }

  // Ограда по краю карты и дно: коренная порода — не ломается (ломать можно всё остальное),
  // поэтому из карты не выбраться ни сквозь стену, ни подкопом вниз. Ставится последней — поверх всего.
  function fence() {
    for (let y = TOP - GROUND_DEPTH; y < WORLD.Y; y++) {
      for (let x = 0; x < WORLD.X; x++) { world.set(x, y, 0, B.BEDROCK); world.set(x, y, WORLD.Z - 1, B.BEDROCK); }
      for (let z = 0; z < WORLD.Z; z++) { world.set(0, y, z, B.BEDROCK); world.set(WORLD.X - 1, y, z, B.BEDROCK); }
    }
    for (let x = 0; x < WORLD.X; x++) for (let z = 0; z < WORLD.Z; z++) world.set(x, TOP - GROUND_DEPTH, z, B.BEDROCK);
  }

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
    // фундамент (остался с островов; на сплошной земле просто кладёт пол ангара)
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
    setBoth(MX + 4, TOP + 1, 7, B.CHEST);  // армейский сундук — у правой стены, у самого выхода
  }

  // ----- Земля и ограда -----
  ground();

  // ----- Базы (строим красную, синяя появляется зеркально) -----
  // Рельеф, чтобы база не была плоской: холмик справа от кровати…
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

  // ----- Центр: круг разбитого асфальта и заброшенная многоэтажка с боевиками -----
  island(MX, 48, 12, B.ASPHALT, false); // на сплошной земле — просто асфальтовая площадь
  // асфальт не сплошной: тут и там земля и обгоревшие куски
  for (let x = MX - 12; x <= MX + 12; x++) for (let z = 36; z <= 60; z++) {
    if (world.get(x, TOP, z) !== B.ASPHALT) continue;
    const r = rnd();
    if (r < 0.08) world.set(x, TOP, z, B.DIRT); else if (r < 0.13) world.set(x, TOP, z, B.CONCRETE_D);
  }
  const mobs = building();

  // мешки с песком перед обоими входами (укрытие от выстрелов из окон) и бочки
  for (const z of [38, WORLD.Z - 1 - 38]) {
    for (let x = MX - 3; x <= MX + 3; x++) if (x !== MX) world.set(x, TOP + 1, z, B.SANDBAG);
    world.set(MX - 3, TOP + 2, z, B.SANDBAG); world.set(MX + 3, TOP + 2, z, B.SANDBAG);
  }
  for (const [x, z] of [[MX - 9, 44], [MX + 9, 51], [MX - 8, 52], [MX + 8, 43], [MX + 7, 42]]) world.set(x, TOP + 1, z, B.BARREL);

  // ----- Линия обороны поперёк карты (v0.17): пешком центр не обойти -----
  // На z=47..48 (ровно посередине) от стены до стены — сплошные препятствия высотой 3 (не перепрыгнуть).
  // Пройти можно только сквозь двери: многоэтажка в центре и два домика у стен, в домиках тоже боевики.
  // Всё, кроме коренной породы, ломается — можно пробиться киркой или перелезть по своим блокам, но это долго.
  //   x 1..3   — бетонный забор      x 4..11  — левый домик     x 12..18 — контейнер
  //   x 19..29 — многоэтажка          x 30..35 — бетонные блоки  x 36..43 — правый домик   x 44..46 — забор
  const mirrorX = (x) => WORLD.X - 1 - x;
  // забор у стен (по краям обгоревший бетон для вида)
  for (const x0 of [1, 2, 3]) for (const x of [x0, mirrorX(x0)])
    for (let y = TOP + 1; y <= TOP + 3; y++) for (const z of [47, 48]) world.set(x, y, z, rnd() < 0.2 ? B.CONCRETE_D : B.CONCRETE);
  // контейнер слева от многоэтажки: 7 × 4, высота 3, металлический
  for (let x = 12; x <= 18; x++) for (let z = 46; z <= 49; z++) for (let y = TOP + 1; y <= TOP + 3; y++)
    world.set(x, y, z, B.METAL);
  // справа — ряд бетонных блоков с рваным верхом, перед ним с обеих сторон мешки
  for (let x = 30; x <= 35; x++) {
    for (const z of [47, 48]) {
      for (let y = TOP + 1; y <= TOP + 3; y++) world.set(x, y, z, B.CONCRETE);
      if (x % 2 === 0) world.set(x, TOP + 4, z, B.CONCRETE_D);
    }
    if (x !== 32) { world.set(x, TOP + 1, 45, B.SANDBAG); world.set(x, TOP + 1, mirrorZ(45), B.SANDBAG); }
  }
  // сгоревшие машины перед линией (укрытие на подходе), зеркально для обеих сторон
  for (const [cx, cz] of [[14, 40], [33, 40]]) burntCar(cx, cz);

  // Два домика с боевиками у стен (левый строим, правый — зеркальный по x)
  const H = [TOP, TOP + 4, TOP + 8];                     // пол, второй этаж, крыша
  for (const flip of [false, true]) house(flip);

  // Сгоревшая машина: кузов 2 × 4 из металла, кабина посередине, колёса-бочки. Ставится и для синей стороны
  function burntCar(cx, cz) {
    for (const z0 of [cz, mirrorZ(cz) - 3]) {
      for (let dx = 0; dx <= 1; dx++) for (let dz = 0; dz <= 3; dz++) {
        world.set(cx + dx, TOP + 1, z0 + dz, rnd() < 0.3 ? B.CONCRETE_D : B.METAL);
        if (dz === 1 || dz === 2) world.set(cx + dx, TOP + 2, z0 + dz, rnd() < 0.5 ? B.CONCRETE_D : B.METAL);
      }
    }
  }

  // Домик 8 × 8 (x 4..11, z 44..51), два этажа и плоская крыша с парапетом.
  // Сквозные двери на обе стороны (как у многоэтажки), окна, лестница у стены, на 2-м этаже — двое боевиков.
  function house(flip) {
    const X = (lx) => (flip ? mirrorX(4 + lx) : 4 + lx); // lx 0..7 — x внутри домика
    const Z0 = 44, Z1 = 51;
    const STAIR = 6;                                       // столбец лестницы (у стены, подальше от двери)
    // полы и крыша (в полу второго этажа — дыра над лестницей)
    for (let k = 0; k < H.length; k++)
      for (let lx = 0; lx <= 7; lx++) for (let z = Z0; z <= Z1; z++) {
        if (k === 1 && lx === STAIR && z >= 46 && z <= 48) continue;
        world.set(X(lx), H[k], z, k === 2 ? B.CONCRETE : B.FLOOR);
      }
    // стены двух этажей
    for (let k = 0; k < 2; k++)
      for (let y = H[k] + 1; y <= H[k] + 3; y++)
        for (let lx = 0; lx <= 7; lx++) for (let z = Z0; z <= Z1; z++) {
          const onZ = z === Z0 || z === Z1, onX = lx === 0 || lx === 7;
          if (!onZ && !onX) continue;
          const corner = onZ && onX;
          if (k === 0 && onZ && (lx === 3 || lx === 4) && y <= H[0] + 2) continue;        // дверь 2 × 2
          const winCol = !corner && (onZ ? lx % 3 !== 0 : (z - Z0) % 3 !== 0);
          if (winCol && (k === 1 || onX) && y === H[k] + 2) continue;                    // окно: 1 блок, на уровне глаз
          if (!corner && rnd() < 0.04) continue;                                         // пробоина
          world.set(X(lx), y, z, rnd() < 0.2 ? B.CONCRETE_D : B.CONCRETE);
        }
    // парапет на крыше
    for (let lx = 0; lx <= 7; lx++) for (let z = Z0; z <= Z1; z++)
      if ((lx === 0 || lx === 7 || z === Z0 || z === Z1) && rnd() < 0.75) world.set(X(lx), H[2] + 1, z, B.CONCRETE);
    // лестница из ступенек (v0.26): идёшь по +z без прыжков. Под ступеньками — бетон,
    // четвёртая ступенька встаёт на место пола второго этажа сразу за дырой
    for (let i = 0; i < 3; i++) {
      for (let y = H[0] + 1; y < H[0] + 1 + i; y++) world.set(X(STAIR), y, 46 + i, B.CONCRETE);
      world.set(X(STAIR), H[0] + 1 + i, 46 + i, B.STAIR_PZ);
    }
    world.set(X(STAIR), H[1], 49, B.STAIR_PZ);
    // хлам на первом этаже
    world.set(X(1), H[0] + 1, Z0 + 1, B.CRATE); world.set(X(1), H[0] + 1, Z1 - 1, B.BARREL);
    // боевики на втором этаже: один у окон на красную сторону, другой — на синюю; ходят вдоль x
    const px = (lx) => (flip ? WORLD.X - (4 + lx + 0.5) : 4 + lx + 0.5); // центр клетки lx
    const dir = flip ? -1 : 1;
    mobs.push(
      { x: px(1), y: H[1] + 1, z: Z0 + 1.5, yaw: 0, dx: dir, dz: 0, len: 4 },
      { x: px(1), y: H[1] + 1, z: Z1 - 0.5, yaw: Math.PI, dx: dir, dz: 0, len: 4 },
    );
  }

  // Многоэтажка: 4 этажа + плоская крыша. Перекрытия через 4 блока, внутри — лестница
  // зигзагом (пролёты по 3 ступеньки), окна в два блока, сквозные двери на обе стороны.
  // Угол верхнего этажа обрушен, стены местами пробиты и закопчены.
  function building() {
    const X0 = MX - 5, X1 = MX + 5, Z0 = 43, Z1 = 52;   // 11 × 10 блоков, зеркально по z
    const F = [TOP, TOP + 4, TOP + 8, TOP + 12, TOP + 16]; // высоты перекрытий (последнее — крыша)
    const stairX = (k) => (k % 2 === 0 ? MX + 4 : MX + 3);  // пролёт с этажа k: чётные — у стены, нечётные — рядом
    const ruined = (x, z) => x <= X0 + 3 && z <= Z0 + 3;   // обрушенный угол наверху

    // перекрытия (с дыркой над каждым пролётом лестницы)
    for (let k = 0; k < F.length; k++)
      for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) {
        if (k > 0 && x === stairX(k - 1) && z >= 46 && z <= 48) continue;
        if (k === 4 && ruined(x, z)) continue;
        world.set(x, F[k], z, k === 4 ? B.CONCRETE : B.FLOOR);
      }
    // фундамент под зданием, чтобы оно не висело над пустотой
    for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++)
      for (let y = TOP - 1; y >= TOP - 4; y--) if (world.get(x, y, z) === B.AIR) world.set(x, y, z, B.STONE);

    // стены этажей: окна (2 блока высотой, под ними подоконник-половинка) между простенками, на первом этаже — двери
    for (let k = 0; k < 4; k++)
      for (let y = F[k] + 1; y <= F[k] + 3; y++)
        for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) {
          const onZ = z === Z0 || z === Z1, onX = x === X0 || x === X1;
          if (!onZ && !onX) continue;
          const corner = onZ && onX;
          const onWinCol = !corner && (onZ ? (x - X0) % 3 !== 0 : (z - Z0) % 3 !== 0); // столбец с окном
          const door = k === 0 && onZ && x >= MX - 1 && x <= MX + 1;
          if (door) continue;
          if (onWinCol && y > F[k] + 1) continue;                       // проём окна
          if (onWinCol) { world.set(x, y, z, B.SILL); continue; }       // под окном — низкий подоконник (половинка)
          if (k === 3 && ruined(x, z) && y > F[k] + 1 + ((rnd() * 2) | 0)) continue; // обрушенный угол
          if (!corner && rnd() < 0.05) continue;                                      // пробоина
          world.set(x, y, z, rnd() < 0.16 ? B.CONCRETE_D : B.CONCRETE);
        }
    // парапет на крыше (с дырами)
    for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++)
      if ((x === X0 || x === X1 || z === Z0 || z === Z1) && !ruined(x, z) && rnd() < 0.8) world.set(x, F[4] + 1, z, B.CONCRETE);

    // лестница: пролёт с этажа k — 3 ступеньки (v0.26: настоящие ступеньки, без прыжков, под ними бетон),
    // четвёртая встаёт в следующее перекрытие сразу за дырой. Чётные пролёты идут вверх по +z, нечётные — по -z
    for (let k = 0; k < 4; k++) {
      const x = stairX(k), up = k % 2 === 0 ? 1 : -1, st = up > 0 ? B.STAIR_PZ : B.STAIR_NZ;
      for (let i = 0; i < 3; i++) {
        const z = up > 0 ? 46 + i : 48 - i;
        for (let y = F[k] + 1; y < F[k] + 1 + i; y++) world.set(x, y, z, B.CONCRETE);
        world.set(x, F[k] + 1 + i, z, st);
      }
      world.set(x, F[k + 1], up > 0 ? 49 : 45, st);
    }

    // обломки обрушенного угла на 4-м этаже и под стеной снаружи
    for (let x = X0 + 1; x <= X0 + 3; x++) for (let z = Z0 + 1; z <= Z0 + 3; z++)
      if (rnd() < 0.5) world.set(x, F[3] + 1, z, B.CONCRETE_D);
    for (let x = X0 - 2; x <= X0 + 2; x++) for (let z = Z0 - 2; z <= Z0; z++)
      if (world.get(x, TOP + 1, z) === B.AIR && rnd() < 0.45) world.set(x, TOP + 1, z, rnd() < 0.5 ? B.CONCRETE_D : B.CONCRETE);

    // хлам внутри: ящики, бочки, мешки (не на пути боевиков)
    world.set(X0 + 1, F[0] + 1, Z0 + 1, B.CRATE); world.set(X0 + 1, F[0] + 2, Z0 + 1, B.CRATE); world.set(X0 + 1, F[0] + 1, Z1 - 1, B.CRATE);
    world.set(X1 - 1, F[1] + 1, Z0 + 1, B.BARREL); world.set(X1 - 1, F[2] + 1, Z1 - 1, B.BARREL);
    world.set(X1 - 1, F[1] + 1, Z1 - 1, B.SANDBAG); world.set(X1 - 1, F[2] + 1, Z0 + 1, B.SANDBAG);

    // золото — генератор монеток на крыше (v0.26, решение владельца): за монетками надо подняться на самый верх
    world.set(MX, F[4], 48, B.GOLD_PAD);

    // Посты боевиков: на каждом этаже по двое — один у окна на красную сторону, другой на синюю.
    // pz — вдоль какой оси ходят туда-сюда (dx, dz) и на сколько блоков (len).
    const post = (x, k, z, len) => {
      const faceRed = z < 48;
      return { x, y: F[k] + 1, z, yaw: faceRed ? 0 : Math.PI, dx: len > 0 ? 1 : -1, dz: 0, len: Math.abs(len) };
    };
    return [
      post(MX - 2.5, 0, 46.5, 3), post(MX - 2.5, 0, WORLD.Z - 46.5, 3),  // охрана холла
      post(MX - 3.5, 1, 44.5, 4), post(MX - 3.5, 1, WORLD.Z - 44.5, 4),
      post(MX + 0.5, 2, 44.5, -4), post(MX + 0.5, 2, WORLD.Z - 44.5, -4),
    ];
  }

  // ----- Тропинки: «протоптанные» дорожки по траве, как будто тут часто ходят -----
  // Ведём ломаную по точкам; кое-где дорожка шире на клетку, чтобы не была как по линейке.
  // Тропинка ложится только на траву, над которой пусто (под кроватью, деревом, машинами — нет).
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
  path([[MX, 12], [MX - 1, 13], [MX - 1, 17], [MX, 20], [MX + 1, 27], [MX, 33], [MX, 37]]); // от возрождения мимо кровати к центру
  path([[MX, 21], [MX - 4, 26], [18, 32], [15, 37]]);   // развилка влево — к сгоревшей машине
  path([[MX + 1, 25], [29, 30], [32, 37]]);              // и вправо
  path([[MX - 2, 10], [MX - 4, 11], [MX - 5, 13]]);      // к дереву
  path([[MX + 2, 10], [MX + 3, 11]]);                    // к холмику
  path([[MX - 2, 9], [MX - 6, 9]]);                      // вдоль входа в ангар
  path([[MX + 2, 9], [MX + 6, 9]]);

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
  MAP.chests = [ // cells — клетки сундука (сейчас одна)
    { x: MX + 4, y: TOP + 1, z: 7, cells: [[MX + 4, TOP + 1, 7]] },
    { x: MX + 4, y: TOP + 1, z: mirrorZ(7), cells: [[MX + 4, TOP + 1, mirrorZ(7)]] },
  ];
  fence(); // последней: коренная порода поверх всего, что могло залезть в стену или дно
  MAP.mobs = mobs;
  MAP.gens = [
    { type: 'base_coin', team: 0, x: MX, y: TOP + 1, z: 4 },
    { type: 'base_coin', team: 1, x: MX, y: TOP + 1, z: mirrorZ(4) },
    { type: 'center_coin', team: -1, x: MX, y: TOP + 17, z: 48 }, // на крыше многоэтажки (крыша — TOP + 16)
  ];

  // живая трава на травяных блоках (grass.js)
  Grass.build(world);
}
