// =====================================================================
//  ai.js — компьютерный противник.
//  Простая логика: 1) купить войска, 2) атаковать там, где есть перевес,
//  3) подтянуть тылы к фронту.
// =====================================================================

// Расстояние (в шагах) от каждой своей провинции до ближайшей вражеской
function distanceToFront(side) {
  const dist = {};
  const queue = [];
  for (const id of LAND_IDS) {
    if (G.ctrl[id] !== side) continue;
    if (neighbors(id).some(n => G.ctrl[n] !== side)) { dist[id] = 1; queue.push(id); }
  }
  while (queue.length) {
    const cur = queue.shift();
    for (const n of neighbors(cur)) {
      if (G.ctrl[n] !== side || dist[n] !== undefined) continue;
      dist[n] = dist[cur] + 1;
      queue.push(n);
    }
  }
  return dist;
}

// Сила врага, которая может ударить по провинции
function threatOn(prov, side) {
  let t = 0;
  for (const n of neighbors(prov)) {
    if (G.ctrl[n] === side) continue;
    for (const u of unitsIn(n, G.ctrl[n])) t += UNIT_TYPES[u.type].atk * u.str / 100;
  }
  return t;
}

function defenseIn(prov, side) {
  let d = 0;
  for (const u of unitsIn(prov, side)) d += unitDefense(u);
  return d * TERRAIN[MAP[prov].t].def * DEFENSE_BONUS[side];
}

function runAI(side) {
  aiRecruit(side);
  aiAttack(side);
  aiReposition(side);
}

function aiRecruit(side) {
  const dist = distanceToFront(side);
  const factories = LAND_IDS.filter(id => G.ctrl[id] === side && (MAP[id].ind || 0) > 0);
  if (!factories.length) return;
  // Сначала туда, где угроза больше обороны, иначе — ближе к фронту
  factories.sort((a, b) => {
    const da = (dist[a] || 99), db = (dist[b] || 99);
    return da - db || MAP[b].ind - MAP[a].ind;
  });
  let guard = 0;
  while (guard++ < 20) {
    const roll = Math.random();
    const type = roll < 0.45 ? 'inf' : roll < 0.65 ? 'mech' : roll < 0.82 ? 'art' : 'tank';
    if (G.pp[side] < UNIT_TYPES[type].cost) {
      if (G.pp[side] < UNIT_TYPES.inf.cost) break;
      continue;
    }
    // Выбираем завод: самый угрожаемый из ближних к фронту
    const front = factories.filter(f => (dist[f] || 99) <= 2);
    const pool = front.length ? front : factories;
    pool.sort((a, b) => (threatOn(b, side) - defenseIn(b, side)) - (threatOn(a, side) - defenseIn(a, side)));
    recruit(side, pool[0], type);
  }
}

function aiAttack(side) {
  // Цели: вражеские провинции рядом с нашими, сначала самые ценные
  const targets = LAND_IDS.filter(id => G.ctrl[id] !== side && neighbors(id).some(n => G.ctrl[n] === side));
  targets.sort((a, b) => (MAP[b].vp + MAP[b].ind * 2) - (MAP[a].vp + MAP[a].ind * 2));

  for (const target of targets) {
    if (G.over || G.ctrl[target] === side) continue;
    const sources = neighbors(target).filter(n => G.ctrl[n] === side);

    // Собираем ударную группу со всех соседних провинций
    const group = [];
    for (const s of sources) {
      const ready = unitsIn(s, side).filter(u => !u.moved && u.str > 35);
      ready.sort((a, b) => UNIT_TYPES[b.type].atk - UNIT_TYPES[a.type].atk);
      // одну дивизию оставляем в обороне, если провинции что-то угрожает кроме цели
      const otherThreat = neighbors(s).some(n => n !== target && G.ctrl[n] !== side && unitsIn(n, G.ctrl[n]).length);
      const keep = otherThreat ? 1 : 0;
      const totalHere = unitsIn(s, side).length;
      const canSend = Math.max(0, Math.min(ready.length, totalHere - keep));
      group.push(...ready.slice(0, canSend));
    }
    if (!group.length) continue;
    const est = estimateBattle(group, target);
    if (est.ap >= est.dp * 1.25) orderMove(group, target);
  }
}

function aiReposition(side) {
  const dist = distanceToFront(side);
  const units = G.units.filter(u => u.side === side && !u.moved);
  for (const u of units) {
    const d = dist[u.prov];
    if (d === undefined) continue;
    if (d === 1) {
      // Уже на фронте: если тут перебор, а рядом на фронте дыра — перейти
      const here = defenseIn(u.prov, side) - threatOn(u.prov, side);
      if (here < UNIT_TYPES[u.type].def * 1.5 || unitsIn(u.prov, side).length <= 1) continue;
      const weak = neighbors(u.prov)
        .filter(n => G.ctrl[n] === side && dist[n] === 1)
        .map(n => ({ n, gap: threatOn(n, side) - defenseIn(n, side) }))
        .filter(o => o.gap > 0)
        .sort((a, b) => b.gap - a.gap)[0];
      if (weak) orderMove([u], weak.n);
      continue;
    }
    // Тыл: шаг к фронту
    const options = neighbors(u.prov).filter(n => G.ctrl[n] === side && dist[n] < d);
    if (!options.length) continue;
    options.sort((a, b) => (threatOn(b, side) - defenseIn(b, side)) - (threatOn(a, side) - defenseIn(a, side)));
    orderMove([u], options[0]);
  }
}
