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
  shops: [],    // [команда] → {x,y,z} где стоит склад (v1.27; раньше — торговец)
  chests: [null, null], // [команда] → {x,y,z, cells: [[x,y,z]]} — где стоит сундук игрока (null — не поставлен)
  gens: [],     // {type, team(-1 = общий), x,y,z}
  mobs: [],     // посты боевиков {x,y,z,yaw, dx,dz,len}
};

// v0.99 (решение владельца): карт ровно две, и они ОДИНАКОВЫЕ для игры с другом и офлайна — у обеих два ангара,
// синяя половина — зеркало красной.
//  map 'field'  — «Большая Токмачка» (96×352, v1.00, v1.04): ангары у торцов, за длинным пустырём — полуразрушенный город, в центре площадь с многоэтажкой;
//                 v1.20 — 160×352: слева от города железка и промзона, справа частный сектор (suburbs());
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
  // «Большая Токмачка» — 160 (v1.20): город 96 (CW) посередине, по бокам фланги по SIDE; город строится в кадре, сдвинутом на SX вправо.
  // «Малая Токмачка» (v1.18) — 144. У обеих ангар и площадка базы — в кадре 48 посередине (сдвиг OX)
  const SX = duel ? 0 : SIDE, CW = FIELD_X + 2 * FLANK;
  const XL = FIELD_X, OX = duel ? TRENCH.side : FLANK + SX;
  world.resize(MID + 2 * REAR + 2 * SHIFT, XL + 2 * OX); // «Малая Токмачка»: 288 + 288 + 288 = 864 × 144; «Большая Токмачка» 352 × 160
  // генераторы «Большой Токмачки» в павильонах по краям площади; z 96 и 95 — один чуть ближе к синим, другой к красным (честно)
  const FLANK_GEN = [[SX + 11, WORLD.Z / 2], [SX + CW - 13, WORLD.Z / 2 - 1]];
  world.clear();
  Minimap.need = true; // миникарта: пока строим, отдельные блоки не отмечаем — потом перерисуем целиком
  let rnd = mulberry32(MAP_SEED);         // let: фланги «Большой Токмачки» (v1.20) строятся со своим зерном, чтобы город остался прежним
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
  // осталась тёмная плита пола. На ней: генератор монеток посередине, склад слева, кровать напротив него справа.
  function platform() {
    const Z0 = 2, Z1 = 8;                  // от дальнего края до края, что смотрит на возрождение
    for (let x = MX - 6; x <= MX + 6; x++) for (let z = Z0 - 1; z <= Z1; z++) {
      const edge = Math.min(x - (MX - 6), MX + 6 - x, z - (Z0 - 1));
      for (let k = 0; k < 3 + edge; k++) if (world.get(x, TOP - k, z) === B.AIR) setBoth(x, TOP - k, z, k < 2 ? B.DIRT : B.STONE);
      if (world.get(x, TOP, z) !== B.BASE) setBoth(x, TOP, z, x >= MX - 5 && x <= MX + 5 && z >= Z0 && z <= Z1 ? B.BASE : B.GRASS);
    }
    setBoth(MX, TOP, 4, B.GOLD_PAD); // генератор монеток (офлайн его нет — плиту заменим в конце)
    setBoth(MX + 3, TOP + 1, 3, B.BED_R_HEAD); // кровать напротив склада (он на x = MX − 3); подушка — к дальнему краю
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

  // Тёмная площадка у дальнего края: генератор, склад слева, кровать напротив него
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
  // Ангар — полукруглая арка из металла над площадкой базы (склад, кровать, площадка возрождения внутри),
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
  // Строим КРАСНУЮ половину (z ≤ 95) через setBoth — синяя зеркальная до блока. Координаты — в кадре города (x 0..95; v1.20: в настоящих x + SX).
  // Возвращает посты ботов (офлайн): в синих домах у окон, которые смотрят на площадь и красную половину.
  // ============================================================
  function city() {
    // v1.04: город строится в «кадре», сдвинутом на GAP от ангара (между ними — длинный пустырь, wasteland()).
    // Внутри city() координаты прежние (город — z 17..95 и зеркально), синяя половина — зеркало и в кадре.
    const real = world;
    // v1.20: и на SX вправо — слева от города фланг (suburbs()). Ширина города в кадре — CW (96)
    world = { set: (x, y, z, t) => real.set(x + SX, y, z + GAP, t), get: (x, y, z) => real.get(x + SX, y, z + GAP),
      block: (x, y, z) => real.block(x + SX, y, z + GAP) };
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
    const open = (x, z) => x >= 0 && x <= CW - 1 && z >= 17 && z <= HALF &&
      STREET.has(top(x, z)) && world.get(x, TOP + 1, z) === B.AIR && world.get(x, TOP + 2, z) === B.AIR;
    const inBlock = (x, z) => COLS.some(([a, b]) => x >= a && x <= b) && ROWS.some(([a, b]) => z >= a && z <= b);
    const buildings = [];                         // дома с этажами — из них выбираются посты ботов

    // ----- Мостовая: пустырь — трава с проплешинами, улицы — разбитый асфальт, площадь — плитка -----
    for (let x = 0; x <= CW - 1; x++) for (let z = 17; z <= HALF; z++) { // v1.20: x 0 и CW−1 — больше не край карты, а улица вдоль фланга
      if (top(x, z) !== B.GRASS || world.get(x, TOP + 1, z) !== B.AIR) continue; // уже построено (ангар, многоэтажка)
      const r = rnd();
      if (z < C0) { if (r < 0.12) setBoth(x, TOP, z, B.DIRT); continue; }
      if (inBlock(x, z)) continue;                                                  // кварталы мостим ниже
      if (z >= SQ) setBoth(x, TOP, z, r < 0.1 ? B.CONCRETE_D : (x + z) % 2 ? B.CONCRETE : B.FLOOR);
      else setBoth(x, TOP, z, r < 0.06 ? B.DIRT : r < 0.12 ? B.CONCRETE_D : B.ASPHALT);
    }
    // дорога от ворот ангара до проспекта: разбитая грунтовка
    for (let z = 17; z < C0; z++) for (let x = 46; x <= 49; x++) setBoth(x, TOP, z, rnd() < 0.2 ? B.DIRT : B.PATH);

    // ----- Материалы домов (v1.57): панель, силикатный кирпич, красный кирпич, штукатурка (у неё цоколь из камня) -----
    // alt — обгоревший кусок стены (копоть)
    const WALLS = {
      panel:  { wall: B.CONCRETE, alt: B.CONCRETE_D },
      white:  { wall: B.BRICK_W, alt: B.CONCRETE_D },
      red:    { wall: B.BRICK_R, alt: B.CONCRETE_D },
      yellow: { wall: B.PLASTER, alt: B.CONCRETE_D, base: B.HARD },
    };
    // старые дома в 1–3 этажа: чаще красный кирпич
    const mat = () => { const r = rnd(); return r < 0.5 ? WALLS.red : r < 0.8 ? WALLS.white : WALLS.panel; };
    // кандидаты в посты ботов: { far — насколько близко к площади, posts: [{ x, k, z, len }] } (в кадре города, красная половина)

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
          // лавка в один этаж (v1.57) — витрина во всю длинную стену; в доме окна через простенок
          const win = !corner && (onZ ? (floors === 1 || (x - x0) % 3 !== 0) : (z - z0) % 3 !== 0);
          if (win && y > F(k) + 1) continue;                  // проём окна
          if (win) { setBoth(x, y, z, B.SILL); continue; }    // подоконник-половинка
          if (!corner && rnd() < 0.05) continue;              // пробоина
          setBoth(x, y, z, wall());
        }
      // парапет на крыше (с дырами); у лавки над витринами — сплошная жёлтая полоса вывески
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        if (!(x === x0 || x === x1 || z === z0 || z === z1) || (floors > ruinK && inCorner(x, z))) continue;
        if (floors === 1 && (z === z0 || z === z1)) { if (rnd() < 0.92) setBoth(x, F(1) + 1, z, B.PLASTER); }
        else if (rnd() < 0.7) setBoth(x, F(floors) + 1, z, m.wall);
      }
      // перегородка (v1.57): дом в 7+ блоков шириной делится на две комнаты, проёмы у обеих длинных стен (не на лестнице)
      const pc = w >= 7 ? Math.min(x0 + Math.floor((w - 1) / 2), x1 - 3) : -1;
      if (pc > 0) for (let k = 0; k < floors; k++) for (let z = z0 + 1; z <= z1 - 1; z++) {
        if (k >= ruinK && inCorner(pc, z)) continue;
        for (let y = F(k) + 1; y <= F(k) + 3; y++) {
          if ((z === z0 + 1 || z === z1 - 1) && y <= F(k) + 2) continue; // проём
          if (world.get(pc, y, z) === B.AIR) setBoth(pc, y, z, B.WALLPAPER);
        }
      }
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
        if (Math.abs(x - mx) <= 1 || Math.abs(z - mz) <= 1 || Math.abs(x - pc) <= 1 || (k >= ruinK && inCorner(x, z))) continue;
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
      // пост: на 2-м этаже (в 4–5-этажном — на 3-м) вдоль окон дальней стены, не заходя на лестницу и на обвал
      if (stairs) {
        const k = floors >= 4 ? 2 : 1, px = cHigh && k >= ruinK ? x0 + cw : x0 + 1;
        buildings.push({ far: z1 + 1, posts: [{ x: px, k, z: z1 - 1, len: Math.max(1, x1 - 3 - px) }] });
      }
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

    // ----- Типовой длинный дом (v1.57, владелец: «как город сделать реалистичнее» → хрущёвки, сталинки, школа) -----
    // Вдоль x: x0..x0+w-1, z0..z0+d-1 (d ≥ 10). Подъезды — со двора (стена z0), у каждого своя лестница до крыши (как в house()).
    // Окна рядами на длинных стенах, торцы глухие. Внутри — комнаты: перегородки из обоев с проёмами.
    // o: floors, m — материал (WALLS), secs — подъезды [[a, b]] по x, walls — общие стены между ними (столбцы x, на всю глубину),
    // balc — доля стояков балконов на улицу (стена z1), cornice — карниз у крыши, arch — [ax, bx] арка во двор на 1-м этаже,
    // win — окна: 'pair' — по два через простенок в 2 (хрущёвка), 'narrow' — узкие через 2 (сталинка), 'wide' — по три (школа).
    // Обрушиться может целый подъезд — верхние 1–2 этажа (как бывает после прилёта).
    function slab(o) {
      const { x0, z0, w, d, floors, m, secs } = o, x1 = x0 + w - 1, z1 = z0 + d - 1;
      const walls = o.walls || [], arch = o.arch;
      const sa = ([a, b]) => a + Math.floor((b - a + 1) / 2) - 1;        // левый столбец лестницы подъезда (правый — sa + 1)
      const sx = (s, k) => (k % 2 === 0 ? sa(s) + 1 : sa(s));             // пролёт с этажа k
      const inArch = (x) => arch && x >= arch[0] && x <= arch[1];
      // обвал: подъезд ri с этажа ruinK (его пол рваный, выше ничего); крайний подъезд — вместе с торцом
      const ri = floors >= 3 && rnd() < 0.55 ? Math.floor(rnd() * secs.length) : -1;
      const ruinK = ri < 0 ? 99 : Math.max(1, floors - 1 - (floors >= 4 && rnd() < 0.5 ? 1 : 0));
      const ra = ri < 0 ? 0 : ri === 0 ? x0 : secs[ri][0], rb = ri < 0 ? -1 : ri === secs.length - 1 ? x1 : secs[ri][1];
      const gone = (x, k) => x >= ra && x <= rb && k > ruinK;            // этажа k здесь нет
      const torn = (x, k) => x >= ra && x <= rb && k >= ruinK;           // этаж k обрушен хотя бы частично
      const wall = (k) => (k === 0 && m.base ? m.base : rnd() < 0.15 ? m.alt : m.wall);
      // окна группами: период и ширина группы; группа начинается со столбца x0 + 1 + n·период
      const [per, gw] = { pair: [4, 2], narrow: [3, 1], wide: [4, 3] }[o.win || 'pair'];
      const isWin = (x) => (x - x0 - 1) % per < gw && x > x0 && x < x1 && !walls.includes(x); // в стык с перегородкой окна нет
      // стояки балконов: у группы окон (столбцы p … p + gw − 1), один раз на весь дом — на всех этажах одинаково
      const balc = new Set();
      if (o.balc) for (let x = x0 + 1; x + gw - 1 < x1; x += per) if (!inArch(x) && !inArch(x + gw - 1) && rnd() < o.balc) balc.add(x);
      const bw = Math.max(2, gw);                                          // балкон — не уже 2 блоков

      // перекрытия; над пролётами лестниц — дыры
      for (let k = 0; k <= floors; k++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        if (k > 0 && z >= z0 + 2 && z <= z0 + 4 && secs.some((s) => x === sx(s, k - 1))) continue;
        if (gone(x, k) || (k === ruinK && torn(x, k) && rnd() < 0.5)) continue;
        setBoth(x, F(k), z, k === floors ? B.CONCRETE : B.FLOOR);
      }
      // наружные стены
      const door = (x) => secs.some((s) => x === sa(s) || x === sa(s) + 1);
      for (let k = 0; k < floors; k++) for (let y = F(k) + 1; y <= F(k) + 3; y++)
        for (let x = x0; x <= x1; x++) for (const z of [z0, z1]) {
          if (gone(x, k) || (k === ruinK && torn(x, k) && y > F(k) + 1 + Math.floor(rnd() * 2))) continue; // рваный обвал
          if (k === 0 && inArch(x)) continue;                                                         // арка
          if (k === 0 && z === z0 && door(x) && y <= F(k) + 2) continue;                              // дверь подъезда
          const corner = x === x0 || x === x1;
          const win = isWin(x);
          if (win && y > F(k) + 1) continue;                                                          // проём окна
          if (win && k > 0 && z === z1 && balc.has(x) && !torn(x, k)) continue;                       // дверь на балкон
          if (win) { setBoth(x, y, z, B.SILL); continue; }
          if (!corner && rnd() < 0.04) continue;                                                      // пробоина
          setBoth(x, y, z, wall(k));
        }
      for (let k = 0; k < floors; k++) for (let y = F(k) + 1; y <= F(k) + 3; y++)            // торцы — глухие
        for (const x of [x0, x1]) for (let z = z0 + 1; z < z1; z++) {
          if (gone(x, k) || (k === ruinK && torn(x, k) && y > F(k) + 1 + Math.floor(rnd() * 2))) continue;
          if (rnd() < 0.03) continue;
          setBoth(x, y, z, wall(k));
        }
      // парапет на крыше (с дырами) и карниз — выступ на блок по периметру на уровне крыши
      for (let x = x0 - 1; x <= x1 + 1; x++) for (let z = z0 - 1; z <= z1 + 1; z++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1, out = x < x0 || x > x1 || z < z0 || z > z1;
        if (gone(Math.max(x0, Math.min(x1, x)), floors) || (!edge && !out)) continue;
        if (edge && !out && rnd() < 0.75) setBoth(x, F(floors) + 1, z, m.wall);
        if (out && o.cornice && world.get(x, F(floors), z) === B.AIR && rnd() < 0.93) setBoth(x, F(floors), z, m.wall);
      }
      // балконы: плита и ограждение — бетонное (половинка) или обшитое досками
      for (const p of balc) for (let k = 1; k < floors; k++) {
        const xs = Array.from({ length: bw }, (_, i) => p + i);
        if (xs.some((x) => torn(x, k)) || rnd() < 0.1) continue;           // часть балконов отвалилась
        if (!xs.every((x) => world.get(x, F(k), z1 + 1) === B.AIR && world.get(x, F(k) + 1, z1 + 1) === B.AIR)) continue;
        const rail = rnd() < 0.35 ? B.PLANKS : B.SILL;
        for (const x of xs) { setBoth(x, F(k), z1 + 1, B.FLOOR); setBoth(x, F(k) + 1, z1 + 1, rail); }
      }
      // арка: стены по бокам проезда на 1-м этаже — сплошные
      if (arch) for (const x of [arch[0] - 1, arch[1] + 1]) for (let z = z0 + 1; z < z1; z++)
        for (let y = F(0) + 1; y <= F(0) + 3; y++) setBoth(x, y, z, m.base || m.wall);
      // перегородки: общие стены подъездов (проём у окон на улицу — сквозной ход вдоль фасада) и стенка слева от лестницы
      // (проёмы у окон и за лестницей), в левой квартире — поперечная стенка: передняя и задняя комнаты
      const part = (x, k, zA, zB, gaps) => {
        if (torn(x, k) || (k === 0 && inArch(x))) return;
        for (let z = zA; z <= zB; z++) for (let y = F(k) + 1; y <= F(k) + 3; y++) {
          if (gaps.includes(z) && y <= F(k) + 2) continue;
          if (world.get(x, y, z) === B.AIR) setBoth(x, y, z, B.WALLPAPER);
        }
      };
      for (let k = 0; k < floors; k++) {
        for (const x of walls) if (!(k === 0 && arch && (x === arch[0] - 1 || x === arch[1] + 1))) part(x, k, z0 + 1, z1 - 1, [z1 - 1]);
        for (const s of secs) {
          const c = sa(s) - 1;
          if (c - s[0] < 2) continue;                                  // слева от лестницы тесно — без стенки
          part(c, k, z0 + 1, z1 - 1, [z0 + 6, z1 - 1]);
          if (torn(c, k)) continue;
          for (let x = s[0]; x < c; x++) for (let y = F(k) + 1; y <= F(k) + 3; y++) {      // поперечная, проём у края
            if (x === s[0] && y <= F(k) + 2) continue;
            if (world.get(x, y, z0 + 5) === B.AIR) setBoth(x, y, z0 + 5, B.WALLPAPER);
          }
        }
      }
      // лестницы: в каждом подъезде с 1-го этажа до крыши (в обрушенном — до обвала)
      for (const s of secs) for (let k = 0; k < floors; k++) {
        const x = sx(s, k), up = k % 2 === 0, st = up ? B.STAIR_PZ : B.STAIR_NZ;
        if (torn(x, k)) break;
        for (let i = 0; i < 3; i++) {
          const z = up ? z0 + 2 + i : z0 + 4 - i;
          for (let y = F(k) + 1; y < F(k) + 1 + i; y++) setBoth(x, y, z, B.CONCRETE);
          setBoth(x, F(k) + 1 + i, z, st);
        }
        setBoth(x, F(k + 1), up ? z0 + 5 : z0 + 1, st);
      }
      // у подъездов: козырёк над дверью и лавочка; вдоль дома — асфальтовая дорожка
      for (let x = x0; x <= x1; x++) if (open(x, z0 - 1)) setBoth(x, TOP, z0 - 1, rnd() < 0.15 ? B.CONCRETE_D : B.ASPHALT);
      for (const s of secs) {
        const a = sa(s);
        for (let x = a - 1; x <= a + 2; x++) if (world.get(x, F(0) + 3, z0 - 1) === B.AIR && rnd() < 0.9) setBoth(x, F(0) + 3, z0 - 1, B.FLOOR);
        const bx = rnd() < 0.5 ? a - 2 : a + 3;
        if (open(bx, z0 - 1) && rnd() < 0.8) setBoth(bx, TOP + 1, z0 - 1, B.BENCH);
      }
      // в квартирах — хлам и старая мебель: не на лестнице, не у проёмов, не в ряду у окон на улицу (там ходят боты)
      for (let k = 0; k < floors; k++) for (const s of secs) for (let n = 1 + Math.floor(rnd() * 3); n > 0; n--) {
        const x = s[0] + Math.floor(rnd() * (s[1] - s[0] + 1)), z = z0 + 1 + Math.floor(rnd() * (d - 3));
        const a = sa(s);
        if (x >= a - 1 && x <= a + 2) continue;
        if (z >= z0 + 4 && z <= z0 + 6) continue;
        if (torn(x, k) || (k === 0 && inArch(x))) continue;
        if (world.get(x, F(k), z) === B.AIR || world.get(x, F(k) + 1, z) !== B.AIR) continue;
        const r = rnd();
        const t = r < 0.2 ? B.CRATE : r < 0.32 ? B.BARREL : r < 0.45 ? B.SANDBAG : r < 0.6 ? B.CONCRETE_D : r < 0.8 ? B.PLANKS : B.BENCH;
        setBoth(x, F(k) + 1, z, t);
        if (t === B.PLANKS && rnd() < 0.6) setBoth(x, F(k) + 2, z, B.PLANKS); // шкаф
      }
      // обломки обрушенного подъезда: на улице с обеих сторон и на рваном полу
      if (ri >= 0) for (let n = 0; n < 14; n++) {
        const x = ra + Math.floor(rnd() * (rb - ra + 1)), r = rnd();
        const z = r < 0.35 ? z1 + 1 + Math.floor(rnd() * 2) : r < 0.6 ? z0 - 1 - Math.floor(rnd() * 2) : z0 + 1 + Math.floor(rnd() * (d - 2));
        if (open(x, z)) setBoth(x, TOP + 1, z, rnd() < 0.7 ? B.CONCRETE_D : m.wall);
        else if (z > z0 && z < z1 && world.get(x, F(ruinK), z) !== B.AIR && world.get(x, F(ruinK) + 1, z) === B.AIR)
          setBoth(x, F(ruinK) + 1, z, B.CONCRETE_D);
      }
      // посты: в каждом целом подъезде — вдоль окон на улицу (на 3-м этаже, в 3-этажном — на 2-м); запасные — этажом выше
      const kp = floors >= 4 ? 2 : 1, posts = [];
      for (const k of [kp, kp + 1]) if (k < floors)
        for (const s of secs) if (!torn(s[0], k) && !torn(s[1], k)) posts.push({ x: s[0], k, z: z1 - 1, len: s[1] - s[0] });
      if (posts.length) buildings.push({ far: z1 + 1, posts });
    }

    // ----- Двор (v1.57 — «где раньше жили»): детская площадка или гаражи-ракушки, дерево, мусорные баки, хлам -----
    const put = (x, z, t, h = 1) => { if (!open(x, z)) return false; for (let y = 1; y <= h; y++) setBoth(x, TOP + y, z, t); return true; };
    // качели (две стойки и перекладина), песочница (бортик из лавочек), турник
    function playground(x0, x1, z0, z1) {
      const cx = Math.floor((x0 + x1) / 2), cz = Math.floor((z0 + z1) / 2);
      if (open(cx - 2, cz) && open(cx + 1, cz)) {
        put(cx - 2, cz, B.METAL, 3); put(cx + 1, cz, B.METAL, 3);
        for (let x = cx - 1; x <= cx; x++) if (world.get(x, TOP + 3, cz) === B.AIR) setBoth(x, TOP + 3, cz, B.METAL);
      }
      const sx = x0 + 1, sz = cz === z0 + 1 ? cz + 1 : z0;  // песочница 3×3 у края
      if ([0, 1, 2].every((i) => [0, 1, 2].every((j) => open(sx + i, sz + j) && !(sx + i >= cx - 2 && sx + i <= cx + 1 && sz + j === cz))))
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
          if (i === 1 && j === 1) setBoth(sx + i, TOP, sz + j, B.PATH); else setBoth(sx + i, TOP + 1, sz + j, B.BENCH);
        }
      const tx = x1 - 1, tz = z0 + 1;                        // турник
      if (open(tx, tz) && open(tx, tz + 2) && open(tx, tz + 1)) {
        put(tx, tz, B.METAL, 3); put(tx, tz + 2, B.METAL, 3); setBoth(tx, TOP + 3, tz + 1, B.METAL);
      }
    }
    // гаражи-ракушки: железные коробки 2×3 высотой 2 в ряд вдоль края двора
    function shells(x0, x1, z0) {
      for (let x = x0; x + 1 <= x1; x += 3) {
        const cells = [];
        for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) cells.push([x + i, z0 + j]);
        if (!cells.every(([a, b]) => open(a, b)) || rnd() < 0.2) continue;
        const h = rnd() < 0.2 ? 1 : 2;                       // примятая
        for (const [a, b] of cells) put(a, b, B.METAL, h);
      }
    }
    // мусорные баки: 2–3 в ряд
    function bins(x, z, alongX) {
      for (let i = 2 + Math.floor(rnd() * 2) - 1; i >= 0; i--) put(alongX ? x + i : x, alongX ? z : z + i, B.TRASH);
    }
    function yard(x0, x1, z0, z1) {
      if (x1 < x0 || z1 < z0) return;
      const W = x1 - x0 + 1, D = z1 - z0 + 1;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (rnd() < 0.25) setBoth(x, TOP, z, B.DIRT);
      const r = rnd();
      if (W >= 8 && D >= 5 && r < 0.5) playground(x0, x1, z0, z1);
      else if (W >= 8 && D >= 3 && r < 0.8) shells(x0, x1, z0);
      if (W >= 4 && D >= 4 && rnd() < 0.7) tree(x0 + 1 + Math.floor(rnd() * (W - 2)), TOP + 1, z0 + 1 + Math.floor(rnd() * (D - 2)));
      if (rnd() < 0.75) bins(rnd() < 0.5 ? x0 : x1, z0, false);
      for (let n = Math.floor(rnd() * 2); n > 0; n--) {
        const x = x0 + Math.floor(rnd() * W), z = z0 + Math.floor(rnd() * D);
        put(x, z, rnd() < 0.5 ? B.BARREL : B.CRATE);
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

    // ----- Кварталы (v1.57): у каждого свой характер. По краю тротуар. -----
    // хрущёвки (силикатный кирпич или панель, 5 этажей, балконы на улицу) и сталинки (жёлтые, 4 этажа, карниз, арка во двор, фасадом
    // на площадь) стоят у дальнего края квартала, подъезды — во двор, к своему ангару; школа — красный кирпич за бетонным забором;
    // по краям — старые кварталы: дома в 1–3 этажа, лавки с витринами, развалины (как раньше). Индексы — [столбец COLS, ряд ROWS].
    const KIND = [['khr', 'old'], ['khr', 'stal'], ['school', 'stal'], ['old', 'khr']];
    COLS.forEach(([qx0, qx1], ci) => ROWS.forEach(([qz0, qz1], ri) => {
      for (let x = qx0; x <= qx1; x++) for (let z = qz0; z <= qz1; z++) {
        const edge = x === qx0 || x === qx1 || z === qz0 || z === qz1;
        setBoth(x, TOP, z, edge ? (rnd() < 0.12 ? B.CONCRETE_D : B.CONCRETE) : rnd() < 0.2 ? B.DIRT : B.GRASS);
      }
      const x0 = qx0 + 1, x1 = qx1 - 1, z0 = qz0 + 1, z1 = qz1 - 1, w = x1 - x0 + 1, kind = KIND[ci][ri];
      if (kind === 'old') {
        const xs = w >= 17 ? (() => { const a = 8 + Math.floor(rnd() * 3); return [[x0, x0 + a - 1], [x0 + a + 1, x1]]; })() : [[x0, x1]];
        const zs = z1 - z0 + 1 >= 15 && rnd() < 0.75
          ? (() => { const a = 7 + Math.floor(rnd() * 2), g = 1 + Math.floor(rnd() * 2); return [[z0, z0 + a - 1], [z0 + a + g, z1]]; })() : [[z0, z1]];
        for (const [a, b] of xs) for (const [c, e] of zs) lot(a, b, c, e);
        return;
      }
      const d = 10, hz = z1 - d + 1;               // дом — у дальнего края, перед подъездами дорожка (hz − 1), за ней двор
      const two = w >= 17;                          // в широком квартале — 2 подъезда, в узком — 1
      const secs = two ? [[x0 + 1, x0 + 8], [x0 + 10, x0 + 17]] : [[x0 + 1, x1 - 1]], walls = two ? [x0 + 9] : [];
      if (kind === 'khr') slab({ x0, z0: hz, w, d, floors: rnd() < 0.25 ? 4 : 5, m: rnd() < 0.6 ? WALLS.white : WALLS.panel, secs, walls, balc: 0.55 });
      if (kind === 'stal') slab({ x0, z0: hz, w, d, floors: 4, m: WALLS.yellow, secs: [[x0 + 1, x0 + 6], [x0 + 12, x0 + 17]],
        walls: [x0 + 7, x0 + 11], arch: [x0 + 8, x0 + 10], balc: 0.3, cornice: true, win: 'narrow' });
      if (kind === 'school') {
        slab({ x0, z0: hz, w, d, floors: 3, m: WALLS.red, secs, walls, win: 'wide' });
        // спортплощадка: асфальт, двое ворот; вокруг двора — забор из бетонных плит в 2 блока с воротами и проломами
        for (let x = x0 + 1; x <= x1 - 1; x++) for (let z = z0 + 1; z <= hz - 2; z++) setBoth(x, TOP, z, rnd() < 0.1 ? B.CONCRETE_D : B.ASPHALT);
        const gz = Math.floor((z0 + hz - 2) / 2);
        for (const gx of [x0 + 1, x1 - 1]) { put(gx, gz - 1, B.METAL, 2); put(gx, gz + 1, B.METAL, 2); setBoth(gx, TOP + 2, gz, B.METAL); }
        const mid = Math.floor((x0 + x1) / 2);
        const fence = (x, z) => { if (rnd() < 0.15) return; put(x, z, B.CONCRETE, rnd() < 0.2 ? 1 : 2); };
        for (let x = x0; x <= x1; x++) if (Math.abs(x - mid) > 1) fence(x, z0);
        for (let z = z0 + 1; z <= hz - 2; z++) { fence(x0, z); fence(x1, z); }
        return;
      }
      yard(x0, x1, z0, hz - 2);
    }));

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
    // Фонарь: столб из металла и лампа; четверть — повалены вдоль тротуара (v1.20: раньше — поперёк проспекта, машина не проезжала)
    const lamp = (x, z, dir) => {
      if (!open(x, z)) return;
      if (rnd() < 0.25) { for (let l = 0; l < 4 && open(x, z + l); l++) setBoth(x, TOP + 1, z + l, B.METAL); return; }
      for (let y = TOP + 1; y <= TOP + 4; y++) setBoth(x, y, z, B.METAL);
      setBoth(x, TOP + 5, z, B.LAMP);
    };
    // Баррикада поперёк улицы: мешки в 2 ряда по высоте, два прохода.
    // lane — [x от, x до] (v1.20): проезд для машины, он всегда свободен (на проспекте и боковых улицах)
    const barricade = (x0, x1, z, lane) => {
      const g1 = x0 + 1 + Math.floor(rnd() * (x1 - x0 - 3)), g2 = x0 + Math.floor(rnd() * (x1 - x0));
      for (let x = x0; x <= x1; x++) {
        if (x === g1 || x === g1 + 1 || x === g2) continue;
        if (lane && x >= lane[0] && x <= lane[1]) continue;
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

    // v1.20 (владелец: «расчистить немного дороги, чтобы можно было ехать на машине»): посередине проспекта (x LANE) —
    // сквозной проезд от пустыря до площади, сгоревшие машины — у обочин; поперечные и боковые улицы — проезд не уже 3 блоков.
    // Автобусы с узких боковых улиц переехали на края площади, воронки — с проезжей части к тротуарам.
    const LANE = [46, 49];
    // проспект: фонари по обеим сторонам, машины у обочин, баррикады с проездом посередине
    for (let z = C0 + 2; z < SQ; z += 9) { lamp(AV[0], z, 1); lamp(AV[1], z + 4, -1); }
    car(44, 47); car(50, 55); car(44, 69, false); car(50, 78);
    barricade(AV[0] + 1, AV[1] - 1, 62, LANE);
    barricade(AV[0] + 1, AV[1] - 1, 80, LANE);
    // поперечные улицы: машины у края, щиты, баррикады
    car(27, 63, true); car(84, 63, true); car(66, 63, true);
    bus(2, 84);
    bus(91, 84);
    barricade(17, 21, 46, [18, 20]); barricade(74, 78, 72, [75, 77]); barricade(3, 15, 60);
    billboard(30, 40); billboard(82, 63);
    // воронки — у тротуаров, проезд рядом остаётся
    crater(21, 55.5, 1.2); crater(76.5, 34.5, 1.8); crater(52.5, 67, 1.4); crater(8, 64.6, 1.2); crater(60, 64.6, 1.2); crater(21, 75, 1.2);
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

    // ============ Тополя вдоль тротуаров и теплотрасса (v1.57) ============
    // Тополь: высокий ствол, узкая крона; листва — только над тротуаром и улицей (ax — в сторону улицы), чтобы не залезть в окна домов
    const poplar = (x, z, ax) => {
      for (let y = TOP + 1; y <= TOP + 6; y++) setBoth(x, y, z, B.LOG);
      for (let y = TOP + 3; y <= TOP + 10; y++) for (const dx of [0, ax]) for (const dz of [-1, 0, 1]) {
        if (dx === 0 && dz === 0 && y <= TOP + 6) continue;          // ствол
        if (y >= TOP + 9 && (dz !== 0 || rnd() < 0.4)) continue;     // макушка уже
        if ((dz !== 0 && dx !== 0 && rnd() < 0.5) || rnd() < 0.08) continue;
        if (world.get(x + dx, y, z + dz) === B.AIR) setBoth(x + dx, y, z + dz, B.LEAVES);
      }
    };
    // на тротуарах вдоль улиц, идущих по z (края кварталов по x); не перед дверью дома (у двери пол дома — перекрытие)
    for (const [qx0, qx1] of COLS) for (const [qz0, qz1] of ROWS) for (const [x, ax] of [[qx0, -1], [qx1, 1]]) {
      for (let z = qz0 + 2 + Math.floor(rnd() * 3); z <= qz1 - 2; z += 5 + Math.floor(rnd() * 3)) {
        if (!open(x, z) || rnd() < 0.2) continue;
        const ix = x - ax;                                             // соседняя клетка внутри квартала
        if (world.get(ix, TOP, z) === B.FLOOR && world.get(ix, TOP + 1, z) === B.AIR) continue;
        poplar(x, z, ax);
      }
    }
    // Теплотрасса: труба в обмотке на бетонных опорах над тротуаром ближнего ряда кварталов (z = ROWS[0][0]),
    // через весь город. Над кварталом — на высоте 3 (под ней проходишь), над улицами — буквой П на высоте 5 (машина проезжает).
    // На концах уходит в землю.
    {
      const PZ = ROWS[0][0], xA = COLS[0][0], xB = COLS[COLS.length - 1][1];
      const quarter = (x) => COLS.some(([a, b]) => x >= a && x <= b);
      const pipe = (x, y) => { if (world.get(x, y, PZ) === B.AIR) setBoth(x, y, PZ, B.PIPE); };
      for (let x = xA; x <= xB; x++) {
        if (quarter(x)) {
          pipe(x, TOP + 3);
          const end = x === xA || x === xB, riser = !quarter(x - 1) || !quarter(x + 1);
          if (end) for (let y = TOP + 1; y <= TOP + 2; y++) pipe(x, y);                       // уходит в землю
          else if (riser) for (let y = TOP + 4; y <= TOP + 5; y++) pipe(x, y);                // подъём над улицей
          else if (x % 4 === 0 && open(x, PZ)) for (let y = TOP + 1; y <= TOP + 2; y++) setBoth(x, y, PZ, B.CONCRETE); // опора
        } else pipe(x, TOP + 5);
      }
    }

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
    // v1.57: у длинного дома — пост в каждом подъезде; сначала не больше 2 с дома (чтобы боты не сидели все в одном),
    // не хватило до 10 (много обвалов) — добираем запасными
    const cand = [];
    for (const b of buildings) b.posts.forEach((p, i) => cand.push({ far: b.far, p, extra: i >= 2 ? 1 : 0 }));
    cand.sort((a, b) => a.extra - b.extra || b.far - a.far);
    for (const { p } of cand.slice(0, 10))
      posts.push({ x: p.x + SX + 0.5, y: F(p.k) + 1, z: mirrorZ(p.z) + GAP + 0.5, yaw: 0, dx: 1, dz: 0, len: Math.max(1, p.len) });
    // пустырь — в кадре, сдвинутом только на SX (z настоящие)
    world = { set: (x, y, z, t) => real.set(x + SX, y, z, t), get: (x, y, z) => real.get(x + SX, y, z),
      block: (x, y, z) => real.block(x + SX, y, z) };
    zLen = WORLD.Z;
    wasteland();
    world = real;
    return posts;
  }

  // ============ «Большая Токмачка», v1.04: длинный пустырь от ворот ангара (z 17) до гаражей перед городом (z GAP + 17) ============
  // Настоящие координаты, синяя сторона — зеркально (setBoth). Грунтовка с плавным изгибом, по сторонам — поле:
  // проплешины, холмы, рощицы, воронки, сгоревшие машины, столбы старой ЛЭП, ящики и мешки — укрытия.
  function wasteland() {
    const Z0 = 17, Z1 = GAP + 17;                 // от ворот до начала прежней дороги у гаражей
    const free = (x, z) => x >= 2 && x <= CW - 3 && z >= Z0 && z < Z1 &&
      world.get(x, TOP, z) === B.GRASS && world.get(x, TOP + 1, z) === B.AIR && world.get(x, TOP + 2, z) === B.AIR;
    const roadX = (z) => 46 + Math.round(5 * Math.sin(Math.PI * (z - Z0) / (Z1 - Z0))); // изгиб: в начале и в конце x 46
    const onRoad = (x, z) => x >= roadX(z) - 2 && x <= roadX(z) + 5;
    // проплешины
    for (let x = 1; x <= CW - 2; x++) for (let z = Z0; z < Z1; z++) if (free(x, z) && rnd() < 0.08) setBoth(x, TOP, z, B.DIRT);
    // дорога шириной 4
    for (let z = Z0; z < Z1; z++) for (let x = roadX(z); x <= roadX(z) + 3; x++) setBoth(x, TOP, z, rnd() < 0.2 ? B.DIRT : B.PATH);
    // холмы — не на дороге
    for (let n = 0; n < 9; n++) {
      const x = 6 + Math.floor(rnd() * (CW - 12)), z = Z0 + 6 + Math.floor(rnd() * (Z1 - Z0 - 12)), r = 3 + Math.floor(rnd() * 3);
      if (Math.abs(x - roadX(z) - 1.5) > r + 3) hill(x, z, r);
    }
    // рощицы по 2–4 дерева
    for (let n = 0; n < 10; n++) {
      const cx = 5 + Math.floor(rnd() * (CW - 10)), cz = Z0 + 4 + Math.floor(rnd() * (Z1 - Z0 - 8));
      for (let k = 2 + Math.floor(rnd() * 3); k > 0; k--) {
        const x = cx + Math.floor(rnd() * 9) - 4, z = cz + Math.floor(rnd() * 9) - 4;
        if (free(x, z) && !onRoad(x, z) && x > 3 && x < CW - 4) tree(x, TOP + 1, z);
      }
    }
    // воронки: яма 1–2 блока, на дне грязь
    for (let n = 0; n < 14; n++) {
      const cx = 3 + rnd() * (CW - 6), cz = Z0 + 3 + rnd() * (Z1 - Z0 - 6), r = 1.4 + rnd() * 1.4;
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
      const x = 4 + Math.floor(rnd() * (CW - 8)), z = Z0 + 4 + Math.floor(rnd() * (Z1 - Z0 - 8));
      if (!free(x, z) || onRoad(x, z)) continue;
      const r = rnd(), t = r < 0.4 ? B.CRATE : r < 0.75 ? B.SANDBAG : B.BARREL;
      setBoth(x, TOP + 1, z, t);
      if (free(x + 1, z)) setBoth(x + 1, TOP + 1, z, t);
      if (t === B.CRATE && rnd() < 0.5) setBoth(x, TOP + 2, z, t);
    }
  }

  // ============================================================
  // «Большая Токмачка», v1.20 (владелец: «расширяем карту, манёвр практически невозможен»; пример — спутниковый снимок
  // райцентра: частный сектор сеткой, железка с промзоной, поля с лесополосами вокруг). По бокам города — фланги по SIDE:
  //  слева (x 1..SX−1): железнодорожная насыпь вдоль всей карты, служебная полоса с ЛЭП, промдорога, промзона
  //                     (нефтебаза, склад, цех с трубой), у центра — вокзал и перрон, на путях — вагоны;
  //  справа (x SX+CW..): частный сектор — улица вдоль города, участки с заборами, домами под шифером, сараями, огородами;
  //                     посередине сектора — грунтовка вдоль всей карты.
  // На пустыре по флангам — пашня и лесополосы. От ворот ангара — поперечная дорога на оба фланга.
  // Настоящие координаты, красная половина, синяя — зеркально (setBoth). Своё зерно — город остаётся прежним.
  // ============================================================
  const HALFZ = WORLD.Z / 2 - 1;          // последняя клетка красной половины
  const TOWN = GAP + 17;                  // с этого z начинается застройка (у города — гаражи)
  const LX = { rail: 3, road: 12, ind: 17 };          // левый фланг: насыпь x 3..8, промдорога 12..15, промзона 17..SX−1
  const RX0 = SX + CW;                                // правый фланг начинается здесь (128)
  const RX = { street: RX0 - 2, rowA: RX0 + 3, road: RX0 + 15, rowB: RX0 + 19, end: WORLD.X - 3 }; // 126..130 улица, 131..142, 143..146, 147..157
  // поперечные переулки — напротив улиц города (z настоящие): первая улица, поперечная, край площади
  const FLANES = [[GAP + 38, GAP + 41], [GAP + 60, GAP + 64], [GAP + 84, GAP + 86]];
  const inLane = (z) => FLANES.some(([a, b]) => z >= a && z <= b);
  const pave = (x0, x1, z0, z1, f) => { for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) setBoth(x, TOP, z, f(x, z)); };
  const asphalt = () => (rnd() < 0.08 ? B.CONCRETE_D : rnd() < 0.06 ? B.DIRT : B.ASPHALT);
  const dirtRoad = () => (rnd() < 0.2 ? B.DIRT : B.PATH);
  const emptyAt = (x, z) => world.get(x, TOP + 1, z) === B.AIR && world.get(x, TOP + 2, z) === B.AIR;

  // ----- Дороги — до города и пустыря (по ним пустырь уже ничего не ставит: там не трава) -----
  function flankRoads() {
    pave(LX.road, LX.road + 3, 18, HALFZ, (x, z) => (z >= TOWN ? asphalt() : dirtRoad()));   // промдорога
    pave(RX.road, RX.road + 3, 18, HALFZ, dirtRoad);                                         // грунтовка через частный сектор
    pave(LX.road, RX.road + 3, 18, 21, dirtRoad);                                            // поперечная — у ворот ангара
    pave(RX.street, RX.street + 4, TOWN, HALFZ, asphalt);                                    // улица вдоль города
    for (const [a, b] of FLANES) {
      pave(LX.road + 4, SX + 1, a, b, asphalt);                                              // промзона: проезды к городу
      pave(RX.street + 5, RX.end, a, b, (x) => (x >= RX.road && x <= RX.road + 3 ? B.PATH : dirtRoad())); // переулки
    }
  }

  // ----- Забор: бетонные плиты (промзона) или доски (частный сектор), высота 2, местами проломы -----
  const fenceLine = (x0, z0, x1, z1, t, gaps = []) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      if (gaps.some(([gx0, gz0, gx1, gz1]) => x >= gx0 && x <= gx1 && z >= gz0 && z <= gz1)) continue;
      if (rnd() < 0.1) continue;                                   // пролом
      setBoth(x, TOP + 1, z, t);
      if (rnd() < 0.85) setBoth(x, TOP + 2, z, t);
    }
  };
  // Коробка стен: x0..x1, z0..z1, высота h, проёмы doors [[x0, z0, x1, z1, высота]]; окна — через каждые 3 блока на высоте winY
  const shell = (x0, x1, z0, z1, h, wall, alt, doors, winY) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const onX = x === x0 || x === x1, onZ = z === z0 || z === z1;
      if (!onX && !onZ) continue;
      for (let y = TOP + 1; y <= TOP + h; y++) {
        if (doors.some(([a, b, c, d, dh]) => x >= a && x <= c && z >= b && z <= d && y <= TOP + dh)) continue;
        const corner = onX && onZ, win = !corner && winY && (y === TOP + winY || y === TOP + winY + 1) && (onX ? (z - z0) % 3 === 1 : (x - x0) % 3 === 1);
        if (win) { if (y === TOP + winY) setBoth(x, y, z, B.SILL); continue; }
        setBoth(x, y, z, rnd() < 0.15 ? alt : wall);
      }
    }
  };
  const roof = (x0, x1, z0, z1, y, t, holes = 0) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (rnd() >= holes) setBoth(x, y, z, t);
  };

  // ----- Пашня и лесополосы (на пустыре по флангам) -----
  function fields(x0, x1) {
    for (let x = x0; x <= x1; x++) for (let z = 23; z < TOWN - 3; z++)
      if (world.get(x, TOP, z) === B.GRASS && emptyAt(x, z)) setBoth(x, TOP, z, rnd() < 0.06 ? B.GRASS : B.FARM);
    for (const z of [50, 80]) for (let x = x0; x <= x1; x++) {       // лесополоса поперёк — с просветами
      if (world.get(x, TOP, z) !== B.FARM && world.get(x, TOP, z) !== B.GRASS) continue;
      if ((x - x0) % 11 === 5) continue;                             // просвет
      setBoth(x, TOP, z, B.GRASS); setBoth(x, TOP, z + 1, B.GRASS);
      if ((x - x0) % 4 === 1 && x > x0 && x < x1) tree(x, TOP + 1, z);
      else if (emptyAt(x, z + 1)) { setBoth(x, TOP + 1, z + 1, B.LEAVES); if (rnd() < 0.5) setBoth(x, TOP + 2, z + 1, B.LEAVES); }
    }
  }

  // ----- Левый фланг: железка, промзона, вокзал -----
  function railway() {
    // насыпь вдоль всей карты: края — в 1 блок (запрыгнуть), середина — в 2, сверху колея (два блока рельсов)
    for (let z = 1; z <= HALFZ; z++) {
      for (const x of [LX.rail, LX.rail + 5]) setBoth(x, TOP + 1, z, B.BALLAST);
      for (let x = LX.rail + 1; x <= LX.rail + 4; x++) {
        setBoth(x, TOP + 1, z, B.DIRT);
        setBoth(x, TOP + 2, z, x === LX.rail + 2 || x === LX.rail + 3 ? B.RAIL : B.BALLAST);
      }
      for (const x of [1, 2]) if (rnd() < 0.18 && emptyAt(x, z)) setBoth(x, TOP + 1, z, B.LEAVES); // кусты у опушки
    }
    // контактная сеть / ЛЭП вдоль путей: столбы через 14
    for (let z = 24; z < HALFZ - 22; z += 14) {
      const x = LX.rail + 7, h = rnd() < 0.25 ? 2 + Math.floor(rnd() * 3) : 7;
      for (let y = TOP + 1; y <= TOP + h; y++) setBoth(x, y, z, B.LOG);
      if (h === 7) for (const dx of [-1, -2, -3]) setBoth(x + dx, TOP + 7, z, B.METAL);
    }
    // вагоны у вокзала: 2 × 8 на рельсах, борта с дырами, у части нет крыши
    const wagon = (z0, burnt) => {
      for (let x = LX.rail + 2; x <= LX.rail + 3; x++) for (let z = z0; z <= z0 + 7; z++) for (let y = TOP + 3; y <= TOP + 5; y++) {
        if (y === TOP + 5 && burnt && rnd() < 0.6) continue;
        if (y === TOP + 4 && (z - z0) % 3 === 1 && rnd() < 0.5) continue;
        setBoth(x, y, z, burnt ? (rnd() < 0.6 ? B.CONCRETE_D : B.METAL) : B.METAL);
      }
    };
    wagon(HALFZ - 25, true); wagon(HALFZ - 16, false); wagon(HALFZ - 7, true);
    // опрокинутый вагон под насыпью
    for (let x = LX.rail + 6; x <= LX.rail + 8; x++) for (let z = GAP + 46; z <= GAP + 53; z++) {
      setBoth(x, TOP + 1, z, rnd() < 0.3 ? B.CONCRETE_D : B.METAL);
      if (x !== LX.rail + 8) setBoth(x, TOP + 2, z, B.METAL);
    }
    // перрон у вокзала: бетон в блок высотой вдоль насыпи
    for (let x = LX.rail + 6; x <= LX.rail + 8; x++) for (let z = HALFZ - 17; z <= HALFZ; z++) setBoth(x, TOP + 1, z, x === LX.rail + 8 ? B.CONCRETE_D : B.CONCRETE);
  }

  // Нефтебаза: забор, три цистерны (круглые, металл, высота 5), трубы
  function depot(z0, z1) {
    const x0 = LX.ind, x1 = SX - 1, gz = Math.floor((z0 + z1) / 2);
    fenceLine(x0, z0, x0, z1, B.CONCRETE, [[x0, gz - 1, x0, gz + 2]]);
    fenceLine(x1, z0, x1, z1, B.CONCRETE, [[x1, gz - 1, x1, gz + 1]]);
    fenceLine(x0, z0, x1, z0, B.CONCRETE); fenceLine(x0, z1, x1, z1, B.CONCRETE, [[x0 + 5, z1, x0 + 8, z1]]);
    for (const [cx, cz] of [[x0 + 5, z0 + 4], [x0 + 11, z0 + 4], [x0 + 8, z1 - 4]]) {
      for (let x = cx - 3; x <= cx + 3; x++) for (let z = cz - 3; z <= cz + 3; z++) {
        if (Math.hypot(x - cx, z - cz) > 2.9) continue;
        for (let y = TOP + 1; y <= TOP + 5; y++) setBoth(x, y, z, y === TOP + 5 || rnd() > 0.06 ? B.METAL : B.CONCRETE_D);
      }
    }
    for (let x = x0 + 1; x < x1; x++) if (emptyAt(x, gz)) setBoth(x, TOP + 1, gz, B.METAL); // труба поперёк двора (перешагнуть нельзя — перепрыгнуть)
  }
  // Склад: длинная коробка, ворота на обоих торцах (насквозь проезжает машина), окна под крышей
  function warehouse(z0, z1) {
    const x0 = LX.ind, x1 = SX - 1, gz = Math.floor((z0 + z1) / 2);
    fenceLine(x0, z0, x0, z1, B.CONCRETE, [[x0, gz - 2, x0, gz + 1]]);
    fenceLine(x1, z0, x1, z1, B.CONCRETE, [[x1, gz - 1, x1, gz + 1]]);
    fenceLine(x0, z0, x1, z0, B.CONCRETE, [[x0 + 6, z0, x0 + 8, z0]]); fenceLine(x0, z1, x1, z1, B.CONCRETE, [[x0 + 6, z1, x0 + 8, z1]]);
    const wx0 = x0 + 3, wx1 = x0 + 11, wz0 = z0 + 3, wz1 = z1 - 3;
    for (let x = wx0; x <= wx1; x++) for (let z = wz0; z <= wz1; z++) setBoth(x, TOP, z, B.CONCRETE);
    shell(wx0, wx1, wz0, wz1, 4, B.HARD, B.CONCRETE_D,
      [[x0 + 6, wz0, x0 + 8, wz0, 3], [x0 + 6, wz1, x0 + 8, wz1, 3], [wx0, gz, wx0, gz + 1, 2], [wx1, gz, wx1, gz + 1, 2]], 3);
    roof(wx0, wx1, wz0, wz1, TOP + 5, B.METAL, 0.08);
    for (const [x, z] of [[wx0 + 1, wz0 + 2], [wx0 + 1, wz0 + 3], [wx1 - 1, wz1 - 3], [wx0 + 1, wz1 - 2]]) { setBoth(x, TOP + 1, z, B.CRATE); if (rnd() < 0.5) setBoth(x, TOP + 2, z, B.CRATE); }
    // контейнеры во дворе у забора (2 × 5, высота 2)
    for (let x = x1 - 2; x <= x1 - 1; x++) for (let z = z0 + 3; z <= z0 + 7; z++) { setBoth(x, TOP + 1, z, B.CRATE); setBoth(x, TOP + 2, z, B.CRATE); }
    return { x0: wx0, x1: wx1, z0: wz0, z1: wz1 };
  }
  // Цех с трубой котельной (ориентир — видно издалека); крыша частью обвалилась
  function workshop(z0, z1) {
    const x0 = LX.ind, x1 = SX - 1, gz = Math.floor((z0 + z1) / 2);
    fenceLine(x0, z0, x0, z1, B.CONCRETE, [[x0, gz - 2, x0, gz + 1]]);
    fenceLine(x1, z0, x1, z1, B.CONCRETE, [[x1, gz - 1, x1, gz + 1]]);
    fenceLine(x0, z0, x1, z0, B.CONCRETE, [[x0 + 2, z0, x0 + 4, z0]]); fenceLine(x0, z1, x1, z1, B.CONCRETE, [[x0 + 2, z1, x0 + 4, z1]]);
    const wx0 = x0 + 3, wx1 = x1 - 3, wz0 = z0 + 3, wz1 = z1 - 6;
    for (let x = wx0; x <= wx1; x++) for (let z = wz0; z <= wz1; z++) setBoth(x, TOP, z, B.CONCRETE);
    shell(wx0, wx1, wz0, wz1, 5, B.CONCRETE, B.CONCRETE_D, [[wx0, gz - 1, wx0, gz + 1, 3], [wx0 + 3, wz1, wx0 + 5, wz1, 3], [wx1, gz, wx1, gz, 2]], 3);
    for (let x = wx0; x <= wx1; x++) for (let z = wz0; z <= wz1; z++) if (!(x < wx0 + 4 && z > wz1 - 4) && rnd() > 0.05) setBoth(x, TOP + 6, z, B.CONCRETE);
    for (let x = wx0 + 1; x < wx0 + 4; x++) for (let z = wz1 - 3; z < wz1; z++) if (rnd() < 0.5) setBoth(x, TOP + 1, z, B.CONCRETE_D); // обломки обвала
    // станки — металлические «столы»
    for (let z = wz0 + 2; z < wz1 - 3; z += 3) { setBoth(wx1 - 2, TOP + 1, z, B.METAL); setBoth(wx1 - 3, TOP + 1, z, B.METAL); }
    // труба котельной 2×2 до TOP+24
    const tx = x1 - 3, tz = z1 - 3;
    for (let y = TOP + 1; y <= TOP + 24; y++) for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      if (y > TOP + 20 && rnd() < 0.25) continue;
      setBoth(tx + dx, y, tz + dz, y % 6 === 0 ? B.CONCRETE_D : B.HARD);
    }
    return { x0: wx0, x1: wx1, z0: wz0, z1: wz1 };
  }
  // Вокзал у центра: одноэтажный зал (высокий), двери к перрону и на площадь. Синяя половина — продолжение (одно здание через середину)
  function station() {
    const x0 = LX.ind + 2, x1 = SX - 3, z0 = HALFZ - 8;
    pave(LX.road + 4, SX + 1, FLANES[2][0], HALFZ, (x, z) => (rnd() < 0.1 ? B.CONCRETE_D : (x + z) % 2 ? B.CONCRETE : B.FLOOR));
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= HALFZ; z++) {
      setBoth(x, TOP, z, B.FLOOR);
      const onX = x === x0 || x === x1, onZ = z === z0;
      if (onX || onZ) for (let y = TOP + 1; y <= TOP + 5; y++) {
        const door = y <= TOP + 2 && ((onX && z >= HALFZ - 2) || (onZ && x >= x0 + 4 && x <= x0 + 5));
        const win = !door && y >= TOP + 2 && y <= TOP + 3 && !(onX && onZ) && ((onX ? z : x) % 2 === 0);
        if (door || (win && y === TOP + 3)) continue;
        setBoth(x, y, z, win ? B.SILL : rnd() < 0.15 ? B.CONCRETE_D : B.STONE);
      }
      if (rnd() > 0.1) setBoth(x, TOP + 6, z, B.CONCRETE);
      if ((onX || onZ) && rnd() < 0.7) setBoth(x, TOP + 7, z, B.STONE);  // парапет
    }
    for (const [x, z] of [[x0 + 2, HALFZ - 4], [x1 - 2, HALFZ - 3], [x0 + 3, z0 + 2]]) setBoth(x, TOP + 1, z, B.PLANKS); // скамьи
  }

  // ----- Правый фланг: частный сектор -----
  const houses = []; // дома с крышей — из них посты ботов
  // Участок x0..x1, z0..z1: дом у западной стороны (к улице/дороге), калитка и ворота на запад, во дворе огород, деревья, сарай
  function plot(x0, x1, z0, z1) {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) setBoth(x, TOP, z, rnd() < 0.15 ? B.DIRT : B.GRASS);
    const ruined = rnd() < 0.3, hz0 = z0 + 1, hz1 = Math.min(z1 - 1, hz0 + 5), hx0 = x0 + 1, hx1 = x0 + 6;
    const gz = hz1 + 1 <= z1 - 3 ? z1 - 3 : -1;           // ворота (3 шириной) — если за домом есть место
    fenceLine(x0, z0, x0, z1, B.PLANKS, [[x0, hz0, x0, hz1], ...(gz > 0 ? [[x0, gz, x0, gz + 2]] : [])]); // дом стоит прямо у улицы
    fenceLine(x1, z0, x1, z1, B.PLANKS);
    fenceLine(x0 + 1, z0, x1 - 1, z0, B.PLANKS, [[hx0, z0, hx1, z0]]);
    fenceLine(x0 + 1, z1, x1 - 1, z1, B.PLANKS, [[hx0, z1, hx1, z1]]);
    // дом
    const r = rnd(), wall = r < 0.55 ? B.HARD : r < 0.8 ? B.CONCRETE : B.PLANKS, alt = wall === B.PLANKS ? B.LOG : B.CONCRETE_D;
    const hm = Math.floor((hz0 + hz1) / 2);
    for (let x = hx0; x <= hx1; x++) for (let z = hz0; z <= hz1; z++) setBoth(x, TOP, z, B.PLANKS);
    shell(hx0, hx1, hz0, hz1, 3, wall, alt, [[hx0, hm, hx0, hm, 2], [hx1, hm, hx1, hm, 2]], 1);
    if (ruined) { // сгорел: крыши нет, стены обвалились местами, внутри обломки
      for (let x = hx0; x <= hx1; x++) for (let z = hz0; z <= hz1; z++) {
        if ((x === hx0 || x === hx1 || z === hz0 || z === hz1) && rnd() < 0.35) for (let y = TOP + 2 + Math.floor(rnd() * 2); y <= TOP + 3; y++) setBoth(x, y, z, B.AIR);
        else if (x > hx0 && x < hx1 && z > hz0 && z < hz1 && rnd() < 0.25) setBoth(x, TOP + 1, z, B.CONCRETE_D);
      }
    } else { // двускатная крыша из шифера: нижний ряд с напуском, конёк — вдоль z
      roof(hx0 - 1, hx1 + 1, hz0, hz1, TOP + 4, B.SLATE);
      roof(hx0 + 1, hx1 - 1, hz0, hz1, TOP + 5, B.SLATE);
      roof(hx0 + 3, hx1 - 3, hz0, hz1, TOP + 6, B.SLATE);
      houses.push({ hx0, hx1, hz0, hz1 });
    }
    // двор: огород (грядки через ряд), 1–2 дерева, сарай, иногда сгоревшая машина
    const yx0 = hx1 + 2, yx1 = x1 - 1;
    for (let x = yx0; x <= yx1; x++) for (let z = z0 + 1; z <= z1 - 1; z++) if (x > yx0 + 1 && (z - z0) % 2 === 1 && rnd() < 0.8) setBoth(x, TOP, z, B.FARM);
    if (yx1 - yx0 >= 2) {
      if (rnd() < 0.5) { // сарай 3×3 под шифером у дальнего забора
        const sx = yx1 - 2, sz = z0 + 1;
        shell(sx, sx + 2, sz, sz + 2, 2, B.PLANKS, B.LOG, [[sx, sz + 1, sx, sz + 1, 2]], 0);
        roof(sx, sx + 2, sz, sz + 2, TOP + 3, B.SLATE);
      }
      for (let k = rnd() < 0.5 ? 1 : 2; k > 0; k--) {
        const x = yx0 + 1 + Math.floor(rnd() * Math.max(1, yx1 - yx0 - 1)), z = z0 + 2 + Math.floor(rnd() * Math.max(1, z1 - z0 - 3));
        if (emptyAt(x, z) && world.get(x, TOP + 1, z - 1) === B.AIR && world.get(x, TOP + 1, z + 1) === B.AIR) tree(x, TOP + 1, z);
      }
    }
    if (gz > 0 && rnd() < 0.2) for (let x = hx0 + 1; x <= hx0 + 4; x++) for (let z = gz; z <= gz + 1; z++) { // машина во дворе у ворот
      setBoth(x, TOP + 1, z, rnd() < 0.3 ? B.CONCRETE_D : B.METAL);
      if (x === hx0 + 2 || x === hx0 + 3) setBoth(x, TOP + 2, z, B.METAL);
    }
  }
  function sector() {
    // участки по z — между переулками; у середины карты — пара участков спина к спине
    const rows = [[TOWN, TOWN + 10], [TOWN + 11, FLANES[0][0] - 1], [FLANES[0][1] + 1, FLANES[0][1] + 9], [FLANES[0][1] + 10, FLANES[1][0] - 1],
      [FLANES[1][1] + 1, FLANES[1][1] + 10], [FLANES[1][1] + 11, FLANES[2][0] - 1], [FLANES[2][1] + 1, HALFZ]];
    for (const [z0, z1] of rows) { plot(RX.rowA, RX.road - 1, z0, z1); plot(RX.rowB, RX.end, z0, z1); }
    // ферма на поле: длинный разбитый коровник
    const fx0 = RX.rowB + 1, fx1 = RX.end - 1, fz0 = 58, fz1 = 72;
    shell(fx0, fx1, fz0, fz1, 3, B.CONCRETE_D, B.HARD, [[fx0, 64, fx0, 66, 3], [fx1, 64, fx1, 65, 2]], 2);
    roof(fx0, fx1, fz0, fz1, TOP + 4, B.METAL, 0.45);
    // трансформаторная будка у промдороги
    shell(LX.ind + 2, LX.ind + 4, 64, 66, 3, B.HARD, B.CONCRETE_D, [[LX.ind + 2, 65, LX.ind + 2, 65, 2]], 0);
    roof(LX.ind + 2, LX.ind + 4, 64, 66, TOP + 4, B.CONCRETE);
  }

  // Всё вместе (после города). Возвращает посты ботов на флангах (офлайн, синяя половина)
  function suburbs() {
    fields(LX.road + 4, SX - 2); fields(RX0, RX.road - 1); fields(RX.road + 4, RX.end);
    railway();
    depot(TOWN + 3, FLANES[0][0] - 2);
    const wh = warehouse(FLANES[0][1] + 1, FLANES[1][0] - 1);
    const ws = workshop(FLANES[1][1] + 1, FLANES[2][0] - 1);
    station();
    sector();
    // посты: у окон склада и цеха, обращённых к красным, и в двух уцелевших домах ближе к середине
    const posts = [];
    const post = (x0, x1, z) => posts.push({ x: x0 + 0.5, y: TOP + 1, z: mirrorZ(z) + 0.5, yaw: 0, dx: 1, dz: 0, len: Math.max(1, x1 - x0) });
    post(wh.x0 + 1, wh.x0 + 4, wh.z1 - 1); post(ws.x0 + 5, ws.x1 - 4, ws.z1 - 1);
    for (const h of houses.slice().sort((a, b) => b.hz1 - a.hz1).slice(0, 3)) post(h.hx0 + 1, h.hx1 - 1, h.hz1 - 1);
    return posts;
  }

  if (duel) rear();  // тыл «Малой Токмачки»: ангар, дорога к своей траншее (с обеих сторон)
  else hangar();     // «Большая Токмачка»: ангары у торцов, пустырь и город вокруг — city() ниже

  // Охрана синего ангара (офлайн, v0.99): трое у их кровати — ходят по ангару лицом к воротам (yaw 0 — на −z, к красным)
  const guard = (x, z, len) => ({ x: x + 0.5, y: TOP + 1, z: mirrorZ(z) + 0.5, yaw: 0, dx: 1, dz: 0, len });
  mobs.push(guard(MX + 5, 6, 3), guard(MX - 8, 9, 3), guard(MX - 1, 14, 2));
  world = realWorld; // дальше — настоящие координаты
  // «Большая Токмачка» (v1.00): город, пустырь, посты ботов в синих домах; v1.20 — фланги со своим зерном (город прежний)
  if (!duel) {
    const cityRnd = rnd;
    rnd = mulberry32(MAP_SEED + 17); flankRoads(); const flankRnd = rnd;
    rnd = cityRnd; realPosts = city();
    rnd = flankRnd; realPosts.push(...suburbs());
    rnd = cityRnd;
  }

  // ----- Описание карты для правил игры -----
  MAP.spawns = [
    { x: MX + 0.5, y: TOP + 1, z: 10.5, yaw: Math.PI },             // красные смотрят на +z (к центру)
    { x: MX + 0.5, y: TOP + 1, z: mirrorZ(10) + 0.5, yaw: 0 },      // синие смотрят на -z
  ];
  MAP.beds = [
    [[MX + 3, TOP + 1, 3], [MX + 3, TOP + 1, 4]],
    [[MX + 3, TOP + 1, mirrorZ(3)], [MX + 3, TOP + 1, mirrorZ(4)]],
  ];
  // склад (v1.27, раньше торговец) стоит на площадке слева, повёрнут к возрождению (face)
  MAP.shops = [
    { x: MX - 3 + 0.5, y: TOP + 1, z: 3.5, face: { x: MX + 0.5, z: 10.5 } },
    { x: MX - 3 + 0.5, y: TOP + 1, z: mirrorZ(3) + 0.5, face: { x: MX + 0.5, z: mirrorZ(10) + 0.5 } },
  ];
  // Сундука на карте нет (v0.31) — с v0.33 его покупают в лавке и ставят сами (Game.placeAt записывает сюда)
  MAP.chests = [null, null];
  // Режим «Захват точек» (v1.60, points.js): 7 точек от красного ангара к синему, в настоящих координатах.
  // [ангар] — [подход] — [середина: лево, центр, право] — [подход] — [ангар]; синие — зеркало красных, середина — на линии зеркала
  {
    const H = WORLD.Z / 2, R = POINTS.r;
    const near = duel ? { x: CX + 0.5, z: REAR / 2 } : { x: CX + 0.5, z: GAP + 26 };   // тыл «Малой» / у гаражей и блокпоста «Большой»
    const mid = duel
      ? [{ x: LANES[0] + 1, name: 'левый фланг' }, { x: LANES[1] + 1, name: 'центр' }, { x: LANES[2] + 1, name: 'правый фланг' }]
      : [{ x: (LX.ind + 2 + SX - 3) / 2 + 0.5, name: 'вокзал' }, { x: CX + 0.5, name: 'многоэтажка' }, { x: SX + CW + 17, name: 'частный сектор' }];
    const at = (x, z, r, name) => ({ x, y: TOP + 1, z, r, name });
    MAP.points = [
      at(CX + 0.5, 7, R.base), at(near.x, near.z, R.near),
      ...mid.map((m) => at(m.x, H, R.mid, m.name)),
      at(near.x, WORLD.Z - near.z, R.near), at(CX + 0.5, WORLD.Z - 7, R.base),
    ];
  }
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
