// =====================================================================
//  game.js — правила игры в РЕАЛЬНОМ ВРЕМЕНИ (с паузой).
//  Время идёт игровыми часами. Каждый игровой час вызывается tickHour():
//  дивизии двигаются, идут бои, капают ПП, обучаются новые войска.
//  Здесь нет ничего про отрисовку — только логика.
// =====================================================================

const MAP = buildMap();
const LAND_IDS = Object.keys(MAP).filter(id => isLand(MAP[id]));

const START_DATE = new Date(2022, 1, 24, 4, 0); // 24 февраля 2022, 04:00
const MAX_HOURS = 2 * 365 * 24;                 // 2 года
const SURRENDER_AT = 0.55;                      // при потере 55% победных очков — капитуляция
const KM_PER_PX = 1.11;                         // 100 px карты = 1° широты ≈ 111 км

// Скорость игры: сколько игровых часов проходит за 1 реальную секунду
const SPEEDS = [0, 1, 3, 6, 12, 24];

const TERRAIN = {
  plain:    { name: 'Равнина', def: 1.0,  tankPenalty: 1.0,  move: 1.0 },
  forest:   { name: 'Лес',     def: 1.25, tankPenalty: 0.7,  move: 0.8 },
  marsh:    { name: 'Болота',  def: 1.3,  tankPenalty: 0.6,  move: 0.6 },
  hills:    { name: 'Холмы',   def: 1.2,  tankPenalty: 0.85, move: 0.85 },
  urban:    { name: 'Город',   def: 1.4,  tankPenalty: 0.6,  move: 0.9 },
  mountain: { name: 'Горы',    def: 1.5,  tankPenalty: 0.5,  move: 0.6 },
};

let G = null; // текущее состояние игры

function enemyOf(side) { return side === 'UA' ? 'RU' : 'UA'; }

function newGame(player) {
  G = {
    version: VERSION,
    player,
    hour: 0,
    ctrl: {},
    units: [],
    queue: [],          // обучение новых дивизий
    nextId: 1,
    pp: { UA: 40, RU: 40 },
    log: [],
    over: null,
  };
  G.gar = {};          // ополчение в провинциях: 0..100
  for (const id of LAND_IDS) { G.ctrl[id] = MAP[id].side; G.gar[id] = 100; }
  G.startLoss = { UA: lossShare('UA'), RU: lossShare('RU') };
  for (const side of ['UA', 'RU']) {
    for (const [lat, lon, type, count] of START_UNITS[side]) {
      const prov = nearestProvince(MAP, lat, lon, p => p.side === side);
      for (let i = 0; i < count; i++) addUnit(side, type, prov);
    }
  }
  log(`Игра началась. Вы играете за: ${SIDES[player].name}. Пробел — пауза.`, 'info');
  return G;
}

function addUnit(side, type, prov) {
  const u = {
    id: G.nextId++, side, type, prov,
    str: 100,          // численность, %
    org: 100,          // организация (боеспособность в бою), %
    path: [],          // маршрут: список провинций
    progress: 0,       // 0..1 — сколько пройдено до path[0]
    battle: null,      // провинция, которую атакует
    retreating: false,
    still: 0,          // сколько часов стоит на месте (для окопов)
    dug: 0,
    groupSpeed: 0,     // если ведём группу — все идут со скоростью самого медленного
  };
  G.units.push(u);
  return u;
}

function log(text, kind) {
  G.log.unshift({ hour: G.hour, text, kind: kind || '' });
  if (G.log.length > 80) G.log.length = 80;
}

// ---------------- Запросы к состоянию ----------------

function unitsIn(prov, side) {
  return G.units.filter(u => u.prov === prov && (!side || u.side === side));
}

// Кто держит оборону в провинции (все, кроме отступающих)
function defendersOf(prov) {
  const side = G.ctrl[prov];
  // атакующие из этой провинции тоже её обороняют (они ещё не ушли)
  return G.units.filter(u => u.prov === prov && u.side === side && !u.retreating);
}

// Ополчение / тероборона: даже пустую провинцию надо брать с боем.
// На своей земле оно сильнее (особенно в крупных городах и столицах).
function garrisonPower(prov) {
  const p = MAP[prov];
  const side = G.ctrl[prov];
  if (p.core !== side) return 1;
  return 3 + p.vp * 0.25 + (p.capital === side ? 8 : 0);
}

function garrisonUp(prov) { return G.gar[prov] > 5; }

function isIdle(u) { return !u.path.length && !u.battle && !u.retreating; }

function gameDate(hour) {
  return new Date(START_DATE.getTime() + hour * 3600 * 1000);
}

function formatDate(d) {
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatDateTime(d) {
  return formatDate(d) + ', ' + String(d.getHours()).padStart(2, '0') + ':00';
}

function seasonMod(hour) {
  const m = gameDate(hour).getMonth();
  if (m === 11 || m === 0 || m === 1) return { k: 0.85, move: 0.8, name: 'Зима', note: 'атака −15%, марш −20%' };
  if (m === 2 || m === 3 || m === 9 || m === 10) return { k: 0.9, move: 0.7, name: 'Распутица', note: 'атака −10%, марш −30%' };
  return { k: 1.0, move: 1.0, name: 'Лето', note: 'без штрафов' };
}

// Доход ПП в неделю
function income(side) {
  let pp = BASE_INCOME[side];
  for (const id of LAND_IDS) if (G.ctrl[id] === side) pp += MAP[id].ind || 0;
  return pp;
}

function lossShare(side) {
  let total = 0, lost = 0;
  for (const id of LAND_IDS) {
    const p = MAP[id];
    if (p.core !== side) continue;
    total += p.vp;
    if (G.ctrl[id] !== side) lost += p.vp;
  }
  return total ? lost / total : 0;
}

function neighbors(prov) { return MAP[prov].adj; }

function distKm(a, b) {
  return Math.hypot(MAP[a].x - MAP[b].x, MAP[a].y - MAP[b].y) * KM_PER_PX;
}

// ---------------- Маршруты ----------------

// Кратчайший путь (по километрам) от from до to. Можно идти и по вражеской
// земле — её захватывают по дороге. Возвращает список провинций без from.
function findPath(from, to, side) {
  if (from === to) return [];
  const dist = { [from]: 0 };
  const prev = {};
  const open = [from];
  const done = new Set();
  while (open.length) {
    open.sort((a, b) => dist[a] - dist[b]);
    const cur = open.shift();
    if (cur === to) break;
    if (done.has(cur)) continue;
    done.add(cur);
    for (const n of neighbors(cur)) {
      const k = G.ctrl[n] === side ? 1 : 2.5; // по чужой земле «дороже»
      const d = dist[cur] + distKm(cur, n) * k;
      if (dist[n] === undefined || d < dist[n]) {
        dist[n] = d;
        prev[n] = cur;
        open.push(n);
      }
    }
  }
  if (dist[to] === undefined) return null;
  const path = [];
  for (let c = to; c !== from; c = prev[c]) path.unshift(c);
  return path;
}

// Приказ группе дивизий идти в провинцию target
function orderMove(units, target) {
  if (!units.length || G.over) return false;
  let ok = false;
  // скорость группы — по самому медленному
  const slowest = Math.min(...units.map(u => UNIT_TYPES[u.type].speed));
  for (const u of units) {
    if (u.retreating) continue;
    // если уже идёт — сначала дойдёт до ближайшей провинции
    const startFrom = u.progress > 0 && u.path.length ? u.path[0] : u.prov;
    const p = findPath(startFrom, target, u.side);
    if (p === null) continue;
    if (u.battle && u.battle !== (p[0] || startFrom)) u.battle = null;
    u.path = (startFrom !== u.prov) ? [startFrom, ...p] : p;
    if (!u.path.length) u.progress = 0;
    u.groupSpeed = units.length > 1 ? slowest : 0;
    ok = true;
  }
  return ok;
}

function stopUnits(units) {
  for (const u of units) {
    if (u.retreating) continue;
    u.battle = null;
    if (u.progress > 0 && u.path.length) {
      // возвращаемся назад, в свою провинцию
      u.path = [];
      u.progress = 0;
    } else {
      u.path = [];
    }
  }
}

// ---------------- Бой ----------------

function unitAttack(u, targetProv) {
  const t = UNIT_TYPES[u.type];
  let a = t.atk * u.str / 100;
  if (u.type === 'tank') a *= TERRAIN[MAP[targetProv].t].tankPenalty;
  if (MAP._isRiver(u.prov, targetProv)) a *= 0.7;
  return a;
}

function unitDefense(u) {
  const t = UNIT_TYPES[u.type];
  return t.def * u.str / 100 * (1 + 0.1 * u.dug);
}

// Силы сторон (без случайности) — для подсказок и ИИ
function estimateBattle(attackers, targetProv) {
  const defSide = G.ctrl[targetProv];
  const defenders = defendersOf(targetProv);
  let ap = 0;
  for (const u of attackers) ap += unitAttack(u, targetProv) * (0.4 + 0.6 * u.org / 100);
  ap *= seasonMod(G.hour).k;
  let dp = 0;
  for (const u of defenders) dp += unitDefense(u) * (0.4 + 0.6 * u.org / 100);
  dp += garrisonPower(targetProv) * G.gar[targetProv] / 100;
  dp *= TERRAIN[MAP[targetProv].t].def * DEFENSE_BONUS[defSide];
  return { ap, dp, defenders };
}

// Все идущие бои: { провинция: [атакующие] }
function activeBattles() {
  const b = {};
  for (const u of G.units) if (u.battle) (b[u.battle] = b[u.battle] || []).push(u);
  return b;
}

// Один час боя за провинцию
function battleHour(prov, attackers) {
  const est = estimateBattle(attackers, prov);
  const defenders = est.defenders;
  if (!defenders.length && !garrisonUp(prov)) {
    // защитников нет — атакующие просто идут дальше
    for (const u of attackers) u.battle = null;
    return;
  }
  const ap = Math.max(est.ap * (0.85 + Math.random() * 0.3), 0.05);
  const dp = Math.max(est.dp * (0.85 + Math.random() * 0.3), 0.05);
  const defLoss = 2.4 * Math.pow(ap / dp, 0.7);
  const atkLoss = 2.4 * Math.pow(dp / ap, 0.7);
  for (const u of defenders) { u.org -= defLoss; u.str -= defLoss * 0.18; u.still = 0; }
  G.gar[prov] = Math.max(0, G.gar[prov] - defLoss * (defenders.length ? 0.6 : 1.3));
  G.garHit = G.garHit || {};
  G.garHit[prov] = G.hour;
  for (const u of attackers) { u.org -= atkLoss; u.str -= atkLoss * 0.18; }

  // Сломавшиеся защитники отступают
  let destroyed = 0, retreated = 0;
  for (const u of defenders) {
    if (u.str <= 0) { destroyed++; continue; }
    if (u.org > 5) continue;
    const back = retreatTarget(u, attackers);
    if (back) {
      u.path = [back]; u.progress = 0; u.retreating = true; u.dug = 0; u.battle = null;
      u.org = Math.max(u.org, 0);
      retreated++;
    } else {
      u.str = 0; destroyed++; // окружены
    }
  }
  // Сломавшиеся атакующие прекращают наступление
  for (const u of attackers) {
    if (u.org <= 5 && u.str > 0) {
      u.battle = null; u.path = []; u.progress = 0;
    }
  }
  const atkSide = attackers[0].side;
  const dead = removeDead();
  if (destroyed) {
    log(`${MAP[prov].n}: уничтожено дивизий ${SIDES[G.ctrl[prov]].gen}: ${destroyed}.`, G.ctrl[prov] === G.player ? 'bad' : 'good');
  }
  if (!defendersOf(prov).length && !garrisonUp(prov)) {
    // Оборона прорвана — атакующие входят в провинцию
    for (const u of attackers) if (u.str > 0 && u.battle === prov) u.battle = null;
    log(`${SIDES[atkSide].name}: оборона в районе «${MAP[prov].n}» прорвана.`, atkSide === G.player ? 'good' : 'bad');
  } else if (!attackers.some(u => u.battle === prov && u.str > 0)) {
    log(`Атака ${SIDES[atkSide].gen} на «${MAP[prov].n}» захлебнулась.`, atkSide === G.player ? 'bad' : 'good');
  }
  return dead;
}

function removeDead() {
  const before = G.units.length;
  G.units = G.units.filter(u => u.str > 0);
  return before - G.units.length;
}

function retreatTarget(u, attackers) {
  const from = new Set(attackers.map(a => a.prov));
  const options = neighbors(u.prov).filter(p => G.ctrl[p] === u.side && !from.has(p));
  if (!options.length) return null;
  options.sort((a, b) => unitsIn(b, u.side).length - unitsIn(a, u.side).length);
  return options[0];
}

function capture(prov, side) {
  if (G.ctrl[prov] === side) return;
  const was = G.ctrl[prov];
  G.ctrl[prov] = side;
  G.gar[prov] = 0;
  // Вражеские части, которые просто стояли/шли через эту провинцию, отходят
  for (const u of G.units) {
    if (u.prov === prov && u.side === was && !u.retreating) {
      const back = neighbors(prov).find(p => G.ctrl[p] === was);
      if (back) { u.path = [back]; u.progress = 0; u.retreating = true; u.battle = null; }
      else u.str = 0;
    }
  }
  removeDead();
  if (MAP[prov].vp >= 6 || MAP[prov].capital) {
    log(`${SIDES[side].name} взяла ${MAP[prov].n}.`, side === G.player ? 'good' : 'bad');
  }
  G.mapDirty = true;
}

// ---------------- Движение ----------------

function moveHour(u) {
  u.dp = 0;
  if (!u.path.length || u.battle) return;
  const next = u.path[0];
  const enemyThere = G.ctrl[next] !== u.side && (defendersOf(next).length > 0 || garrisonUp(next));
  if (enemyThere && !u.retreating) {
    // упёрлись во врага — начинаем бой
    u.battle = next;
    u.progress = Math.min(u.progress, 0.15);
    return;
  }
  let speed = u.groupSpeed || UNIT_TYPES[u.type].speed;            // км/ч
  speed *= TERRAIN[MAP[next].t].move * seasonMod(G.hour).move;
  if (G.ctrl[next] !== u.side) speed *= 0.5;                        // по чужой земле — осторожно
  if (u.retreating) speed *= 1.2;
  u.dp = speed / Math.max(distKm(u.prov, next), 10);
  u.progress += u.dp;
  u.still = 0; u.dug = 0;
  if (u.progress >= 1) {
    u.prov = next;
    u.path.shift();
    u.progress = 0;
    if (G.ctrl[next] !== u.side) capture(next, u.side);
    if (!u.path.length) { u.retreating = false; u.groupSpeed = 0; }
  }
}

// ---------------- Производство ----------------

function canRecruit(side, prov, type) {
  return !G.over && G.ctrl[prov] === side && (MAP[prov].ind || 0) > 0
    && G.pp[side] >= UNIT_TYPES[type].cost;
}

function recruit(side, prov, type) {
  if (!canRecruit(side, prov, type)) return null;
  G.pp[side] -= UNIT_TYPES[type].cost;
  const q = { side, type, prov, left: UNIT_TYPES[type].train * 24, total: UNIT_TYPES[type].train * 24 };
  G.queue.push(q);
  return q;
}

function queueHour() {
  for (const q of G.queue) q.left--;
  const ready = G.queue.filter(q => q.left <= 0);
  G.queue = G.queue.filter(q => q.left > 0);
  for (const q of ready) {
    let prov = q.prov;
    if (G.ctrl[prov] !== q.side) {
      prov = LAND_IDS.find(id => MAP[id].capital === q.side && G.ctrl[id] === q.side)
        || LAND_IDS.find(id => G.ctrl[id] === q.side);
    }
    if (!prov) continue;
    addUnit(q.side, q.type, prov);
    if (q.side === G.player) log(`Дивизия готова: ${UNIT_TYPES[q.type].name} (${MAP[prov].n}).`, 'info');
  }
}

// ---------------- Главный час ----------------

function tickHour() {
  if (G.over) return;
  G.hour++;

  // ИИ думает два раза в сутки
  if (G.hour % 12 === 0) runAI(enemyOf(G.player));

  // Движение
  for (const u of G.units) moveHour(u);

  // Бои
  const battles = activeBattles();
  for (const prov in battles) {
    const atk = battles[prov].filter(u => u.str > 0 && u.battle === prov);
    if (atk.length) battleHour(prov, atk);
  }

  // Восстановление и окопы
  for (const u of G.units) {
    const own = G.ctrl[u.prov] === u.side;
    if (!u.battle && !defendersUnderAttack(u)) {
      u.org = Math.min(100, u.org + (u.path.length ? 0.5 : 2));
      if (own && !u.path.length) u.str = Math.min(100, u.str + 0.08);
    }
    if (isIdle(u)) {
      u.still++;
      u.dug = Math.min(3, Math.floor(u.still / 48));
    }
  }

  // Ополчение восстанавливается, если его не атакуют
  // (пока к провинции идут враги — ополчение не собирается заново)
  const threatened = new Set();
  for (const u of G.units) if (u.path.length && G.ctrl[u.path[0]] !== u.side) threatened.add(u.path[0]);
  for (const id of LAND_IDS) {
    if (G.gar[id] < 100 && !threatened.has(id) && !(G.garHit && G.garHit[id] === G.hour)) G.gar[id] = Math.min(100, G.gar[id] + 0.4);
  }

  // Экономика: доход за неделю делим на часы
  for (const side of ['UA', 'RU']) G.pp[side] += income(side) / 168;
  queueHour();

  if (G.hour % 24 === 0) checkVictory();
  if (G.hour >= MAX_HOURS) finishByTime();
}

const _battleCache = { hour: -1, set: new Set() };
function defendersUnderAttack(u) {
  if (_battleCache.hour !== G.hour) {
    _battleCache.hour = G.hour;
    _battleCache.set = new Set(Object.keys(activeBattles()));
  }
  return _battleCache.set.has(u.prov) && u.side === G.ctrl[u.prov];
}

function checkVictory() {
  if (G.over) return true;
  for (const side of ['UA', 'RU']) {
    if (lossShare(side) >= SURRENDER_AT) {
      const w = enemyOf(side);
      G.over = { winner: w, reason: `${SIDES[side].name} капитулировала: потеряно больше ${Math.round(SURRENDER_AT * 100)}% важных территорий.` };
      log(G.over.reason, w === G.player ? 'good' : 'bad');
      return true;
    }
  }
  if (LAND_IDS.every(id => MAP[id].core !== 'UA' || G.ctrl[id] === 'UA')) {
    G.over = { winner: 'UA', reason: 'Украина вернула контроль над всеми своими территориями.' };
    log(G.over.reason, G.player === 'UA' ? 'good' : 'bad');
    return true;
  }
  for (const side of ['UA', 'RU']) {
    if (!G.units.some(u => u.side === side) && !G.queue.some(q => q.side === side) && G.pp[side] < UNIT_TYPES.inf.cost) {
      G.over = { winner: enemyOf(side), reason: `У стороны «${SIDES[side].name}» не осталось армии.` };
      return true;
    }
  }
  return false;
}

function finishByTime() {
  const ua = lossShare('UA'), ru = lossShare('RU');
  const winner = (ua - G.startLoss.UA) <= (ru - G.startLoss.RU) ? 'UA' : 'RU';
  G.over = {
    winner,
    reason: `Прошло 2 года. Перемирие. Украина потеряла ${Math.round(ua * 100)}% очков, Россия — ${Math.round(ru * 100)}%.`,
  };
  log(G.over.reason, 'info');
}

// ---------------- Сохранение ----------------

const SAVE_KEY = 'frontline_save_rt1';

function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(G)); } catch (e) { /* нет доступа — не страшно */ }
}

function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const g = JSON.parse(raw);
    if (!g || !g.ctrl || !g.units || g.hour === undefined) return null;
    if (Object.keys(g.ctrl).some(id => !MAP[id])) { clearSave(); return null; }
    G = g;
    return G;
  } catch (e) { return null; }
}

function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ничего */ }
}
