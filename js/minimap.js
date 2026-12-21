// ============================================================
// minimap.js — МИНИКАРТА справа снизу (v1.04, решение владельца)
// Местность и СВОИ: ты (стрелка), твои рядовые (точки), твои FPV-дроны и шахеды (v1.45, drawAir) + враги, которых видят твои бойцы (v1.42).
// Карта повёрнута так, что противник всегда сверху (у красных вверх — +z, у синих — −z).
// Местность рисуется один раз в маленькую картинку «1 пиксель = 1 столбец блоков» (v1.17 — своя палитра,
// сглаженная земля, края крыш и тени домов: чтобы была карта, а не рябь); когда блок
// ставят или ломают, перерисовывается только этот столбец (World.set сообщает сюда через onSet).
// ============================================================

// Числа — MINIMAP в config.js
const Minimap = {
  canvas: null, ctx: null,
  terr: null, tctx: null, img: null, // картинка местности WORLD.X × WORLD.Z
  heights: null,                     // высота верхнего блока каждого столбца
  types: null,                      // тип верхнего блока каждого столбца
  dirtyFlag: null, dirtyList: [],    // столбцы, которые надо перерисовать
  need: true,                        // карта построена заново — перерисовать всё
  t: 0,

  // Вызывается в конце buildMap: карта новая — местность нарисуем заново при первом показе
  build(world) {
    this.need = true;
    this.world = world;
    world.onSet = (x, z) => this.mark(x, z);
  },

  mark(x, z) {
    if (this.need || !this.dirtyFlag) return; // всё равно перерисуем целиком
    const i = x + z * WORLD.X;
    if (this.dirtyFlag[i]) return;
    this.dirtyFlag[i] = 1;
    this.dirtyList.push(i);
  },

  // Цвет блока на карте (v1.17): своя ровная палитра, как на тактической карте, а не средний цвет текстуры —
  // иначе каждая клетка земли среди травы давала крапинку и карта рябила. Числа — MINIMAP.colors в config.js
  colorOf(t) {
    const c = MINIMAP.colors[t];
    return c || MINIMAP.colors.other;
  },

  // Земля (трава, грунт, грязь): её сглаживаем с соседями, чтобы пятна были мягкими, а не крапинками
  isGround(t) { return MINIMAP.ground.includes(t); },

  // Самый верхний видимый блок столбца: [тип, высота]. Чаща по краю невидима — её пропускаем
  top(x, z) {
    const w = this.world;
    for (let y = WORLD.Y - 1; y > 0; y--) {
      const t = w.get(x, y, z);
      if (t !== B.AIR && t !== B.THICKET) return [t, y];
    }
    return [B.AIR, 0];
  },

  // Записать тип и высоту столбца
  sample(i) {
    const x = i % WORLD.X, z = (i - x) / WORLD.X;
    const [t, y] = this.top(x, z);
    this.types[i] = t; this.heights[i] = y;
  },

  // Пиксель столбца: цвет блока (земля — в среднем с соседней землёй), светлее чем выше,
  // тёмный край у крыши (сосед ниже на 2+ блока) и тень от высоких соседей (свет падает от −x −z)
  paint(x, z) {
    const X = WORLD.X, Z = WORLD.Z, M = MINIMAP;
    const i = x + z * X, h = this.heights[i], t = this.types[i];
    let r, g, b;
    if (this.isGround(t)) {
      r = g = b = 0; let n = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, zz = z + dz;
        if (xx < 0 || zz < 0 || xx >= X || zz >= Z) continue;
        const j = xx + zz * X, tj = this.types[j];
        if (!this.isGround(tj) || Math.abs(this.heights[j] - h) > 1) continue;
        const c = this.colorOf(tj), wgt = dx || dz ? 1 : 2; // свой цвет весит больше
        r += c[0] * wgt; g += c[1] * wgt; b += c[2] * wgt; n += wgt;
      }
      r /= n; g /= n; b /= n;
    } else [r, g, b] = this.colorOf(t);
    let k = 1 + (h - M.groundY) * M.heightLight;
    // край крыши/стены: рядом обрыв вниз
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, zz = z + dz;
      if (xx < 0 || zz < 0 || xx >= X || zz >= Z) continue;
      if (h - this.heights[xx + zz * X] >= 2) { k *= M.edge; break; }
    }
    // тень: кто-то выше по диагонали к свету заслоняет
    for (let d = 1; d <= M.shadowLen; d++) {
      const xx = x - d, zz = z - d;
      if (xx < 0 || zz < 0) break;
      if (this.heights[xx + zz * X] - h >= d + 1) { k *= M.shadow; break; }
    }
    k = Math.max(0.35, Math.min(1.5, k));
    const dd = this.img.data, p = i * 4;
    dd[p] = Math.min(255, r * k); dd[p + 1] = Math.min(255, g * k); dd[p + 2] = Math.min(255, b * k); dd[p + 3] = 255;
  },

  // Нарисовать всю местность заново
  full() {
    const X = WORLD.X, Z = WORLD.Z;
    if (!this.terr || this.terr.width !== X || this.terr.height !== Z) {
      this.terr = document.createElement('canvas');
      this.terr.width = X; this.terr.height = Z;
      this.tctx = this.terr.getContext('2d');
      this.img = this.tctx.createImageData(X, Z);
    }
    this.heights = new Uint8Array(X * Z);
    this.types = new Uint8Array(X * Z);
    this.dirtyFlag = new Uint8Array(X * Z);
    this.dirtyList = [];
    for (let i = 0; i < X * Z; i++) this.sample(i);
    for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) this.paint(x, z);
    this.tctx.putImageData(this.img, 0, 0);
    this.need = false;
  },

  // Перерисовать изменённые столбцы и соседей вокруг: у них поменялись сглаживание, край и тень
  flush() {
    if (!this.dirtyList.length) return;
    const X = WORLD.X, Z = WORLD.Z, L = MINIMAP.shadowLen, todo = new Set();
    for (const i of this.dirtyList) {
      this.sample(i);
      this.dirtyFlag[i] = 0;
      const x = i % X, z = (i - x) / X;
      for (let zz = Math.max(0, z - 1); zz <= Math.min(Z - 1, z + L); zz++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(X - 1, x + L); xx++) todo.add(xx + zz * X);
    }
    for (const j of todo) { const x = j % X; this.paint(x, (j - x) / X); }
    this.dirtyList = [];
    this.tctx.putImageData(this.img, 0, 0);
  },

  update(dt) {
    if (!this.canvas) {
      this.canvas = document.getElementById('minimap');
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext('2d');
      this.canvas.style.width = this.canvas.style.height = MINIMAP.size + 'px';
    }
    // во время полёта дрона (свой экран) и после конца матча — не показываем
    // и пока открыта большая карта (M, tacmap.js) — она закрывает весь экран
    const show = App.started && Game.phase !== 'end' && !Game.mapOpen && !(typeof Drone !== 'undefined' && Drone.piloting());
    this.canvas.hidden = !show;
    if (!show) return;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 1 / MINIMAP.fps;
    this.refresh();
    this.draw();
  },

  // Местность — в порядок: вся заново (новая карта) или только изменённые столбцы. Зовут миникарта и большая карта
  refresh() { if (this.need) this.full(); else this.flush(); },

  draw() {
    const cv = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1), S = Math.round(MINIMAP.size * dpr);
    if (cv.width !== S) { cv.width = S; cv.height = S; }
    const ctx = this.ctx, P = App.player, team = Game.myTeam || 0;
    const k = S / MINIMAP.blocks;                 // пикселей на блок
    const rot = team === 0 ? Math.PI : 0;         // красные: +z вверх (поворот на 180°), синие: −z вверх
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = MINIMAP.outside; // за краем карты — лес, а не чёрная пустота
    ctx.fillRect(0, 0, S, S);
    // мир → экран: сдвиг к игроку, масштаб, поворот
    ctx.setTransform(1, 0, 0, 1, S / 2, S / 2);
    ctx.rotate(rot);
    ctx.scale(k, k);
    ctx.translate(-P.pos.x, -P.pos.z);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.terr, 0, 0);
    this.drawUnits(ctx, 1);
  },

  // Свои на карте (в координатах мира): рядовые и ты. u — размер значков в блоках (миникарта — 1,
  // большая карта — столько, чтобы на экране значки были одного размера при любом приближении), me — то же для стрелки «ты»
  drawUnits(ctx, u, me = u) {
    const P = App.player, team = Game.myTeam || 0;
    if (typeof Points !== 'undefined') Points.drawMap(ctx, u); // захват точек (v1.58): точки под значками бойцов
    // враги, которых видят твои бойцы (v1.42, Soldiers.spotted): красные точки; потеряли из виду — бледнеет там, где видели
    for (const v of Soldiers.spotted.values()) {
      const age = Game.time - v.t;
      ctx.globalAlpha = age < SPOT.every * 2 ? 1 : Math.max(0.25, 1 - age / SPOT.keep);
      ctx.beginPath();
      ctx.arc(v.x, v.z, 1.1 * u, 0, Math.PI * 2);
      ctx.fillStyle = '#ff3b30';
      ctx.fill();
      ctx.lineWidth = 0.35 * u;
      ctx.strokeStyle = '#000000';
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // свои рядовые: точки (сержант — крупнее с белой обводкой, медик — с красным крестиком)
    const r = 1.1 * u;
    for (const s of Soldiers.list) {
      if (!s.mine || !s.alive) continue;
      const p = s.body.pos;
      ctx.beginPath();
      ctx.arc(p.x, p.z, s.sgt ? r * 1.35 : r, 0, Math.PI * 2);
      ctx.fillStyle = s.medic ? '#f2f2f2' : '#ffd23f';
      ctx.fill();
      ctx.lineWidth = 0.35 * u;
      ctx.strokeStyle = s.sgt ? '#ffffff' : '#000000';
      ctx.stroke();
      if (s.medic) {
        ctx.fillStyle = '#d42020';
        ctx.fillRect(p.x - 0.5 * u, p.z - 0.15 * u, u, 0.3 * u);
        ctx.fillRect(p.x - 0.15 * u, p.z - 0.5 * u, 0.3 * u, u);
      }
    }

    this.drawAir(ctx, u);

    // ты: стрелка цвета команды, острый конец — куда смотришь
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = -fz, rz = fx, a = 2.2 * me;
    const x = P.pos.x, z = P.pos.z;
    ctx.beginPath();
    ctx.moveTo(x + fx * a, z + fz * a);
    ctx.lineTo(x - fx * a * 0.7 + rx * a * 0.75, z - fz * a * 0.7 + rz * a * 0.75);
    ctx.lineTo(x - fx * a * 0.35, z - fz * a * 0.35);
    ctx.lineTo(x - fx * a * 0.7 - rx * a * 0.75, z - fz * a * 0.7 - rz * a * 0.75);
    ctx.closePath();
    ctx.fillStyle = TEAMS[team].css;
    ctx.fill();
    ctx.lineWidth = 0.45 * me;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  },

  // Свои в воздухе (v1.45): FPV-дроны (твой и твоих операторов БПЛА) — крестик-квадрокоптер,
  // шахеды — треугольник носом по курсу + пунктир до точки удара и крестик-цель. Чужих не рисуем.
  drawAir(ctx, u) {
    const fill = '#ffd23f', line = '#000000';
    // шахеды
    if (typeof Shahed !== 'undefined') for (const s of Shahed.mine) {
      const x = s.pos.x, z = s.pos.z, t = s.aim || s.to; // куда целился (v1.50), настоящую точку падения не выдаём
      // путь до цели и сама цель
      ctx.setLineDash([1.2 * u, 1.2 * u]);
      ctx.lineWidth = 0.3 * u;
      ctx.strokeStyle = 'rgba(255,210,63,0.75)';
      ctx.beginPath(); ctx.moveTo(x, z); ctx.lineTo(t.x, t.z); ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 0.4 * u;
      ctx.strokeStyle = '#ff3b30';
      const c = 1.3 * u;
      ctx.beginPath();
      ctx.moveTo(t.x - c, t.z - c); ctx.lineTo(t.x + c, t.z + c);
      ctx.moveTo(t.x + c, t.z - c); ctx.lineTo(t.x - c, t.z + c);
      ctx.stroke();
      ctx.lineWidth = 0.3 * u; ctx.strokeStyle = 'rgba(255,59,48,0.7)'; // круг разброса — упадёт где-то в нём
      ctx.beginPath(); ctx.arc(t.x, t.z, SHAHED.spread, 0, Math.PI * 2); ctx.stroke();
      // сам шахед — треугольник-крыло носом по курсу
      const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), rx = -fz, rz = fx, a = 2.4 * u;
      ctx.beginPath();
      ctx.moveTo(x + fx * a, z + fz * a);
      ctx.lineTo(x - fx * a * 0.6 + rx * a * 0.9, z - fz * a * 0.6 + rz * a * 0.9);
      ctx.lineTo(x - fx * a * 0.6 - rx * a * 0.9, z - fz * a * 0.6 - rz * a * 0.9);
      ctx.closePath();
      ctx.fillStyle = fill; ctx.fill();
      ctx.lineWidth = 0.35 * u; ctx.strokeStyle = line; ctx.stroke();
    }
    // FPV-дроны: косой крестик с кружками-винтами
    if (typeof Drone === 'undefined') return;
    const list = Drone.bots.filter((b) => !b.foe);
    if (Drone.mine) list.push(Drone.mine);
    for (const d of list) {
      const x = d.pos.x, z = d.pos.z, a = 1.2 * u, r = 0.6 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - a, z - a); ctx.lineTo(x + a, z + a);
      ctx.moveTo(x + a, z - a); ctx.lineTo(x - a, z + a);
      ctx.lineWidth = 0.75 * u; ctx.strokeStyle = line; ctx.stroke();
      ctx.lineWidth = 0.35 * u; ctx.strokeStyle = fill; ctx.stroke();
      ctx.lineCap = 'butt';
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.beginPath(); ctx.arc(x + sx * a, z + sz * a, r, 0, Math.PI * 2);
        ctx.fillStyle = fill; ctx.fill();
        ctx.lineWidth = 0.2 * u; ctx.strokeStyle = line; ctx.stroke();
      }
    }
  },
};
