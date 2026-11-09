// =====================================================================
//  game.js — правила игры: состояние, ходы, бои, экономика, победа.
//  Здесь нет ничего про отрисовку — только логика.
// =====================================================================

const MAP = buildMap();
const LAND_IDS = Object.keys(MAP).filter(id => isLand(MAP[id]));

const START_DATE = new Date(2022, 1, 24); // 24 февраля 2022
const MAX_TURNS = 104;                    // 2 года по неделе
const SURRENDER_AT = 0.55;                // при потере 55% победных очков — капитуляция

const TERRAIN = {
  plain:    { name: 'Равнина', def: 1.0,  tankPenalty: 1.0 },
  forest:   { name: 'Лес',     def: 1.25, tankPenalty: 0.7 },
  marsh:    { name: 'Болота',  def: 1.3,  tankPenalty: 0.6 },
  hills:    { name: 'Холмы',   def: 1.2,  tankPenalty: 0.85 },
  urban:    { name: 'Город',   def: 1.4,  tankPenalty: 0.6 },
  mountain: { name: 'Горы',    def: 1.5,  tankPenalty: 0.5 },
};

let G = null; // текущее состояние игры

function enemyOf(side) { return side === 'UA' ? 'RU' : 'UA'; }

function newGame(player) {
  G = {
    version: VERSION,
    player,
    turn: 1,
    ctrl: {},
    units: [],
    nextId: 1,
    pp: { UA: 30, RU: 30 },
    log: [],
    over: null,
  };
  for (const id of LAND_IDS) G.ctrl[id] = MAP[id].side;
  G.startLoss = { UA: lossShare('UA'), RU: lossShare('RU') };
  for (const side of ['UA', 'RU']) {
    for (const [lat, lon, type, count] of START_UNITS[side]) {
      const prov = nearestProvince(MAP, lat, lon, p => p.side === side);
      for (let i = 0; i < count; i++) addUnit(side, type, prov, false);
    }
  }
  log(`Игра началась. Вы играете за: ${SIDES[player].name}.`, 'info');
  return G;
}

function addUnit(side, type, prov, moved) {
  const u = { id: G.nextId++, side, type, prov, str: 100, moved, fought: false, dug: 0 };
  G.units.push(u);
  return u;
}

function log(text, kind) {
  G.log.unshift({ turn: G.turn, text, kind: kind || '' });
  if (G.log.length > 80) G.log.length = 80;
}

// ---------------- Запросы к состоянию ----------------

function unitsIn(prov, side) {
  return G.units.filter(u => u.prov === prov && (!side || u.side === side));
}

function gameDate(turn) {
  const d = new Date(START_DATE);
  d.setDate(d.getDate() + (turn - 1) * 7);
  return d;
}

function formatDate(d) {
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Сезон влияет на атаку: зима и распутица тормозят наступление
function seasonMod(turn) {
  const m = gameDate(turn).getMonth(); // 0 = январь
  if (m === 11 || m === 0 || m === 1) return { k: 0.85, name: 'Зима (атака −15%)' };
  if (m === 2 || m === 3 || m === 9 || m === 10) return { k: 0.9, name: 'Распутица (атака −10%)' };
  return { k: 1.0, name: 'Лето' };
}

function income(side) {
  let pp = BASE_INCOME[side];
  for (const id of LAND_IDS) if (G.ctrl[id] === side) pp += MAP[id].ind || 0;
  return pp;
}

// Сколько своих победных очков сторона потеряла (0..1)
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

// Провинции, куда сторона может пойти из prov
function neighbors(prov) { return MAP[prov].adj; }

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

// Гарнизон/ополчение: даже пустую провинцию надо брать с боем.
// На своей земле он сильнее (особенно в крупных городах).
function garrison(prov) {
  const p = MAP[prov];
  const side = G.ctrl[prov];
  if (p.core !== side) return 1.5;
  return 3 + p.vp * 0.25 + (p.capital === side ? 8 : 0);
}

// Ожидаемые силы (без случайности) — для подсказок игроку и для ИИ
function estimateBattle(attackers, targetProv) {
  const defSide = G.ctrl[targetProv];
  const defenders = unitsIn(targetProv, defSide);
  const season = seasonMod(G.turn).k;
  let ap = 0;
  for (const u of attackers) ap += unitAttack(u, targetProv);
  ap *= season;
  let dp = 0;
  for (const u of defenders) dp += unitDefense(u);
  dp += garrison(targetProv);
  dp *= TERRAIN[MAP[targetProv].t].def * DEFENSE_BONUS[defSide];
  return { ap, dp, defenders };
}

const rnd = (a, b) => a + Math.random() * (b - a);

function battle(attackers, targetProv) {
  const defSide = G.ctrl[targetProv];
  const atkSide = attackers[0].side;
  const est = estimateBattle(attackers, targetProv);
  const ap = est.ap * rnd(0.85, 1.15);
  const dp = est.dp * rnd(0.85, 1.15);
  const defenders = est.defenders;
  const r = ap / (ap + dp); // доля «перевеса» атакующих 0..1

  for (const u of defenders) { u.str -= 32 * r * rnd(0.7, 1.3); u.fought = true; u.dug = 0; }
  for (const u of attackers) { u.str -= 30 * (1 - r) * rnd(0.7, 1.3); u.fought = true; u.moved = true; }

  const deadDef = removeDead(defenders);
  const deadAtk = removeDead(attackers);
  const aliveAtk = attackers.filter(u => u.str > 0);
  const aliveDef = defenders.filter(u => u.str > 0);
  const name = MAP[targetProv].n;

  if (aliveAtk.length && ap > dp) {
    // Победа атакующих: защитники отступают
    let destroyed = 0;
    for (const u of aliveDef) {
      const back = retreatTarget(u);
      if (back) { u.prov = back; u.str -= 10; u.moved = true; }
      else { u.str = 0; destroyed++; }
    }
    removeDead(aliveDef);
    capture(targetProv, atkSide);
    for (const u of aliveAtk) { u.prov = targetProv; u.dug = 0; }
    let msg = `${SIDES[atkSide].name} взяла ${name}.`;
    if (deadDef + destroyed) msg += ` Уничтожено дивизий противника: ${deadDef + destroyed}.`;
    if (destroyed) msg += ' (окружены, отступать некуда)';
    if (deadAtk) msg += ` Свои потери: ${deadAtk} див.`;
    log(msg, atkSide === G.player ? 'good' : 'bad');
    return { win: true };
  }
  let msg = `Атака ${SIDES[atkSide].gen} на ${name} отбита.`;
  if (deadAtk) msg += ` Атакующие потеряли ${deadAtk} див.`;
  if (deadDef) msg += ` Обороняющиеся потеряли ${deadDef} див.`;
  log(msg, atkSide === G.player ? 'bad' : 'good');
  return { win: false };
}

function removeDead(list) {
  let n = 0;
  for (const u of list) if (u.str <= 0) n++;
  if (n) G.units = G.units.filter(u => u.str > 0);
  return n;
}

// Куда отступить: соседняя своя провинция, лучше подальше от фронта
function retreatTarget(u) {
  const options = neighbors(u.prov).filter(p => G.ctrl[p] === u.side);
  if (!options.length) return null;
  options.sort((a, b) => unitsIn(b, u.side).length - unitsIn(a, u.side).length);
  return options[0];
}

function capture(prov, side) {
  G.ctrl[prov] = side;
}

// ---------------- Приказы ----------------

// Можно ли отдать приказ группе дивизий идти в target
function canOrder(units, target) {
  if (!units.length || G.over) return false;
  if (!isLand(MAP[target])) return false;
  return units.every(u => !u.moved && neighbors(u.prov).includes(target));
}

// Приказ: перемещение, захват пустой провинции или атака
function orderMove(units, target) {
  if (!canOrder(units, target)) return null;
  const side = units[0].side;
  if (G.ctrl[target] === side) {
    for (const u of units) { u.prov = target; u.moved = true; u.dug = 0; }
    return { type: 'move' };
  }
  const res = battle(units, target);
  return { type: 'battle', win: res.win };
}

function canRecruit(side, prov, type) {
  return !G.over && G.ctrl[prov] === side && (MAP[prov].ind || 0) > 0
    && G.pp[side] >= UNIT_TYPES[type].cost;
}

function recruit(side, prov, type) {
  if (!canRecruit(side, prov, type)) return null;
  G.pp[side] -= UNIT_TYPES[type].cost;
  return addUnit(side, type, prov, true);
}

// ---------------- Конец хода ----------------

function endTurn() {
  if (G.over) return;
  const ai = enemyOf(G.player);
  runAI(ai);
  if (checkVictory()) return;

  // Восстановление, окопы, доход
  for (const u of G.units) {
    const own = G.ctrl[u.prov] === u.side;
    if (!u.fought && own) u.str = Math.min(100, u.str + (u.moved ? 4 : 10));
    if (!u.moved && !u.fought) u.dug = Math.min(3, u.dug + 1);
    u.moved = false;
    u.fought = false;
  }
  for (const side of ['UA', 'RU']) G.pp[side] += income(side);

  G.turn++;
  if (G.turn > MAX_TURNS) {
    finishByTime();
    return;
  }
  checkVictory();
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
  // Украина побеждает, вернув все свои территории
  if (LAND_IDS.every(id => MAP[id].core !== 'UA' || G.ctrl[id] === 'UA')) {
    G.over = { winner: 'UA', reason: 'Украина вернула контроль над всеми своими территориями.' };
    log(G.over.reason, G.player === 'UA' ? 'good' : 'bad');
    return true;
  }
  if (G.units.filter(u => u.side === 'UA').length === 0 && G.pp.UA < UNIT_TYPES.inf.cost) {
    G.over = { winner: 'RU', reason: 'У Украины не осталось армии.' };
    return true;
  }
  if (G.units.filter(u => u.side === 'RU').length === 0 && G.pp.RU < UNIT_TYPES.inf.cost) {
    G.over = { winner: 'UA', reason: 'У России не осталось армии.' };
    return true;
  }
  return false;
}

function finishByTime() {
  const ua = lossShare('UA'), ru = lossShare('RU');
  // Кто потерял меньше своих земель относительно старта — тот «выиграл по очкам»
  const winner = (ua - G.startLoss.UA) <= (ru - G.startLoss.RU) ? 'UA' : 'RU';
  G.over = {
    winner,
    reason: `Прошло 2 года. Перемирие. Украина потеряла ${Math.round(ua * 100)}% очков, Россия — ${Math.round(ru * 100)}%.`,
  };
  log(G.over.reason, 'info');
}

// ---------------- Сохранение ----------------

const SAVE_KEY = 'frontline_save_v1';

function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(G)); } catch (e) { /* нет доступа — не страшно */ }
}

function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const g = JSON.parse(raw);
    if (!g || !g.ctrl || !g.units) return null;
    // Сохранение со старой карты не подходит
    if (Object.keys(g.ctrl).some(id => !MAP[id])) { clearSave(); return null; }
    G = g;
    return G;
  } catch (e) { return null; }
}

function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ничего */ }
}
