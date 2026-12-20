// ============================================================
// tacmap.js — ТАКТИЧЕСКАЯ КАРТА на весь экран (v1.22, просьба владельца). M — открыть/закрыть.
// Первый шаг к «управлению отрядами с карты»: пока только смотреть. Приказы по клику — следующим шагом.
//
// Как устроено:
//  • Картинка местности — та же, что у миникарты и планшета шахеда (Minimap.terr, 1 пиксель = столбец блоков).
//  • Карта лежит боком, как на планшете шахеда: длина карты (z) — по ширине экрана, противник всегда справа.
//    Карты длинные (160×352, 144×864) — стоймя на экране они вышли бы мелкими.
//    Приблизить можно до TACMAP.maxPpb пикселей на блок — на любой карте одинаково крупно (у 864 блоков «вся карта» — ~2 пикселя на блок).
//  • Открыл — видна вся карта. Колесо — приблизить/отдалить к курсору, тянуть мышью или W/A/S/D — двигать.
//  • Пока карта открыта, мышь свободна (как в лавке): ты стоишь, не стреляешь, мир живёт дальше.
//  • На карте только свои: ты (стрелка) и твои рядовые (как на миникарте). Врагов нет.
// Числа — TACMAP в config.js.
// ============================================================

const TacMap = {
  cv: null, ctx: null,
  zoom: 1,          // 1 — вся карта на экране, больше — крупнее
  cx: 0, cz: 0,     // какая точка мира (x, z) — в середине экрана
  ppb: 1,           // CSS-пикселей на блок (считает draw)
  drag: false,

  init() {
    if (this.cv) return;
    this.cv = document.getElementById('tacmap');
    this.ctx = this.cv.getContext('2d');
    // тянуть — двигать карту (любой кнопкой; потом клик без движения станет приказом)
    this.cv.addEventListener('mousedown', (e) => { this.drag = true; e.preventDefault(); });
    addEventListener('mouseup', () => (this.drag = false));
    this.cv.addEventListener('mousemove', (e) => {
      if (!this.drag) return;
      this.pan(e.movementX, e.movementY);
    });
    this.cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? TACMAP.wheel : 1 / TACMAP.wheel);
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
    this.zoom = 1;                                 // каждый раз — вся карта
    this.cx = WORLD.X / 2; this.cz = WORLD.Z / 2;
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

  // Поворот карты: f = 1 у красных (противник на +z — справа), −1 у синих
  f() { return (Game.myTeam || 0) === 0 ? 1 : -1; },

  // Экран (CSS-пиксели) → мир (x, z). Красные: экран x растёт с z, экран y растёт при убывании x
  toWorld(sx, sy) {
    const f = this.f(), dx = sx - innerWidth / 2, dy = sy - innerHeight / 2;
    return { x: this.cx - f * dy / this.ppb, z: this.cz + f * dx / this.ppb };
  },

  // Сдвинуть карту на столько пикселей экрана (карта едет за мышью)
  pan(dx, dy) {
    const f = this.f();
    this.cz -= f * dx / this.ppb;
    this.cx += f * dy / this.ppb;
  },

  // Приблизить в k раз так, чтобы точка под курсором осталась на месте
  zoomAt(sx, sy, k) {
    const w = this.toWorld(sx, sy);
    this.zoom = Math.max(1, Math.min(Math.max(1, TACMAP.maxPpb / this.fit()), this.zoom * k));
    this.ppb = this.fit() * this.zoom;
    const f = this.f(), dx = sx - innerWidth / 2, dy = sy - innerHeight / 2;
    this.cz = w.z - f * dx / this.ppb;
    this.cx = w.x + f * dy / this.ppb;
  },

  // Пикселей на блок, когда видна вся карта
  fit() { return Math.min(innerWidth * TACMAP.fill / WORLD.Z, innerHeight * TACMAP.fill / WORLD.X); },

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
    const cv = this.cv, W = innerWidth, H = innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    const X = WORLD.X, Z = WORLD.Z, f = this.f();
    this.ppb = this.fit() * this.zoom;
    // не даём увести карту за край: край карты отходит от края экрана не больше чем на TACMAP.margin
    // (иначе база у самого торца не приближается к курсору), а если карта меньше экрана — она по середине
    const m = TACMAP.margin / this.ppb, hz = W / 2 / this.ppb - m, hx = H / 2 / this.ppb - m;
    this.cz = Z <= hz * 2 ? Z / 2 : Math.max(hz, Math.min(Z - hz, this.cz));
    this.cx = X <= hx * 2 ? X / 2 : Math.max(hx, Math.min(X - hx, this.cx));

    const ctx = this.ctx, k = this.ppb * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = TACMAP.bg;
    ctx.fillRect(0, 0, cw, ch);
    // мир → экран: экран x = f·k·(z − cz) + W/2, экран y = −f·k·(x − cx) + H/2
    ctx.setTransform(0, -f * k, f * k, 0, cw / 2 - f * k * this.cz, ch / 2 + f * k * this.cx);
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
