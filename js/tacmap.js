// ============================================================
// tacmap.js — БОЛЬШАЯ КАРТА (v1.26, просьба владельца). M — открыть/закрыть.
// Первый шаг к «управлению отрядами с карты»: пока только смотреть. Приказы по клику — следующим шагом.
//
// Как устроено:
//  • Квадратное окно посередине экрана (v1.26, владелец: «как обычная карта, квадратная», а не боком).
//    Повёрнута как миникарта: противник всегда СВЕРХУ.
//  • Картинка местности — та же, что у миникарты и планшета шахеда (Minimap.terr, 1 пиксель = столбец блоков).
//  • Карты длинные (160×352, 144×864): целиком в квадрат «Малая Токмачка» влезает только по ~1 пикселю на блок.
//    Поэтому открывается вокруг тебя (TACMAP.openPpb пикселей на блок), колесом можно отдалить до всей карты
//    или приблизить до TACMAP.maxPpb. Тянуть мышью или W/A/S/D — двигать.
//  • Пока карта открыта, мышь свободна (как в лавке): ты стоишь, не стреляешь, мир живёт дальше.
//  • На карте только свои: ты (стрелка) и твои рядовые (как на миникарте). Врагов нет.
// Числа — TACMAP в config.js.
// ============================================================

const TacMap = {
  cv: null, ctx: null,
  S: 1,             // сторона квадрата, CSS-пикселей
  ppb: 1,           // CSS-пикселей на блок
  cx: 0, cz: 0,     // какая точка мира (x, z) — в середине квадрата
  drag: false,

  init() {
    if (this.cv) return;
    this.cv = document.getElementById('tacmap');
    this.ctx = this.cv.getContext('2d');
    // тянуть — двигать карту (любой кнопкой; потом клик без движения станет приказом)
    this.cv.addEventListener('mousedown', (e) => { this.drag = true; e.preventDefault(); });
    addEventListener('mouseup', () => (this.drag = false));
    addEventListener('mousemove', (e) => { if (this.drag && Game.mapOpen) this.pan(e.movementX, e.movementY); });
    this.cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = this.cv.getBoundingClientRect();
      this.zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? TACMAP.wheel : 1 / TACMAP.wheel);
    }, { passive: false });
  },

  // Можно ли открыть сейчас
  canOpen() {
    return App.started && Game.phase !== 'end' && Input.locked && !Game.panelOpen() && !Drone.piloting() && !Car.driving;
  },

  open() {
    if (!this.canOpen()) return;
    this.init();
    if (typeof Shahed !== 'undefined') Shahed.closeTablet();
    Game.mapOpen = true;
    this.size();
    this.ppb = Math.max(this.fit(), Math.min(TACMAP.openPpb, TACMAP.maxPpb)); // вокруг тебя, а не вся карта
    this.cx = App.player.pos.x; this.cz = App.player.pos.z;
    this.drag = false;
    this.cv.hidden = false;
    document.exitPointerLock();
    Sound.play('click');
    Minimap.refresh();
    this.draw();
  },

  close(relock = true) {
    if (!Game.mapOpen) return;
    Game.mapOpen = false;
    this.drag = false;
    if (this.cv) this.cv.hidden = true;
    if (relock) App.lock();
  },

  toggle() { if (Game.mapOpen) this.close(); else this.open(); },

  // Поворот, как у миникарты: g = −1 у красных (их противник на +z — сверху), 1 у синих.
  // Квадрат: x квадрата = g·(x − cx)·ppb + S/2, y квадрата = g·(z − cz)·ppb + S/2
  g() { return (Game.myTeam || 0) === 0 ? -1 : 1; },

  // Точка в квадрате (CSS-пиксели от его левого верхнего угла) → мир (x, z)
  toWorld(sx, sy) {
    const g = this.g();
    return { x: this.cx + g * (sx - this.S / 2) / this.ppb, z: this.cz + g * (sy - this.S / 2) / this.ppb };
  },

  // Сдвинуть карту на столько пикселей (карта едет за мышью)
  pan(dx, dy) {
    const g = this.g();
    this.cx -= g * dx / this.ppb;
    this.cz -= g * dy / this.ppb;
  },

  // Приблизить в k раз так, чтобы точка под курсором осталась на месте
  zoomAt(sx, sy, k) {
    const w = this.toWorld(sx, sy), g = this.g();
    this.ppb = Math.max(this.fit(), Math.min(TACMAP.maxPpb, this.ppb * k));
    this.cx = w.x - g * (sx - this.S / 2) / this.ppb;
    this.cz = w.z - g * (sy - this.S / 2) / this.ppb;
  },

  // Сторона квадрата — по меньшей стороне окна браузера
  size() { this.S = Math.round(Math.min(innerWidth, innerHeight) * TACMAP.fill); },

  // Пикселей на блок, когда в квадрат влезает вся карта (отдалить сильнее нельзя)
  fit() { return this.S / Math.max(WORLD.X, WORLD.Z); },

  // Каждый кадр (main.js)
  update(dt) {
    if (!Game.mapOpen) return;
    if (!App.started || Game.phase === 'end' || Drone.piloting() || Car.driving) { this.close(false); return; }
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
    this.size();
    const cv = this.cv, S = this.S, dpr = Math.min(2, window.devicePixelRatio || 1), cs = Math.round(S * dpr);
    if (cv.width !== cs) { cv.width = cv.height = cs; cv.style.width = cv.style.height = S + 'px'; }
    const X = WORLD.X, Z = WORLD.Z, g = this.g();
    this.ppb = Math.max(this.fit(), Math.min(TACMAP.maxPpb, this.ppb)); // окно браузера могли изменить
    // не даём увести карту за край: край карты отходит от края квадрата не больше чем на TACMAP.margin,
    // а если карта по этой стороне меньше квадрата — она посередине
    const h = (S / 2 - TACMAP.margin) / this.ppb;
    this.cx = X <= h * 2 ? X / 2 : Math.max(h, Math.min(X - h, this.cx));
    this.cz = Z <= h * 2 ? Z / 2 : Math.max(h, Math.min(Z - h, this.cz));

    const ctx = this.ctx, k = this.ppb * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = MINIMAP.outside; // за краем карты — лес, как на миникарте
    ctx.fillRect(0, 0, cs, cs);
    ctx.setTransform(g * k, 0, 0, g * k, cs / 2 - g * k * this.cx, cs / 2 - g * k * this.cz);
    ctx.imageSmoothingEnabled = false;
    if (Minimap.terr) ctx.drawImage(Minimap.terr, 0, 0);
    const px = 1 / this.ppb; // один CSS-пиксель в блоках
    // рамка карты
    ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 2 * px;
    ctx.strokeRect(0, 0, X, Z);
    // ты и твои рядовые — как на миникарте, но постоянного размера на экране (стрелка «ты» — крупнее)
    Minimap.drawUnits(ctx, TACMAP.unit * px, TACMAP.me * px);
  },
};
