// ============================================================
// config.js — ВСЕ ЧИСЛА И НАСТРОЙКИ ИГРЫ
// Баланс меняем здесь, логику — в других файлах.
// ============================================================

const VERSION = 'v0.16';
const GAME_TITLE = 'Небесные кровати';

// Размер мира в блоках (x — ширина, y — высота, z — длина)
const WORLD = { X: 48, Y: 40, Z: 96 };
const CHUNK = 16;            // мир режется на куски 16×16×16 для быстрой перерисовки
const BUILD_LIMIT = 34;      // выше этой высоты строить нельзя
const VOID_Y = -12;          // упал ниже — умер (на всякий случай: с v0.14 карта сплошная и огорожена, пустоты нет)
const GROUND_DEPTH = 4;      // сколько блоков земли под травой (карта целиком из земли, по краю — стена)

// ---------- Типы блоков ----------
// tiles: [верх, бока, низ] — номера картинок в атласе (textures.js)
// time: сколько секунд ломать рукой/мечом (нет time — нельзя сломать, это только коренная порода); tool — каким инструментом быстрее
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
  [B.STONE]:    { name: 'Скала',         tiles: ['stone', 'stone', 'stone'], time: 5.0, tool: 'pick' },
  [B.WOOL_R]:   { name: 'Шерсть',        tiles: ['wool_r', 'wool_r', 'wool_r'], time: 0.6, tool: 'shears' },
  [B.WOOL_B]:   { name: 'Шерсть',        tiles: ['wool_b', 'wool_b', 'wool_b'], time: 0.6, tool: 'shears' },
  [B.PLANKS]:   { name: 'Доски',         tiles: ['planks', 'planks', 'planks'], time: 2.0, tool: 'axe' },
  [B.HARD]:     { name: 'Крепкий камень',tiles: ['hard', 'hard', 'hard'], time: 5.0, tool: 'pick' },
  [B.BED_R]:      { name: 'Кровать', tiles: ['bed_r_foot', 'bed_r_side', 'planks'], time: 0.8, height: BED_HEIGHT },
  [B.BED_B]:      { name: 'Кровать', tiles: ['bed_b_foot', 'bed_b_side', 'planks'], time: 0.8, height: BED_HEIGHT },
  [B.BED_R_HEAD]: { name: 'Кровать', tiles: ['bed_r_head', 'bed_r_side', 'planks'], time: 0.8, height: BED_HEIGHT },
  [B.BED_B_HEAD]: { name: 'Кровать', tiles: ['bed_b_head', 'bed_b_side', 'planks'], time: 0.8, height: BED_HEIGHT },
  [B.GOLD_PAD]: { name: 'Генератор',     tiles: ['gold_pad', 'stone', 'stone'], time: 5.0, tool: 'pick' },
  [B.CHEST]:    { name: 'Сундук',        tiles: ['chest_top', 'chest_side', 'planks'], height: 0.875, time: 2.5, tool: 'axe' },
  [B.BASE]:     { name: 'Плита базы',    tiles: ['base', 'stone', 'stone'], time: 5.0, tool: 'pick' },
  [B.METAL]:    { name: 'Металл',        tiles: ['metal', 'metal', 'metal'], time: 5.0, tool: 'pick' },
  [B.TRIM_R]:   { name: 'Окантовка',     tiles: ['trim_r', 'trim_r', 'trim_r'], time: 5.0, tool: 'pick' },
  [B.TRIM_B]:   { name: 'Окантовка',     tiles: ['trim_b', 'trim_b', 'trim_b'], time: 5.0, tool: 'pick' },
  [B.LOG]:      { name: 'Бревно',        tiles: ['log_top', 'log_side', 'log_top'], time: 2.5, tool: 'axe' },
  [B.LEAVES]:   { name: 'Листва',        tiles: ['leaves', 'leaves', 'leaves'], time: 0.3, tool: 'shears' },
  [B.CRATE]:    { name: 'Ящик',          tiles: ['crate', 'crate', 'crate'], time: 2.0, tool: 'axe' },
  [B.LAMP]:     { name: 'Лампа',         tiles: ['lamp', 'lamp', 'lamp'], time: 0.5 },
  [B.CONCRETE]:   { name: 'Бетонная панель', tiles: ['concrete', 'concrete', 'concrete'], time: 5.0, tool: 'pick' },
  [B.CONCRETE_D]: { name: 'Обгоревший бетон', tiles: ['concrete_d', 'concrete_d', 'concrete_d'], time: 3.5, tool: 'pick' },
  [B.ASPHALT]:    { name: 'Асфальт',       tiles: ['asphalt', 'asphalt', 'dirt'], time: 3.0, tool: 'pick' },
  [B.SANDBAG]:    { name: 'Мешки с песком', tiles: ['sandbag_top', 'sandbag', 'sandbag_top'], time: 1.0, tool: 'shears' },
  [B.BARREL]:     { name: 'Бочка',         tiles: ['barrel_top', 'barrel', 'barrel_top'], time: 3.0, tool: 'pick' },
  [B.FLOOR]:      { name: 'Перекрытие',    tiles: ['floor', 'concrete', 'concrete_d'], time: 5.0, tool: 'pick' },
  [B.SILL]:       { name: 'Подоконник',    tiles: ['concrete', 'concrete', 'concrete'], height: 0.5, time: 3.0, tool: 'pick' },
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

// ---------- Мечи (урон в половинках сердца) ----------
const SWORDS = [
  { name: 'Деревянный меч', dmg: 4, color: 0x9a6b3a },
  { name: 'Каменный меч',   dmg: 5, color: 0x8a8a8a },
  { name: 'Железный меч',   dmg: 7, color: 0xe8e8e8 },
];

// inv.sword = -1 — меча нет, бьём кулаком (PLAYER.fistDmg)
// Ячейки хотбара (клавиши 1–5)
const HOTBAR = ['sword', 'wool', 'planks', 'hard', 'apple', 'pick', 'axe', 'shears'];

// ---------- Инструменты: ломают «свои» блоки в speed раз быстрее ----------
// Купленный инструмент остаётся навсегда (после смерти не пропадает).
const TOOLS = {
  pick:   { name: 'Кирка',   speed: 4, good: 'камень, бетон и металл' },
  axe:    { name: 'Топор',   speed: 3, good: 'дерево' },
  shears: { name: 'Ножницы', speed: 3, good: 'шерсть, мешки и листву' },
};
const AIR_BREAK_SLOW = 5;  // в прыжке/в воздухе ломаешь в 5 раз медленнее (как в настоящих кубических играх)
const BREAK_DELAY = 0.25;  // пауза после сломанного блока, прежде чем начнёт ломаться следующий

// ---------- Магазин ----------
// Единственная валюта — золотые монетки (coin). Появляешься с пустыми руками — всё покупается.
// Порядок = номер клавиши (1–7) в лавке. icon — какую картинку рисовать, count — цифра на плитке,
// desc — подсказка внизу лавки, когда наводишь мышку.
const APPLE_HEAL = 8;  // сколько здоровья даёт яблоко (в половинках сердца)
const SHOP = [
  { name: 'Шерсть',         icon: 'wool',   count: 16, cost: { coin: 4 },  give: { wool: 16 },  desc: 'Дешёвый блок для мостов. Быстрее всего ломается ножницами.' },
  { name: 'Деревянный меч', icon: 'sword',  tier: 0,   cost: { coin: 6 },  sword: 0, desc: `Урон ${SWORDS[0].dmg / 2} ❤. Куда лучше кулака!` },
  { name: 'Каменный меч',   icon: 'sword',  tier: 1,   cost: { coin: 16 }, sword: 1, desc: `Урон ${SWORDS[1].dmg / 2} ❤.` },
  { name: 'Железный меч',   icon: 'sword',  tier: 2,   cost: { coin: 40 }, sword: 2, desc: `Урон ${SWORDS[2].dmg / 2} ❤. Самый сильный.` },
  { name: 'Яблоко',         icon: 'apple',  cost: { coin: 10 }, give: { apple: 1 }, desc: `+${APPLE_HEAL / 2} ❤ здоровья. Держи ПКМ с яблоком в руке — съешь.` },
  { name: 'Доски',          icon: 'planks', count: 16, cost: { coin: 12 }, give: { planks: 16 }, desc: 'Ломаются дольше шерсти — для укрытий. Быстро ломаются топором.' },
  { name: 'Крепкий камень', icon: 'hard',   count: 12, cost: { coin: 24 }, give: { hard: 12 },   desc: 'Очень прочный — обложи им кровать. Без кирки ломать долго!' },
  { name: 'Кирка',          icon: 'tool',   tool: 'pick',   cost: { coin: 16 }, desc: `Ломает ${TOOLS.pick.good} в ${TOOLS.pick.speed} раза быстрее. Остаётся навсегда.` },
  { name: 'Топор',          icon: 'tool',   tool: 'axe',    cost: { coin: 10 }, desc: `Ломает ${TOOLS.axe.good} в ${TOOLS.axe.speed} раза быстрее. Остаётся навсегда.` },
  { name: 'Ножницы',        icon: 'tool',   tool: 'shears', cost: { coin: 6 },  desc: `Ломают ${TOOLS.shears.good} в ${TOOLS.shears.speed} раза быстрее. Остаются навсегда.` },
];
const PLACE_REPEAT = 0.2;    // зажатая ПКМ ставит блоки раз в столько секунд (как в Майнкрафте — 4 такта)
const EAT_TIME = 1.6;        // сколько секунд держать ПКМ, чтобы съесть яблоко (как в Майнкрафте)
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
  enemy:  ['Чужим не торгую!', 'Иди к своему торговцу!', 'Проходи мимо, чужак!'],
  idle:   ['Слышишь? Опять в центре стреляют…', 'Говорят, в той многоэтажке золото лежит.', 'Яблочко — от всех хворей!',
           'Монетка к монетке…', 'Кровать береги, кровать!', 'Генератор шуршит — богатеем!'],
  bed:    ['Беда! Нашу кровать сломали!'],
};
const SOUND_VOLUME = 0.6;      // громкость звуков (0 — тихо, 1 — громко); M в игре — выключить/включить
const TRADER_TALK_RADIUS = 6;  // ближе — торговец здоровается и болтает

// ---------- Сундук-хранилище на базе ----------
// Что можно положить. Вещи в сундуке не пропадают, когда тебя убивают.
const CHEST_ITEMS = [
  { id: 'coin',   name: 'Монетки' },
  { id: 'wool',   name: 'Шерсть' },
  { id: 'planks', name: 'Доски' },
  { id: 'hard',   name: 'Крепкий камень' },
  { id: 'apple',  name: 'Яблоки' },
];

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
