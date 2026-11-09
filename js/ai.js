// =====================================================================
//  ai.js — компьютерный противник для режима реального времени.
//  Думает 2 раза в игровые сутки: 1) заказать войска, 2) атаковать там,
//  где есть перевес, 3) подтянуть свободные дивизии к фронту.
// =====================================================================

// Во сколько раз ИИ должен быть сильнее, чтобы атаковать (больше — ИИ осторожнее)
const AI_ATTACK_RATIO = 1.35;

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
    for (const u of G.units) if (u.prov === n && u.side !== side) t += UNIT_TYPES[u.type].atk * u.str / 100;
  }
  return t;
}

// Оборона с учётом тех, кто уже идёт сюда
function defenseIn(prov, side) {
  let d = 0;
  for (const u of G.units) {
    if (u.side !== side) continue;
    const dest = u.path.length ? u.path[u.path.length - 1] : u.prov;
    if (dest === prov && !u.battle) d += unitDefense(u);
  }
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
  let guard = 0;
  while (guard++ < 10) {
    const roll = Math.random();
    const type = roll < 0.45 ? 'inf' : roll < 0.65 ? 'mech' : roll < 0.82 ? 'art' : 'tank';
    if (G.pp[side] < UNIT_TYPES[type].cost) {
      if (G.pp[side] < UNIT_TYPES.inf.cost) break;
      continue;
    }
    const front = factories.filter(f => (dist[f] || 99) <= 3);
    const pool = front.length ? front : factories;
    pool.sort((a, b) => (threatOn(b, side) - defenseIn(b, side)) - (threatOn(a, side) - defenseIn(a, side)));
    recruit(side, pool[0], type);
  }
}

function aiAttack(side) {
  const battles = activeBattles();
  const targets = LAND_IDS.filter(id => G.ctrl[id] !== side && neighbors(id).some(n => G.ctrl[n] === side));
  targets.sort((a, b) => (MAP[b].vp + MAP[b].ind * 2) - (MAP[a].vp + MAP[a].ind * 2));

  for (const target of targets) {
    const sources = neighbors(target).filter(n => G.ctrl[n] === side);
    // кто уже атакует эту цель
    const already = (battles[target] || []).filter(u => u.side === side);
    const group = [];
    for (const s of sources) {
      const here = G.units.filter(u => u.prov === s && u.side === side);
      const ready = here.filter(u => isIdle(u) && u.org > 60 && u.str > 40);
      ready.sort((a, b) => UNIT_TYPES[b.type].atk - UNIT_TYPES[a.type].atk);
      const otherThreat = neighbors(s).some(n => n !== target && G.ctrl[n] !== side
        && G.units.some(u => u.prov === n && u.side !== side));
      const keep = otherThreat ? 1 : 0;
      const canSend = Math.max(0, Math.min(ready.length, here.length - keep));
      group.push(...ready.slice(0, canSend));
    }
    if (!group.length) continue;
    const est = estimateBattle([...already, ...group], target);
    if (est.ap >= est.dp * AI_ATTACK_RATIO) {
      // против одного ополчения хватит части сил
      let send = group;
      if (!est.defenders.length) {
        send = [];
        let ap = 0;
        for (const u of group) { send.push(u); ap += unitAttack(u, target); if (ap >= est.dp * 1.6) break; }
      }
      for (const u of send) { u.path = [target]; u.progress = 0; u.groupSpeed = 0; }
    }
  }
}

function aiReposition(side) {
  const dist = distanceToFront(side);
  for (const u of G.units) {
    if (u.side !== side || !isIdle(u)) continue;
    const d = dist[u.prov];
    if (d === undefined) continue;
    if (d === 1) {
      // на фронте: если тут перебор, а рядом дыра — перейти
      const here = defenseIn(u.prov, side) - threatOn(u.prov, side);
      if (here < UNIT_TYPES[u.type].def * 1.5) continue;
      if (G.units.filter(x => x.prov === u.prov && x.side === side).length <= 1) continue;
      const weak = neighbors(u.prov)
        .filter(n => G.ctrl[n] === side && dist[n] === 1)
        .map(n => ({ n, gap: threatOn(n, side) - defenseIn(n, side) }))
        .filter(o => o.gap > 0)
        .sort((a, b) => b.gap - a.gap)[0];
      if (weak) u.path = [weak.n];
      continue;
    }
    // тыл: шаг к фронту, туда, где опаснее
    const options = neighbors(u.prov).filter(n => G.ctrl[n] === side && dist[n] < d);
    if (!options.length) continue;
    options.sort((a, b) => (threatOn(b, side) - defenseIn(b, side)) - (threatOn(a, side) - defenseIn(a, side)));
    u.path = [options[0]];
    u.progress = 0;
  }
}
