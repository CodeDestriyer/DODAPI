// =====================================================================
//  ui.js — всё, что видит игрок: экраны, карта, панель, кнопки.
// =====================================================================

const SVGNS = 'http://www.w3.org/2000/svg';
const $ = id => document.getElementById(id);

const COLORS = {
  UA: '#2f6fd6', RU: '#c0392b',
  neutral: '#3b424c',
};

let sel = null;       // { prov, ids: Set } — выбранная провинция и дивизии
let speed = 0;        // индекс в SPEEDS (0 — пауза)
let lastSpeed = 3;
let accum = 0;        // дробная часть игрового часа (для плавной анимации)
let lastFrame = 0;
let lastPanel = 0;
let lastSave = 0;
let running = false;
let badgeScale = 1;
let view = null;      // текущий viewBox
const svgEls = {};    // ссылки на элементы карты по id провинции
let layers = {};

console.log('[Линия фронта] версия ' + VERSION);

// ---------------- Стартовый экран ----------------

function initStart() {
  $('version').textContent = 'Версия ' + VERSION;
  $('continue-btn').hidden = !hasSave() || !loadGame();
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
  G.mapDirty = true;
  setSpeed(0);
  renderAll();
  if (G.over) showGameOver();
  if (!running) { running = true; lastFrame = performance.now(); requestAnimationFrame(frame); }
}

function backToMenu() {
  setSpeed(0);
  saveGame();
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

function buildSvg() {
  const svg = $('map');
  svg.innerHTML = `<defs><marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
    <path d="M0,0L10,5L0,10Z" fill="#f4c430"/></marker></defs>`;
  layers = {
    neutral: el('g', {}, svg),
    prov: el('g', {}, svg),
    rivers: el('g', {}, svg),
    borders: el('g', {}, svg),
    front: el('g', {}, svg),
    labels: el('g', {}, svg),
    paths: el('g', {}, svg),
    armies: el('g', {}, svg),
    battles: el('g', {}, svg),
  };

  // Нейтральные страны — серый фон
  for (const c of MAPDATA.neutral) {
    el('path', { d: c.d, class: 'neutral-land' }, layers.neutral);
  }

  for (const id of LAND_IDS) {
    const p = MAP[id];
    svgEls[id] = el('path', { d: p.d, 'data-id': id, class: 'prov' }, layers.prov);
  }

  // Реки
  for (const r of MAPDATA.rivers) {
    el('path', { d: r.d, class: r.big ? 'river' : 'river river-small' }, layers.rivers);
  }

  // Государственные границы (между «родными» землями разных стран)
  for (const k in MAP._edges) {
    const [a, b] = k.split('|');
    if (MAP[a].core === MAP[b].core) continue;
    el('path', { d: MAP._edges[k], class: 'border-country' }, layers.borders);
  }

  // Подписи городов: крупные видны всегда, мелкие — при приближении
  for (const id of LAND_IDS) {
    const p = MAP[id];
    const major = p.capital || p.big >= 300000;
    if (p.capital) {
      el('path', { d: starPath(p.x, p.y, 7), class: 'capital-star' }, layers.labels);
    } else {
      el('circle', { cx: p.x, cy: p.y, r: major ? 2.4 : 1.6, class: 'city-dot' + (major ? '' : ' minor') }, layers.labels);
    }
    const t = el('text', { x: p.x, y: p.y - 5, class: 'label' + (major ? ' major' : ' minor'), 'text-anchor': 'middle' }, layers.labels);
    t.textContent = p.n;
  }

  // Подписи нейтральных стран и морей
  for (const c of MAPDATA.neutral) {
    if (!c.n || c.area < 1.5) continue;
    const t = el('text', { x: c.x, y: c.y, 'text-anchor': 'middle', class: 'label label-neutral' }, layers.labels);
    t.textContent = c.n;
  }
  const seas = [['Чёрное море', 43.9, 33.5], ['Азовское море', 46.1, 36.6]];
  for (const [n, la, lo] of seas) {
    const [x, y] = project(la, lo);
    const t = el('text', { x, y, 'text-anchor': 'middle', class: 'label label-sea' }, layers.labels);
    t.textContent = n;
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
  const [x1, y1] = project(52.7, 22.0);
  const [x2, y2] = project(44.2, 41.0);
  view = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  applyView();
}

function applyView() {
  // не даём уехать за край карты
  view.w = Math.min(Math.max(view.w, 120), MAP_W);
  view.h = Math.min(Math.max(view.h, 120), MAP_H);
  view.x = Math.min(Math.max(view.x, -view.w * 0.2), MAP_W - view.w * 0.8);
  view.y = Math.min(Math.max(view.y, -view.h * 0.2), MAP_H - view.h * 0.8);
  const svg = $('map');
  svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
  // Мелкие подписи прячем, когда карта сильно отдалена
  const r = svg.getBoundingClientRect();
  const pxPerUnit = r.width ? Math.min(r.width / view.w, r.height / view.h) : 1;
  svg.classList.toggle('far', pxPerUnit < 1.1);
  // значки войск не должны становиться крошечными при отдалении
  badgeScale = Math.min(3, Math.max(1, 1.1 / pxPerUnit));
  svg.classList.toggle('very-far', pxPerUnit < 0.6);
}

function zoomAt(k, cx, cy) {
  // cx, cy — точка в координатах карты, которая остаётся на месте
  const nw = view.w * k, nh = view.h * k;
  if (nw < 120 || nw > MAP_W * 1.01) return;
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

  svg.addEventListener('contextmenu', e => {
    e.preventDefault();
    const t = e.target.closest('[data-id]');
    if (t) onProvinceClick(t.dataset.id, true);
  });

  svg.addEventListener('pointerdown', e => {
    if (e.button === 2) return;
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

// Дивизии игрока, которые можно выбрать в провинции (кроме отступающих)
function playerUnitsAt(prov) {
  return G.units.filter(u => u.prov === prov && u.side === G.player && !u.retreating);
}

function selectedUnits() {
  if (!sel) return [];
  return G.units.filter(u => sel.ids.has(u.id) && !u.retreating);
}

function selectProv(prov) {
  sel = { prov, ids: new Set(playerUnitsAt(prov).map(u => u.id)) };
}

// right = правая кнопка мыши (всегда «идти сюда»)
function onProvinceClick(id, right) {
  if (!MAP[id]) { sel = null; renderAll(); return; }
  const group = selectedUnits();
  if (sel && group.length && (right || id !== sel.prov)) {
    if (orderMove(group, id)) {
      const n = group.length;
      flash(`${n} див. → ${MAP[id].n}`);
    }
    renderAll();
    return;
  }
  if (right) return;
  if (sel && sel.prov === id) { sel = null; renderAll(); return; }
  selectProv(id);
  renderAll();
}

function flash(text) {
  const f = $('flash');
  f.textContent = text;
  f.classList.remove('show');
  void f.offsetWidth;
  f.classList.add('show');
}

// ---------------- Время ----------------

function setSpeed(i) {
  speed = i;
  if (i > 0) lastSpeed = i;
  document.querySelectorAll('#speed button').forEach(b => {
    b.classList.toggle('on', +b.dataset.speed === i);
  });
  $('paused').hidden = i !== 0 || !G || !!G.over;
}

function frame(now) {
  const dt = Math.min(0.25, (now - lastFrame) / 1000);
  lastFrame = now;
  if (G && !$('game').hidden) {
    if (speed > 0 && !G.over) {
      accum += dt * SPEEDS[speed];
      let n = 0;
      while (accum >= 1 && n < 60 && !G.over) { tickHour(); accum -= 1; n++; }
      if (n >= 60) accum = 0;
      if (G.over) { setSpeed(0); showGameOver(); saveGame(); }
    }
    if (G.mapDirty) { renderProvinces(); G.mapDirty = false; }
    renderUnits(speed > 0 ? accum : 0);
    if (now - lastPanel > 400) {
      lastPanel = now;
      renderTopbar();
      if (!panelBusy) renderPanel();
      renderLog();
    }
    if (now - lastSave > 10000 && speed > 0) { lastSave = now; saveGame(); }
  }
  requestAnimationFrame(frame);
}

// ---------------- Отрисовка ----------------

function renderAll() {
  renderProvinces();
  renderUnits(0);
  renderTopbar();
  renderPanel();
  renderLog();
}

function renderProvinces() {
  for (const id of LAND_IDS) {
    svgEls[id].setAttribute('fill', COLORS[G.ctrl[id]]);
    svgEls[id].classList.toggle('selected', !!sel && sel.prov === id);
  }
  if (sel) layers.prov.appendChild(svgEls[sel.prov]);

  // Линия фронта: граница между провинциями под разным контролем
  layers.front.innerHTML = '';
  for (const k in MAP._edges) {
    const [a, b] = k.split('|');
    if (G.ctrl[a] === G.ctrl[b]) continue;
    el('path', { d: MAP._edges[k], class: 'front' }, layers.front);
  }
}

// Где сейчас нарисовать дивизию (с плавным движением между часами)
function unitPos(u, frac) {
  const a = MAP[u.prov];
  if (!u.path.length) return [a.lx, a.ly];
  const b = MAP[u.path[0]];
  const t = u.battle ? u.progress : Math.min(1, u.progress + (u.dp || 0) * frac);
  return [a.lx + (b.lx - a.lx) * t, a.ly + (b.ly - a.ly) * t];
}

function renderUnits(frac) {
  layers.armies.innerHTML = '';
  layers.paths.innerHTML = '';
  layers.battles.innerHTML = '';

  // Группируем: стоящие — по провинции, идущие — по отрезку пути
  const groups = new Map();
  for (const u of G.units) {
    const key = u.side + ':' + u.prov + '>' + (u.path[0] || '') + (u.battle ? 'B' : '') + (u.retreating ? 'R' : '');
    let g = groups.get(key);
    if (!g) { g = { units: [], x: 0, y: 0 }; groups.set(key, g); }
    const [x, y] = unitPos(u, frac);
    g.units.push(u); g.x += x; g.y += y;
  }

  // Маршруты выбранных дивизий
  const chosen = selectedUnits();
  const drawn = new Set();
  for (const u of chosen) {
    if (!u.path.length) continue;
    const key = u.path.join(',');
    if (drawn.has(key)) continue;
    drawn.add(key);
    const pts = [unitPos(u, frac), ...u.path.map(p => [MAP[p].lx, MAP[p].ly])];
    el('polyline', { points: pts.map(p => p.join(',')).join(' '), class: 'route', 'marker-end': 'url(#arrow)' }, layers.paths);
  }

  for (const g of groups.values()) {
    const u0 = g.units[0];
    const x = g.x / g.units.length, y = g.y / g.units.length;
    const moving = u0.path.length > 0 && !u0.battle;
    const isSel = g.units.some(u => sel && sel.ids.has(u.id));
    const grp = el('g', { class: 'army' + (moving ? ' moving' : '') + (u0.retreating ? ' retreat' : '') + (isSel ? ' sel' : ''), transform: `translate(${x.toFixed(1)},${(y + 3).toFixed(1)}) scale(${badgeScale.toFixed(2)})` }, layers.armies);
    const w = 18;
    el('rect', { x: -w / 2, y: 0, width: w, height: 13, rx: 2.5, fill: COLORS[u0.side] }, grp);
    const org = g.units.reduce((s, u) => s + u.org, 0) / g.units.length;
    const str = g.units.reduce((s, u) => s + u.str, 0) / g.units.length;
    el('rect', { x: -w / 2 + 1.5, y: 9.3, width: (w - 3) * org / 100, height: 1.4, fill: '#5fe0a0', stroke: 'none' }, grp);
    el('rect', { x: -w / 2 + 1.5, y: 11, width: (w - 3) * str / 100, height: 1, fill: '#f4c430', stroke: 'none' }, grp);
    const t = el('text', { x: 0, y: 8.2 }, grp);
    t.textContent = g.units.length;
  }

  // Бои
  const battles = activeBattles();
  for (const prov in battles) {
    const atk = battles[prov];
    const from = MAP[atk[0].prov], to = MAP[prov];
    const x = (from.lx + to.lx) / 2, y = (from.ly + to.ly) / 2;
    const defs = defendersOf(prov);
    const aOrg = atk.reduce((s, u) => s + u.org, 0) / atk.length;
    const dOrg = defs.length ? defs.reduce((s, u) => s + u.org, 0) / defs.length : G.gar[prov];
    const share = aOrg / Math.max(aOrg + dOrg, 1);
    const g = el('g', { class: 'battle', transform: `translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${badgeScale.toFixed(2)})` }, layers.battles);
    el('circle', { r: 7, class: 'battle-bg' }, g);
    const t = el('text', { y: 3.2 }, g);
    t.textContent = '⚔';
    el('rect', { x: -9, y: 8, width: 18, height: 2.4, fill: COLORS[G.ctrl[prov]] }, g);
    el('rect', { x: -9, y: 8, width: 18 * share, height: 2.4, fill: COLORS[atk[0].side] }, g);
  }
}

function flagHtml(side) {
  return `<span class="flag flag-${side.toLowerCase()}"></span>`;
}

function renderTopbar() {
  const s = G.player;
  $('tb-side').innerHTML = flagHtml(s) + SIDES[s].name;
  $('tb-date').textContent = formatDateTime(gameDate(G.hour));
  const sm = seasonMod(G.hour);
  $('tb-season').textContent = sm.name;
  $('tb-season').title = sm.note;
  $('tb-pp').textContent = `${Math.floor(G.pp[s])} (+${income(s)}/нед)`;
  const mine = G.units.filter(u => u.side === s);
  const fighting = mine.filter(u => u.battle).length;
  const training = G.queue.filter(q => q.side === s).length;
  $('tb-units').textContent = `${mine.length}` + (fighting ? ` · в бою ${fighting}` : '') + (training ? ` · учатся ${training}` : '');
  for (const side of ['UA', 'RU']) {
    const v = lossShare(side);
    $('bar-' + side).style.width = Math.min(100, v / SURRENDER_AT * 55) + '%';
    $('pct-' + side).textContent = Math.round(v * 100) + '%';
  }
}

function oddsText(ratio) {
  if (ratio >= 1.6) return ['отличные', 'good'];
  if (ratio >= 1.15) return ['хорошие', 'good'];
  if (ratio >= 0.9) return ['рискованно', ''];
  return ['плохие', 'bad'];
}

function unitStatus(u) {
  if (u.retreating) return 'отступает';
  if (u.battle) return `атакует: ${MAP[u.battle].n}`;
  if (u.path.length) {
    const dest = u.path[u.path.length - 1];
    return `идёт: ${MAP[dest].n}`;
  }
  return u.dug ? `окопана ${u.dug}/3` : 'стоит';
}

let panelBusy = false;

function renderPanel() {
  const box = $('prov-info');
  if (!sel) {
    box.innerHTML = `<p class="muted">Нажмите на провинцию со своими войсками — они выделятся. Потом нажмите на любую провинцию (или правой кнопкой мыши) — войска пойдут туда сами, по дороге вступая в бой.</p>
      <p class="muted">Пробел — пауза, клавиши 1–5 — скорость.</p>`;
    renderQueue();
    return;
  }
  const id = sel.prov;
  const p = MAP[id];
  const ctrl = G.ctrl[id];
  const terr = TERRAIN[p.t];
  let html = `<h3 class="prov-title">${p.n} <span class="chip chip-${ctrl}">${SIDES[ctrl].name}</span></h3>
    <div class="u-note">${p.reg}${p.core !== ctrl ? ' · земля: ' + SIDES[p.core].name : ''}</div>
    <dl class="stats">
    <dt>Местность</dt><dd>${terr.name} (оборона ×${terr.def})</dd>
    <dt>Победные очки</dt><dd>${p.vp}${p.capital ? ' · столица' : ''}</dd>
    <dt>Заводы</dt><dd>${p.ind || 0}</dd>
    <dt>Ополчение</dt><dd>${Math.round(G.gar[id])}% · сила ${garrisonPower(id).toFixed(1)}</dd>
  </dl>`;

  const mine = G.units.filter(u => sel.ids.has(u.id));
  const here = G.units.filter(u => u.prov === id);
  const enemyHere = here.filter(u => u.side !== G.player);
  const list = mine.length ? [...new Set([...mine, ...here.filter(u => u.side === G.player)])] : (enemyHere.length ? enemyHere : here);
  if (list.length) {
    const own = list[0].side === G.player;
    html += `<h3>${own ? 'Выбранные дивизии' : 'Войска противника'} (${list.length})</h3><ul class="unit-list">`;
    for (const u of list) {
      const t = UNIT_TYPES[u.type];
      const check = own && !u.retreating ? `<input type="checkbox" data-unit="${u.id}" ${sel.ids.has(u.id) ? 'checked' : ''}>` : '';
      html += `<li><label>${check}
        <span class="u-badge u-${u.side}">${t.short}</span>
        <span><b>${t.name}</b><br><span class="u-note">${own ? (u.prov !== id ? MAP[u.prov].n + ' · ' : '') + unitStatus(u) : 'ат ' + t.atk + ' · об ' + t.def}</span></span></label>
        <span class="bars" title="Организация ${Math.round(u.org)}% · численность ${Math.round(u.str)}%">
          <span class="u-org"><i style="width:${Math.max(0, u.org)}%"></i></span>
          <span class="u-str"><i style="width:${Math.max(0, u.str)}%"></i></span></span></li>`;
    }
    html += '</ul>';
    if (own) html += `<div class="row-btns"><button class="ghost-btn" data-act="stop">Стоп</button><button class="ghost-btn" data-act="clear">Снять выбор</button></div>`;
  }

  // Быстрая атака соседей с шансами
  const group = selectedUnits().filter(u => u.prov === id);
  if (group.length) {
    const attacks = neighbors(id).filter(n => G.ctrl[n] !== G.player);
    if (attacks.length) {
      html += `<h3>Атаковать (${group.length} див.)</h3><ul class="unit-list">`;
      for (const n of attacks) {
        const e = estimateBattle(group, n);
        const r = e.ap / Math.max(e.dp, 0.1);
        const [txt, cls] = oddsText(r);
        const river = MAP._isRiver(id, n) ? ' · через реку' : '';
        html += `<li><label data-go="${n}"><b>${MAP[n].n}</b><span class="u-note">&nbsp;${e.defenders.length} див.${river}</span></label>
          <span class="odds odds-${cls}">${txt} ×${r.toFixed(1)}</span></li>`;
      }
      html += '</ul>';
    }
  }

  // Набор войск
  if (ctrl === G.player && (p.ind || 0) > 0 && !G.over) {
    html += `<h3 style="margin-top:12px">Обучить дивизию (ПП: ${Math.floor(G.pp[G.player])})</h3><div class="recruit">`;
    for (const type in UNIT_TYPES) {
      const t = UNIT_TYPES[type];
      html += `<button data-recruit="${type}" ${canRecruit(G.player, id, type) ? '' : 'disabled'}>
        <b>${t.name}</b>${t.cost} ПП · ${t.train} дн · ${t.speed} км/ч</button>`;
    }
    html += '</div>';
  } else if (ctrl === G.player) {
    html += `<p class="u-note">Здесь нет заводов — обучать войска нельзя.</p>`;
  }
  box.innerHTML = html;
  renderQueue();

  box.querySelectorAll('[data-unit]').forEach(cb => {
    cb.onchange = () => {
      const uid = +cb.dataset.unit;
      if (cb.checked) sel.ids.add(uid); else sel.ids.delete(uid);
      renderUnits(0);
    };
  });
  box.querySelectorAll('[data-go]').forEach(b => {
    b.style.cursor = 'pointer';
    b.onclick = () => { orderMove(selectedUnits().filter(u => u.prov === id), b.dataset.go); renderAll(); };
  });
  box.querySelectorAll('[data-recruit]').forEach(b => {
    b.onclick = () => {
      if (recruit(G.player, id, b.dataset.recruit)) {
        log(`Начато обучение: ${UNIT_TYPES[b.dataset.recruit].name} (${p.n}).`, 'info');
        renderAll();
      }
    };
  });
  const stop = box.querySelector('[data-act="stop"]');
  if (stop) stop.onclick = () => { stopUnits(selectedUnits()); renderAll(); };
  const clear = box.querySelector('[data-act="clear"]');
  if (clear) clear.onclick = () => { sel = null; renderAll(); };
}

function renderQueue() {
  const q = G.queue.filter(x => x.side === G.player);
  const box = $('queue');
  if (!q.length) { box.innerHTML = '<p class="muted">Ничего не обучается. Выберите свою провинцию с заводом.</p>'; return; }
  box.innerHTML = '<ul class="unit-list">' + q.map(x => {
    const done = 1 - x.left / x.total;
    return `<li><span class="u-badge u-${x.side}">${UNIT_TYPES[x.type].short}</span>
      <span style="flex:1"><b>${UNIT_TYPES[x.type].name}</b><br><span class="u-note">${MAP[x.prov].n} · ${Math.ceil(x.left / 24)} дн.</span></span>
      <span class="u-str"><i style="width:${done * 100}%"></i></span></li>`;
  }).join('') + '</ul>';
}

function renderLog() {
  $('log').innerHTML = G.log.slice(0, 40).map(l => {
    const d = gameDate(l.hour);
    return `<li class="${l.kind}"><span class="t">${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}</span>${l.text}</li>`;
  }).join('');
}

function showGameOver() {
  const win = G.over.winner === G.player;
  $('modal-title').textContent = win ? 'Победа!' : 'Поражение';
  $('modal-text').textContent = G.over.reason;
  $('modal').hidden = false;
}

// ---------------- Кнопки ----------------

document.querySelectorAll('#speed button').forEach(b => {
  b.onclick = () => setSpeed(+b.dataset.speed);
});
// пока мышь над панелью — не перерисовываем её (чтобы кнопки не «убегали»)
document.querySelector('.panel').addEventListener('pointerenter', () => { panelBusy = true; });
document.querySelector('.panel').addEventListener('pointerleave', () => { panelBusy = false; });

$('menu-btn').onclick = backToMenu;
$('modal-view').onclick = () => { $('modal').hidden = true; };
$('modal-new').onclick = () => { clearSave(); $('modal').hidden = true; backToMenu(); };

document.addEventListener('keydown', e => {
  if ($('game').hidden || !G) return;
  if (e.code === 'Space') { e.preventDefault(); setSpeed(speed === 0 ? lastSpeed : 0); }
  if (e.key >= '1' && e.key <= '5') setSpeed(+e.key);
  if (e.key === 'Escape') { sel = null; renderAll(); }
});

initStart();
