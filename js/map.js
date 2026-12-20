// ============================================================
// map.js — КАРТЫ: «Большая Токмачка» (полуразрушенный город, ангары за городом) и «Малая Токмачка» (две траншеи)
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

// v0.99 (решение владельца): карт ровно две, и они ОДИНАКОВЫЕ для игры с другом и офлайна — у обеих два ангара,
// синяя половина — зеркало красной.
//  map 'field'  — «Большая Токмачка» (96×352, v1.00, v1.04): ангары у торцов, за длинным пустырём — полуразрушенный город, в центре площадь с многоэтажкой;
//  map 'trench' — «Малая Токмачка» (бывшие «Окопы»; v1.18 — ×3 по обеим сторонам, 144×864): у каждого тыл 288 с ангаром и дорогами,
//                 посередине (288) две траншеи друг против друга.
// bots = true — офлайн: на синей половине ставятся посты ботов (MAP.mobs), генераторов нет (бюджет вместо фарма).
// С другом ботов на карте нет — ни нейтральных, ни чьих-то.
function buildMap(world, map = 'field', bots = false) {
  const duel = map === 'trench';         // «Малая Токмачка»
  // у «Малой Токмачки» с каждой стороны тыл REAR с ангаром (rear()), середина MID — траншеи (trenchDuel())
  // v1.18 (владелец: «ровно в 3 раза больше, такую же пустынную, просто с дорогами»): все расстояния ×S, площадь ×S² —
  // поэтому и воронок, деревьев, обрывков проволоки ×S² (плотность та же)
  const S = duel ? TRENCH.scale : 1;
  const REAR = duel ? TRENCH.rear : 0;
  const MID = duel ? TRENCH.mid : FIELD_Z;
  // «Большая Токмачка»: ангары, площадка базы и многоэтажка в центре строятся в «кадре» прежней карты 48×96: он сдвинут на OX вправо
  // и на SHIFT вперёд (многоэтажка — посередине длинной карты). Город вокруг — city(), уже в настоящих координатах.
  const GAP = duel ? 0 : CITY.gap;       // v1.04: лишний пустырь между ангаром и городом (с каждой стороны)
  const SHIFT = duel ? 0 : BEDS_REAR + GAP; // на сколько сдвинута многоэтажка
  // «Большая Токмачка» — 96, «Малая Токмачка» (v1.18) — 144: у обеих ангар и площадка базы — в кадре 48 посередине (сдвиг OX)
  const XL = FIELD_X, OX = duel ? TRENCH.side : FLANK;
  world.resize(MID + 2 * REAR + 2 * SHIFT, XL + 2 * OX); // «Малая Токмачка»: 288 + 288 + 288 = 864 × 144; «Большая Токмачка» 352 × 96
  // генераторы «Большой Токмачки» в павильонах по краям площади; z 96 и 95 — один чуть ближе к синим, другой к красным (честно)
  const FLANK_GEN = [[11, WORLD.Z / 2], [OX + XL + 11, WORLD.Z / 2 - 1]];
  world.clear();
  Minimap.need = true; // миникарта: пока строим, отдельные блоки не отмечаем — потом перерисуем целиком
  const rnd = mulberry32(MAP_SEED);
  const MX = 24, TOP = 20;               // центр карты по x (в кадре 48) и высота поверхности
  const CX = MX + OX;                     // центр карты по x в настоящих координатах
  // «Малая Токмачка»: своя траншея — на OWN в кадре середины; ходы сообщения к ней (по 2 клетки шириной, x и x + 1) —
  // от главной дороги посередине и от двух боковых (v1.18)
  const OWN = 21 * S;
  const LANES = duel ? [CX - 46, CX, CX + 46] : [];
  let zLen = WORLD.Z;                     // длина «кадра», в котором строим (центр «Кроватей» строится в кадре длиной FIELD_Z)
  const mirrorZ = (z) => zLen - 1 - z;    // отражение для синей стороны

  // Поставить блок на красной стороне и зеркально на синей
  const setBoth = (x, y, z, type) => {
    world.set(x, y, z, type);
    world.set(x, y, mirrorZ(z), blueOf(type));
  };
  // какой блок у синих вместо красного (шерсть, кровать, окантовка ангара; ступенька вдоль z смотрит в другую сторону)
  function blueOf(type) {
    if (type === B.STAIR_PZ) return B.STAIR_NZ;
    if (type === B.STAIR_NZ) return B.STAIR_PZ;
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
  // Траншеи «Малой Токмачки» (v0.94 — объявлено здесь, до постройки: функции ниже вызываются раньше, чем дошли бы до них)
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
    setBoth(MX, TOP, 4, B.GOLD_PAD); // генератор монеток (офлайн его нет — плиту заменим в конце)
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
  // площадка возрождения 3×3
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) setBoth(MX + dx, TOP, 10 + dz, B.BASE);

  // Тёмная площадка у дальнего края: генератор, торговец слева, кровать напротив него
  platform();

  let mobs;          // посты ботов (офлайн) в кадре: x сдвинем на OX в конце
  let realPosts = []; // посты ботов уже в настоящих координатах (траншея, город)
  if (duel) {
    // «Малая Токмачка» (v0.94): середина (MID блоков после тыла) строится в «зеркальном сдвинутом мире» —
    // ставишь красную половину, синяя появляется сама. Посты ботов — в синей траншее. x — настоящие (вся ширина карты).
    const real = world;
    world = mirrorWorld(realWorld, REAR);
    zLen = WORLD.Z;
    realPosts = trenchDuel();
    world = real;
    mobs = [];
  }
  else {
    // «Большая Токмачка»: в центре площади — старая заброшенная многоэтажка (4 этажа + крыша с генератором). Строим её «как раньше»
    // в кадре длиной FIELD_Z, сдвинутом на SHIFT (посередине длинной карты), — она сама симметрична. Остальной город — city().
    const real = world;
    world = { set: (x, y, z, t) => real.set(x, y, z + SHIFT, t), get: (x, y, z) => real.get(x, y, z + SHIFT),
      block: (x, y, z) => real.block(x, y, z + SHIFT) };
    zLen = FIELD_Z;
    building(0); // её посты не нужны: боты офлайна — в синих домах города
    world = real; zLen = WORLD.Z;
    mobs = [];
  }

  // ============================================================
  // «Малая Токмачка» (бывшие «Окопы», v0.64): траншеи, нейтральная полоса, проволока, мёртвые деревья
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
      const noMans = z > REAR + OWN + 5 && z < WORLD.Z - REAR - OWN - 6; // нейтральная полоса (между траншеями)
      world.set(x, y, z, rnd() < (noMans ? 0.3 : 0.08) ? B.MUD : B.DEAD_GRASS);
    }
  }

  // ----- Помощники траншей -----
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
      const cx = 3 + rnd() * (WORLD.X - 6), cz = z0 + rnd() * span, r = 1.5 + rnd() * 1.8;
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

  // ----- «Малая Токмачка» (v0.94; v1.18 — всё ×S): середина карты в кадре 0..MID−1 по z (x — настоящие, вся ширина),
  // синяя половина — зеркало (z ↔ MID − 1 − z). Своя траншея — z OWN, к ней ходы сообщения от трёх дорог (LANES),
  // у каждого хода слева блиндаж. Перед траншеей проволока, дальше воронки, мёртвые деревья.
  // Посередине — нейтральный генератор монеток в кольце из мешков (на стыке z C − 1 / C).
  function trenchDuel() {
    dug = new Set();
    const W = WORLD.X, C = MID / 2, N = S * S; // N — во столько раз больше площадь (столько же раз больше всякой всячины)
    // повторить список x по ширине: прежняя карта была шириной 48 — узор проходов и ящиков повторяется S раз
    const tile = (xs) => xs.flatMap((x) => Array.from({ length: S }, (_, k) => x + k * FIELD_X)).filter((x) => x <= W - 3);
    const steps = line(OWN, 1);
    for (const lx of LANES) {
      commTrench(lx, OWN - 9, OWN + 1);                       // ход сообщения от конца дороги
      for (const x of [lx, lx + 1]) dig(x, OWN - 10, 1);      // ступенька в начале хода
      const x0 = lx - 17;                                     // блиндаж слева от хода
      dugout(x0, x0 + 4, OWN - 6, OWN - 4, x0 + 2, OWN - 3, OWN + 1);
    }

    // нейтральная полоса (своя половина: z OWN + 5 .. C − 1)
    craters(12 * N, 30 * S, 16 * S, C);
    const wire = (x, z) => { if (x >= 1 && x <= W - 2) world.set(x, surf(x, z) + 1, z, B.WIRE); };
    const belt = (z, gaps) => {
      for (let x = 1; x <= W - 2; x++) if (!gaps.some((g) => x === g || x === g + 1)) wire(x, z); // проходы шириной 2
    };
    belt(29 * S, tile([6, 19, 33, 42])); belt(29 * S + 1, tile([6, 19, 33, 42])); // двойная полоса перед своей траншеей
    belt(35 * S, tile([12, 26, 38]));                                            // ещё одна, проходы в другом месте
    if (S > 1) belt(40 * S, tile([4, 17, 30, 44]));                              // v1.18: полоса длиннее — и полос больше
    for (let i = 0; i < 6 * N; i++) { // обрывки проволоки
      const x = 2 + Math.floor(rnd() * (W - 4)), z = 37 * S + Math.floor(rnd() * 8 * S), n = 2 + Math.floor(rnd() * 3), ax = rnd() < 0.5;
      for (let l = 0; l < n; l++) wire(ax ? x + l : x, ax ? z : z + l);
    }
    for (let i = 0; i < 6 * N; i++) { // мёртвые деревья
      const x = 3 + Math.floor(rnd() * (W - 6)), z = 27 * S + Math.floor(rnd() * 16 * S);
      if (world.get(x, surf(x, z) + 1, z) !== B.AIR) continue;
      deadTree(x, surf(x, z) + 1, z, 3 + Math.floor(rnd() * 4));
    }
    for (let i = 0; i < 5 * N; i++) { // пни
      const x = 2 + Math.floor(rnd() * (W - 4)), z = 27 * S + Math.floor(rnd() * 18 * S), y = surf(x, z) + 1;
      if (world.get(x, y, z) === B.AIR) { world.set(x, y, z, B.DEADLOG); if (rnd() < 0.4) world.set(x, y + 1, z, B.DEADLOG); }
    }
    for (let i = 0; i < 3 * N; i++) // поваленные стволы
      fallenLog(4 + Math.floor(rnd() * (W - 12)), 36 * S + Math.floor(rnd() * 8 * S), 3 + Math.floor(rnd() * 2), rnd() < 0.6);
    for (const x of tile([3, 30, 45]))
      if (world.get(x, TOP - 1, OWN - 1) === B.AIR) world.set(x, TOP - 1, OWN - 1, rnd() < 0.5 ? B.CRATE : B.BARREL);

    // посередине — генератор монеток в кольце из мешков (середина кольца — на стыке z C − 1 / C, проходы спереди и по бокам)
    for (let x = CX - 7; x <= CX + 7; x++) for (let z = C - 8; z <= C - 1; z++) {
      const dx = x - CX, d = Math.hypot(dx, z + 0.5 - C);
      if (d >= 7) continue;
      if (world.get(x, TOP, z) !== B.AIR) for (let y = TOP + 1; y <= TOP + 12; y++) world.set(x, y, z, B.AIR); // у входов не загораживают деревья и проволока
      if (d >= 4.6) continue;
      for (let y = TOP + 1; y <= TOP + 12; y++) world.set(x, y, z, B.AIR); // площадка ровная: засыпать воронки, убрать проволоку и деревья
      for (let k = 1; k <= 3; k++) world.set(x, TOP - k, z, B.DIRT);
      world.set(x, TOP, z, B.MUD);
      if (d >= 3.4 && Math.abs(dx) > 1 && !(z === C - 1 && Math.abs(dx) >= 3)) {
        world.set(x, TOP + 1, z, B.SANDBAG);
        if ((x + z) % 2 === 0) world.set(x, TOP + 2, z, B.SANDBAG);
      }
    }
    world.set(CX, TOP, C - 1, B.GOLD_PAD);

    lining();

    // ----- Посты ботов (офлайн, v0.99): стрелки на ступеньках СИНЕЙ траншеи, в каждом 4-м выдвинутом участке (1, 5, 9…) — пулемётчик.
    // Траншея строилась в зеркальном мире: синяя клетка для z кадра — mirrorZ(z + REAR). yaw 0 — лицом к красным. x — настоящие.
    const post = (x, z, len, mg) => ({ x, y: TOP, z: mirrorZ(z + REAR) + 0.5, yaw: 0, dx: 1, dz: 0, len, mg: !!mg });
    const list = [];
    for (let b = 0; b * BAY + 1 <= W - 2; b++) {
      const x0 = 1 + b * BAY, w = Math.min(BAY, W - 1 - x0);
      if (b % 4 === 1) list.push(post(x0 + 3.5, steps[b], 0, true));           // пулемёт — посередине, у бойницы
      else list.push(post(x0 + 1.5, steps[b], Math.max(1, w - 3), false));     // ходит вдоль участка, за мешки и обратно
    }
    return list;
  }

  // ----- Тыл «Малой Токмачки» (v0.80, просьба владельца): поле с ангаром, ты возрождаешься в ангаре -----
  // Ангар — полукруглая арка из металла над площадкой базы (торговец, кровать, площадка возрождения внутри),
  // открыт вперёд, к фронту. От ворот — разбитая дорога ~100 блоков до хода в свою траншею (z = REAR + 14).
  // Вокруг: старые воронки, мёртвые деревья, столбы связи вдоль дороги, склад ящиков, пустой артиллерийский окоп.
  // Потом здесь будет машина (ангар широкий — справа место под неё).
  // Ангар (v0.80, с v0.85 — у обеих карт, на обеих сторонах через setBoth): полукруглая арка из металла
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

  // v1.18 (владелец: «в 3 раза больше, такую же пустынную, просто с дорогами»): тыл ×S и сеть разбитых грунтовок —
  // главная от ворот ангара к ходу в траншею посередине, поперечная посреди тыла, рокада за траншеей
  // и две боковые (от поперечной к ходам на флангах). Вокруг — то же мёртвое поле, только ×S² всего.
  function rear() {
    hangar();
    // всё, кроме ангара (он сам строит обе стороны), — в зеркальном мире, x — настоящие
    const real = world;
    world = mirrorWorld(realWorld);
    const W = WORLD.X, N = S * S;

    // ----- Дороги: колея — тропинка с лужами грязи. road — где дорога (для «не ставить на дорогу») -----
    const Z0 = HZ + 1, Z1 = REAR + OWN - 11;               // от ворот ангара до ступенек в ходы (OWN − 10 в кадре середины)
    const ZC = Math.round(REAR * 0.55), ZR = REAR + OWN - 26; // поперечная посреди тыла и рокада за траншеей
    const road = new Uint8Array(W * WORLD.Z);
    const pave = (x, z) => {
      if (x < 1 || x > W - 2 || z < 1 || z >= WORLD.Z) return;
      road[x + z * W] = 1;
      if (world.get(x, TOP, z) === B.GRASS) world.set(x, TOP, z, rnd() < 0.22 ? B.MUD : B.PATH);
    };
    // дорога вдоль z: c(z) — середина; полуширина 2 (машина шириной 2 проходит с запасом)
    const alongZ = (za, zb, c) => { for (let z = za; z <= zb; z++) { const m = c(z); for (let x = Math.round(m - 2); x <= Math.round(m + 2); x++) pave(x, z); } };
    // дорога вдоль x: c(x) — середина по z
    const alongX = (xa, xb, c) => { for (let x = xa; x <= xb; x++) { const m = c(x); for (let z = Math.round(m - 2); z <= Math.round(m + 2); z++) pave(x, z); } };
    const bend = (t, a, f) => Math.sin(t * f) * a * Math.sin(Math.PI * Math.min(1, Math.max(0, t))); // изгиб, на концах — 0
    const mainX = (z) => CX + 1 + bend((z - Z0) / (Z1 - Z0), 9, 7);           // главная: к ходу посередине (x CX, CX + 1)
    const sideX = (lx) => (z) => lx + 1 + bend((z - ZC) / (Z1 - ZC), 4, 5 + lx % 3); // боковые: к ходам на флангах
    const crossZ = (zc) => (x) => zc + Math.sin(x * 0.07 + zc) * 1.5;         // поперечные чуть виляют
    alongZ(Z0, Z1, mainX);
    for (const lx of LANES) if (lx !== CX) alongZ(ZC, Z1, sideX(lx));
    alongX(LANES[0] - 8, LANES[2] + 9, crossZ(ZC));
    alongX(LANES[0] - 8, LANES[2] + 9, crossZ(ZR));
    // рядом с дорогой (в квадрате ±d)?
    const nearRoad = (x, z, d) => {
      d = Math.ceil(d);
      for (let zz = Math.max(0, z - d); zz <= Math.min(WORLD.Z - 1, z + d); zz++)
        for (let xx = Math.max(0, x - d); xx <= Math.min(W - 1, x + d); xx++) if (road[xx + zz * W]) return true;
      return false;
    };
    const pits = [[CX - 45, Math.round(REAR * 0.42)], [CX + 40, Math.round(REAR * 0.3)], [CX - 30, Math.round(REAR * 0.87)]]; // артиллерийские окопы
    const busy = (x, z, d) => nearRoad(x, z, d) || (x >= CX + 11 && x <= CX + 22 && z <= 30) || z > Z1 - 2 ||
      pits.some(([ax, az]) => Math.hypot(x - ax, z - az) < 6);

    // старые воронки: неглубокие, заросшие, без валов (тыл обстреливали давно)
    for (let i = 0; i < 14 * N; i++) {
      const cx = 3 + rnd() * (W - 6), cz = Z0 + 4 + rnd() * (Z1 - Z0 - 10), r = 1.3 + rnd() * 1.6;
      if (busy(Math.floor(cx), Math.floor(cz), r + 3)) continue; // не под дорогой и столбами
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) {
        if (x < 1 || x > W - 2 || Math.hypot(x + 0.5 - cx, z + 0.5 - cz) >= r) continue;
        world.set(x, TOP, z, B.AIR); world.set(x, TOP - 1, z, rnd() < 0.5 ? B.MUD : B.GRASS);
      }
    }
    // столбы связи вдоль дорог: бревно высотой 4 с перекладиной
    const pole = (x, z) => {
      if (world.get(x, TOP, z) === B.AIR || world.get(x, TOP + 1, z) !== B.AIR || road[x + z * W]) return;
      for (let k = 1; k <= 4; k++) world.set(x, TOP + k, z, B.DEADLOG);
      world.set(x - 1, TOP + 4, z, B.DEADLOG); world.set(x + 1, TOP + 4, z, B.DEADLOG);
    };
    for (let z = Z0 + 6; z < Z1 - 4; z += 14) pole(Math.round(mainX(z) + 4.5), z);
    for (let x = LANES[0] - 4; x < LANES[2] + 6; x += 16) pole(x, Math.round(crossZ(ZC)(x) - 4.5));
    // мёртвые деревья — подальше от дорог
    for (let i = 0; i < 16 * N; i++) {
      const x = 2 + Math.floor(rnd() * (W - 4)), z = Z0 + 3 + Math.floor(rnd() * (Z1 - Z0 - 6));
      if (busy(x, z, 4) || world.get(x, TOP + 1, z) !== B.AIR || world.get(x, TOP, z) === B.AIR) continue;
      deadTree(x, TOP + 1, z, 3 + Math.floor(rnd() * 4));
    }
    for (let i = 0; i < 3 * N; i++) { // поваленные стволы
      const x = 3 + Math.floor(rnd() * (W - 10)), z = Z0 + 8 + Math.floor(rnd() * (Z1 - Z0 - 14)), len = 3 + Math.floor(rnd() * 3), ax = rnd() < 0.5;
      if (!busy(x, z, len + 1)) fallenLog(x, z, len, ax);
    }
    // склад у ангара справа: штабеля ящиков, бочки
    for (let x = CX + 14; x <= CX + 18; x += 2) for (let z = 20; z <= 24; z += 2) {
      const h = 1 + Math.floor(rnd() * 3);
      for (let k = 1; k <= h; k++) world.set(x, TOP + k, z, B.CRATE);
    }
    for (const [x, z] of [[CX + 15, 27], [CX + 16, 27], [CX + 19, 21]]) world.set(x, TOP + 1, z, B.BARREL);
    // пустые артиллерийские окопы: кольцо из мешков, внутри яма, проход сзади (к ангару), рядом ящики со снарядами
    for (const [ax, az] of pits) {
      for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
        const d = Math.hypot(dx, dz);
        if (d < 2.2) world.set(ax + dx, TOP, az + dz, B.MUD);
        else if (d < 3.4 && !(dz === -3 && Math.abs(dx) <= 1)) world.set(ax + dx, TOP + 1, az + dz, B.SANDBAG);
      }
      for (const [x, z] of [[ax + 4, az + 3], [ax + 4, az + 4]]) world.set(x, TOP + 1, z, B.CRATE);
    }
    world = real;
  }

  // Многоэтажка: 4 этажа + плоская крыша. Перекрытия через 4 блока, внутри — лестница
  // зигзагом (пролёты по 3 ступеньки), окна в два блока, сквозные двери на обе стороны.
  // Угол верхнего этажа обрушен, стены местами пробиты и закопчены.
  // oz — сдвиг по z (сейчас всегда 0). Возвращает посты ботов (офлайн).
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
    world.set(MX, F[4], 48 + oz, B.GOLD_PAD);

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
  // «ЛОЗД» (v1.00, просьба владельца): полуразрушенный город. Улицы сеткой, 16 кварталов с заброшками в 2–5 этажей
  // (обрушенные углы, пробоины, развалины, дворы), на улицах — «инсталляции»: сгоревшие машины и автобусы, баррикады,
  // противотанковые ежи, фонари, рекламные щиты, воронки, памятники, павильоны. Посередине — площадь со старой многоэтажкой.
  // Ангары — за городом: от ворот до первой улицы пустырь ~20 блоков с гаражами и блокпостом (как тылы «Малой Токмачки», только ближе).
  // Строим КРАСНУЮ половину (z ≤ 95) через setBoth — синяя зеркальная до блока. Координаты настоящие (x 0..95).
  // Возвращает посты ботов (офлайн): в синих домах у окон, которые смотрят на площадь и красную половину.
  // ============================================================
  function city() {
    // v1.04: город строится в «кадре», сдвинутом на GAP от ангара (между ними — длинный пустырь, wasteland()).
    // Внутри city() координаты прежние (город — z 17..95 и зеркально), синяя половина — зеркало и в кадре.
    const real = world;
    world = { set: (x, y, z, t) => real.set(x, y, z + GAP, t), get: (x, y, z) => real.get(x, y, z + GAP),
      block: (x, y, z) => real.block(x, y, z + GAP) };
    zLen = WORLD.Z - 2 * GAP;
    const HALF = zLen / 2 - 1;                    // 95 — последняя клетка красной половины (в кадре)
    const C0 = 38;                                // первая улица города; от ворот ангара (z 16) до неё — пустырь
    const COLS = [[2, 16], [22, 42], [53, 73], [79, 93]]; // кварталы по x; между ними улицы, x 43..52 — проспект
    const ROWS = [[42, 59], [65, 83]];            // кварталы по z; между ними улица z 60..64; z 38..41 — первая улица
    const SQ = 84;                                // дальше (z 84..95 и зеркально) — площадь
    const AV = [43, 52];                          // проспект: от ворот ангара через весь город
    const F = (k) => TOP + 4 * k;                 // высота перекрытия k (0 — пол первого этажа)
    const top = (x, z) => world.get(x, TOP, z);
    const STREET = new Set([B.ASPHALT, B.CONCRETE, B.CONCRETE_D, B.FLOOR, B.GRASS, B.DIRT, B.PATH]);
    // клетка улицы/двора, над которой пусто (сюда можно ставить машину, фонарь, мешки)
    const open = (x, z) => x >= 1 && x <= WORLD.X - 2 && z >= 17 && z <= HALF &&
      STREET.has(top(x, z)) && world.get(x, TOP + 1, z) === B.AIR && world.get(x, TOP + 2, z) === B.AIR;
    const inBlock = (x, z) => COLS.some(([a, b]) => x >= a && x <= b) && ROWS.some(([a, b]) => z >= a && z <= b);
    const buildings = [];                         // дома с этажами — из них выбираются посты ботов

    // ----- Мостовая: пустырь — трава с проплешинами, улицы — разбитый асфальт, площадь — плитка -----
    for (let x = 1; x <= WORLD.X - 2; x++) for (let z = 17; z <= HALF; z++) {
      if (top(x, z) !== B.GRASS || world.get(x, TOP + 1, z) !== B.AIR) continue; // уже построено (ангар, многоэтажка)
      const r = rnd();
      if (z < C0) { if (r < 0.12) setBoth(x, TOP, z, B.DIRT); continue; }
      if (inBlock(x, z)) continue;                                                  // кварталы мостим ниже
      if (z >= SQ) setBoth(x, TOP, z, r < 0.1 ? B.CONCRETE_D : (x + z) % 2 ? B.CONCRETE : B.FLOOR);
      else setBoth(x, TOP, z, r < 0.06 ? B.DIRT : r < 0.12 ? B.CONCRETE_D : B.ASPHALT);
    }
    // дорога от ворот ангара до проспекта: разбитая грунтовка
    for (let z = 17; z < C0; z++) for (let x = 46; x <= 49; x++) setBoth(x, TOP, z, rnd() < 0.2 ? B.DIRT : B.PATH);

    // ----- Материалы домов: панель, кирпич, камень -----
    const MATS = [{ wall: B.CONCRETE, alt: B.CONCRETE_D }, { wall: B.HARD, alt: B.CONCRETE_D }, { wall: B.STONE, alt: B.CONCRETE_D }];
    const mat = () => { const r = rnd(); return MATS[r < 0.5 ? 0 : r < 0.8 ? 1 : 2]; };

    // ----- Заброшка: x0..x0+w-1, z0..z0+d-1, floors этажей (1–5) -----
    // Перекрытия через 4 блока, окна в 2 блока над подоконником, двери 2×2 с трёх сторон (с восточной — лестница).
    // Лестница из ступенек у восточной стены, зигзагом до самой крыши (как в многоэтажке). Обрушенный угол — с западной стороны
    // (подальше от лестницы): верхние 1–2 этажа там сложились, внизу кучи обломков.
    function house(x0, z0, w, d, floors) {
      const x1 = x0 + w - 1, z1 = z0 + d - 1, m = mat();
      const stairs = floors >= 2;
      const sx = (k) => (k % 2 === 0 ? x1 - 1 : x1 - 2);   // столбец пролёта с этажа k
      const ruinK = stairs && rnd() < 0.65 ? Math.max(1, floors - 1 - (floors >= 4 && rnd() < 0.5 ? 1 : 0)) : 99; // с какого этажа обрушено
      const cw = 2 + Math.floor(rnd() * Math.max(1, Math.floor(w / 2) - 1)), cd = 2 + Math.floor(rnd() * Math.max(1, Math.floor(d / 2) - 1));
      const cHigh = rnd() < 0.5;                            // обрушен дальний (к площади) или ближний угол
      const inCorner = (x, z) => x < x0 + cw && (cHigh ? z > z1 - cd : z < z0 + cd);
      const wall = () => (rnd() < 0.18 ? m.alt : m.wall);
      const mx = x0 + Math.floor(w / 2), mz = z0 + Math.floor(d / 2); // середины стен — двери
      // перекрытия: 0 — пол, floors — крыша; над каждым пролётом лестницы дыра
      for (let k = 0; k <= floors; k++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        if (k > 0 && stairs && x === sx(k - 1) && z >= z0 + 2 && z <= z0 + 4) continue;
        if (k > ruinK && inCorner(x, z)) continue;                    // обрушено
        if (k === ruinK && inCorner(x, z) && rnd() < 0.5) continue;   // рваный край пола
        setBoth(x, F(k), z, k === floors ? B.CONCRETE : B.FLOOR);
      }
      // стены этажей
      for (let k = 0; k < floors; k++) for (let y = F(k) + 1; y <= F(k) + 3; y++)
        for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
          const onZ = z === z0 || z === z1, onX = x === x0 || x === x1;
          if (!onZ && !onX) continue;
          const corner = onZ && onX;
          if (k >= ruinK && inCorner(x, z) && (k > ruinK || y > F(k) + 1 + Math.floor(rnd() * 2))) continue; // рваный обвал
          if (k === 0 && y <= F(0) + 2 && ((onZ && (x === mx || x === mx - 1)) || (x === x0 && (z === mz || z === mz - 1)))) continue; // двери
          const win = !corner && (onZ ? (x - x0) % 3 !== 0 : (z - z0) % 3 !== 0);
          if (win && y > F(k) + 1) continue;                  // проём окна
          if (win) { setBoth(x, y, z, B.SILL); continue; }    // подоконник-половинка
          if (!corner && rnd() < 0.05) continue;              // пробоина
          setBoth(x, y, z, wall());
        }
      // парапет на крыше (с дырами)
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++)
        if ((x === x0 || x === x1 || z === z0 || z === z1) && !(floors > ruinK && inCorner(x, z)) && rnd() < 0.7) setBoth(x, F(floors) + 1, z, m.wall);
      // лестница: пролёт с этажа k — 3 ступеньки (под ними бетон), четвёртая — в следующем перекрытии сразу за дырой.
      // Чётные пролёты идут вверх по +z, нечётные — по −z. Последний выводит на крышу
      if (stairs) for (let k = 0; k < floors; k++) {
        const x = sx(k), up = k % 2 === 0, st = up ? B.STAIR_PZ : B.STAIR_NZ;
        for (let i = 0; i < 3; i++) {
          const z = up ? z0 + 2 + i : z0 + 4 - i;
          for (let y = F(k) + 1; y < F(k) + 1 + i; y++) setBoth(x, y, z, B.CONCRETE);
          setBoth(x, F(k) + 1 + i, z, st);
        }
        setBoth(x, F(k + 1), up ? z0 + 5 : z0 + 1, st);
      }
      // хлам на этажах: не у дверей, не у лестницы, не в последнем ряду у окон на площадь (там ходят боты)
      for (let k = 0; k < floors; k++) for (let n = 1 + Math.floor(rnd() * 3); n > 0; n--) {
        const x = x0 + 1 + Math.floor(rnd() * Math.max(1, w - 5)), z = z0 + 1 + Math.floor(rnd() * Math.max(1, d - 4));
        if (Math.abs(x - mx) <= 1 || Math.abs(z - mz) <= 1 || (k >= ruinK && inCorner(x, z))) continue;
        if (world.get(x, F(k), z) === B.AIR || world.get(x, F(k) + 1, z) !== B.AIR) continue;
        const r = rnd();
        setBoth(x, F(k) + 1, z, r < 0.35 ? B.CRATE : r < 0.55 ? B.BARREL : r < 0.75 ? B.SANDBAG : B.CONCRETE_D);
      }
      // обломки обвала: внутри угла и на улице под ним
      if (ruinK < 99) for (let n = 0; n < 8; n++) {
        const x = x0 - 2 + Math.floor(rnd() * (cw + 2)), z = cHigh ? z1 - Math.floor(rnd() * cd) : z0 + Math.floor(rnd() * cd);
        if (open(x, z) || (inCorner(x, z) && world.get(x, F(0) + 1, z) === B.AIR && x > x0 && (cHigh ? z < z1 : z > z0)))
          setBoth(x, TOP + 1, z, rnd() < 0.7 ? B.CONCRETE_D : m.wall);
      }
      if (stairs) buildings.push({ x0, z0, w, d, floors, ruinK, cw, cHigh });
    }

    // ----- Развалины: дом сложился — горка обломков и уцелевший кусок стены с окнами -----
    function ruins(x0, x1, z0, z1) {
      const m = mat(), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.min(x1 - x0, z1 - z0) / 2 + 1;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        setBoth(x, TOP, z, B.FLOOR);
        const h = Math.round((1 - Math.max(Math.abs(x - cx), Math.abs(z - cz)) / R) * 3 + rnd() * 0.9);
        for (let y = 1; y <= h; y++) setBoth(x, TOP + y, z, rnd() < 0.55 ? B.CONCRETE_D : rnd() < 0.5 ? m.wall : B.CONCRETE);
      }
      const zw = rnd() < 0.5 ? z0 : z1;                    // уцелевшая стена — вдоль одной стороны
      for (let x = x0; x <= x1; x++) {
        const h = 3 + Math.floor(rnd() * 5);
        for (let y = TOP + 1; y <= TOP + h; y++) {
          if ((x - x0) % 3 === 1 && (y - TOP) % 4 >= 2) continue; // окна
          setBoth(x, y, zw, rnd() < 0.2 ? m.alt : m.wall);
        }
      }
    }

    // ----- Двор: дерево, хлам, проплешины -----
    function yard(x0, x1, z0, z1) {
      if (x1 < x0 || z1 < z0) return;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (rnd() < 0.25) setBoth(x, TOP, z, B.DIRT);
      if (x1 - x0 >= 4 && z1 - z0 >= 4 && rnd() < 0.7) tree(Math.floor((x0 + x1) / 2), TOP + 1, Math.floor((z0 + z1) / 2));
      for (let n = Math.floor(rnd() * 3); n > 0; n--) {
        const x = x0 + Math.floor(rnd() * (x1 - x0 + 1)), z = z0 + Math.floor(rnd() * (z1 - z0 + 1));
        if (open(x, z)) setBoth(x, TOP + 1, z, rnd() < 0.5 ? B.BARREL : B.CRATE);
      }
    }

    // ----- Участок квартала: дом (иногда с двором), развалины или пустой двор -----
    function lot(x0, x1, z0, z1) {
      const r = rnd();
      if (r < 0.07) { yard(x0, x1, z0, z1); return; }
      if (z1 - z0 + 1 > 11) { // глубокий участок — дом к улице, за ним двор
        const dd = 8 + Math.floor(rnd() * 2);
        if (rnd() < 0.5) { yard(x0, x1, z0, z1 - dd); z0 = z1 - dd + 1; } else { yard(x0, x1, z0 + dd, z1); z1 = z0 + dd - 1; }
      }
      if (x1 - x0 + 1 > 8 && rnd() < 0.4) { if (rnd() < 0.5) x0++; else x1--; } // не все дома в линию
      if (r < 0.2) { ruins(x0, x1, z0, z1); return; }
      const w = x1 - x0 + 1, d = z1 - z0 + 1, p = rnd();
      const floors = w < 7 || d < 7 ? 1 : p < 0.15 ? 2 : p < 0.5 ? 3 : p < 0.85 ? 4 : 5; // маленький — лавка в один этаж
      house(x0, z0, w, d, floors);
    }

    // ----- Кварталы: по краю тротуар, внутри 1–4 участка -----
    for (const [qx0, qx1] of COLS) for (const [qz0, qz1] of ROWS) {
      for (let x = qx0; x <= qx1; x++) for (let z = qz0; z <= qz1; z++) {
        const edge = x === qx0 || x === qx1 || z === qz0 || z === qz1;
        setBoth(x, TOP, z, edge ? (rnd() < 0.12 ? B.CONCRETE_D : B.CONCRETE) : rnd() < 0.2 ? B.DIRT : B.GRASS);
      }
      const x0 = qx0 + 1, x1 = qx1 - 1, z0 = qz0 + 1, z1 = qz1 - 1;
      const xs = x1 - x0 + 1 >= 17 ? (() => { const a = 8 + Math.floor(rnd() * 3); return [[x0, x0 + a - 1], [x0 + a + 1, x1]]; })() : [[x0, x1]];
      const zs = z1 - z0 + 1 >= 15 && rnd() < 0.75
        ? (() => { const a = 7 + Math.floor(rnd() * 2), g = 1 + Math.floor(rnd() * 2); return [[z0, z0 + a - 1], [z0 + a + g, z1]]; })() : [[z0, z1]];
      for (const [a, b] of xs) for (const [c, e] of zs) lot(a, b, c, e);
    }

    // ============ Инсталляции на улицах ============
    // Сгоревшая машина 2×4 вдоль z (или x) — только на свободной мостовой
    const car = (cx, cz, alongX) => {
      const cells = [];
      for (let a = 0; a <= 1; a++) for (let b = 0; b <= 3; b++) cells.push(alongX ? [cx + b, cz + a, b] : [cx + a, cz + b, b]);
      if (!cells.every(([x, z]) => open(x, z))) return;
      for (const [x, z, b] of cells) {
        setBoth(x, TOP + 1, z, rnd() < 0.3 ? B.CONCRETE_D : B.METAL);
        if (b === 1 || b === 2) setBoth(x, TOP + 2, z, rnd() < 0.5 ? B.CONCRETE_D : B.METAL);
      }
    };
    // Сгоревший автобус 3×9 вдоль z: низ сплошной, борта с выбитыми окнами, крыша в дырах
    const bus = (x0, z0) => {
      for (let x = x0; x <= x0 + 2; x++) for (let z = z0; z <= z0 + 8; z++) if (!open(x, z)) return;
      for (let x = x0; x <= x0 + 2; x++) for (let z = z0; z <= z0 + 8; z++) {
        setBoth(x, TOP + 1, z, rnd() < 0.3 ? B.CONCRETE_D : B.METAL);
        const side = x !== x0 + 1 || z === z0 || z === z0 + 8;
        if (side && !((z - z0) % 2 === 1 && x !== x0 + 1)) setBoth(x, TOP + 2, z, rnd() < 0.4 ? B.CONCRETE_D : B.METAL);
        if (rnd() < 0.7) setBoth(x, TOP + 3, z, rnd() < 0.4 ? B.CONCRETE_D : B.METAL);
      }
    };
    // Фонарь: столб из металла и лампа; четверть — повалены поперёк улицы
    const lamp = (x, z, dir) => {
      if (!open(x, z)) return;
      if (rnd() < 0.25) { for (let l = 0; l < 4 && open(x + dir * l, z); l++) setBoth(x + dir * l, TOP + 1, z, B.METAL); return; }
      for (let y = TOP + 1; y <= TOP + 4; y++) setBoth(x, y, z, B.METAL);
      setBoth(x, TOP + 5, z, B.LAMP);
    };
    // Баррикада поперёк улицы: мешки в 2 ряда по высоте, два прохода
    const barricade = (x0, x1, z) => {
      const g1 = x0 + 1 + Math.floor(rnd() * (x1 - x0 - 3)), g2 = x0 + Math.floor(rnd() * (x1 - x0));
      for (let x = x0; x <= x1; x++) {
        if (x === g1 || x === g1 + 1 || x === g2) continue;
        if (!open(x, z)) continue;
        setBoth(x, TOP + 1, z, rnd() < 0.15 ? B.CONCRETE : B.SANDBAG);
        if (rnd() < 0.7) setBoth(x, TOP + 2, z, B.SANDBAG);
      }
    };
    // Противотанковые ежи: металлические «кресты» по 2 блока в шахматном порядке
    const hedgehogs = (x0, x1, z) => {
      for (let x = x0; x <= x1; x += 3) {
        const zz = z + ((x / 3) % 2 ? 1 : 0);
        if (!open(x, zz)) continue;
        setBoth(x, TOP + 1, zz, B.METAL);
        if (open(x + 1, zz)) setBoth(x + 1, TOP + 2, zz, B.METAL);
      }
    };
    // Рекламный щит: две ноги и дощатое полотно 5×2 (с дырами)
    const billboard = (x0, z) => {
      for (let x = x0; x <= x0 + 4; x++) if (!open(x, z)) return;
      for (const x of [x0, x0 + 4]) for (let y = TOP + 1; y <= TOP + 3; y++) setBoth(x, y, z, B.METAL);
      for (let x = x0; x <= x0 + 4; x++) for (const y of [TOP + 4, TOP + 5]) if (rnd() < 0.85) setBoth(x, y, z, B.PLANKS);
    };
    // Воронка в асфальте: яма 1–2 блока, по краю обломки
    const crater = (cx, cz, r) => {
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) for (let z = Math.floor(cz - r - 1); z <= Math.ceil(cz + r + 1); z++) {
        if (!open(x, z) || inBlock(x, z)) continue;
        const dd = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
        if (dd < r) {
          const depth = dd < r * 0.5 ? 2 : 1;
          for (let k = 0; k < depth; k++) setBoth(x, TOP - k, z, B.AIR);
          setBoth(x, TOP - depth, z, rnd() < 0.5 ? B.DIRT : B.MUD);
        } else if (dd < r + 0.9 && rnd() < 0.4) setBoth(x, TOP + 1, z, B.CONCRETE_D);
      }
    };
    // Памятник на площади: постамент 3×3, колонна, фигура с отбитой рукой
    const monument = (x, z) => {
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) setBoth(x + dx, TOP + 1, z + dz, B.STONE);
      for (let y = TOP + 2; y <= TOP + 3; y++) setBoth(x, y, z, B.STONE);
      for (let y = TOP + 4; y <= TOP + 5; y++) setBoth(x, y, z, B.CONCRETE);
      setBoth(x + 1, TOP + 5, z, B.CONCRETE);
      setBoth(x - 1, TOP + 2, z + 2, B.CONCRETE_D); // отбитый кусок у постамента
    };

    // проспект: фонари по обеим сторонам, машины, автобус, баррикады, ежи
    for (let z = C0 + 2; z < SQ; z += 9) { lamp(AV[0], z, 1); lamp(AV[1], z + 4, -1); }
    car(45, 47); car(49, 55); car(46, 69, false); car(48, 78);
    bus(48, 43);
    barricade(AV[0] + 1, AV[1] - 1, 62);
    barricade(AV[0] + 1, AV[1] - 1, 80);
    // поперечные улицы: машины, щиты, баррикады
    car(5, 39, true); car(27, 61, true); car(60, 40, true); car(84, 62, true); car(66, 61, true);
    bus(18, 50);
    bus(75, 68);
    barricade(17, 21, 46); barricade(74, 78, 72); barricade(3, 15, 61);
    billboard(30, 40); billboard(82, 63);
    // воронки на перекрёстках и улицах
    crater(19.5, 62.5, 2); crater(76.5, 39.5, 1.8); crater(47.5, 63, 2.3); crater(8, 62.5, 1.6); crater(60, 62, 1.7); crater(19.5, 75, 1.5);
    // площадь: памятники, павильоны с генераторами, мешки
    monument(24, 88); monument(71, 88);
    for (const [x0, x1] of [[8, 14], [80, 86]]) { // павильон (остановка/рынок): металлическая крыша на столбах, через середину площади
      for (const x of [x0, x1]) for (let y = TOP + 1; y <= TOP + 3; y++) setBoth(x, y, 92, B.METAL);
      for (let x = x0; x <= x1; x++) for (let z = 92; z <= HALF; z++) if (rnd() < 0.85) setBoth(x, TOP + 4, z, B.METAL);
    }
    barricade(30, 38, 86); barricade(57, 65, 86);
    for (const [x, z] of [[35, 93], [60, 94], [5, 89], [90, 90]]) if (open(x, z)) setBoth(x, TOP + 1, z, B.BARREL);
    // генераторы монеток в павильонах: z 96 и 95 — один чуть ближе к синим, другой к красным (честно)
    real.set(FLANK_GEN[0][0], TOP, FLANK_GEN[0][1], B.GOLD_PAD); // FLANK_GEN — в настоящих координатах
    real.set(FLANK_GEN[1][0], TOP, FLANK_GEN[1][1], B.GOLD_PAD);

    // ============ Пустырь между ангаром и городом ============
    // Гаражи: ряд боксов 4×5 (ворота к городу), у некоторых провалилась крыша
    const garages = (x0, n, z0) => {
      for (let g = 0; g < n; g++) {
        const gx = x0 + g * 4, fallen = rnd() < 0.3;
        for (let x = gx; x <= gx + 4; x++) for (let z = z0; z <= z0 + 4; z++) {
          setBoth(x, TOP, z, B.CONCRETE);
          const wallCell = x === gx || x === gx + 4 || z === z0;
          for (let y = TOP + 1; y <= TOP + 3; y++) {
            if (z === z0 + 4 && x > gx && x < gx + 4 && y <= TOP + 2) continue; // ворота
            if (wallCell || z === z0 + 4) setBoth(x, y, z, rnd() < 0.15 ? B.CONCRETE_D : B.CONCRETE);
          }
          if (!fallen || rnd() < 0.4) setBoth(x, TOP + 4, z, B.METAL);
        }
      }
    };
    garages(4, 6, 21); garages(68, 6, 21);
    for (const [x, z, r] of [[14, 31, 3], [82, 31, 3]]) hill(x, z, r);
    for (const [x, z] of [[33, 25], [62, 27], [30, 33], [66, 34], [8, 34], [89, 35]]) if (open(x, z)) tree(x, TOP + 1, z);
    // блокпост у въезда в город: мешки по сторонам дороги, бетонные блоки, ежи поперёк пустыря (дорога и тропы — свободны)
    for (const x0 of [42, 51]) for (let x = x0; x < x0 + 3; x++) for (const z of [33, 34]) if (open(x, z)) {
      setBoth(x, TOP + 1, z, B.SANDBAG); if (z === 33) setBoth(x, TOP + 2, z, B.SANDBAG);
    }
    for (const x of [44, 52]) if (open(x, 30)) { setBoth(x, TOP + 1, 30, B.CONCRETE); setBoth(x, TOP + 2, 30, B.CONCRETE); }
    hedgehogs(3, 38, 36); hedgehogs(57, 92, 36);
    car(36, 28); car(56, 24, true);

    // ============ Посты ботов (офлайн): в синих домах, ближних к площади, у окон на красных ============
    // Дом строился на красной половине — синий двойник зеркальный: ряд у дальней (к площади) стены z1−1 → mirrorZ(z1 − 1).
    // Ходят вдоль x, не заходя на лестницу (последние 2 столбца) и на обвал (если обрушен дальний угол).
    const posts = [];
    const cand = buildings.slice().sort((a, b) => (b.z0 + b.d) - (a.z0 + a.d));
    for (const b of cand.slice(0, 10)) {
      const k = b.floors >= 4 ? 2 : 1, x1 = b.x0 + b.w - 1, z1 = b.z0 + b.d - 1;
      const px = b.cHigh && k >= b.ruinK ? b.x0 + b.cw : b.x0 + 1;
      posts.push({ x: px + 0.5, y: F(k) + 1, z: mirrorZ(z1 - 1) + GAP + 0.5, yaw: 0, dx: 1, dz: 0, len: Math.max(1, x1 - 3 - px) });
    }
    world = real; zLen = WORLD.Z;
    wasteland();
    return posts;
  }

  // ============ «Большая Токмачка», v1.04: длинный пустырь от ворот ангара (z 17) до гаражей перед городом (z GAP + 17) ============
  // Настоящие координаты, синяя сторона — зеркально (setBoth). Грунтовка с плавным изгибом, по сторонам — поле:
  // проплешины, холмы, рощицы, воронки, сгоревшие машины, столбы старой ЛЭП, ящики и мешки — укрытия.
  function wasteland() {
    const Z0 = 17, Z1 = GAP + 17;                 // от ворот до начала прежней дороги у гаражей
    const free = (x, z) => x >= 2 && x <= WORLD.X - 3 && z >= Z0 && z < Z1 &&
      world.get(x, TOP, z) === B.GRASS && world.get(x, TOP + 1, z) === B.AIR && world.get(x, TOP + 2, z) === B.AIR;
    const roadX = (z) => 46 + Math.round(5 * Math.sin(Math.PI * (z - Z0) / (Z1 - Z0))); // изгиб: в начале и в конце x 46
    const onRoad = (x, z) => x >= roadX(z) - 2 && x <= roadX(z) + 5;
    // проплешины
    for (let x = 1; x <= WORLD.X - 2; x++) for (let z = Z0; z < Z1; z++) if (free(x, z) && rnd() < 0.08) setBoth(x, TOP, z, B.DIRT);
    // дорога шириной 4
    for (let z = Z0; z < Z1; z++) for (let x = roadX(z); x <= roadX(z) + 3; x++) setBoth(x, TOP, z, rnd() < 0.2 ? B.DIRT : B.PATH);
    // холмы — не на дороге
    for (let n = 0; n < 9; n++) {
      const x = 6 + Math.floor(rnd() * (WORLD.X - 12)), z = Z0 + 6 + Math.floor(rnd() * (Z1 - Z0 - 12)), r = 3 + Math.floor(rnd() * 3);
      if (Math.abs(x - roadX(z) - 1.5) > r + 3) hill(x, z, r);
    }
    // рощицы по 2–4 дерева
    for (let n = 0; n < 10; n++) {
      const cx = 5 + Math.floor(rnd() * (WORLD.X - 10)), cz = Z0 + 4 + Math.floor(rnd() * (Z1 - Z0 - 8));
      for (let k = 2 + Math.floor(rnd() * 3); k > 0; k--) {
        const x = cx + Math.floor(rnd() * 9) - 4, z = cz + Math.floor(rnd() * 9) - 4;
        if (free(x, z) && !onRoad(x, z) && x > 3 && x < WORLD.X - 4) tree(x, TOP + 1, z);
      }
    }
    // воронки: яма 1–2 блока, на дне грязь
    for (let n = 0; n < 14; n++) {
      const cx = 3 + rnd() * (WORLD.X - 6), cz = Z0 + 3 + rnd() * (Z1 - Z0 - 6), r = 1.4 + rnd() * 1.4;
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) {
        if (!free(x, z) || onRoad(x, z)) continue;
        const dd = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
        if (dd >= r) continue;
        const depth = dd < r * 0.5 ? 2 : 1;
        for (let k = 0; k < depth; k++) setBoth(x, TOP - k, z, B.AIR);
        setBoth(x, TOP - depth, z, rnd() < 0.5 ? B.DIRT : B.MUD);
      }
    }
    // сгоревшая машина 2×4
    const wreck = (x0, z0) => {
      for (let x = x0; x <= x0 + 1; x++) for (let z = z0; z <= z0 + 3; z++) if (!free(x, z)) return;
      for (let x = x0; x <= x0 + 1; x++) for (let z = z0; z <= z0 + 3; z++) {
        setBoth(x, TOP + 1, z, rnd() < 0.3 ? B.CONCRETE_D : B.METAL);
        if (z === z0 + 1 || z === z0 + 2) setBoth(x, TOP + 2, z, rnd() < 0.5 ? B.CONCRETE_D : B.METAL);
      }
    };
    for (const t of [0.22, 0.48, 0.71]) { const z = Math.floor(Z0 + t * (Z1 - Z0)); wreck(t < 0.5 ? roadX(z) - 4 : roadX(z) + 6, z); }
    wreck(20, Z0 + 30); wreck(74, Z0 + 55);
    // старая ЛЭП вдоль дороги: столбы через 12 блоков, у части обломан верх
    for (let z = Z0 + 6; z < Z1 - 4; z += 12) {
      const x = roadX(z) + 8;
      if (!free(x, z)) continue;
      const h = rnd() < 0.3 ? 2 + Math.floor(rnd() * 2) : 6;
      for (let y = TOP + 1; y <= TOP + h; y++) setBoth(x, y, z, B.LOG);
      if (h === 6) { setBoth(x - 1, TOP + 6, z, B.LOG); setBoth(x + 1, TOP + 6, z, B.LOG); }
    }
    // ящики, бочки, мешки — укрытия на поле
    for (let n = 0; n < 14; n++) {
      const x = 4 + Math.floor(rnd() * (WORLD.X - 8)), z = Z0 + 4 + Math.floor(rnd() * (Z1 - Z0 - 8));
      if (!free(x, z) || onRoad(x, z)) continue;
      const r = rnd(), t = r < 0.4 ? B.CRATE : r < 0.75 ? B.SANDBAG : B.BARREL;
      setBoth(x, TOP + 1, z, t);
      if (free(x + 1, z)) setBoth(x + 1, TOP + 1, z, t);
      if (t === B.CRATE && rnd() < 0.5) setBoth(x, TOP + 2, z, t);
    }
  }

  if (duel) rear();  // тыл «Малой Токмачки»: ангар, дорога к своей траншее (с обеих сторон)
  else hangar();     // «Большая Токмачка»: ангары у торцов, пустырь и город вокруг — city() ниже

  // Охрана синего ангара (офлайн, v0.99): трое у их кровати — ходят по ангару лицом к воротам (yaw 0 — на −z, к красным)
  const guard = (x, z, len) => ({ x: x + 0.5, y: TOP + 1, z: mirrorZ(z) + 0.5, yaw: 0, dx: 1, dz: 0, len });
  mobs.push(guard(MX + 5, 6, 3), guard(MX - 8, 9, 3), guard(MX - 1, 14, 2));
  world = realWorld; // дальше — настоящие координаты
  if (!duel) realPosts = city(); // «Большая Токмачка» (v1.00): город, пустырь, посты ботов в синих домах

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
  if (duel) deadGround();
  fence(); // последней: коренная порода поверх всего, что могло залезть в стену или дно
  MAP.mobs = bots ? mobs : []; // с другом ботов нет (v0.99, решение владельца)
  MAP.gens = [
    { type: 'base_coin', team: 0, x: MX, y: TOP + 1, z: 4 },
    { type: 'base_coin', team: 1, x: MX, y: TOP + 1, z: mirrorZ(4) },
    duel ? { type: 'center_coin', team: -1, x: MX, y: TOP + 1, z: REAR + MID / 2 - 1 } // «Малая Токмачка»: посреди нейтральной полосы
      : { type: 'center_coin', team: -1, x: MX, y: TOP + 17, z: 48 + SHIFT }, // на крыше многоэтажки (крыша — TOP + 16)
  ];
  if (OX) {
    // v0.95: всё выше посчитано в «кадре» прежней карты — сдвигаем на OX в настоящие координаты
    for (const sp of MAP.spawns) sp.x += OX;
    for (const b of MAP.beds) if (b) for (const c of b) c[0] += OX;
    for (const sh of MAP.shops) if (sh) { sh.x += OX; sh.face.x += OX; }
    for (const g of MAP.gens) g.x += OX;
    for (const m of mobs) m.x += OX;
    mobs.push(...realPosts); // посты траншеи и города — уже в настоящих координатах
    // «Большая Токмачка»: генераторы в павильонах по краям площади. z 96 и 95 — один чуть ближе к синим, другой к красным (честно)
    if (!duel) MAP.gens.push({ type: 'flank_coin', team: -1, x: FLANK_GEN[0][0], y: TOP + 1, z: FLANK_GEN[0][1] },
      { type: 'flank_coin', team: -1, x: FLANK_GEN[1][0], y: TOP + 1, z: FLANK_GEN[1][1] });
  }

  // Офлайн фарма нет (бюджет вместо монеток): генераторы убираем, их золотые плиты — под цвет соседнего пола
  if (bots) {
    for (const g of MAP.gens) {
      const y = g.y - 1, n = world.get(g.x + 1, y, g.z);
      world.set(g.x, y, g.z, n === B.AIR || n === B.GOLD_PAD ? B.BASE : n);
    }
    MAP.gens = [];
  }

  // живая трава на травяных блоках (grass.js) и лес вокруг (forest.js)
  Grass.build(world);
  Minimap.build(world); // миникарта справа снизу (minimap.js) — местность перерисуется заново
  Forest.build(world.scene, TOP, duel); // в «Малой Токмачке» — мёртвый лес
}
