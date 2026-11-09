// =====================================================================
//  ui.js — всё, что видит игрок: экраны, карта, панель, кнопки.
// =====================================================================

const SVGNS = 'http://www.w3.org/2000/svg';
const $ = id => document.getElementById(id);

const COLORS = {
  UA: '#2f6fd6', RU: '#c0392b',
  neutral: '#3b424c', water: '#13314f',
};

// Русло Днепра (широта, долгота) — только для красоты
const DNIPRO = [
  [52.0, 30.45], [51.4, 30.6], [50.9, 30.55], [50.45, 30.62], [49.75, 31.47], [49.44, 32.1],
  [49.07, 33.4], [48.62, 34.5], [48.46, 35.0], [47.85, 35.12], [47.57, 34.4],
  [46.75, 33.37], [46.6, 32.6], [46.5, 32.1],
];

let sel = null;       // { prov, ids: Set } — что выбрано
let view = null;      // текущий viewBox
const svgEls = {};    // ссылки на элементы карты по id провинции
let layers = {};

console.log('[Линия фронта] версия ' + VERSION);

// ---------------- Стартовый экран ----------------

function initStart() {
  $('version').textContent = 'Версия ' + VERSION;
  $('continue-btn').hidden = !hasSave();
  document.querySelectorAll('.side-btn').forEach(btn => {
    btn.onclick = () => {
      clearSave();
      newGame(btn.dataset.side);
      openGame();
    };
  });
  $('continue-btn').onclick = () => { if (loadGame()) openGame(); };
}

function hasSave() {
  try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
}

function openGame() {
  $('start').hidden = true;
  $('game').hidden = false;
  $('modal').hidden = true;
  sel = null;
  buildSvg();
  resetView();
  renderAll();
  if (G.over) showGameOver();
}

function backToMenu() {
  $('game').hidden = true;
  $('start').hidden = false;
  $('continue-btn').hidden = !hasSave() || (G && G.over);
}

// ---------------- Построение карты ----------------

function el(tag, attrs, parent) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

function countryKey(p) {
  if (p.side === 'W') return 'W';
  if (p.side === 'N') return 'N:' + p.n;
  return p.core;
}

function buildSvg() {
  const svg = $('map');
  svg.innerHTML = '';
  layers = {
    prov: el('g', {}, svg),
    borders: el('g', {}, svg),
    river: el('g', {}, svg),
    front: el('g', {}, svg),
    labels: el('g', {}, svg),
    armies: el('g', {}, svg),
  };

  for (const id in MAP) {
    if (id[0] === '_') continue;
    const p = MAP[id];
    const path = el('path', { d: polyToPath(p.poly), 'data-id': id, class: 'prov' }, layers.prov);
    if (p.side === 'W') { path.classList.add('water'); path.setAttribute('fill', COLORS.water); path.style.stroke = COLORS.water; }
    else if (p.side === 'N') { path.classList.add('neutral'); path.setAttribute('fill', COLORS.neutral); path.style.stroke = COLORS.neutral; }
    svgEls[id] = path;
  }

  // Государственные границы (пунктир)
  for (const k in MAP._edges) {
    const [a, b] = k.split('|');
    const pa = MAP[a], pb = MAP[b];
    if (pa.side === 'W' || pb.side === 'W') continue;
    if (countryKey(pa) === countryKey(pb)) continue;
    const [p, q] = MAP._edges[k];
    el('line', { x1: p[0], y1: p[1], x2: q[0], y2: q[1], class: 'border-country' }, layers.borders);
  }

  // Днепр
  const pts = DNIPRO.map(([la, lo]) => project(la, lo).map(v => v.toFixed(1)).join(',')).join(' ');
  el('polyline', { points: pts, class: 'river' }, layers.river);

  // Подписи городов
  for (const id of LAND_IDS) {
    const p = MAP[id];
    if (p.capital) {
      el('path', { d: starPath(p.x, p.y, 6), class: 'capital-star' }, layers.labels);
    } else {
      el('circle', { cx: p.x, cy: p.y, r: 2, class: 'city-dot' }, layers.labels);
    }
    const t = el('text', { x: p.x, y: p.y - 6, class: 'label', 'text-anchor': 'middle' }, layers.labels);
    t.textContent = p.n;
  }

  // Подписи нейтральных стран и морей — по центру их ячеек
  const groups = {};
  for (const id in MAP) {
    if (id[0] === '_') continue;
    const p = MAP[id];
    if (p.side !== 'N' && p.side !== 'W') continue;
    (groups[p.n] = groups[p.n] || []).push(p);
  }
  const labelPos = { 'Чёрное море': [43.9, 33.2], 'Азовское море': [46.0, 36.7] };
  for (const name in groups) {
    let x, y;
    if (labelPos[name]) [x, y] = project(...labelPos[name]);
    else {
      x = groups[name].reduce((s, p) => s + p.x, 0) / groups[name].length;
      y = groups[name].reduce((s, p) => s + p.y, 0) / groups[name].length;
    }
    const isSea = groups[name][0].side === 'W';
    const t = el('text', { x, y, 'text-anchor': 'middle', class: 'label ' + (isSea ? 'label-sea' : 'label-neutral') }, layers.labels);
    t.textContent = name;
  }

  setupPanZoom(svg);
}

function starPath(cx, cy, r) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    d += (i ? 'L' : 'M') + (cx + rr * Math.cos(a)).toFixed(1) + ',' + (cy + rr * Math.sin(a)).toFixed(1);
  }
  return d + 'Z';
}

// ---------------- Масштаб и перемещение карты ----------------

function resetView() {
  const [x1, y1] = project(52.9, 21.6);
  const [x2, y2] = project(44.1, 41.5);
  view = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  applyView();
}

function applyView() {
  // не даём уехать за край карты
  view.w = Math.min(Math.max(view.w, 150), MAP_W);
  view.h = Math.min(Math.max(view.h, 120), MAP_H);
  view.x = Math.min(Math.max(view.x, -view.w * 0.2), MAP_W - view.w * 0.8);
  view.y = Math.min(Math.max(view.y, -view.h * 0.2), MAP_H - view.h * 0.8);
  $('map').setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
}

function zoomAt(k, cx, cy) {
  // cx, cy — точка в координатах карты, которая остаётся на месте
  const nw = view.w * k, nh = view.h * k;
  if (nw < 150 || nw > MAP_W * 1.01) return;
  view.x = cx - (cx - view.x) * k;
  view.y = cy - (cy - view.y) * k;
  view.w = nw; view.h = nh;
  applyView();
}

function screenToMap(svg, clientX, clientY) {
  const r = svg.getBoundingClientRect();
  // учитываем preserveAspectRatio="xMidYMid meet"
  const s = Math.min(r.width / view.w, r.height / view.h);
  const ox = (r.width - view.w * s) / 2, oy = (r.height - view.h * s) / 2;
  return [view.x + (clientX - r.left - ox) / s, view.y + (clientY - r.top - oy) / s, s];
}

let panZoomReady = false;
function setupPanZoom(svg) {
  if (panZoomReady) return;
  panZoomReady = true;
  const pointers = new Map();
  let drag = null;

  svg.addEventListener('wheel', e => {
    e.preventDefault();
    const [mx, my] = screenToMap(svg, e.clientX, e.clientY);
    zoomAt(e.deltaY > 0 ? 1.15 : 1 / 1.15, mx, my);
  }, { passive: false });

  svg.addEventListener('pointerdown', e => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    svg.setPointerCapture(e.pointerId);
    const target = e.target.closest('[data-id]');
    if (pointers.size === 1) {
      drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false, target: target && target.dataset.id };
    } else {
      drag = null; // второй палец — режим щипка
    }
  });

  svg.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    if (pointers.size === 2) {
      const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(prev.x - other.x, prev.y - other.y);
      const d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (d0 > 0 && d1 > 0) {
        const [mx, my] = screenToMap(svg, (e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
        zoomAt(d0 / d1, mx, my);
      }
    } else if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 5) drag.moved = true;
      if (drag.moved) {
        const s = screenToMap(svg, 0, 0)[2];
        view.x = drag.vx - dx / s;
        view.y = drag.vy - dy / s;
        applyView();
      }
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });

  const up = e => {
    pointers.delete(e.pointerId);
    if (drag && !drag.moved && drag.target && e.type === 'pointerup') onProvinceClick(drag.target);
    drag = null;
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);

  $('zoom-in').onclick = () => zoomAt(1 / 1.3, view.x + view.w / 2, view.y + view.h / 2);
  $('zoom-out').onclick = () => zoomAt(1.3, view.x + view.w / 2, view.y + view.h / 2);
  $('zoom-reset').onclick = resetView;
}

// ---------------- Клики по карте ----------------

function playerReadyUnits(prov) {
  return unitsIn(prov, G.player).filter(u => !u.moved);
}

function selectedUnits() {
  if (!sel) return [];
  return G.units.filter(u => sel.ids.has(u.id) && u.prov === sel.prov && !u.moved);
}

function selectProv(prov) {
  sel = { prov, ids: new Set(playerReadyUnits(prov).map(u => u.id)) };
}

function onProvinceClick(id) {
  if (!isLand(MAP[id])) { sel = null; renderAll(); return; }
  const group = selectedUnits();
  if (sel && id !== sel.prov && group.length && canOrder(group, id)) {
    issueOrder(group, id);
    return;
  }
  if (sel && sel.prov === id) { sel = null; renderAll(); return; }
  selectProv(id);
  renderAll();
}

function issueOrder(group, target) {
  const from = sel.prov;
  const res = orderMove(group, target);
  if (!res) return;
  // если в исходной провинции остались готовые — остаёмся там, иначе смотрим цель
  if (playerReadyUnits(from).length) selectProv(from);
  else selectProv(target);
  checkVictory();
  renderAll();
  saveGame();
  if (G.over) showGameOver();
}

// ---------------- Отрисовка ----------------

function renderAll() {
  renderMap();
  renderTopbar();
  renderPanel();
  renderLog();
}

function renderMap() {
  const targets = new Set();
  const group = selectedUnits();
  if (sel && group.length) {
    for (const n of neighbors(sel.prov)) if (canOrder(group, n)) targets.add(n);
  }
  for (const id of LAND_IDS) {
    const path = svgEls[id];
    path.setAttribute('fill', COLORS[G.ctrl[id]]);
    path.classList.toggle('selected', !!sel && sel.prov === id);
    path.classList.toggle('target', targets.has(id));
    path.classList.toggle('attack', targets.has(id) && G.ctrl[id] !== G.player);
  }
  // Поднять выделенные провинции наверх, чтобы обводка не пряталась
  for (const id of targets) layers.prov.appendChild(svgEls[id]);
  if (sel) layers.prov.appendChild(svgEls[sel.prov]);

  // Линия фронта: граница между провинциями под разным контролем
  layers.front.innerHTML = '';
  for (const k in MAP._edges) {
    const [a, b] = k.split('|');
    if (!isLand(MAP[a]) || !isLand(MAP[b])) continue;
    if (G.ctrl[a] === G.ctrl[b]) continue;
    const [p, q] = MAP._edges[k];
    el('line', { x1: p[0], y1: p[1], x2: q[0], y2: q[1], class: 'front' }, layers.front);
  }

  // Значки армий
  layers.armies.innerHTML = '';
  for (const id of LAND_IDS) {
    const units = unitsIn(id);
    if (!units.length) continue;
    const side = units[0].side;
    const p = MAP[id];
    const g = el('g', { class: 'army', transform: `translate(${p.x},${p.y + 9})` }, layers.armies);
    const w = 22;
    el('rect', { x: -w / 2, y: 0, width: w, height: 15, rx: 3, fill: COLORS[side] }, g);
    const avg = units.reduce((s, u) => s + u.str, 0) / units.length;
    el('rect', { x: -w / 2 + 2, y: 12, width: (w - 4) * avg / 100, height: 2, fill: '#5fe0a0', stroke: 'none' }, g);
    const t = el('text', { x: 0, y: 11 }, g);
    t.textContent = units.length;
    if (side === G.player && units.some(u => !u.moved)) {
      el('circle', { cx: w / 2, cy: 0, r: 3.5, class: 'ready-dot' }, g);
    }
  }
}

function flagHtml(side) {
  return `<span class="flag flag-${side.toLowerCase()}"></span>`;
}

function renderTopbar() {
  const s = G.player;
  $('tb-side').innerHTML = flagHtml(s) + SIDES[s].name;
  $('tb-date').textContent = formatDate(gameDate(G.turn)) + ` (ход ${G.turn}/${MAX_TURNS})`;
  $('tb-season').textContent = seasonMod(G.turn).name;
  $('tb-pp').textContent = `${Math.floor(G.pp[s])} (+${income(s)}/ход)`;
  const mine = G.units.filter(u => u.side === s);
  const ready = mine.filter(u => !u.moved).length;
  $('tb-units').textContent = `${mine.length} (готовы: ${ready})`;
  for (const side of ['UA', 'RU']) {
    const v = lossShare(side);
    $('bar-' + side).style.width = Math.min(100, v / SURRENDER_AT * 55) + '%';
    $('pct-' + side).textContent = Math.round(v * 100) + '%';
  }
  $('end-turn').disabled = !!G.over;
}

function oddsText(ratio) {
  if (ratio >= 1.6) return ['отличные', 'good'];
  if (ratio >= 1.15) return ['хорошие', 'good'];
  if (ratio >= 0.9) return ['рискованно', ''];
  return ['плохие', 'bad'];
}

function renderPanel() {
  const box = $('prov-info');
  if (!sel) {
    box.innerHTML = `<p class="muted">Нажмите на провинцию на карте. Зелёная точка на значке армии — у вас там есть дивизии, которые ещё не ходили.</p>`;
    return;
  }
  const id = sel.prov;
  const p = MAP[id];
  const ctrl = G.ctrl[id];
  const terr = TERRAIN[p.t];
  let html = `<h3 class="prov-title">${p.n} <span class="chip chip-${ctrl}">${SIDES[ctrl].name}</span></h3>`;
  if (p.core !== ctrl) html += `<div class="u-note">Земля: ${SIDES[p.core].name}</div>`;
  html += `<dl class="stats">
    <dt>Местность</dt><dd>${terr.name} (оборона ×${terr.def})</dd>
    <dt>Победные очки</dt><dd>${p.vp}${p.capital ? ' · столица' : ''}</dd>
    <dt>Заводы</dt><dd>${p.ind || 0}</dd>
    <dt>Ополчение</dt><dd>${garrison(id).toFixed(1)} обороны</dd>
  </dl>`;

  const units = unitsIn(id);
  if (units.length) {
    const mineHere = units[0].side === G.player;
    html += `<h3>${mineHere ? 'Ваши дивизии' : 'Войска противника'} (${units.length})</h3><ul class="unit-list">`;
    for (const u of units) {
      const t = UNIT_TYPES[u.type];
      const note = u.moved ? 'уже ходила' : (u.dug ? `окоп ${u.dug}/3` : 'готова');
      const check = mineHere && !u.moved
        ? `<input type="checkbox" data-unit="${u.id}" ${sel.ids.has(u.id) ? 'checked' : ''}>` : '';
      html += `<li class="${mineHere && u.moved ? 'done' : ''}"><label>${check}
        <span class="u-badge u-${u.side}">${t.short}</span>
        <span><b>${t.name}</b><br><span class="u-note">ат ${t.atk} · об ${t.def} · ${mineHere ? note : ''}</span></span></label>
        <span class="u-str" title="Сила ${Math.round(u.str)}%"><i style="width:${u.str}%"></i></span></li>`;
    }
    html += '</ul>';
  }

  // Цели для атаки с шансами
  const group = selectedUnits();
  if (group.length) {
    const opts = neighbors(id).filter(n => canOrder(group, n));
    const attacks = opts.filter(n => G.ctrl[n] !== G.player);
    const moves = opts.filter(n => G.ctrl[n] === G.player);
    if (attacks.length) {
      html += `<h3>Атаковать (${group.length} див.)</h3><ul class="unit-list">`;
      for (const n of attacks) {
        const e = estimateBattle(group, n);
        const r = e.ap / Math.max(e.dp, 0.1);
        const [txt, cls] = oddsText(r);
        const river = MAP._isRiver(id, n) ? ' · через реку' : '';
        html += `<li><label data-go="${n}"><b>${MAP[n].n}</b><span class="u-note">${e.defenders.length} див.${river}</span></label>
          <span class="${cls === 'good' ? 'chip chip-UA' : ''}" style="${cls === 'bad' ? 'color:var(--bad)' : cls === 'good' ? 'background:var(--good)' : ''}">${txt} ×${r.toFixed(1)}</span></li>`;
      }
      html += '</ul>';
    }
    if (moves.length) html += `<p class="hint">Можно перейти в: ${moves.map(n => MAP[n].n).join(', ')}. Нажмите на провинцию на карте.</p>`;
  }

  // Набор войск
  if (ctrl === G.player && (p.ind || 0) > 0 && !G.over) {
    html += `<h3 style="margin-top:12px">Набрать дивизию (ПП: ${Math.floor(G.pp[G.player])})</h3><div class="recruit">`;
    for (const type in UNIT_TYPES) {
      const t = UNIT_TYPES[type];
      html += `<button data-recruit="${type}" ${canRecruit(G.player, id, type) ? '' : 'disabled'}>
        <b>${t.name}</b>${t.cost} ПП · ат ${t.atk} / об ${t.def}</button>`;
    }
    html += '</div><p class="u-note">Новая дивизия сможет ходить со следующего хода.</p>';
  } else if (ctrl === G.player && !(p.ind > 0)) {
    html += `<p class="u-note">Здесь нет заводов — набирать войска нельзя.</p>`;
  }

  box.innerHTML = html;

  box.querySelectorAll('[data-unit]').forEach(cb => {
    cb.onchange = () => {
      const uid = +cb.dataset.unit;
      if (cb.checked) sel.ids.add(uid); else sel.ids.delete(uid);
      renderMap(); renderPanel();
    };
  });
  box.querySelectorAll('[data-go]').forEach(b => {
    b.style.cursor = 'pointer';
    b.onclick = () => issueOrder(selectedUnits(), b.dataset.go);
  });
  box.querySelectorAll('[data-recruit]').forEach(b => {
    b.onclick = () => {
      if (recruit(G.player, id, b.dataset.recruit)) {
        log(`Набрана новая дивизия: ${UNIT_TYPES[b.dataset.recruit].name} (${p.n}).`, 'info');
        renderAll();
        saveGame();
      }
    };
  });
}

function renderLog() {
  $('log').innerHTML = G.log.slice(0, 40).map(l =>
    `<li class="${l.kind}"><span class="t">х${l.turn}</span>${l.text}</li>`).join('');
}

function showGameOver() {
  const win = G.over.winner === G.player;
  $('modal-title').textContent = win ? 'Победа!' : 'Поражение';
  $('modal-text').textContent = G.over.reason;
  $('modal').hidden = false;
}

// ---------------- Кнопки ----------------

$('end-turn').onclick = () => {
  if (!G || G.over) return;
  const btn = $('end-turn');
  btn.disabled = true;
  btn.textContent = 'Ход противника…';
  setTimeout(() => {
    endTurn();
    log(`Наступила неделя: ${formatDate(gameDate(G.turn))}.`, '');
    if (sel) selectProv(sel.prov);
    renderAll();
    saveGame();
    btn.textContent = 'Конец хода ▶';
    btn.disabled = !!G.over;
    if (G.over) showGameOver();
  }, 30);
};

$('menu-btn').onclick = backToMenu;
$('modal-view').onclick = () => { $('modal').hidden = true; };
$('modal-new').onclick = () => { clearSave(); $('modal').hidden = true; backToMenu(); };

document.addEventListener('keydown', e => {
  if ($('game').hidden) return;
  if (e.key === 'Enter') $('end-turn').click();
  if (e.key === 'Escape') { sel = null; renderAll(); }
});

initStart();
