// ============================================================
// tacmap.js — ПЛАНШЕТ: БОЛЬШАЯ КАРТА и ЗАКУПКИ (v1.22 карта, v1.27 планшет с вкладками, v1.30 приказы с карты — просьбы владельца).
// M — планшет на вкладке «Карта», B — на вкладке «Закупки» (лавка — ui.js: buildShop/updateShop; покупка — Game.buy).
// Вкладки переключаются кликом или теми же M/B; ещё раз та же клавиша или Esc — закрыть.
// Game.mapOpen — открыт на карте, Game.shopOpen — на закупках (оба входят в Game.panelOpen).
//
// Как устроена карта:
//  • Лежит ГОРИЗОНТАЛЬНО (v1.30, владелец: «верни горизонтальную, как была»): длина карты (z) — по ширине экрана,
//    противник всегда СПРАВА (как на планшете шахеда). Экран планшета — прямоугольник почти во всё окно.
//  • Картинка местности — та же, что у миникарты (Minimap.terr, 1 пиксель = столбец блоков).
//  • Открывается так, чтобы было видно всю карту, но не мельче TACMAP.openPpb пикселей на блок (длинную
//    «Малую Токмачку» — вокруг тебя). Колесо — приблизить/отдалить к курсору, W/A/S/D или тянуть ПКМ — двигать.
//  • Пока карта открыта, мышь свободна (как в лавке): ты стоишь, не стреляешь, мир живёт дальше.
//  • На карте только свои: ты (стрелка) и твои рядовые (как на миникарте). Врагов нет.
//
// ПРИКАЗЫ С КАРТЫ (v1.30, первый шаг — владелец: «начни с базы, просто куда-то двигаться и там стоять»):
//  • ЛКМ по своему бойцу — выбрать его (Shift — добавить/убрать), ЛКМ мимо — снять выбор, тянуть ЛКМ — выбрать рамкой.
//  • ПКМ по карте — выбранные идут туда и стоят (Soldiers.moveTo: каждому своя клетка рядом, приказ «стоять» в той точке).
//  • Выбранные — в белом кольце, куда идут — крестик и пунктир от бойца.
//  • СЕРЖАНТ (v1.34, владелец: «выбрать капитана — и за ним весь отряд») — крупный кружок с номером группы.
//    Выбрал его — приказ всей огневой группе: он идёт, остальные — строем за ним и встают вокруг (тонкие кольца — кто пойдёт).
//    Боец группы, выбранный отдельно (без сержанта), — идёт сам и выходит из строя; приказ сержанту вернёт его в строй.
//  • ОЧЕРЕДЬ (v1.39, владелец: «на Shift мультиприказы»): Shift+ПКМ — точка не вместо прежней, а в конец маршрута.
//    Дошли до точки — идут к следующей, на последней стоят. Маршрут на карте — пунктир через все точки.
// Числа — TACMAP в config.js.
// ============================================================

const TacMap = {
  cv: null, ctx: null,
  W: 1, H: 1,       // размер экрана планшета, CSS-пикселей
  ppb: 1,           // CSS-пикселей на блок
  cx: 0, cz: 0,     // какая точка мира (x, z) — в середине экрана
  tab: 'map',       // открытая вкладка: 'map' | 'shop'
  isOpen: false,
  sel: new Set(),   // выбранные бойцы (id)
  down: null,       // нажатая кнопка мыши на карте: { b, x, y, moved, shift }
  box: null,        // рамка выбора (экран): { x0, y0, x1, y1 }
  ping: null,       // отметка последнего приказа: { x, z, t }

  init() {
    if (this.cv) return;
    this.cv = document.getElementById('tacmap');
    this.ctx = this.cv.getContext('2d');
    document.querySelectorAll('#tabletTabs .ttab').forEach((b) => (b.onpointerdown = (e) => { if (e.button === 0) this.setTab(b.dataset.t); }));
    document.getElementById('tabletClose').onclick = () => this.close(); // крестик справа сверху (v1.32)
    // клик мимо планшета — закрыть
    document.getElementById('tablet').onmousedown = (e) => { if (e.target.id === 'tablet') this.close(); };
    // мышь на карте: клик — действие (выбрать / приказ), тянуть — рамка выбора (ЛКМ) или сдвиг карты (ПКМ, колесо)
    this.cv.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const p = this.local(e);
      this.down = { b: e.button, x: p.x, y: p.y, moved: false, shift: e.shiftKey };
    });
    addEventListener('mousemove', (e) => {
      const d = this.down;
      if (!d || !Game.mapOpen) return;
      const p = this.local(e);
      if (!d.moved && Math.hypot(p.x - d.x, p.y - d.y) > TACMAP.dragPx) d.moved = true;
      if (!d.moved) return;
      if (d.b === 0) this.box = { x0: d.x, y0: d.y, x1: p.x, y1: p.y };
      else this.pan(e.movementX, e.movementY);
    });
    addEventListener('mouseup', (e) => {
      const d = this.down;
      this.down = null;
      if (!d || !Game.mapOpen || e.button !== d.b) { this.box = null; return; }
      const p = this.local(e);
      if (d.b === 0) {
        if (d.moved && this.box) this.selectBox(this.box, d.shift);
        else this.clickSelect(p, d.shift);
        this.box = null;
      } else if (d.b === 2 && !d.moved) this.orderAt(p, d.shift || e.shiftKey);
    });
    this.cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = this.local(e);
      this.zoomAt(p.x, p.y, e.deltaY < 0 ? TACMAP.wheel : 1 / TACMAP.wheel);
    }, { passive: false });
  },

  // Точка мыши в пикселях экрана планшета
  local(e) { const r = this.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; },

  // Можно ли открыть сейчас
  canOpen() {
    return App.started && Game.phase !== 'end' && Input.locked && !Game.panelOpen() && !Drone.piloting() && !Car.driving;
  },

  // Открыть планшет на вкладке tab ('map' — карта, 'shop' — закупки)
  open(tab = 'map') {
    if (!this.canOpen()) return;
    this.init();
    if (typeof Shahed !== 'undefined') Shahed.closeTablet();
    this.isOpen = true;
    this.size();
    this.ppb = Math.max(this.fit(), Math.min(TACMAP.openPpb, TACMAP.maxPpb)); // вся карта, а длинная — вокруг тебя
    this.cx = App.player.pos.x; this.cz = App.player.pos.z;
    this.down = this.box = null;
    document.getElementById('tablet').hidden = false;
    document.exitPointerLock();
    Sound.play('click');
    Minimap.refresh();
    this.tab = null; // чтобы setTab точно всё показал
    this.setTab(tab, true);
  },

  // Переключить вкладку
  setTab(tab, quiet) {
    if (!this.isOpen || tab === this.tab) return;
    this.tab = tab;
    Game.mapOpen = tab === 'map';
    Game.shopOpen = tab === 'shop';
    this.down = this.box = null;
    document.querySelectorAll('#tabletTabs .ttab').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    this.cv.hidden = tab !== 'map';
    document.getElementById('shopPane').hidden = tab !== 'shop';
    if (tab === 'shop') { document.getElementById('shopMsg').textContent = ''; UI.buildShop(); }
    else this.draw();
    UI.updateCoins();
    if (!quiet) Sound.play('click');
  },

  close(relock = true) {
    if (!this.isOpen) return;
    this.isOpen = false;
    Game.mapOpen = Game.shopOpen = false;
    this.down = this.box = null;
    document.getElementById('tablet').hidden = true;
    if (relock) App.lock();
  },

  // Поворот: f = 1 у красных (их противник на +z — справа), −1 у синих.
  // Экран: x = W/2 + f·(z − cz)·ppb, y = H/2 − f·(x − cx)·ppb
  f() { return (Game.myTeam || 0) === 0 ? 1 : -1; },

  // Экран планшета (CSS-пиксели) → мир (x, z)
  toWorld(sx, sy) {
    const f = this.f();
    return { x: this.cx - f * (sy - this.H / 2) / this.ppb, z: this.cz + f * (sx - this.W / 2) / this.ppb };
  },
  // Мир (x, z) → экран планшета
  toScreen(x, z) {
    const f = this.f();
    return { x: this.W / 2 + f * (z - this.cz) * this.ppb, y: this.H / 2 - f * (x - this.cx) * this.ppb };
  },

  // Сдвинуть карту на столько пикселей экрана (карта едет за мышью)
  pan(dx, dy) {
    const f = this.f();
    this.cz -= f * dx / this.ppb;
    this.cx += f * dy / this.ppb;
  },

  // Приблизить в k раз так, чтобы точка под курсором осталась на месте
  zoomAt(sx, sy, k) {
    const w = this.toWorld(sx, sy), f = this.f();
    this.ppb = Math.max(this.fit(), Math.min(TACMAP.maxPpb, this.ppb * k));
    this.cz = w.z - f * (sx - this.W / 2) / this.ppb;
    this.cx = w.x + f * (sy - this.H / 2) / this.ppb;
  },

  // Экран планшета — почти во всё окно браузера (рамка и вкладки сверху тоже должны влезть)
  size() {
    const W = Math.round((innerWidth - 50) * TACMAP.fill), H = Math.round((innerHeight - 110) * TACMAP.fill);
    if (W === this.W && H === this.H) return;
    this.W = W; this.H = H;
    const scr = document.getElementById('tabletScreen');
    scr.style.width = W + 'px'; scr.style.height = H + 'px';
  },

  // Пикселей на блок, когда видна вся карта (отдалить сильнее нельзя)
  fit() { return Math.min(this.W / WORLD.Z, this.H / WORLD.X); },

  // ---------- Выбор бойцов и приказы ----------
  mine() { return Soldiers.list.filter((s) => s.mine && s.alive); },

  // Клик ЛКМ: свой боец под курсором — выбрать (Shift — добавить/убрать), мимо — снять выбор (с Shift — ничего)
  // Сержант — крупный кружок с номером группы: в него попасть легче, и он важнее бойца рядом (v1.34)
  clickSelect(p, shift) {
    let best = null, bd = Infinity;
    for (const s of this.mine()) {
      const q = this.toScreen(s.body.pos.x, s.body.pos.z), d = Math.hypot(q.x - p.x, q.y - p.y);
      const r = s.sgt ? TACMAP.sgtR + 4 : TACMAP.pickPx, score = d - (s.sgt ? TACMAP.sgtR : 0);
      if (d < r && score < bd) { bd = score; best = s; }
    }
    if (!best) { if (!shift) this.sel.clear(); return; }
    if (shift) { if (this.sel.has(best.id)) this.sel.delete(best.id); else this.sel.add(best.id); }
    else { this.sel.clear(); this.sel.add(best.id); }
    Sound.play('click');
  },

  // Рамка: всех своих внутри — выбрать (Shift — добавить к уже выбранным)
  selectBox(b, shift) {
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    if (!shift) this.sel.clear();
    let n = 0;
    for (const s of this.mine()) {
      const q = this.toScreen(s.body.pos.x, s.body.pos.z);
      if (q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1) { this.sel.add(s.id); n++; }
    }
    if (n) Sound.play('click');
  },

  // ПКМ по карте: выбранные идут сюда и стоят. С Shift (v1.39) — точка в конец их маршрута (очередь приказов)
  orderAt(p, add = false) {
    const list = this.mine().filter((s) => this.sel.has(s.id));
    if (!list.length) { Sound.play('deny'); return; }
    const w = this.toWorld(p.x, p.y);
    if (w.x < 1 || w.z < 1 || w.x > WORLD.X - 1 || w.z > WORLD.Z - 1 || !Soldiers.moveTo(list, w.x, w.z, add)) { Sound.play('deny'); return; }
    this.ping = { x: w.x, z: w.z, t: Game.time };
    Sound.play('click');
  },

  // Каждый кадр (main.js)
  update(dt) {
    if (!this.isOpen) return;
    if (!App.started || Game.phase === 'end' || Drone.piloting() || Car.driving) { this.close(false); return; }
    this.size();
    if (!Game.mapOpen) return; // на закупках карту не рисуем
    // W/A/S/D — двигать карту (тело в это время стоит: мышь не захвачена)
    let mx = 0, my = 0;
    if (Input.down('KeyW')) my -= 1;
    if (Input.down('KeyS')) my += 1;
    if (Input.down('KeyA')) mx -= 1;
    if (Input.down('KeyD')) mx += 1;
    if (mx || my) this.pan(-mx * TACMAP.panSpeed * dt, -my * TACMAP.panSpeed * dt);
    Minimap.refresh();
    this.draw();
  },

  draw() {
    const cv = this.cv, W = this.W, H = this.H, dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const X = WORLD.X, Z = WORLD.Z, f = this.f();
    this.ppb = Math.max(this.fit(), Math.min(TACMAP.maxPpb, this.ppb)); // окно браузера могли изменить
    // не даём увести карту за край: край карты отходит от края экрана не больше чем на TACMAP.margin,
    // а если карта по этой стороне меньше экрана — она посередине
    const m = TACMAP.margin / this.ppb, hz = W / 2 / this.ppb - m, hx = H / 2 / this.ppb - m;
    this.cz = Z <= hz * 2 ? Z / 2 : Math.max(hz, Math.min(Z - hz, this.cz));
    this.cx = X <= hx * 2 ? X / 2 : Math.max(hx, Math.min(X - hx, this.cx));

    const ctx = this.ctx, k = this.ppb * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = MINIMAP.outside; // за краем карты — лес, как на миникарте
    ctx.fillRect(0, 0, cw, ch);
    // мир → экран: экран x = f·k·(z − cz) + W/2, экран y = −f·k·(x − cx) + H/2
    ctx.setTransform(0, -f * k, f * k, 0, cw / 2 - f * k * this.cz, ch / 2 + f * k * this.cx);
    ctx.imageSmoothingEnabled = false;
    if (Minimap.terr) ctx.drawImage(Minimap.terr, 0, 0);
    const px = 1 / this.ppb; // один CSS-пиксель в блоках
    // рамка карты
    ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 2 * px;
    ctx.strokeRect(0, 0, X, Z);

    // куда идут бойцы, получившие приказ с карты: пунктир от бойца и крестик в точке
    const mine = this.mine();
    for (const id of [...this.sel]) if (!mine.some((s) => s.id === id)) this.sel.delete(id); // погибшие — из выбора
    ctx.lineWidth = 1.5 * px;
    for (const s of mine) {
      if (s.mode !== 'stay' || !s.mapGo) continue;
      // маршрут: от бойца к его точке, дальше по очереди (Shift+ПКМ); в каждой точке — крестик, последняя — крупнее
      const pts = [s.stay].concat(s.queue || []), p = s.body.pos, on = this.sel.has(s.id);
      ctx.strokeStyle = on ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.3)';
      ctx.setLineDash([4 * px, 4 * px]);
      ctx.beginPath();
      if (Math.hypot(s.stay.x - p.x, s.stay.z - p.z) > 1.5) ctx.moveTo(p.x, p.z); else ctx.moveTo(s.stay.x, s.stay.z);
      for (const t of pts) ctx.lineTo(t.x, t.z);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = on ? '#ffffff' : 'rgba(255,255,255,0.5)';
      pts.forEach((t, i) => {
        const c = (i === pts.length - 1 ? 3 : 2) * px;
        ctx.beginPath(); ctx.moveTo(t.x - c, t.z - c); ctx.lineTo(t.x + c, t.z + c); ctx.moveTo(t.x + c, t.z - c); ctx.lineTo(t.x - c, t.z + c); ctx.stroke();
      });
    }
    // выбранные — белое кольцо; бойцы, которые пойдут за выбранным сержантом, — тонкое
    for (const s of mine) {
      const on = this.sel.has(s.id), L = !on && Soldiers.leaderOf(s), led = L && this.sel.has(L.id);
      if (!on && !led) continue;
      ctx.strokeStyle = on ? '#ffffff' : 'rgba(255,255,255,0.6)'; ctx.lineWidth = (on ? 2 : 1) * px;
      ctx.beginPath(); ctx.arc(s.body.pos.x, s.body.pos.z, (s.sgt ? TACMAP.sgtR + 4 : TACMAP.ring) * px, 0, Math.PI * 2); ctx.stroke();
    }
    // отметка приказа: расходящийся круг на полсекунды
    if (this.ping) {
      const a = (Game.time - this.ping.t) / 0.5;
      if (a >= 1) this.ping = null;
      else {
        ctx.strokeStyle = `rgba(255,255,255,${1 - a})`; ctx.lineWidth = 2 * px;
        ctx.beginPath(); ctx.arc(this.ping.x, this.ping.z, (6 + 14 * a) * px, 0, Math.PI * 2); ctx.stroke();
      }
    }
    // ты и твои рядовые — как на миникарте, но постоянного размера на экране (стрелка «ты» — крупнее)
    Minimap.drawUnits(ctx, TACMAP.unit * px, TACMAP.me * px);

    // дальше — в пикселях экрана (надписи не должны лежать боком вместе с картой)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // сержанты: крупный кружок с номером группы поверх точки
    const many = mine.some((s) => s.sq > 1), R = TACMAP.sgtR;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const s of mine) {
      if (!s.sgt) continue;
      const q = this.toScreen(s.body.pos.x, s.body.pos.z), t = many ? `${s.sq}-${s.ftn}` : `${s.ftn}`;
      ctx.beginPath(); ctx.arc(q.x, q.y, R, 0, Math.PI * 2);
      ctx.fillStyle = s.medic ? '#f2f2f2' : '#ffd23f'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#000'; ctx.stroke();
      ctx.fillStyle = '#000'; ctx.font = `bold ${t.length > 1 ? 10 : 14}px sans-serif`;
      ctx.fillText(t, q.x, q.y + 1);
    }
    // рамка выбора
    if (this.box) {
      const b = this.box;
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1;
      ctx.fillRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
      ctx.strokeRect(Math.min(b.x0, b.x1) + 0.5, Math.min(b.y0, b.y1) + 0.5, Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
    }
  },
};
