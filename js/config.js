// ============================================================
// config.js — ВСЕ ЧИСЛА И НАСТРОЙКИ ИГРЫ
// Баланс меняем здесь, логику — в других файлах.
// ============================================================

const VERSION = 'v0.20.1';
const GAME_TITLE = 'Небесные кровати';

// Размер мира в блоках (x — ширина, y — высота, z — длина)
const WORLD = { X: 48, Y: 40, Z: 96 };
const CHUNK = 16;            // мир режется на куски 16×16×16 для быстрой перерисовки
const BUILD_LIMIT = 34;      // выше этой высоты строить нельзя
const VOID_Y = -12;          // упал ниже — умер (на всякий случай: с v0.14 карта сплошная и огорожена, пустоты нет)
const GROUND_DEPTH = 4;      // сколько блоков земли под травой (карта целиком из земли, по краю — стена)

// ---------- Типы блоков ----------
// tiles: [верх, бока, низ] — номера картинок в атласе (textures.js)
// time: сколько секунд ломать (нет time — нельзя сломать, это только коренная порода)
// С v0.16 ломается всё (решение владельца), кроме коренной породы и своей кровати.
// height: высота блока (1 — полный кубик; кровать — половинка, лавка-сундук чуть ниже)
const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, WOOL_R: 4, WOOL_B: 5,
  PLANKS: 6, HARD: 7, BED_R: 8, BED_B: 9, GOLD_PAD: 11, CHEST: 12, BASE: 13, // 10 — был железный генератор, номер не занимаем
  BED_R_HEAD: 14, BED_B_HEAD: 15, // изголовье кровати (с подушкой); BED_R/BED_B — изножье
  METAL: 16, TRIM_R: 17, TRIM_B: 18, // ангар: рифлёный металл и окантовка цвета команды
  LOG: 19, LEAVES: 20, CRATE: 21, LAMP: 22, // дерево, ящики торговца, лампа под потолком
  // центр — заброшенная многоэтажка:
  CONCRETE: 23, CONCRETE_D: 24, ASPHALT: 25, SANDBAG: 26, BARREL: 27, FLOOR: 28, SILL: 29,
  BEDROCK: 30, // коренная порода: ограда по краю и самый нижний слой — не ломается
};
const BED_HEIGHT = 0.5625;
const BLOCKS = {
  [B.GRASS]:    { name: 'Трава',         tiles: ['grass_top', 'grass_side', 'dirt'], time: 0.9 },
  [B.DIRT]:     { name: 'Земля',         tiles: ['dirt', 'dirt', 'dirt'], time: 0.75 },
  [B.STONE]:    { name: 'Скала',         tiles: ['stone', 'stone', 'stone'], time: 5.0 },
  [B.WOOL_R]:   { name: 'Шерсть',        tiles: ['wool_r', 'wool_r', 'wool_r'], time: 0.6 },
  [B.WOOL_B]:   { name: 'Шерсть',        tiles: ['wool_b', 'wool_b', 'wool_b'], time: 0.6 },
  [B.PLANKS]:   { name: 'Доски',         tiles: ['planks', 'planks', 'planks'], time: 2.0 },
  [B.HARD]:     { name: 'Крепкий камень',tiles: ['hard', 'hard', 'hard'], time: 5.0 },
  [B.BED_R]:      { name: 'Кровать', tiles: ['bed_r_foot', 'bed_r_side', 'planks'], time: 0.8, height: BED_HEIGHT },
  [B.BED_B]:      { name: 'Кровать', tiles: ['bed_b_foot', 'bed_b_side', 'planks'], time: 0.8, height: BED_HEIGHT },
  [B.BED_R_HEAD]: { name: 'Кровать', tiles: ['bed_r_head', 'bed_r_side', 'planks'], time: 0.8, height: BED_HEIGHT },
  [B.BED_B_HEAD]: { name: 'Кровать', tiles: ['bed_b_head', 'bed_b_side', 'planks'], time: 0.8, height: BED_HEIGHT },
  [B.GOLD_PAD]: { name: 'Генератор',     tiles: ['gold_pad', 'stone', 'stone'], time: 5.0 },
  [B.CHEST]:    { name: 'Армейский сундук', tiles: ['chest_top', 'chest_side', 'chest_bottom'], height: 0.875, time: 2.5 },
  [B.BASE]:     { name: 'Плита базы',    tiles: ['base', 'stone', 'stone'], time: 5.0 },
  [B.METAL]:    { name: 'Металл',        tiles: ['metal', 'metal', 'metal'], time: 5.0 },
  [B.TRIM_R]:   { name: 'Окантовка',     tiles: ['trim_r', 'trim_r', 'trim_r'], time: 5.0 },
  [B.TRIM_B]:   { name: 'Окантовка',     tiles: ['trim_b', 'trim_b', 'trim_b'], time: 5.0 },
  [B.LOG]:      { name: 'Бревно',        tiles: ['log_top', 'log_side', 'log_top'], time: 2.5 },
  [B.LEAVES]:   { name: 'Листва',        tiles: ['leaves', 'leaves', 'leaves'], time: 0.3 },
  [B.CRATE]:    { name: 'Ящик',          tiles: ['crate', 'crate', 'crate'], time: 2.0 },
  [B.LAMP]:     { name: 'Лампа',         tiles: ['lamp', 'lamp', 'lamp'], time: 0.5 },
  [B.CONCRETE]:   { name: 'Бетонная панель', tiles: ['concrete', 'concrete', 'concrete'], time: 5.0 },
  [B.CONCRETE_D]: { name: 'Обгоревший бетон', tiles: ['concrete_d', 'concrete_d', 'concrete_d'], time: 3.5 },
  [B.ASPHALT]:    { name: 'Асфальт',       tiles: ['asphalt', 'asphalt', 'dirt'], time: 3.0 },
  [B.SANDBAG]:    { name: 'Мешки с песком', tiles: ['sandbag_top', 'sandbag', 'sandbag_top'], time: 1.0 },
  [B.BARREL]:     { name: 'Бочка',         tiles: ['barrel_top', 'barrel', 'barrel_top'], time: 3.0 },
  [B.FLOOR]:      { name: 'Перекрытие',    tiles: ['floor', 'concrete', 'concrete_d'], time: 5.0 },
  [B.SILL]:       { name: 'Подоконник',    tiles: ['concrete', 'concrete', 'concrete'], height: 0.5, time: 3.0 },
  [B.BEDROCK]:    { name: 'Коренная порода', tiles: ['bedrock', 'bedrock', 'bedrock'] },
};

// ---------- Команды ----------
const TEAMS = [
  { name: 'Красные', css: '#ff5a5a', color: 0xd83a3a, wool: B.WOOL_R, bed: B.BED_R },
  { name: 'Синие',   css: '#5a8cff', color: 0x3a62d8, wool: B.WOOL_B, bed: B.BED_B },
];
// Чья это кровать? 0 / 1, или -1 если блок не кровать
function bedTeam(t) {
  return t === B.BED_R || t === B.BED_R_HEAD ? 0 : t === B.BED_B || t === B.BED_B_HEAD ? 1 : -1;
}

// ---------- Игрок ----------
const PLAYER = {
  width: 0.6, height: 1.8, eye: 1.62, eyeSneak: 1.45,
  walk: 4.6,          // блоков в секунду
  sprint: 6.3,        // бег (Shift)
  sneak: 1.6,         // присед (C) — медленно, но с края не упадёшь
  fov: 75, fovSprint: 84, // угол обзора; при беге чуть шире — ощущение скорости
  jump: 8.4,          // начальная скорость прыжка
  gravity: 28,
  reach: 4.5,         // как далеко ставим/ломаем блоки
  // (PLACE_REPEAT ниже — как часто ставятся блоки, если держать кнопку)
  hitReach: 3.4,      // как далеко бьём
  hitCooldown: 0.45,  // секунд между ударами
  fistDmg: 1,         // удар пустой рукой (половинка сердца)
  knockback: 7,
  maxHp: 20,
  regenEvery: 2.5,    // +1 здоровья каждые N секунд, если тебя не били 5 секунд
  respawnTime: 4,
};

// ---------- Меч (урон в половинках сердца) ----------
// Меч один — железный. Нет меча в руке — бьём кулаком (PLAYER.fistDmg)
const SWORDS = [
  { name: 'Железный меч', dmg: 7, color: 0xe8e8e8 },
];

// ---------- Пистолет ----------
// ЛКМ — выстрел (один клик — одна пуля), ПКМ — прицелиться, R — перезарядка. Запас патронов бесконечный.
// Углы разброса и отдачи — в радианах (0.01 ≈ полградуса).
const GUN = {
  name: 'Пистолет',
  dmg: 4,             // 2 сердца за попадание в тело…
  headMul: 2,         // …в голову — вдвое больше
  falloffFrom: 20,    // дальше 20 блоков урон слабеет…
  falloffMin: 0.5,    // …до половины на предельной дальности
  range: 60,
  fireDelay: 0.22,    // секунд между выстрелами
  mag: 12,            // патронов в магазине
  reload: 1.4,        // секунд на перезарядку
  spreadHip: 0.018,   // разброс с бедра
  spreadAim: 0.003,   // разброс в прицеле (ПКМ)
  spreadMove: 0.004,  // + за каждый блок/с скорости
  spreadAir: 0.05,    // + в прыжке
  bloom: 0.012,       // + за каждый выстрел подряд (потом спадает)
  bloomDecay: 0.08,   // насколько спадает за секунду
  recoil: 0.035,      // на сколько подкидывает прицел
  recoilBack: 7,      // как быстро прицел возвращается
  aimFov: 52,         // угол обзора в прицеле (меньше — сильнее приближение)
  knockback: 1.6,     // толчок от попадания
};

// Ячейки хотбара (клавиши 1–4)
// ---------- Инвентарь из ячеек (как в Майнкрафте, v0.19) ----------
// У игрока всего INV_SIZE свободных ячеек — это и есть хотбар внизу экрана (клавиши 1–4), рюкзака нет.
// В ячейку можно положить что угодно (монетки тоже занимают ячейку), стопка — не больше stack штук.
// Сундук на базе — CHEST_SIZE ячеек.
const INV_SIZE = 4;
const INV_HOTBAR = INV_SIZE; // весь инвентарь — хотбар
const CHEST_SIZE = 18;       // сундук 2 × 9

const AIR_BREAK_SLOW = 5;  // в прыжке/в воздухе ломаешь в 5 раз медленнее (как в настоящих кубических играх)
const BREAK_DELAY = 0.25;  // пауза после сломанного блока, прежде чем начнёт ломаться следующий

// ---------- Магазин ----------
// Единственная валюта — золотые монетки (coin). Появляешься с пустыми руками — всё покупается.
// Порядок = номер клавиши в лавке. icon — какую картинку рисовать, count — цифра на плитке,
// desc — всплывашка, если задержать мышку на товаре.
// Все предметы. block — ставится как блок, sword — номер меча в SWORDS, gun — пистолет.
const ITEMS = {
  coin:   { name: 'Монетки',        stack: 64 },
  wool:   { name: 'Шерсть',         stack: 64, block: true },
  hard:   { name: 'Крепкий камень', stack: 64, block: true },
  gun:    { name: GUN.name,         stack: 1, gun: true },
};
SWORDS.forEach((s, i) => (ITEMS['sword' + i] = { name: s.name, stack: 1, sword: i }));

const SHOP = [
  { name: 'Шерсть',         icon: 'wool',  count: 16, cost: { coin: 4 },  give: { wool: 16 }, desc: 'Дешёвый блок для мостов и укрытий.' },
  { name: 'Крепкий камень', icon: 'hard',  count: 12, cost: { coin: 24 }, give: { hard: 12 }, desc: 'Очень прочный — обложи им кровать.' },
  { name: 'Железный меч',   icon: 'sword', tier: 0,   cost: { coin: 20 }, sword: 0, desc: `Урон ${SWORDS[0].dmg / 2} ❤.` },
  { name: 'Пистолет',       icon: 'gun',   cost: { coin: 30 }, gun: true,
    desc: `${GUN.dmg / 2} ❤ за попадание, в голову ×${GUN.headMul}. ${GUN.mag} патронов, R — перезарядка, ПКМ — прицел.` },
];
const PLACE_REPEAT = 0.2;    // зажатая ПКМ ставит блоки раз в столько секунд (как в Майнкрафте — 4 такта)
const SHOP_RADIUS = 4;  // как близко подойти к торговцу (для клавиши B)

// ---------- Торговцы: внешность и реплики ----------
// У каждой команды свой торговец со своим характером. Реплики можно смело менять.
const TRADERS = [
  { name: 'Савва', coat: 0x2f5d3a, trousers: 0x4a4038, hair: 0x9a4a22, beard: 0xb5652e, hat: 0x6b4423, feather: 0xf2ead0 },
  { name: 'Фома',  coat: 0x6a4a2e, trousers: 0x3b3b4a, hair: 0x8e8e88, beard: 0xc4c4bc, hat: 0x2e2e38, feather: 0x8fc8ff },
];
const TRADER_LINES = {
  hello:  ['Здорово, путник!', 'О, покупатель пришёл!', 'Заходи, не стесняйся!', 'Монетки есть? Заходи!'],
  open:   ['Чего желаешь?', 'Выбирай, всё свежее!', 'Для тебя — лучшая цена!'],
  buy:    ['Хороший выбор!', 'Носи на здоровье!', 'С тобой приятно иметь дело!', 'Удачи в бою!'],
  poor:   ['Монеток маловато…', 'В долг не даю!', 'Сначала собери монетки.'],
  sword:  ['У тебя меч и так что надо!'],
  have:   ['Это у тебя уже есть!', 'Второй такой не нужен.'],
  full:   ['Куда тебе ещё? Карманы полны!', 'Сначала разгрузись — места нет.'],
  enemy:  ['Чужим не торгую!', 'Иди к своему торговцу!', 'Проходи мимо, чужак!'],
  idle:   ['Слышишь? Опять в центре стреляют…', 'Говорят, в той многоэтажке золото лежит.', 'Без ствола на центр не суйся.',
           'Монетка к монетке…', 'Кровать береги, кровать!', 'Генератор шуршит — богатеем!'],
  bed:    ['Беда! Нашу кровать сломали!'],
};
const SOUND_VOLUME = 0.6;      // громкость звуков (0 — тихо, 1 — громко); M в игре — выключить/включить
const TRADER_TALK_RADIUS = 6;  // ближе — торговец здоровается и болтает

// ---------- Генераторы ресурсов ----------
// every — раз в сколько секунд появляется 1 штука, max — сколько может лежать
const GEN_TYPES = {
  base_coin:   { res: 'coin', every: 4, max: 16 },  // на своей базе: 15 монеток в минуту
  center_coin: { res: 'coin', every: 2, max: 10 },  // в центре: 30 в минуту, но там опасно
};
const PICKUP_RADIUS = 1.6;

// ---------- Боевики в заброшенной многоэтажке (центр) ----------
// Ими управляет хост: он решает, кто куда смотрит и в кого стреляет. Урон — в половинках сердца.
const MOB = {
  hp: 10,            // 5 сердец: деревянным мечом — 3 удара, кулаком — 10
  dmg: 2,            // одно попадание — 1 сердце
  range: 16,         // дальше этого не стреляют
  reaction: 1.0,     // секунд от «заметил» до первого выстрела
  fireEvery: 1.6,    // секунд между выстрелами (±20%)
  accNear: 0.65,     // шанс попасть вплотную…
  accPerBlock: 0.03, // …и минус столько за каждый блок расстояния
  accMin: 0.15,
  walk: 1.3,         // скорость, когда ходит туда-сюда на посту
  respawn: 45,       // через сколько секунд на пост приходит новый
  reward: 3,         // монеток за убитого боевика
  knockback: 2,      // толчок от попадания пули
};
const MOB_SEND_RATE = 10; // раз в секунду хост рассылает, где боевики

// ---------- Сеть ----------
const NET_PREFIX = 'nebkrov-v1-';   // приставка к коду комнаты на сервере PeerJS
const NET_SEND_RATE = 15;           // сколько раз в секунду отправляем свою позицию
const NET_TIMEOUT = 8;              // секунд тишины = игрок отключился
const COUNTDOWN = 5;                // отсчёт перед началом матча
