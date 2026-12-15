// ============================================================
// minimap.js — МИНИКАРТА справа снизу (v1.04, решение владельца)
// Только местность (вид сверху) и СВОИ: ты (стрелка) и твои рядовые (точки). Врагов на ней нет.
// Карта повёрнута так, что противник всегда сверху (у красных вверх — +z, у синих — −z).
// Местность рисуется один раз в маленькую картинку «1 пиксель = 1 столбец блоков»; когда блок
// ставят или ломают, перерисовывается только этот столбец (World.set сообщает сюда через onSet).
// ============================================================

// Числа — MINIMAP в config.js
const Minimap = {
  canvas: null, ctx: null,
  terr: null, tctx: null, img: null, // картинка местности WORLD.X × WORLD.Z
  heights: null,                     // высота верхнего блока каждого столбца
  colors: {},                        // цвет блока сверху (средний цвет его верхней картинки из атласа)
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

  // Средний цвет верхней картинки блока (r, g, b от 0 до 255)
  colorOf(t) {
    if (this.colors[t]) return this.colors[t];
    let c = [120, 120, 120];
    const info = BLOCKS[t], tile = info && info.tiles && info.tiles[0];
    if (tile !== undefined && TILE_INDEX[tile] !== undefined && App.atlas) {
      const d = App.atlas.canvas.getContext('2d').getImageData(TILE_INDEX[tile] * TILE, 0, TILE, TILE).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 100) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      if (n) c = [r / n, g / n, b / n];
    }
    return (this.colors[t] = c);
  },

  // Самый верхний видимый блок столбца: [тип, высота]. Чаща по краю невидима — её пропускаем
  top(x, z) {
    const w = this.world;
    for (let y = WORLD.Y - 1; y > 0; y--) {
      const t = w.get(x, y, z);
      if (t !== B.AIR && t !== B.THICKET) return [t, y];
    }
    return [B.AIR, 0];
  },

  // Посчитать столбец и записать его пиксель. Тень от соседа «сверху на карте»: выше соседа — светлее, ниже — темнее
  paint(x, z) {
    const i = x + z * WORLD.X, h = this.heights[i];
    const [t] = this.top(x, z);
    const c = this.colorOf(t);
    const zn = Math.min(WORLD.Z - 1, z + 1), hn = this.heights[x + zn * WORLD.X];
    const k = Math.max(0.55, Math.min(1.45, 1 + (h - hn) * 0.12 + (h - 20) * 0.012));
    const d = this.img.data, p = i * 4;
    d[p] = Math.min(255, c[0] * k); d[p + 1] = Math.min(255, c[1] * k); d[p + 2] = Math.min(255, c[2] * k); d[p + 3] = 255;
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
    this.dirtyFlag = new Uint8Array(X * Z);
    this.dirtyList = [];
    for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) this.heights[x + z * X] = this.top(x, z)[1];
    for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) this.paint(x, z);
    this.tctx.putImageData(this.img, 0, 0);
    this.need = false;
  },

  // Перерисовать изменённые столбцы (и соседа ниже — у него поменялась тень)
  flush() {
    if (!this.dirtyList.length) return;
    for (const i of this.dirtyList) {
      const x = i % WORLD.X, z = (i - x) / WORLD.X;
      this.heights[i] = this.top(x, z)[1];
      this.dirtyFlag[i] = 0;
    }
    for (const i of this.dirtyList) {
      const x = i % WORLD.X, z = (i - x) / WORLD.X;
      this.paint(x, z);
      if (z > 0) this.paint(x, z - 1);
    }
    this.dirtyList = [];
    this.tctx.putImageData(this.img, 0, 0);
  },

  // Превью карты для меню (v1.05): квадрат size×size блоков из середины карты, красные внизу.
  // Что не влезло по ширине — тёмный лес. Вызывает tools/make_previews.js после buildMap; в игре не используется.
  snapshot(size) {
    this.full();
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#1f2a1c';
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;
    // поворот на 180°, как у красных на миникарте: +z (к синим) вверх
    ctx.translate(size / 2, size / 2);
    ctx.rotate(Math.PI);
    ctx.drawImage(this.terr, -WORLD.X / 2, -WORLD.Z / 2);
    return cv;
  },

  update(dt) {
    if (!this.canvas) {
      this.canvas = document.getElementById('minimap');
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext('2d');
      this.canvas.style.width = this.canvas.style.height = MINIMAP.size + 'px';
    }
    // во время полёта дрона (свой экран) и после конца матча — не показываем
    const show = App.started && Game.phase !== 'end' && !(typeof Drone !== 'undefined' && Drone.piloting());
    this.canvas.hidden = !show;
    if (!show) return;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 1 / MINIMAP.fps;
    if (this.need) this.full(); else this.flush();
    this.draw();
  },

  draw() {
    const cv = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1), S = Math.round(MINIMAP.size * dpr);
    if (cv.width !== S) { cv.width = S; cv.height = S; }
    const ctx = this.ctx, P = App.player, team = Game.myTeam || 0;
    const k = S / MINIMAP.blocks;                 // пикселей на блок
    const rot = team === 0 ? Math.PI : 0;         // красные: +z вверх (поворот на 180°), синие: −z вверх
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1d211c';
    ctx.fillRect(0, 0, S, S);
    // мир → экран: сдвиг к игроку, масштаб, поворот
    ctx.setTransform(1, 0, 0, 1, S / 2, S / 2);
    ctx.rotate(rot);
    ctx.scale(k, k);
    ctx.translate(-P.pos.x, -P.pos.z);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.terr, 0, 0);

    // свои рядовые: точки (сержант — крупнее с белой обводкой, медик — с красным крестиком)
    const r = 1.1;
    for (const s of Soldiers.list) {
      if (!s.mine || !s.alive) continue;
      const p = s.body.pos;
      ctx.beginPath();
      ctx.arc(p.x, p.z, s.sgt ? r * 1.35 : r, 0, Math.PI * 2);
      ctx.fillStyle = s.medic ? '#f2f2f2' : '#ffd23f';
      ctx.fill();
      ctx.lineWidth = 0.35;
      ctx.strokeStyle = s.sgt ? '#ffffff' : '#000000';
      ctx.stroke();
      if (s.medic) {
        ctx.fillStyle = '#d42020';
        ctx.fillRect(p.x - 0.5, p.z - 0.15, 1, 0.3);
        ctx.fillRect(p.x - 0.15, p.z - 0.5, 0.3, 1);
      }
    }

    // ты: стрелка цвета команды, острый конец — куда смотришь
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = -fz, rz = fx, a = 2.2;
    const x = P.pos.x, z = P.pos.z;
    ctx.beginPath();
    ctx.moveTo(x + fx * a, z + fz * a);
    ctx.lineTo(x - fx * a * 0.7 + rx * a * 0.75, z - fz * a * 0.7 + rz * a * 0.75);
    ctx.lineTo(x - fx * a * 0.35, z - fz * a * 0.35);
    ctx.lineTo(x - fx * a * 0.7 - rx * a * 0.75, z - fz * a * 0.7 - rz * a * 0.75);
    ctx.closePath();
    ctx.fillStyle = TEAMS[team].css;
    ctx.fill();
    ctx.lineWidth = 0.45;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  },
};
