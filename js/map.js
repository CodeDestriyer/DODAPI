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
  chests: [null, null], // [команда] → {x,y,z, cells: [[x,y,z]]} — где стоит сундук игрока (null — не поставлен)
  gens: [],     // {type, team(-1 = общий), x,y,z}
  mobs: [],     // посты боевиков {x,y,z,yaw, dx,dz,len}
};

// mode: 'beds' — обычная карта на двоих; 'hunt' — одиночная «Зачистка» (v0.58): синей базы и центра нет,
// у дальнего края — застройка террористов (многоэтажка + два домика окнами на тебя), между вами открытое поле.
// 'trench' — одиночная «Окопы» (v0.64): мрачное поле в духе Первой мировой — твоя траншея перед базой,
// две линии вражеских траншей у дальнего края, между ними воронки, колючая проволока и мёртвые деревья.
// map (v0.94, только для 'beds'): 'field' — «Поле» (многоэтажка в центре), 'trench' — «Окопы» на двоих:
// одиночная карта «Окопов», отзеркаленная целиком (48×288) — у каждого тыл 96 с ангаром, посередине две траншеи друг против друга.
function buildMap(world, mode = 'beds', map = 'field') {
  const hunt = mode === 'hunt', trench = mode === 'trench';
  // v0.80: у «Окопов» сзади тыл — карта длиннее на REAR. Всё, что было на карте «Окопов» (траншеи, полоса, враги),
  // сдвинуто вперёд на REAR; на освободившемся месте у своего края — поле с ангаром (rear()), там возрождаешься.
  const beds = !hunt && !trench;
  // v0.85: у «Кроватей» с КАЖДОЙ стороны тыл BEDS_REAR с ангаром — карта вдвое длиннее (48×192). Базы — в ангарах у краёв,
  // центр (многоэтажка, линия обороны, домики) строится как раньше, но сдвинут на BEDS_REAR — остаётся посередине.
  const duel = beds && map === 'trench';  // «Кровати» на карте «Окопы» (v0.94)
  const REAR = trench || duel ? TRENCH.rear : 0;
  const SHIFT = beds && !duel ? BEDS_REAR : 0; // на сколько сдвинут центр «Кроватей»
  // v0.95: у «Поля» по бокам фланги по FLANK — вся прежняя карта (тылы, центр) строится как раньше в «кадре» шириной XL,
  // сдвинутом на OX вправо; слева от него — деревня, справа — промзона (flanks()). Остальные карты — прежней ширины.
  const XL = FIELD_X, OX = beds && !duel ? FLANK : 0;
  world.resize(FIELD_Z + (duel ? 2 : 1) * REAR + 2 * SHIFT, XL + 2 * OX); // «Окопы» на двоих: 96 + 96 + 96 = 288; «Поле» 96 × 192
  // генераторы флангов (v0.95): в амбаре деревни и на складе промзоны; z 96 и 95 — один чуть ближе к синим, другой к красным (честно)
  const FLANK_GEN = [[11, WORLD.Z / 2], [OX + XL + 11, WORLD.Z / 2 - 1]];
  world.clear();
  const rnd = mulberry32(MAP_SEED);
  const MX = 24, TOP = 20;               // центр карты по x и высота поверхности
  let zLen = WORLD.Z;                     // длина «кадра», в котором строим (центр «Кроватей» строится в кадре длиной FIELD_Z)
  const mirrorZ = (z) => zLen - 1 - z;    // отражение для синей стороны
  const mirrorX = (x) => XL - 1 - x;      // отражение слева-направо (внутри «кадра» прежней карты)
  const single = hunt || trench;         // одиночная миссия: синей базы нет
  const H = [TOP, TOP + 4, TOP + 8];     // домики: пол, второй этаж, крыша

  // Поставить блок на красной стороне и зеркально на синей (в «Зачистке» синей базы нет — только красная)
  const setBoth = (x, y, z, type) => {
    world.set(x, y, z, type);
    if (single) return;
    world.set(x, y, mirrorZ(z), blueOf(type));
  };
  // какой блок у синих вместо красного (шерсть, кровать, окантовка ангара)
  function blueOf(type) {
    if (type === B.WOOL_R) return B.WOOL_B;
    if (type === B.BED_R) return B.BED_B;
    if (type === B.BED_R_HEAD) return B.BED_B_HEAD;
    if (type === B.TRIM_R) return B.TRIM_B;
    return type;
  }
  // «Зеркальный мир» (v0.94): строишь красную половину обычным world.set — синяя появляется сама.
  // dz — сдвиг кадра (как у «сдвинутого мира» траншей). get/block смотрят на красную сторону.
  const mirrorWorld = (real, dz = 0) => ({
    set: (x, y, z, t) => { real.set(x, y, z + dz, t); real.set(x, y, mirrorZ(z + dz), blueOf(t)); },
    get: (x, y, z) => real.get(x, y, z + dz),
    block: (x, y, z) => real.block(x, y, z + dz),
  });
  // Траншеи (общее для «Окопов», v0.94 — объявлено здесь, до постройки: функции ниже вызываются раньше, чем дошли бы до них)
  let dug = new Set();                   // выкопанные клетки (ключ x,z) — потом обшиваем стенки досками (lining)
  const key = (x, z) => x + ',' + z;
  // Выкопать клетку на depth блоков вниз от травы
  const dig = (x, z, depth) => {
    if (x < 1 || x > WORLD.X - 2) return;
    for (let k = 0; k < depth; k++) world.set(x, TOP - k, z, B.AIR);
    if (depth >= 2) dug.add(key(x, z));
  };
  const BAY = 7; // траншея — «зубцами»: участки по 7 клеток, каждый второй выдвинут вперёд на 2 (так её не простреливают вдоль)
  const bayOf = (x) => Math.floor((x - 1) / BAY);

  // Земля на всю карту: сверху трава, под ней земля и скала. Пустоты больше нет (v0.14).
  function ground() {
    for (let x = 0; x < WORLD.X; x++) for (let z = 0; z < WORLD.Z; z++)
      for (let k = 0; k <= GROUND_DEPTH; k++)
        world.set(x, TOP - k, z, k === 0 ? B.GRASS : k < 3 ? B.DIRT : B.STONE);
  }

  // Край карты (v0.68 — вместо чёрной стены лес, мы на опушке): крайний ряд клеток — под землёй коренная порода,
  // сверху дёрн B.TURF (не ломается — не подкопаться), выше — невидимая «чаща» B.THICKET до верха мира (не пройти, не перелезть). Сам лес — forest.js.
  // Дно — коренная порода. Ставится последней — поверх всего.
  function fence() {
    for (let y = TOP - GROUND_DEPTH; y < WORLD.Y; y++) {
      const t = y < TOP ? B.BEDROCK : y === TOP ? B.TURF : B.THICKET;
      for (let x = 0; x < WORLD.X; x++) { world.set(x, y, 0, t); world.set(x, y, WORLD.Z - 1, t); }
      for (let z = 0; z < WORLD.Z; z++) { world.set(0, y, z, t); world.set(WORLD.X - 1, y, z, t); }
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

  // Холмик радиусом r (высота до 2), зеркально на обе стороны
  function hill(cx, cz, r) {
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      const x = cx + dx, z = cz + dz, d = (Math.hypot(dx, dz * 1.2) + rnd() * 0.6) * 3 / r;
      if (world.get(x, TOP, z) !== B.GRASS || world.get(x, TOP + 1, z) !== B.AIR) continue;
      const h = d < 1.3 ? 2 : d < 2.8 ? 1 : 0;
      for (let k = 0; k < h; k++) { setBoth(x, TOP + k, z, B.DIRT); setBoth(x, TOP + k + 1, z, B.GRASS); }
    }
  }

  // Площадка у дальнего края. Раньше тут стоял ангар — его убрали (v0.38, решение владельца),
  // осталась тёмная плита пола. На ней: генератор монеток посередине, торговец слева, кровать напротив него справа.
  function platform() {
    const Z0 = 2, Z1 = 8;                  // от дальнего края до края, что смотрит на возрождение
    for (let x = MX - 6; x <= MX + 6; x++) for (let z = Z0 - 1; z <= Z1; z++) {
      const edge = Math.min(x - (MX - 6), MX + 6 - x, z - (Z0 - 1));
      for (let k = 0; k < 3 + edge; k++) if (world.get(x, TOP - k, z) === B.AIR) setBoth(x, TOP - k, z, k < 2 ? B.DIRT : B.STONE);
      if (world.get(x, TOP, z) !== B.BASE) setBoth(x, TOP, z, x >= MX - 5 && x <= MX + 5 && z >= Z0 && z <= Z1 ? B.BASE : B.GRASS);
    }
    setBoth(MX, TOP, 4, single ? B.BASE : B.GOLD_PAD); // генератор монеток (в «Зачистке» его нет — v0.64)
    setBoth(MX + 3, TOP + 1, 3, B.BED_R_HEAD); // кровать напротив торговца (он на x = MX − 3); подушка — к дальнему краю
    setBoth(MX + 3, TOP + 1, 4, B.BED_R);
  }

  // ----- Земля и ограда -----
  ground();
  // v0.95: дальше всё прежнее строим в «кадре» прежней карты — через мир, сдвинутый на OX вправо (флангов в нём нет)
  const realWorld = world;
  if (OX) world = { set: (x, y, z, t) => realWorld.set(x + OX, y, z, t), get: (x, y, z) => realWorld.get(x + OX, y, z),
    block: (x, y, z) => realWorld.block(x + OX, y, z) };

  // ----- Базы (строим красную, синяя появляется зеркально) -----
  // Рельеф, чтобы база не была плоской: холмик справа… (в «Окопах» на этом месте ангар — ни холмика, ни дерева)
  // (в «Окопах» и «Кроватях» на этом месте ангар — холмик и дерево там стоят в поле перед ним, см. bedsRear)
  if (hunt) hill(MX + 5, 15, 3);
  // …и дерево слева
  if (hunt) tree(MX - 5, TOP + 1, 15);

  // площадка возрождения 3×3
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) setBoth(MX + dx, TOP, 10 + dz, B.BASE);

  // Тёмная площадка у дальнего края: генератор, торговец слева, кровать напротив него
  platform();

  let mobs;
  if (hunt) mobs = compound();
  else if (trench) {
    // траншеи строим «как раньше» (z от 0 до 96), но через сдвинутый мир: всё встаёт на REAR дальше вперёд
    const real = world;
    world = { set: (x, y, z, t) => real.set(x, y, z + REAR, t), get: (x, y, z) => real.get(x, y, z + REAR),
      block: (x, y, z) => real.block(x, y, z + REAR) };
    mobs = trenches();
    world = real;
    for (const m of mobs) m.z += REAR;
  }
  else if (duel) {
    // «Окопы» на двоих (v0.94): середина (96 блоков после тыла) строится в «зеркальном сдвинутом мире» —
    // ставишь красную половину, синяя появляется сама. Ботов нет — воюете вы двое и ваши рядовые (решение владельца).
    const real = world;
    world = mirrorWorld(real, REAR);
    zLen = WORLD.Z;
    trenchDuel();
    world = real;
    mobs = [];
  }
  else {
  // «Кровати» (v0.85): центр строим «как раньше» (z от 0 до 96), но через сдвинутый мир — встаёт на SHIFT дальше, посередине длинной карты.
  // Отражение для синей стороны внутри центра — в его «кадре» длиной FIELD_Z (зеркало то же: середина карты).
  const real = world;
  world = { set: (x, y, z, t) => real.set(x, y, z + SHIFT, t), get: (x, y, z) => real.get(x, y, z + SHIFT),
    block: (x, y, z) => real.block(x, y, z + SHIFT) };
  zLen = FIELD_Z;
  // ----- Центр: круг разбитого асфальта и заброшенная многоэтажка с боевиками -----
  island(MX, 48, 12, B.ASPHALT, false); // на сплошной земле — просто асфальтовая площадь
  // асфальт не сплошной: тут и там земля и обгоревшие куски
  for (let x = MX - 12; x <= MX + 12; x++) for (let z = 36; z <= 60; z++) {
    if (world.get(x, TOP, z) !== B.ASPHALT) continue;
    const r = rnd();
    if (r < 0.08) world.set(x, TOP, z, B.DIRT); else if (r < 0.13) world.set(x, TOP, z, B.CONCRETE_D);
  }
  mobs = building(0);

  // мешки с песком перед обоими входами (укрытие от выстрелов из окон) и бочки
  for (const z of [38, mirrorZ(38)]) {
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
  for (const flip of [false, true]) mobs.push(...house(flip, 0));
  world = real; zLen = WORLD.Z;
  for (const m of mobs) m.z += SHIFT;
  } // конец обычного центра

  // ============================================================
  // «Окопы» (v0.64): траншеи, нейтральная полоса, проволока, мёртвые деревья
  // ============================================================
  // Мёртвое дерево: голый ствол без листвы, обломанная верхушка, пара сухих сучьев
  function deadTree(x, y, z, h) {
    for (let k = 0; k < h; k++) world.set(x, y + k, z, B.DEADLOG);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const n = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const [dx, dz] = dirs[Math.floor(rnd() * 4)];
      const by = y + h - 1 - Math.floor(rnd() * Math.min(3, h - 1)), len = 1 + Math.floor(rnd() * 2);
      for (let l = 1; l <= len; l++) world.set(x + dx * l, by + (l === 2 ? 1 : 0), z + dz * l, B.DEADLOG); // сук уходит вверх
    }
    if (rnd() < 0.5) world.set(x + (rnd() < 0.5 ? 1 : -1), y + h, z, B.DEADLOG); // обломок верхушки торчит вбок
  }
  // Поваленный ствол лежит на земле вдоль x или z
  function fallenLog(x, z, len, alongX) {
    for (let l = 0; l < len; l++) {
      const cx = alongX ? x + l : x, cz = alongX ? z : z + l;
      world.set(cx, surf(cx, cz) + 1, cz, B.DEADLOG);
    }
  }
  // Верхний «твёрдый» блок столбца (проволоку не считаем)
  function surf(x, z) {
    for (let y = TOP + 3; y > TOP - GROUND_DEPTH; y--) if (world.block(x, y, z)) return y;
    return TOP;
  }
  // Сухая трава вместо зелёной, на нейтральной полосе — пятна грязи
  function deadGround() {
    for (let x = 1; x < WORLD.X - 1; x++) for (let z = 1; z < WORLD.Z - 1; z++) for (let y = TOP - 2; y <= TOP + 3; y++) {
      if (world.get(x, y, z) !== B.GRASS) continue;
      const noMans = z > 26 + REAR && z < (duel ? WORLD.Z - 27 - REAR : 68 + REAR); // нейтральная полоса (за тылом)
      world.set(x, y, z, rnd() < (noMans ? 0.3 : 0.08) ? B.MUD : B.DEAD_GRASS);
    }
  }

  // ----- Помощники траншей (общие для одиночных «Окопов» и «Окопов» на двоих, v0.94) -----
  // Линия траншеи. z0 — середина, f — куда смотрит фронт (+1 — на +z, к врагу; −1 — на −z, к тебе).
  // В каждой колонке: задняя клетка и середина — глубина 2 (стоишь — тебя не видно), впереди — ступенька
  // (глубина 1): встал на неё — голова над бруствером, можно стрелять. Перед ступенькой — мешки с бойницами.
  // Возвращает, где у каждого участка ступенька: steps[bay] = z.
  function line(z0, f) {
    const steps = [];
    for (let x = 1; x <= WORLD.X - 2; x++) {
      const b = bayOf(x), fwd = b % 2 === 1, off = fwd ? 2 : 0;
      const zc = z0 + f * off, zb = zc - f, zs = zc + f;
      steps[b] = zs;
      dig(x, zb, 2); dig(x, zc, 2); dig(x, zs, 1);
      world.set(x, TOP - 1, zs, B.PLANKS); // ступенька — деревянная
      // первая и последняя колонка выдвинутого участка — проход к соседним (копаем всю ширину)
      const k = x - 1 - b * BAY;
      if (fwd && (k === 0 || k === BAY - 1)) { dig(x, z0 - f, 2); dig(x, z0, 2); dig(x, z0 + f, 2); }
      // бруствер из мешков: по краям участка, середина участка (3 клетки) — бойница
      if (k <= 1 || k >= 5) world.set(x, TOP + 1, zs + f, B.SANDBAG);
    }
    return steps;
  }
  // Ход сообщения: прямая канава шириной 2 вдоль z от za до zb (глубина 2)
  function commTrench(x, za, zb) {
    for (let z = Math.min(za, zb); z <= Math.max(za, zb); z++) { dig(x, z, 2); dig(x + 1, z, 2); }
  }
  // Блиндаж: комната x0..x1 × z0..z1 глубиной 3 под накатом из брёвен, вход — канава к траншее
  function dugout(x0, x1, z0, z1, doorX, doorZa, doorZb) {
    commTrench(doorX, doorZa, doorZb);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      for (let k = 0; k < 3; k++) world.set(x, TOP - k, z, B.AIR);
      world.set(x, TOP - 3, z, B.PLANKS);                  // пол
      world.set(x, TOP, z, B.DEADLOG);                      // накат
      world.set(x, TOP + 1, z, rnd() < 0.5 ? B.SANDBAG : B.DIRT); // земля и мешки сверху
    }
    world.set(Math.floor((x0 + x1) / 2), TOP, Math.floor((z0 + z1) / 2), B.LAMP); // лампа под потолком
    world.set(x0, TOP - 2, z0, B.CRATE); world.set(x0, TOP - 1, z0, B.CRATE);
    world.set(x1, TOP - 2, z1, B.BARREL); world.set(x1, TOP - 2, z0, B.CRATE);
  }

  // Обшивка выкопанного: пол — доски-настил или грязь, стенки местами из досок, кое-где столбы
  function lining() {
    for (const k of dug) {
      const [x, z] = k.split(',').map(Number);
      if (world.get(x, TOP - 2, z) !== B.AIR) world.set(x, TOP - 2, z, rnd() < 0.6 ? B.PLANKS : B.MUD);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        if (nx < 1 || nx > WORLD.X - 2) continue;
        const t = world.get(nx, TOP - 1, nz);
        if (t === B.DIRT || t === B.STONE) world.set(nx, TOP - 1, nz, (nx + nz) % 4 === 0 ? B.DEADLOG : rnd() < 0.6 ? B.PLANKS : t);
      }
    }
  }

  // n воронок, середины — z0..z0+span; вал вокруг — только у воронок ближе valZ
  function craters(n, z0, span, valZ) {
    for (let i = 0; i < n; i++) {
      const cx = 3 + rnd() * 42, cz = z0 + rnd() * span, r = 1.5 + rnd() * 1.8;
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) for (let z = Math.floor(cz - r - 1); z <= Math.ceil(cz + r + 1); z++) {
        if (x < 1 || x > WORLD.X - 2) continue;
        const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
        if (d < r) {
          const depth = d < r * 0.5 ? 2 : 1;
          for (let k = 0; k < depth; k++) world.set(x, TOP - k, z, B.AIR);
          world.set(x, TOP - depth, z, B.MUD);
        } else if (cz < valZ && d < r + 0.9 && rnd() < 0.55 && world.get(x, TOP, z) !== B.AIR && world.get(x, TOP + 1, z) === B.AIR)
          world.set(x, TOP + 1, z, rnd() < 0.5 ? B.DIRT : B.MUD); // вал вокруг воронки — маленькое укрытие
          // (у вражеской траншеи валов нет: у врага глаза на полблока выше травы, валы ослепили бы его)
      }
    }
  }

  function trenches() {
    dug = new Set();
    // ----- Твоя траншея: перед базой, фронт на +z -----
    const OWN = 21;
    line(OWN, 1);
    commTrench(MX, 14, OWN + 1);                     // ход от базы к траншее (до задней клетки и обычного, и выдвинутого участка)
    for (const x of [MX, MX + 1]) dig(x, 13, 1);     // в начале хода — ступенька: спуск/выход без прыжка с обрыва
    dugout(7, 11, 15, 17, 9, 18, OWN + 1);           // свой блиндаж слева

    // ----- Вражеские траншеи у дальнего края, фронт на −z (к тебе) -----
    const FRONT = 73, SECOND = 84;
    const fs = line(FRONT, -1), ss = line(SECOND, -1);
    // ходы между линиями — на стыках участков, где стрелки не ходят (иначе ход прорезал бы им ступеньку)
    for (const x of [14, 21, 35]) commTrench(x, FRONT - 1, SECOND + 1);
    dugout(8, 12, 88, 90, 10, SECOND - 1, 87);
    dugout(34, 38, 88, 90, 36, SECOND - 1, 87);

    // Пулемётные гнёзда в выдвинутых участках передней линии: мешки в 2 ряда, щель-амбразура, накат сверху
    const nest = (b) => {
      const c = 1 + b * BAY + 3, zs = fs[b], zp = zs - 1;
      for (let x = c - 2; x <= c + 2; x++) {
        world.set(x, TOP + 1, zp, Math.abs(x - c) <= 1 ? B.AIR : B.SANDBAG); // амбразура шириной 3
        world.set(x, TOP + 2, zp, B.SANDBAG);
        for (const z of [zs, zs + 1]) world.set(x, TOP + 2, z, B.DEADLOG);
        for (const z of [zp, zs, zs + 1]) world.set(x, TOP + 3, z, B.SANDBAG);
      }
      return c;
    };

    // ----- Нейтральная полоса -----
    craters(26, 31, 32, 55); // cz ≥ 31: вал не закрывает твои бойницы
    // колючая проволока: ряд на земле (в воронке — на дне). Кольев нет: глаза у врага на ступеньке всего на полблока
    // выше травы — колья закрывали бы ему обзор (проверено)
    const wire = (x, z) => { if (x >= 1 && x <= WORLD.X - 2) world.set(x, surf(x, z) + 1, z, B.WIRE); };
    const belt = (z, gaps) => {
      for (let x = 1; x <= WORLD.X - 2; x++) if (!gaps.some((g) => x === g || x === g + 1)) wire(x, z); // проходы шириной 2
    };
    belt(66, [6, 19, 33, 42]); belt(65, [6, 19, 33, 42]); // перед вражеской траншеей — двойная полоса
    belt(60, [12, 26, 38]);                               // и ещё одна, проходы в другом месте
    for (let i = 0; i < 12; i++) { // обрывки проволоки по всей полосе
      const x = 2 + Math.floor(rnd() * 44), z = 30 + Math.floor(rnd() * 26), n = 2 + Math.floor(rnd() * 3), ax = rnd() < 0.5;
      for (let l = 0; l < n; l++) wire(ax ? x + l : x, ax ? z : z + l);
    }
    // мёртвые деревья, пни и поваленные стволы
    for (let i = 0; i < 11; i++) {
      const x = 3 + Math.floor(rnd() * 42), z = 28 + Math.floor(rnd() * 36);
      if (world.get(x, surf(x, z) + 1, z) !== B.AIR) continue;
      deadTree(x, surf(x, z) + 1, z, 3 + Math.floor(rnd() * 4));
    }
    for (let i = 0; i < 8; i++) { // пни
      const x = 2 + Math.floor(rnd() * 44), z = 27 + Math.floor(rnd() * 38), y = surf(x, z) + 1;
      if (world.get(x, y, z) === B.AIR) { world.set(x, y, z, B.DEADLOG); if (rnd() < 0.4) world.set(x, y + 1, z, B.DEADLOG); }
    }
    for (const [x, z, len, ax] of [[8, 40, 4, true], [30, 47, 5, false], [16, 55, 3, true], [37, 35, 4, true]]) fallenLog(x, z, len, ax);
    // у тыла — тоже мёртвый лес
    for (const [x, z, h] of [[4, 12, 5], [41, 9, 6], [38, 15, 4], [6, 92, 5], [42, 91, 6], [24, 91, 4]]) deadTree(x, surf(x, z) + 1, z, h);
    // ящики и бочки в траншеях
    for (const [x, z] of [[3, OWN - 1], [30, OWN - 1], [45, OWN - 1], [15, FRONT + 1], [33, FRONT + 1], [20, SECOND + 1]])
      if (world.get(x, TOP - 1, z) === B.AIR) world.set(x, TOP - 1, z, rnd() < 0.5 ? B.CRATE : B.BARREL);

    lining();

    // ----- Враги: стрелки на ступеньках, пулемётчики в гнёздах (yaw 0 — лицом к тебе) -----
    const post = (x, z, len, mg) => ({ x, y: TOP, z, yaw: 0, dx: 1, dz: 0, len, mg: !!mg });
    const rifle = (steps, b) => {
      const x0 = 1 + b * BAY, w = Math.min(BAY, WORLD.X - 1 - x0);
      return post(x0 + 1.5, steps[b] + 0.5, Math.max(1, w - 3), false); // ходит вдоль участка, за мешки и обратно
    };
    const list = [];
    for (const b of [0, 2, 3, 4, 6]) list.push(rifle(fs, b));              // передняя линия
    for (const b of [1, 5]) list.push(post(nest(b) + 0.5, fs[b] + 0.5, 0, true)); // пулемёты
    for (const b of [0, 1, 2, 4, 5, 6]) list.push(rifle(ss, b));            // вторая линия
    return list;
  }

  // ----- «Окопы» на двоих (v0.94): середина карты в кадре 0..95, синяя половина — зеркало (z ↔ 95 − z) -----
  // Своя траншея — как в одиночных «Окопах» (z 21, ход от дороги, блиндаж слева). Перед ней проволока (2 полосы),
  // дальше воронки, мёртвые деревья. Посередине — нейтральный генератор монеток в кольце из мешков (z 47/48).
  function trenchDuel() {
    dug = new Set();
    const OWN = 21;
    line(OWN, 1);
    commTrench(MX, 14, OWN + 1);                     // ход сообщения от конца дороги
    for (const x of [MX, MX + 1]) dig(x, 13, 1);     // ступенька в начале хода
    dugout(7, 11, 15, 17, 9, 18, OWN + 1);           // блиндаж слева

    // нейтральная полоса (своя половина: z 26..47)
    craters(12, 30, 16, 48);
    const wire = (x, z) => { if (x >= 1 && x <= WORLD.X - 2) world.set(x, surf(x, z) + 1, z, B.WIRE); };
    const belt = (z, gaps) => {
      for (let x = 1; x <= WORLD.X - 2; x++) if (!gaps.some((g) => x === g || x === g + 1)) wire(x, z); // проходы шириной 2
    };
    belt(29, [6, 19, 33, 42]); belt(30, [6, 19, 33, 42]); // двойная полоса перед своей траншеей
    belt(35, [12, 26, 38]);                               // и ещё одна, проходы в другом месте
    for (let i = 0; i < 6; i++) { // обрывки проволоки
      const x = 2 + Math.floor(rnd() * 44), z = 37 + Math.floor(rnd() * 8), n = 2 + Math.floor(rnd() * 3), ax = rnd() < 0.5;
      for (let l = 0; l < n; l++) wire(ax ? x + l : x, ax ? z : z + l);
    }
    for (let i = 0; i < 6; i++) { // мёртвые деревья
      const x = 3 + Math.floor(rnd() * 42), z = 27 + Math.floor(rnd() * 16);
      if (world.get(x, surf(x, z) + 1, z) !== B.AIR) continue;
      deadTree(x, surf(x, z) + 1, z, 3 + Math.floor(rnd() * 4));
    }
    for (let i = 0; i < 5; i++) { // пни
      const x = 2 + Math.floor(rnd() * 44), z = 27 + Math.floor(rnd() * 18), y = surf(x, z) + 1;
      if (world.get(x, y, z) === B.AIR) { world.set(x, y, z, B.DEADLOG); if (rnd() < 0.4) world.set(x, y + 1, z, B.DEADLOG); }
    }
    for (const [x, z, len, ax] of [[8, 40, 4, true], [37, 38, 4, true], [30, 42, 3, false]]) fallenLog(x, z, len, ax);
    for (const [x, z, h] of [[4, 12, 5], [41, 9, 6], [38, 15, 4]]) deadTree(x, surf(x, z) + 1, z, h); // у тыла
    for (const [x, z] of [[3, OWN - 1], [30, OWN - 1], [45, OWN - 1]])
      if (world.get(x, TOP - 1, z) === B.AIR) world.set(x, TOP - 1, z, rnd() < 0.5 ? B.CRATE : B.BARREL);

    // посередине — генератор монеток в кольце из мешков (середина кольца — на стыке z 47/48, проходы спереди и по бокам)
    for (let x = MX - 7; x <= MX + 7; x++) for (let z = 40; z <= 47; z++) {
      const dx = x - MX, d = Math.hypot(dx, z + 0.5 - 48);
      if (d >= 7) continue;
      if (world.get(x, TOP, z) !== B.AIR) for (let y = TOP + 1; y <= TOP + 12; y++) world.set(x, y, z, B.AIR); // у входов не загораживают деревья и проволока
      if (d >= 4.6) continue;
      for (let y = TOP + 1; y <= TOP + 12; y++) world.set(x, y, z, B.AIR); // площадка ровная: засыпать воронки, убрать проволоку и деревья
      for (let k = 1; k <= 3; k++) world.set(x, TOP - k, z, B.DIRT);
      world.set(x, TOP, z, B.MUD);
      if (d >= 3.4 && Math.abs(dx) > 1 && !(z === 47 && Math.abs(dx) >= 3)) {
        world.set(x, TOP + 1, z, B.SANDBAG);
        if ((x + z) % 2 === 0) world.set(x, TOP + 2, z, B.SANDBAG);
      }
    }
    world.set(MX, TOP, 47, B.GOLD_PAD);

    lining();
  }

  // ----- Тыл «Окопов» (v0.80, просьба владельца): поле с ангаром, ты возрождаешься в ангаре -----
  // Ангар — полукруглая арка из металла над площадкой базы (торговец, кровать, площадка возрождения внутри),
  // открыт вперёд, к фронту. От ворот — разбитая дорога ~100 блоков до хода в свою траншею (z = REAR + 14).
  // Вокруг: старые воронки, мёртвые деревья, столбы связи вдоль дороги, склад ящиков, пустой артиллерийский окоп.
  // Потом здесь будет машина (ангар широкий — справа место под неё).
  // Ангар (v0.80, с v0.85 — и у баз «Кроватей», на обеих сторонах через setBoth): полукруглая арка из металла
  // над площадкой базы, x MX±11, z 1..16, высота 8, задняя стена глухая, спереди окантовка цвета команды.
  const HZ = 16;                                           // длина ангара (z 1..HZ) — ворота на z = HZ
  function hangar() {
    const HX = 11, HH = 8;                                 // полуширина ангара, высота арки
    const hy = (dx) => Math.abs(dx) > HX ? 0 : Math.max(2, Math.round(HH * Math.sqrt(1 - (dx / (HX + 0.5)) ** 2)));
    for (let dx = -HX; dx <= HX; dx++) {
      const x = MX + dx, h = hy(dx), out = hy(dx + Math.sign(dx || 1)); // соседний столбец ближе к краю
      for (let z = 1; z <= HZ; z++) {
        const f = world.get(x, TOP, z);
        if (f !== B.BASE && f !== B.GOLD_PAD) setBoth(x, TOP, z, B.BASE); // пол — плита (генератор не трогаем)
        for (let y = TOP + 1; y <= TOP + h; y++) {
          const shell = y === TOP + h || y > TOP + out || Math.abs(dx) === HX; // обшивка: верх столбца + ступенька до соседа
          if (shell) setBoth(x, y, z, z === HZ ? B.TRIM_R : B.METAL);         // спереди — окантовка цвета команды
          else if (z === 1) setBoth(x, y, z, B.METAL);                         // задняя стена глухая
        }
      }
    }
    for (const z of [5, 12]) setBoth(MX, TOP + HH - 1, z, B.LAMP);            // лампы под потолком
    // у стен — ящики и бочки (место под машину — посередине справа)
    for (const [x, z, t] of [[MX + 9, 2, B.CRATE], [MX + 9, 3, B.CRATE], [MX + 8, 2, B.BARREL], [MX - 9, 2, B.CRATE], [MX - 9, 14, B.BARREL]])
      setBoth(x, TOP + 1, z, t);
    setBoth(MX + 9, TOP + 2, 2, B.CRATE);
  }

  function rear() {
    hangar();
    // «Окопы» на двоих (v0.94): всё, кроме ангара (он сам строит обе стороны), — в зеркальном мире
    const real = world;
    if (!single) world = mirrorWorld(real);

    // дорога: от ворот ангара до хода в траншею, слегка виляет; колея — тропинка с лужами грязи
    const Z0 = HZ + 1, Z1 = REAR + 13;
    const roadX = (z) => MX + 0.5 + Math.sin((z - Z0) * 0.07) * 4 * Math.sin(Math.PI * (z - Z0) / (Z1 - Z0));
    for (let z = Z0; z <= Z1; z++) {
      const c = roadX(z);
      for (let x = Math.round(c - 1.6); x <= Math.round(c + 1.6); x++)
        if (world.get(x, TOP, z) === B.GRASS) world.set(x, TOP, z, rnd() < 0.22 ? B.MUD : B.PATH);
    }
    const nearRoad = (x, z, d) => z >= Z0 - 2 && z <= Z1 + 2 && Math.abs(x + 0.5 - roadX(z)) < d;
    const ax = 9, az = 46;                                 // где артиллерийский окоп
    const busy = (x, z, d) => nearRoad(x, z, d) || (x >= MX + 11 && z <= 30) || Math.hypot(x - ax, z - az) < 6;

    // старые воронки: неглубокие, заросшие, без валов (тыл обстреливали давно)
    for (let i = 0; i < 14; i++) {
      const cx = 3 + rnd() * 42, cz = Z0 + 4 + rnd() * (Z1 - Z0 - 10), r = 1.3 + rnd() * 1.6;
      if (busy(Math.floor(cx), Math.floor(cz), r + 5)) continue; // не под дорогой и столбами
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) {
        if (x < 1 || x > WORLD.X - 2 || Math.hypot(x + 0.5 - cx, z + 0.5 - cz) >= r) continue;
        world.set(x, TOP, z, B.AIR); world.set(x, TOP - 1, z, rnd() < 0.5 ? B.MUD : B.GRASS);
      }
    }
    // столбы связи вдоль дороги: бревно высотой 4 с перекладиной
    for (let z = Z0 + 6; z < Z1 - 4; z += 14) {
      const x = Math.round(roadX(z) + 3.5);
      for (let k = 1; k <= 4; k++) world.set(x, TOP + k, z, B.DEADLOG);
      world.set(x - 1, TOP + 4, z, B.DEADLOG); world.set(x + 1, TOP + 4, z, B.DEADLOG);
    }
    // мёртвые деревья — подальше от дороги
    for (let i = 0; i < 16; i++) {
      const x = 2 + Math.floor(rnd() * 44), z = Z0 + 3 + Math.floor(rnd() * (Z1 - Z0 - 6));
      if (busy(x, z, 5) || world.get(x, TOP + 1, z) !== B.AIR || world.get(x, TOP, z) === B.AIR) continue;
      deadTree(x, TOP + 1, z, 3 + Math.floor(rnd() * 4));
    }
    for (const [x, z, len, ax] of [[5, 34, 4, true], [38, 58, 3, false], [9, 80, 5, true]]) fallenLog(x, z, len, ax);
    // склад у ангара справа: штабеля ящиков, бочки
    for (let x = MX + 14; x <= MX + 18; x += 2) for (let z = 20; z <= 24; z += 2) {
      const h = 1 + Math.floor(rnd() * 3);
      for (let k = 1; k <= h; k++) world.set(x, TOP + k, z, B.CRATE);
    }
    for (const [x, z] of [[MX + 15, 27], [MX + 16, 27], [MX + 19, 21]]) world.set(x, TOP + 1, z, B.BARREL);
    // пустой артиллерийский окоп слева: кольцо из мешков, внутри яма
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
      const d = Math.hypot(dx, dz);
      if (d < 2.2) world.set(ax + dx, TOP, az + dz, B.MUD);
      else if (d < 3.4 && !(dz === -3 && Math.abs(dx) <= 1)) world.set(ax + dx, TOP + 1, az + dz, B.SANDBAG); // проход сзади (к ангару)
    }
    for (const [x, z] of [[ax + 4, az + 3], [ax + 4, az + 4]]) world.set(x, TOP + 1, z, B.CRATE); // ящики со снарядами
    world = real;
  }

  // ----- Тыл «Кроватей» (v0.85, просьба владельца: «карту вдвое больше, ангары на удалении, как в Окопах») -----
  // Строим красную сторону, синяя — зеркально (setBoth). Ангар над базой, от ворот — грунтовка до центра (~70 блоков),
  // по сторонам укрытия на подходе: роща слева, холмы и разваленный сарай справа, сгоревшие машины, мешки.
  // Пешком бегом от ангара до центра ~10 с — для этого в лавке есть вездеход.
  function bedsRear() {
    hangar();
    const Z0 = HZ + 1, Z1 = SHIFT + 37;                    // от ворот ангара до края асфальта центра
    const roadX = (z) => MX + 0.5 + Math.sin((z - Z0) * 0.09) * 3.5 * Math.sin(Math.PI * (z - Z0) / (Z1 - Z0));
    for (let z = Z0; z <= Z1; z++) {
      const c = roadX(z);
      for (let x = Math.round(c - 1.6); x <= Math.round(c + 1.6); x++)
        if (world.get(x, TOP, z) === B.GRASS) setBoth(x, TOP, z, B.PATH);
    }
    // к сгоревшим машинам перед линией обороны — тропинки, как раньше
    path([[MX, SHIFT + 21], [MX - 4, SHIFT + 26], [18, SHIFT + 32], [15, SHIFT + 37]]);
    path([[MX + 1, SHIFT + 25], [29, SHIFT + 30], [32, SHIFT + 37]]);

    // прежние холмик и дерево базы — теперь в поле перед ангаром
    hill(MX + 9, 24, 3);
    tree(MX - 8, TOP + 1, 23);
    // роща слева: укрытие на полпути
    for (const [x, z] of [[5, 41], [10, 44], [4, 49], [12, 52], [7, 56], [11, 60], [4, 63]])
      tree(x + Math.floor(rnd() * 2), TOP + 1, z + Math.floor(rnd() * 2));
    // холмы справа
    hill(39, 50, 4); hill(34, 60, 3);
    // разваленный сарай справа: стены из камня и досок высотой 3, без крыши, с проломами; вход со стороны дороги
    const SX0 = 33, SX1 = 41, SZ0 = 32, SZ1 = 38;
    for (let x = SX0; x <= SX1; x++) for (let z = SZ0; z <= SZ1; z++) {
      if (x !== SX0 && x !== SX1 && z !== SZ0 && z !== SZ1) { if (rnd() < 0.15) setBoth(x, TOP + 1, z, B.PLANKS); continue; } // внутри — обломки досок
      if (x === SX0 && z >= 34 && z <= 35) continue;                    // дверь к дороге
      const top = TOP + 3 - (rnd() < 0.35 ? 1 + Math.floor(rnd() * 2) : 0); // рваный верх
      for (let y = TOP + 1; y <= top; y++) setBoth(x, y, z, y === TOP + 1 || rnd() < 0.4 ? B.STONE : B.PLANKS);
    }
    // сгоревшие машины и мешки — укрытия у дороги
    burntCar(16, 66); burntCar(33, 70);
    for (const [x0, z] of [[6, 72], [36, 78], [MX - 7, 20], [MX + 4, 20]])
      for (let x = x0; x < x0 + 4; x++) { setBoth(x, TOP + 1, z, B.SANDBAG); if (x !== x0 + 1) setBoth(x, TOP + 2, z, B.SANDBAG); }
    for (const [x, z] of [[15, 30], [30, 52], [9, 76]]) setBoth(x, TOP + 1, z, B.BARREL);
  }

  // ----- «Зачистка»: застройка террористов на месте синей базы -----
  // Многоэтажка и два домика сдвинуты на OZ блоков к дальнему краю, окна смотрят на тебя.
  // Между твоей базой и ними — поле ~40 блоков: пара сгоревших машин и мешки — единственные укрытия.
  // Посты террористов — у окон фасада и на крышах: простреливают поле и не подпускают.
  function compound() {
    const OZ = 30;
    building(OZ);
    house(false, OZ); house(true, OZ);
    // укрытия в поле
    for (const [cx, cz] of [[13, 34], [32, 40], [20, 52], [38, 57]]) burntCar(cx, cz, false);
    for (const [x0, z, n] of [[6, 46], [27, 47], [10, 61], [30, 63], [18, 66]].map(([x, z]) => [x, z, 4]))
      for (let x = x0; x < x0 + n; x++) { world.set(x, TOP + 1, z, B.SANDBAG); if (x !== x0 + 1) world.set(x, TOP + 2, z, B.SANDBAG); }
    for (const [x, z] of [[16, 45], [34, 50], [8, 58], [41, 64]]) world.set(x, TOP + 1, z, B.BARREL);
    // передний край застройки: рваный бетонный забор с проходами
    for (let x = 1; x < WORLD.X - 1; x++) {
      if (x % 9 === 4 || x % 9 === 5 || rnd() < 0.15) continue; // проходы и проломы
      for (let y = TOP + 1; y <= TOP + 2; y++) world.set(x, y, 70, rnd() < 0.25 ? B.CONCRETE_D : B.CONCRETE);
    }
    const Z0 = 43 + OZ, F = [TOP, TOP + 4, TOP + 8, TOP + 12, TOP + 16]; // многоэтажка: фасад и перекрытия
    const p = (x, y, z, len) => ({ x, y, z, yaw: 0, dx: len > 0 ? 1 : -1, dz: 0, len: Math.abs(len) }); // yaw 0 — лицом к тебе
    const hz = 44 + OZ + 1.5;                                             // домики: ряд у переднего окна
    return [
      p(MX - 2.5, F[0] + 1, Z0 + 2.5, 3),                                  // холл — стреляет через дверь
      p(MX - 3.5, F[1] + 1, Z0 + 1.5, 4), p(MX + 1.5, F[1] + 1, Z0 + 1.5, 2), // 2-й этаж
      p(MX + 0.5, F[2] + 1, Z0 + 1.5, -4), p(MX + 1.5, F[2] + 1, Z0 + 1.5, 2), // 3-й
      p(MX + 0.5, F[3] + 1, Z0 + 1.5, 3),                                  // 4-й (левый угол обрушен)
      p(MX + 0.5, F[4] + 1, Z0 + 1.5, 3),                                  // крыша
      p(4 + 1.5, H[1] + 1, hz, 4), p(4 + 1.5, H[2] + 1, hz, 4),            // левый домик: 2-й этаж и крыша
      p(WORLD.X - 5.5, H[1] + 1, hz, -4), p(WORLD.X - 5.5, H[2] + 1, hz, -4), // правый
    ];
  }

  // Сгоревшая машина: кузов 2 × 4 из металла, кабина посередине, колёса-бочки. Ставится и для синей стороны
  function burntCar(cx, cz, both = true) {
    for (const z0 of both ? [cz, mirrorZ(cz) - 3] : [cz]) {
      for (let dx = 0; dx <= 1; dx++) for (let dz = 0; dz <= 3; dz++) {
        world.set(cx + dx, TOP + 1, z0 + dz, rnd() < 0.3 ? B.CONCRETE_D : B.METAL);
        if (dz === 1 || dz === 2) world.set(cx + dx, TOP + 2, z0 + dz, rnd() < 0.5 ? B.CONCRETE_D : B.METAL);
      }
    }
  }

  // Домик 8 × 8 (x 4..11, z 44..51), два этажа и плоская крыша с парапетом.
  // Сквозные двери на обе стороны (как у многоэтажки), окна, лестница у стены, на 2-м этаже — двое боевиков.
  // oz — сдвиг по z (в «Зачистке» домики стоят у дальнего края). Возвращает посты своих боевиков.
  function house(flip, oz) {
    const X = (lx) => (flip ? mirrorX(4 + lx) : 4 + lx); // lx 0..7 — x внутри домика
    const Z0 = 44 + oz, Z1 = 51 + oz;
    const STAIR = 6;                                       // столбец лестницы (у стены, подальше от двери)
    // полы и крыша (в полу второго этажа — дыра над лестницей)
    for (let k = 0; k < H.length; k++)
      for (let lx = 0; lx <= 7; lx++) for (let z = Z0; z <= Z1; z++) {
        if (k === 1 && lx === STAIR && z >= 46 + oz && z <= 48 + oz) continue;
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
      for (let y = H[0] + 1; y < H[0] + 1 + i; y++) world.set(X(STAIR), y, 46 + oz + i, B.CONCRETE);
      world.set(X(STAIR), H[0] + 1 + i, 46 + oz + i, B.STAIR_PZ);
    }
    world.set(X(STAIR), H[1], 49 + oz, B.STAIR_PZ);
    // хлам на первом этаже
    world.set(X(1), H[0] + 1, Z0 + 1, B.CRATE); world.set(X(1), H[0] + 1, Z1 - 1, B.BARREL);
    // боевики на втором этаже: один у окон на красную сторону, другой — на синюю; ходят вдоль x
    const px = (lx) => (flip ? XL - (4 + lx + 0.5) : 4 + lx + 0.5); // центр клетки lx
    const dir = flip ? -1 : 1;
    return [
      { x: px(1), y: H[1] + 1, z: Z0 + 1.5, yaw: 0, dx: dir, dz: 0, len: 4 },
      { x: px(1), y: H[1] + 1, z: Z1 - 0.5, yaw: Math.PI, dx: dir, dz: 0, len: 4 },
    ];
  }

  // Многоэтажка: 4 этажа + плоская крыша. Перекрытия через 4 блока, внутри — лестница
  // зигзагом (пролёты по 3 ступеньки), окна в два блока, сквозные двери на обе стороны.
  // Угол верхнего этажа обрушен, стены местами пробиты и закопчены.
  // oz — сдвиг по z (в «Зачистке» здание у дальнего края). Возвращает посты боевиков обычной карты.
  function building(oz) {
    const X0 = MX - 5, X1 = MX + 5, Z0 = 43 + oz, Z1 = 52 + oz; // 11 × 10 блоков, зеркально по z
    const F = [TOP, TOP + 4, TOP + 8, TOP + 12, TOP + 16]; // высоты перекрытий (последнее — крыша)
    const stairX = (k) => (k % 2 === 0 ? MX + 4 : MX + 3);  // пролёт с этажа k: чётные — у стены, нечётные — рядом
    const ruined = (x, z) => x <= X0 + 3 && z <= Z0 + 3;   // обрушенный угол наверху

    // перекрытия (с дыркой над каждым пролётом лестницы)
    for (let k = 0; k < F.length; k++)
      for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) {
        if (k > 0 && x === stairX(k - 1) && z >= 46 + oz && z <= 48 + oz) continue;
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
        const z = (up > 0 ? 46 + i : 48 - i) + oz;
        for (let y = F[k] + 1; y < F[k] + 1 + i; y++) world.set(x, y, z, B.CONCRETE);
        world.set(x, F[k] + 1 + i, z, st);
      }
      world.set(x, F[k + 1], (up > 0 ? 49 : 45) + oz, st);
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
    world.set(MX, F[4], 48 + oz, oz ? B.CONCRETE : B.GOLD_PAD); // в «Зачистке» генератора на крыше нет

    // Посты боевиков: на каждом этаже по двое — один у окна на красную сторону, другой на синюю.
    // pz — вдоль какой оси ходят туда-сюда (dx, dz) и на сколько блоков (len).
    const post = (x, k, z, len) => {
      const faceRed = z < 48 + oz;
      return { x, y: F[k] + 1, z, yaw: faceRed ? 0 : Math.PI, dx: len > 0 ? 1 : -1, dz: 0, len: Math.abs(len) };
    };
    return [
      post(MX - 2.5, 0, 46.5, 3), post(MX - 2.5, 0, zLen - 46.5, 3),  // охрана холла
      post(MX - 3.5, 1, 44.5, 4), post(MX - 3.5, 1, zLen - 44.5, 4),
      post(MX + 0.5, 2, 44.5, -4), post(MX + 0.5, 2, zLen - 44.5, -4),
    ];
  }

  // ============================================================
  // Фланги «Поля» (v0.95, решение владельца: «приоритет флангам»). Карта шире на FLANK с каждой стороны,
  // прежняя карта (тылы с ангарами, центр с многоэтажкой) — посередине, x OX..OX+47.
  // Слева — ДЕРЕВНЯ: дорога от ангара, домики, сады, посередине амбар с генератором монеток.
  // Справа — ПРОМЗОНА: бетонный забор, контейнеры, нефтебаза в тылу, посередине склад с генератором.
  // Между флангом и центром — живая изгородь (слева) и забор (справа) с проходами: три «коридора» наступления,
  // а линию обороны центра можно обойти по флангу. Строим только красную половину (z ≤ 95) через setBoth —
  // синяя зеркальная; амбар и склад поперёк середины — тоже половинками, поэтому симметричны даже пробоины.
  // Координаты здесь настоящие (x 0..95).
  // ============================================================
  function flanks() {
    const HALF = WORLD.Z / 2 - 1;                   // 95 — последняя клетка красной половины
    const RX = OX + XL;                             // 72 — первая клетка правого фланга

    // --- Деревенский домик w × d: низ из камня, стены из досок, углы — брёвна, окна, дверь 2 × 2 со стороны дороги
    // (doorX +1 — дверь в правой стене, −1 — в левой), плоская крыша из досок. ruin — без крыши, стены обвалены.
    function cottage(x0, z0, w, d, doorX, ruin) {
      const x1 = x0 + w - 1, z1 = z0 + d - 1, zm = z0 + Math.floor(d / 2) - 1;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        setBoth(x, TOP, z, B.PLANKS);                 // пол
        const wallX = x === x0 || x === x1, wallZ = z === z0 || z === z1;
        if (!wallX && !wallZ) continue;
        const corner = wallX && wallZ;
        const door = (doorX > 0 ? x === x1 : x === x0) && (z === zm || z === zm + 1);
        const top = ruin && !corner && rnd() < 0.5 ? TOP + 1 + Math.floor(rnd() * 2) : TOP + 3;
        for (let y = TOP + 1; y <= top; y++) {
          if (door && y <= TOP + 2) continue;
          if (!corner && !door && y === TOP + 2 && (wallX ? (z - z0) % 2 === 1 : (x - x0) % 2 === 1)) continue; // окно
          setBoth(x, y, z, corner ? B.LOG : y === TOP + 1 ? B.STONE : ruin && rnd() < 0.3 ? B.CONCRETE_D : B.PLANKS);
        }
      }
      if (!ruin) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (rnd() > 0.08) setBoth(x, TOP + 4, z, B.PLANKS);
      setBoth(doorX > 0 ? x0 + 1 : x1 - 1, TOP + 1, z0 + 1, rnd() < 0.5 ? B.CRATE : B.BARREL); // хлам в углу
    }
    // Низкий заборчик из досок (1 блок — перепрыгнуть можно), кое-где выломан
    const picket = (x0, x1, z0, z1) => {
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (rnd() > 0.2) setBoth(x, TOP + 1, z, B.PLANKS);
    };
    // Живая изгородь: листва высотой 2–3 (не перепрыгнуть), кое-где ствол. gaps — где проходы шириной 3 (z начала)
    function hedge(x0, x1, z0, z1, gaps) {
      for (let z = z0; z <= Math.min(z1, HALF); z++) {
        if (gaps.some((g) => z >= g && z < g + 3)) continue;
        for (let x = x0; x <= x1; x++) {
          const h = rnd() < 0.5 ? 3 : 2;
          for (let y = TOP + 1; y <= TOP + h; y++) setBoth(x, y, z, z % 7 === 0 && x === x0 && y <= TOP + 2 ? B.LOG : B.LEAVES);
        }
      }
    }
    // Бетонный забор высотой 3 с рваным верхом. alongX — тянется вдоль x (иначе вдоль z); gaps — проходы шириной 3
    function wall(a0, a1, c, alongX, gaps) {
      for (let a = a0; a <= a1; a++) {
        if (gaps.some((g) => a >= g && a < g + 3)) continue;
        const x = alongX ? a : c, z = alongX ? c : a;
        if (z > HALF) continue;
        const h = rnd() < 0.25 ? 2 : 3;
        for (let y = TOP + 1; y <= TOP + h; y++) setBoth(x, y, z, rnd() < 0.2 ? B.CONCRETE_D : B.CONCRETE);
      }
    }
    // Контейнер 2 × 6 вдоль z, высотой h (1 — укрытие, через которое можно перелезть; 2 — нет)
    const container = (x0, z0, h) => {
      for (let x = x0; x <= x0 + 1; x++) for (let z = z0; z <= z0 + 5; z++) for (let y = TOP + 1; y <= TOP + h; y++) setBoth(x, y, z, B.METAL);
    };
    // Штабель ящиков 2 × 2 высотой h
    const crates = (x0, z0, h) => {
      for (let x = x0; x <= x0 + 1; x++) for (let z = z0; z <= z0 + 1; z++) for (let y = TOP + 1; y <= TOP + h; y++) setBoth(x, y, z, B.CRATE);
    };

    // ================= ЛЕВЫЙ ФЛАНГ — ДЕРЕВНЯ (x 1..23) =================
    // дорога: от грунтовки у ангара влево, потом вдоль деревни до ворот амбара
    path([[OX + MX - 2, 27], [OX + 12, 31], [24, 35], [14, 40], [12, 50], [13, 62], [12, 74], [11, 86]]);
    // домики по обе стороны дороги (дверью к ней)
    cottage(3, 44, 7, 6, 1, false);
    cottage(16, 50, 6, 7, -1, false);
    cottage(3, 58, 7, 7, 1, true);
    cottage(16, 66, 6, 6, -1, true);
    cottage(3, 72, 7, 6, 1, false);
    cottage(16, 78, 6, 6, -1, false);
    // сады: заборчики и яблони
    picket(3, 9, 52, 52); picket(3, 9, 67, 67); picket(16, 21, 59, 59); picket(16, 21, 75, 75);
    for (const [x, z] of [[6, 68], [18, 62], [7, 84], [5, 24], [13, 21], [19, 27], [4, 36]]) tree(x, TOP + 1, z);
    hill(9, 30, 3);
    // изгородь между деревней и центром: проходы на z 48, 62, 76 (дальше, у амбара, — открыто: обход линии обороны)
    hedge(22, 23, 40, 86, [48, 62, 76]);

    // Амбар поперёк середины: x 3..19, z 88..103. Доски на брёвнах, крыша двускатная ступеньками (дыры — свет внутри),
    // ворота 5 × 3 с обоих торцов, боковые проёмы 4 × 3 (к центру и к лесу), окна под крышей.
    const BX0 = 3, BX1 = 19, BZ0 = 88, bmid = (BX0 + BX1) / 2;
    for (let x = BX0; x <= BX1; x++) for (let z = BZ0; z <= HALF; z++) {
      setBoth(x, TOP, z, B.PLANKS);
      const roofY = TOP + 6 - Math.floor(Math.abs(x - bmid) / 3); // середина TOP+6, к краям ниже
      if (rnd() > 0.1) setBoth(x, roofY, z, B.PLANKS);
      const wallX = x === BX0 || x === BX1, wallZ = z === BZ0;
      if (!wallX && !wallZ) continue;
      for (let y = TOP + 1; y < roofY; y++) {
        if (wallZ && x >= bmid - 2 && x <= bmid + 2 && y <= TOP + 3) continue;   // ворота
        if (wallX && z >= HALF - 1 && y <= TOP + 3) continue;                    // боковой проём (z 94..97)
        if (y === TOP + 3 && (wallX ? z % 3 === 0 : x % 3 === 0)) continue;      // окна
        setBoth(x, y, z, (wallX && z % 4 === 0) || (wallZ && (wallX || x % 4 === 0)) ? B.LOG : B.PLANKS);
      }
    }
    // внутри — штабеля ящиков (укрытия), генератор монеток посередине
    crates(5, 91, 2); crates(15, 91, 1); crates(6, 94, 1);
    world.set(FLANK_GEN[0][0], TOP, FLANK_GEN[0][1], B.GOLD_PAD);

    // ================= ПРАВЫЙ ФЛАНГ — ПРОМЗОНА (x 72..94) =================
    // дорога: от грунтовки у ангара вправо, через ворота промзоны до склада
    path([[OX + MX + 3, 27], [OX + MX + 13, 31], [RX, 34], [RX + 11, 38], [RX + 11, 86]]);
    // нефтебаза в тылу: две цистерны (круглые, из металла) и бочки
    for (const [cx, cz, r] of [[RX + 7, 25, 2.6], [RX + 16, 31, 2.2]])
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++)
        if (Math.hypot(x + 0.5 - cx, z + 0.5 - cz) < r) for (let y = TOP + 1; y <= TOP + 4; y++) setBoth(x, y, z, B.METAL);
    for (const [x, z] of [[RX + 11, 22], [RX + 12, 22], [RX + 12, 23], [RX + 3, 31], [RX + 20, 24]]) setBoth(x, TOP + 1, z, B.BARREL);
    // забор промзоны: поперёк (z 40, ворота на дороге) и вдоль центра (x 73, проходы на z 50, 64, 78)
    wall(RX + 1, WORLD.X - 2, 40, true, [RX + 9, RX + 12]);
    wall(41, 86, RX + 1, false, [50, 64, 78]);
    // контейнеры и ящики — укрытия на подходе к складу
    container(RX + 4, 45, 2); container(RX + 17, 47, 2); container(RX + 5, 57, 1); container(RX + 16, 60, 2);
    container(RX + 4, 70, 2); container(RX + 18, 73, 1); container(RX + 15, 80, 1);
    crates(RX + 13, 52, 2); crates(RX + 7, 65, 1); crates(RX + 13, 68, 2);
    for (const [x, z] of [[RX + 8, 52], [RX + 9, 53], [RX + 20, 57], [RX + 3, 81]]) setBoth(x, TOP + 1, z, B.BARREL);

    // Склад поперёк середины: x 75..92, z 87..104. Бетонные стены высотой 5, крыша из металла с дырами,
    // ворота 6 × 4 с обоих торцов, боковые проёмы (к центру — 6, к лесу — 4), окна под крышей.
    const WX0 = RX + 3, WX1 = RX + 20, WZ0 = 87, wmid = (WX0 + WX1) / 2;
    for (let x = WX0; x <= WX1; x++) for (let z = WZ0; z <= HALF; z++) {
      setBoth(x, TOP, z, B.CONCRETE);
      if (rnd() > 0.12) setBoth(x, TOP + 6, z, B.METAL);
      const wallX = x === WX0 || x === WX1, wallZ = z === WZ0;
      if (!wallX && !wallZ) continue;
      for (let y = TOP + 1; y <= TOP + 5; y++) {
        if (wallZ && Math.abs(x - wmid) < 3 && y <= TOP + 4) continue;              // ворота
        if (wallX && z >= HALF - (x === WX0 ? 2 : 1) && y <= TOP + 3) continue;      // боковые проёмы
        if (y === TOP + 4 && (wallX ? z % 3 === 0 : x % 3 === 0)) continue;           // окна
        setBoth(x, y, z, rnd() < 0.2 ? B.CONCRETE_D : B.CONCRETE);
      }
    }
    // внутри — ящики и контейнер (укрытия), генератор монеток посередине
    crates(WX0 + 3, 91, 2); crates(WX1 - 4, 90, 1); container(WX1 - 3, 92, 1); crates(WX0 + 2, 94, 1);
    world.set(FLANK_GEN[1][0], TOP, FLANK_GEN[1][1], B.GOLD_PAD);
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
  if (trench || duel) rear();  // тыл «Окопов»: ангар, дорога к своей траншее (на двоих — с обеих сторон)
  else if (beds) bedsRear();   // тыл «Кроватей» (v0.85): ангар, дорога к центру, укрытия в поле
  else { // «Зачистка» — прежняя база без ангара
    path([[MX, 12], [MX - 1, 13], [MX - 1, 17], [MX, 20], [MX + 1, 27], [MX, 33], [MX, 37]]); // от возрождения к центру
    path([[MX, 21], [MX - 4, 26], [18, 32], [15, 37]]);   // развилка влево
    path([[MX + 1, 25], [29, 30], [32, 37]]);              // и вправо
    path([[MX - 2, 10], [MX - 4, 11], [MX - 5, 13]]);      // к дереву
    path([[MX + 2, 10], [MX + 3, 11]]);                    // к холмику
    path([[MX - 2, 9], [MX - 6, 9]]);                      // вдоль площадки
    path([[MX + 2, 9], [MX + 6, 9]]);
  }
  world = realWorld; // дальше — настоящие координаты
  if (OX) flanks();  // «Поле» (v0.95): деревня слева, промзона справа

  // ----- Описание карты для правил игры -----
  MAP.spawns = [
    { x: MX + 0.5, y: TOP + 1, z: 10.5, yaw: Math.PI },             // красные смотрят на +z (к центру)
    { x: MX + 0.5, y: TOP + 1, z: mirrorZ(10) + 0.5, yaw: 0 },      // синие смотрят на -z
  ];
  MAP.beds = [
    [[MX + 3, TOP + 1, 3], [MX + 3, TOP + 1, 4]],
    [[MX + 3, TOP + 1, mirrorZ(3)], [MX + 3, TOP + 1, mirrorZ(4)]],
  ];
  // торговец стоит на площадке слева и смотрит на возрождение (face — куда он смотрит, когда никого нет)
  MAP.shops = [
    { x: MX - 3 + 0.5, y: TOP + 1, z: 3.5, face: { x: MX + 0.5, z: 10.5 } },
    { x: MX - 3 + 0.5, y: TOP + 1, z: mirrorZ(3) + 0.5, face: { x: MX + 0.5, z: mirrorZ(10) + 0.5 } },
  ];
  // Сундука на карте нет (v0.31) — с v0.33 его покупают в лавке и ставят сами (Game.placeAt записывает сюда)
  MAP.chests = [null, null];
  if (single) { MAP.beds[1] = null; MAP.shops[1] = null; } // у врагов миссии нет ни кровати, ни торговца
  if (trench || duel) deadGround();
  fence(); // последней: коренная порода поверх всего, что могло залезть в стену или дно
  MAP.mobs = mobs;
  MAP.gens = single ? [] : [ // в одиночных миссиях фарма нет (v0.64) — бюджет на весь штурм (HUNT/TRENCH.budget)
    { type: 'base_coin', team: 0, x: MX, y: TOP + 1, z: 4 },
    { type: 'base_coin', team: 1, x: MX, y: TOP + 1, z: mirrorZ(4) },
    duel ? { type: 'center_coin', team: -1, x: MX, y: TOP + 1, z: REAR + 47 } // «Окопы» на двоих: посреди нейтральной полосы
      : { type: 'center_coin', team: -1, x: MX, y: TOP + 17, z: 48 + SHIFT }, // на крыше многоэтажки (крыша — TOP + 16)
  ];
  if (OX) {
    // v0.95: всё выше посчитано в «кадре» прежней карты — сдвигаем на OX в настоящие координаты
    for (const sp of MAP.spawns) sp.x += OX;
    for (const b of MAP.beds) if (b) for (const c of b) c[0] += OX;
    for (const sh of MAP.shops) if (sh) { sh.x += OX; sh.face.x += OX; }
    for (const g of MAP.gens) g.x += OX;
    for (const m of mobs) m.x += OX;
    // генераторы флангов: в амбаре деревни и на складе промзоны. z 96 и 95 — один чуть ближе к синим, другой к красным (честно)
    MAP.gens.push({ type: 'flank_coin', team: -1, x: FLANK_GEN[0][0], y: TOP + 1, z: FLANK_GEN[0][1] },
      { type: 'flank_coin', team: -1, x: FLANK_GEN[1][0], y: TOP + 1, z: FLANK_GEN[1][1] });
  }

  // живая трава на травяных блоках (grass.js) и лес вокруг (forest.js)
  Grass.build(world);
  Forest.build(world.scene, TOP, trench || duel); // в «Окопах» — мёртвый лес
}
