// =====================================================================
//  data.js — карта и стартовые данные.
//  Каждая провинция — точка (город) с координатами. Границы провинций
//  программа строит сама (диаграмма Вороного) в map.js.
//
//  Поля:
//    n    — название
//    lat  — широта, lon — долгота
//    side — кто контролирует на старте: 'UA', 'RU', 'N' (нейтрал), 'W' (вода)
//    core — чья это «родная» земля (для подсчёта победных очков)
//    vp   — победные очки (важность провинции)
//    ind  — заводы (дают ПП — производственные очки — каждый ход)
//    t    — местность: plain, forest, marsh, urban, hills, mountain
// =====================================================================

const VERSION = 'v0.1 (2026-11-09)';

const PROVINCES = {
  // ---------------- Украина ----------------
  kyiv:   { n: 'Киев',            lat: 50.45, lon: 30.52, side: 'UA', core: 'UA', vp: 30, ind: 4, t: 'urban', capital: 'UA' },
  zhyt:   { n: 'Житомир',         lat: 50.25, lon: 28.66, side: 'UA', core: 'UA', vp: 3,  ind: 1, t: 'forest' },
  cher:   { n: 'Чернигов',        lat: 51.50, lon: 31.30, side: 'UA', core: 'UA', vp: 4,  ind: 1, t: 'forest' },
  sumy:   { n: 'Сумы',            lat: 50.91, lon: 34.80, side: 'UA', core: 'UA', vp: 4,  ind: 1, t: 'plain' },
  khar:   { n: 'Харьков',         lat: 49.99, lon: 36.23, side: 'UA', core: 'UA', vp: 12, ind: 3, t: 'urban' },
  polt:   { n: 'Полтава',         lat: 49.59, lon: 34.55, side: 'UA', core: 'UA', vp: 4,  ind: 1, t: 'plain' },
  cherk:  { n: 'Черкассы',        lat: 49.44, lon: 32.06, side: 'UA', core: 'UA', vp: 3,  ind: 1, t: 'plain' },
  vinn:   { n: 'Винница',         lat: 49.23, lon: 28.47, side: 'UA', core: 'UA', vp: 3,  ind: 1, t: 'plain' },
  khm:    { n: 'Хмельницкий',     lat: 49.42, lon: 26.98, side: 'UA', core: 'UA', vp: 2,  ind: 1, t: 'plain' },
  rivne:  { n: 'Ровно',           lat: 50.62, lon: 26.25, side: 'UA', core: 'UA', vp: 2,  ind: 0, t: 'marsh' },
  lutsk:  { n: 'Луцк',            lat: 50.75, lon: 25.34, side: 'UA', core: 'UA', vp: 2,  ind: 0, t: 'marsh' },
  lviv:   { n: 'Львов',           lat: 49.84, lon: 24.03, side: 'UA', core: 'UA', vp: 8,  ind: 2, t: 'urban' },
  tern:   { n: 'Тернополь',       lat: 49.55, lon: 25.59, side: 'UA', core: 'UA', vp: 2,  ind: 0, t: 'plain' },
  ifr:    { n: 'Ивано-Франковск', lat: 48.92, lon: 24.71, side: 'UA', core: 'UA', vp: 2,  ind: 0, t: 'mountain' },
  uzh:    { n: 'Ужгород',         lat: 48.62, lon: 22.29, side: 'UA', core: 'UA', vp: 2,  ind: 0, t: 'mountain' },
  chern:  { n: 'Черновцы',        lat: 48.29, lon: 25.94, side: 'UA', core: 'UA', vp: 2,  ind: 0, t: 'hills' },
  odesa:  { n: 'Одесса',          lat: 46.48, lon: 30.72, side: 'UA', core: 'UA', vp: 10, ind: 2, t: 'urban' },
  mykol:  { n: 'Николаев',        lat: 46.97, lon: 31.99, side: 'UA', core: 'UA', vp: 5,  ind: 1, t: 'plain' },
  kher:   { n: 'Херсон',          lat: 46.64, lon: 32.62, side: 'UA', core: 'UA', vp: 5,  ind: 1, t: 'plain' },
  kropy:  { n: 'Кропивницкий',    lat: 48.51, lon: 32.26, side: 'UA', core: 'UA', vp: 3,  ind: 1, t: 'plain' },
  dnipro: { n: 'Днепр',           lat: 48.46, lon: 35.05, side: 'UA', core: 'UA', vp: 10, ind: 3, t: 'urban' },
  zapo:   { n: 'Запорожье',       lat: 47.84, lon: 35.14, side: 'UA', core: 'UA', vp: 6,  ind: 2, t: 'plain' },
  melit:  { n: 'Мелитополь',      lat: 46.85, lon: 35.37, side: 'UA', core: 'UA', vp: 3,  ind: 0, t: 'plain' },
  krama:  { n: 'Краматорск',      lat: 48.74, lon: 37.58, side: 'UA', core: 'UA', vp: 5,  ind: 1, t: 'hills' },
  sever:  { n: 'Северодонецк',    lat: 48.95, lon: 38.49, side: 'UA', core: 'UA', vp: 3,  ind: 1, t: 'plain' },
  mariu:  { n: 'Мариуполь',       lat: 47.10, lon: 37.55, side: 'UA', core: 'UA', vp: 6,  ind: 2, t: 'urban' },
  // Подконтрольны РФ на старте сценария (фев. 2022), «родные» — UA
  donet:  { n: 'Донецк',          lat: 48.00, lon: 37.80, side: 'RU', core: 'UA', vp: 6,  ind: 2, t: 'urban' },
  luhan:  { n: 'Луганск',         lat: 48.57, lon: 39.31, side: 'RU', core: 'UA', vp: 4,  ind: 1, t: 'hills' },
  simf:   { n: 'Симферополь',     lat: 44.95, lon: 34.10, side: 'RU', core: 'UA', vp: 6,  ind: 1, t: 'hills' },
  sevas:  { n: 'Севастополь',     lat: 44.62, lon: 33.52, side: 'RU', core: 'UA', vp: 6,  ind: 1, t: 'urban' },
  dzhan:  { n: 'Джанкой',         lat: 45.71, lon: 34.39, side: 'RU', core: 'UA', vp: 2,  ind: 0, t: 'plain' },
  kerch:  { n: 'Керчь',           lat: 45.36, lon: 36.47, side: 'RU', core: 'UA', vp: 2,  ind: 0, t: 'plain' },

  // ---------------- Россия ----------------
  moscow: { n: 'Москва',          lat: 55.75, lon: 37.62, side: 'RU', core: 'RU', vp: 40, ind: 6, t: 'urban', capital: 'RU' },
  bryan:  { n: 'Брянск',          lat: 53.24, lon: 34.37, side: 'RU', core: 'RU', vp: 3,  ind: 1, t: 'forest' },
  kursk:  { n: 'Курск',           lat: 51.73, lon: 36.19, side: 'RU', core: 'RU', vp: 4,  ind: 1, t: 'plain' },
  belg:   { n: 'Белгород',        lat: 50.60, lon: 36.59, side: 'RU', core: 'RU', vp: 4,  ind: 1, t: 'plain' },
  voron:  { n: 'Воронеж',         lat: 51.67, lon: 39.18, side: 'RU', core: 'RU', vp: 6,  ind: 2, t: 'plain' },
  rostov: { n: 'Ростов-на-Дону',  lat: 47.22, lon: 39.72, side: 'RU', core: 'RU', vp: 8,  ind: 3, t: 'urban' },
  krasn:  { n: 'Краснодар',       lat: 45.04, lon: 38.98, side: 'RU', core: 'RU', vp: 6,  ind: 2, t: 'plain' },
  novor:  { n: 'Новороссийск',    lat: 44.72, lon: 37.77, side: 'RU', core: 'RU', vp: 3,  ind: 1, t: 'hills' },
  orel:   { n: 'Орёл',            lat: 52.97, lon: 36.07, side: 'RU', core: 'RU', vp: 3,  ind: 1, t: 'plain' },
  tula:   { n: 'Тула',            lat: 54.19, lon: 37.62, side: 'RU', core: 'RU', vp: 4,  ind: 2, t: 'plain' },
  kaluga: { n: 'Калуга',          lat: 54.51, lon: 36.26, side: 'RU', core: 'RU', vp: 3,  ind: 1, t: 'forest' },
  smol:   { n: 'Смоленск',        lat: 54.78, lon: 32.05, side: 'RU', core: 'RU', vp: 3,  ind: 1, t: 'forest' },
  lipet:  { n: 'Липецк',          lat: 52.61, lon: 39.59, side: 'RU', core: 'RU', vp: 3,  ind: 2, t: 'plain' },
  tamb:   { n: 'Тамбов',          lat: 52.72, lon: 41.45, side: 'RU', core: 'RU', vp: 2,  ind: 1, t: 'plain' },
  ryaz:   { n: 'Рязань',          lat: 54.63, lon: 39.74, side: 'RU', core: 'RU', vp: 3,  ind: 1, t: 'forest' },
  saratov:{ n: 'Саратов',         lat: 51.53, lon: 46.00, side: 'RU', core: 'RU', vp: 4,  ind: 2, t: 'plain' },
  mill:   { n: 'Миллерово',       lat: 48.92, lon: 40.40, side: 'RU', core: 'RU', vp: 1,  ind: 0, t: 'plain' },
  volgo:  { n: 'Волгоград',       lat: 48.71, lon: 44.51, side: 'RU', core: 'RU', vp: 6,  ind: 3, t: 'urban' },
  elista: { n: 'Элиста',          lat: 46.31, lon: 44.26, side: 'RU', core: 'RU', vp: 1,  ind: 0, t: 'plain' },
  stavr:  { n: 'Ставрополь',      lat: 45.04, lon: 41.97, side: 'RU', core: 'RU', vp: 3,  ind: 1, t: 'hills' },
  salsk:  { n: 'Сальск',          lat: 46.47, lon: 41.54, side: 'RU', core: 'RU', vp: 1,  ind: 0, t: 'plain' },
  vyaz:   { n: 'Вязьма',          lat: 55.21, lon: 34.30, side: 'RU', core: 'RU', vp: 1,  ind: 0, t: 'forest' },

  // ---------------- Нейтральные страны (проход запрещён) ----------------
  minsk:  { n: 'Беларусь',  lat: 53.90, lon: 27.56, side: 'N' },
  gomel:  { n: 'Беларусь',  lat: 52.43, lon: 30.98, side: 'N' },
  brest:  { n: 'Беларусь',  lat: 52.10, lon: 23.69, side: 'N' },
  mogil:  { n: 'Беларусь',  lat: 53.90, lon: 30.33, side: 'N' },
  vitebsk:{ n: 'Беларусь',  lat: 55.19, lon: 29.20, side: 'N' },
  pinsk:  { n: 'Беларусь',  lat: 52.11, lon: 26.10, side: 'N' },
  vilnius:{ n: 'Литва',     lat: 54.69, lon: 25.28, side: 'N' },
  bialy:  { n: 'Польша',    lat: 53.13, lon: 23.16, side: 'N' },
  lublin: { n: 'Польша',    lat: 51.25, lon: 22.57, side: 'N' },
  rzesz:  { n: 'Польша',    lat: 50.04, lon: 22.00, side: 'N' },
  kosice: { n: 'Словакия',  lat: 48.90, lon: 21.40, side: 'N' },
  debr:   { n: 'Венгрия',   lat: 47.53, lon: 21.63, side: 'N' },
  cluj:   { n: 'Румыния',   lat: 46.77, lon: 23.60, side: 'N' },
  suceava:{ n: 'Румыния',   lat: 47.65, lon: 26.25, side: 'N' },
  iasi:   { n: 'Румыния',   lat: 47.16, lon: 27.59, side: 'N' },
  bacau:  { n: 'Румыния',   lat: 46.10, lon: 26.40, side: 'N' },
  galati: { n: 'Румыния',   lat: 45.44, lon: 28.05, side: 'N' },
  bucur:  { n: 'Румыния',   lat: 44.43, lon: 26.10, side: 'N' },
  const_: { n: 'Румыния',   lat: 44.17, lon: 28.63, side: 'N' },
  chisi:  { n: 'Молдова',   lat: 47.01, lon: 28.86, side: 'N' },
  balti:  { n: 'Молдова',   lat: 47.76, lon: 27.93, side: 'N' },

  // ---------------- Вода ----------------
  bs1: { n: 'Чёрное море', lat: 43.80, lon: 29.90, side: 'W' },
  bs2: { n: 'Чёрное море', lat: 43.80, lon: 32.00, side: 'W' },
  bs3: { n: 'Чёрное море', lat: 43.80, lon: 34.30, side: 'W' },
  bs4: { n: 'Чёрное море', lat: 43.80, lon: 36.60, side: 'W' },
  bs5: { n: 'Чёрное море', lat: 43.90, lon: 38.70, side: 'W' },
  bs6: { n: 'Чёрное море', lat: 45.10, lon: 30.30, side: 'W' },
  bs7: { n: 'Чёрное море', lat: 45.75, lon: 31.40, side: 'W' },
  bs8: { n: 'Чёрное море', lat: 45.30, lon: 32.70, side: 'W' },
  bs9: { n: 'Чёрное море', lat: 44.60, lon: 31.50, side: 'W' },
  bs10:{ n: 'Чёрное море', lat: 44.00, lon: 39.90, side: 'W' },
  bs11:{ n: 'Чёрное море', lat: 44.40, lon: 35.40, side: 'W' },
  bs12:{ n: 'Чёрное море', lat: 44.40, lon: 36.80, side: 'W' },
  az1: { n: 'Азовское море', lat: 46.15, lon: 35.90, side: 'W' },
  az2: { n: 'Азовское море', lat: 46.40, lon: 37.30, side: 'W' },
  az3: { n: 'Азовское море', lat: 45.70, lon: 37.20, side: 'W' },
};

// Связи, которые добавляем вручную (мосты, перешейки)
const EXTRA_LINKS = [
  ['kerch', 'krasn'],   // Крымский мост
  ['dzhan', 'kher'],    // Перекоп / Чонгар
  ['dzhan', 'melit'],
  ['kerch', 'simf'],    // Керченский полуостров
  ['kerch', 'dzhan'],
  ['odesa', 'vinn'],    // Одесская обл. граничит с Винницкой
  ['odesa', 'kropy'],
];

// Связи, которые убираем (если диаграмма соединила лишнее через воду)
const FORBIDDEN_LINKS = [['kerch', 'novor']];

// Переправы через Днепр: атака через реку слабее
const RIVER_LINKS = [
  ['kyiv', 'cher'], ['kyiv', 'polt'], ['cherk', 'polt'],
  ['kropy', 'dnipro'], ['kropy', 'polt'], ['kher', 'melit'], ['kher', 'zapo'],
  ['kropy', 'zapo'], ['mykol', 'melit'], ['dnipro', 'cherk'], ['kher', 'dzhan'],
];

// Стороны конфликта
const SIDES = {
  UA: { name: 'Украина', gen: 'Украины', color: '#2f6fd6', light: '#7fa8ea', accent: '#f4c430' },
  RU: { name: 'Россия', gen: 'России', color: '#c0392b', light: '#e08a80', accent: '#ffffff' },
};

// Типы дивизий
const UNIT_TYPES = {
  inf:  { name: 'Пехота',      short: 'П', atk: 4, def: 6, cost: 20 },
  mech: { name: 'Мотострелки', short: 'М', atk: 6, def: 6, cost: 32 },
  tank: { name: 'Танки',       short: 'Т', atk: 9, def: 4, cost: 44 },
  art:  { name: 'Артиллерия',  short: 'А', atk: 7, def: 3, cost: 28 },
};

// Стартовые войска: [провинция, тип, сколько]
const START_UNITS = {
  RU: [
    ['belg', 'tank', 2], ['belg', 'mech', 2], ['belg', 'art', 1],
    ['kursk', 'mech', 2], ['kursk', 'inf', 1],
    ['bryan', 'mech', 1], ['bryan', 'inf', 1],
    ['donet', 'inf', 2], ['donet', 'art', 1],
    ['luhan', 'inf', 2], ['luhan', 'mech', 1],
    ['dzhan', 'tank', 1], ['dzhan', 'mech', 2], ['dzhan', 'art', 1],
    ['simf', 'inf', 1], ['sevas', 'inf', 1],
    ['rostov', 'mech', 1], ['rostov', 'inf', 1],
    ['voron', 'inf', 1], ['moscow', 'inf', 1],
  ],
  UA: [
    ['kyiv', 'inf', 2], ['kyiv', 'mech', 1],
    ['cher', 'inf', 1], ['sumy', 'inf', 1],
    ['khar', 'inf', 2], ['khar', 'mech', 1], ['khar', 'art', 1],
    ['krama', 'inf', 2], ['krama', 'art', 1],
    ['sever', 'inf', 1], ['mariu', 'inf', 1],
    ['kher', 'inf', 1], ['melit', 'inf', 1], ['zapo', 'mech', 1],
    ['odesa', 'inf', 1], ['dnipro', 'tank', 1], ['lviv', 'inf', 1],
  ],
};

// Доход: базовые ПП в ход (кроме заводов) — внешняя помощь, мобилизация и т.п.
const BASE_INCOME = { UA: 10, RU: 4 };

// Бонус обороны стороны (подготовленные позиции)
const DEFENSE_BONUS = { UA: 1.25, RU: 1.0 };
