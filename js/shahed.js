// ============================================================
// shahed.js — ШАХЕД (v1.16, просьба владельца)
// Дальний дрон-камикадзе с треугольным крылом: дорогой, медленный, громкий, но взрыв — огненный шар,
// который сносит шар блоков (в разы больше РПГ) и ломает всё: кровать, сундук, генератор, машины рядом.
//
// Как это устроено:
//  • Шахед в руке = планшет (Game.interact → Shahed.handle). ПКМ — открыть/закрыть карту на планшете
//    (P.tablet: ты стоишь, мышь двигает точку на карте). ЛКМ на карте — пуск в эту точку.
//  • Взлетает над своей базой (MAP.spawns), набирает высоту над крышами на пути (SHAHED.alt) и летит
//    к точке по прямой; близко — пикирует в неё. Рулить нельзя, связь не нужна.
//  • Столкновения — Drone.sweep (как у FPV: блок, соперник, бот, рядовой, машина) — врезался, взрыв.
//  • Взрыв — explode: шар блоков cellsAt, кровати и сундуки — через обычные правила (destroyBed, breakBlock —
//    у соперника срабатывают сообщения 'bed' и 'block'), машины в SHAHED.carR — Car.directHit,
//    урон людям — Game.rocketBoom(..., blast) с большим радиусом и огненным шаром (boomFx big).
//  • Сбить: SHAHED.hp попаданий. Пуля соперника → 'fpvHit' (как у FPV-дрона) → Shahed.shotDown.
//  • Сеть: 'shd' — где мой шахед (p, y — курс, pt — тангаж), взрыв — обычный 'boom' (с big: 1).
// Все числа — SHAHED в config.js.
// ============================================================

const Shahed = {
  mine: [],            // мои шахеды в полёте
  others: new Map(),   // шахеды соперника: id → { m, pos, tp, yaw, ty, pitch, tpt, seen, buzz }
  tablet: false,       // открыта карта на планшете
  aim: null,           // куда целимся: { x, z } (клетка карты)
  cv: null, ctx: null,

  // ---------- Модель: треугольное крыло, узкий корпус, кили на концах крыльев, толкающий винт сзади ----------
  // Нос — к −z (как у всех моделей в игре). Размах ~2.5 блока, длина ~2.2.
  buildModel(team) {
    const g = new THREE.Group();
    const mat = (c) => new THREE.MeshBasicMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x, y, z); g.add(m); return m; };
    const BODY = 0xa9aaa2, WING = 0xb9bab2, DARK = 0x6e6f69;
    box(0.26, 0.24, 1.9, BODY, 0, 0, 0.05);             // корпус
    box(0.2, 0.18, 0.22, DARK, 0, -0.01, -0.98);        // нос (боевая часть)
    box(0.1, 0.1, 0.1, 0x3a3b38, 0, -0.01, -1.12);       // кончик носа
    // крыло-треугольник: полосы, к носу всё уже (размах от 2.5 у хвоста до 0.5 у середины корпуса)
    const N = 8;
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1);                              // 0 — хвост, 1 — ближе к носу
      const span = 2.5 - 2.0 * k, z = 0.85 - 1.15 * k;
      box(span, 0.045, 0.17, i % 2 ? WING : 0xb2b3ab, 0, -0.04, z);
    }
    for (const s of [1, -1]) {
      box(0.04, 0.42, 0.34, BODY, s * 1.24, 0.12, 0.8);   // киль на конце крыла
      box(0.045, 0.06, 0.1, team >= 0 ? TEAMS[team].color : 0xdddddd, s * 1.24, 0.3, 0.92); // огонёк цвета команды
    }
    box(0.22, 0.2, 0.16, DARK, 0, 0, 1.05);              // мотор сзади
    const prop = new THREE.Group();                       // толкающий винт (крутится вокруг оси полёта)
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.07, 0.03), mat(0x2a2b28));
    prop.add(blade);
    prop.position.set(0, 0, 1.16);
    g.add(prop);
    g.userData.prop = prop;
    return g;
  },

  // ---------- Планшет в руке: ПКМ — карта, ЛКМ — пуск ----------
  // Вызывает Game.interact каждый кадр, пока шахед в руке и можно действовать
  handle() {
    if (Input.mouseRightPressed) { if (this.tablet) this.closeTablet(); else this.openTablet(); return; }
    if (!this.tablet) return;
    // мышь двигает точку (пиксели экрана → блоки карты). Карта лежит боком (v1.17): противник всегда справа,
    // мышь вправо — к противнику (по z), вверх-вниз — поперёк карты (по x)
    const f = Game.myTeam === 0 ? 1 : -1, s = 1 / (this.ppb || 2);
    this.aim.z = Math.max(1, Math.min(WORLD.Z - 2, this.aim.z + f * Input.dx * s));
    this.aim.x = Math.max(1, Math.min(WORLD.X - 2, this.aim.x - f * Input.dy * s));
    if (Input.mouseLeftPressed) this.launch();
    this.draw();
  },

  openTablet() {
    const P = App.player;
    if (!this.aim) { // первый раз — точка в 80 блоках впереди, к противнику
      const sp = MAP.spawns[Game.myTeam];
      this.aim = { x: sp.x, z: sp.z + (Game.myTeam === 0 ? 1 : -1) * 80 };
    }
    this.tablet = true;
    P.tablet = true; // тело стоит, мышь — у планшета (player.js)
    if (!this.cv) {
      this.cv = document.createElement('canvas');
      this.cv.id = 'shahedMap';
      Object.assign(this.cv.style, { position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: 20,
        border: '10px solid #1c1e1b', borderRadius: '12px', boxShadow: '0 0 0 2px #3a3d38, 0 10px 40px rgba(0,0,0,0.6)',
        background: '#1d211c', imageRendering: 'pixelated', pointerEvents: 'none' });
      document.body.appendChild(this.cv);
      this.ctx = this.cv.getContext('2d');
    }
    this.cv.hidden = false;
    Sound.play('click');
    this.draw();
  },

  closeTablet() {
    if (!this.tablet) return;
    this.tablet = false;
    if (App.player) App.player.tablet = false;
    if (this.cv) this.cv.hidden = true;
  },

  // Карта на планшете (боком, противник справа — v1.17): вся местность (картинка миникарты), твоя база, ты, твои шахеды, линия полёта и точка с кругом взрыва
  draw() {
    if (!this.cv || !Minimap.terr) return;
    const X = WORLD.X, Z = WORLD.Z, dpr = Math.min(2, window.devicePixelRatio || 1);
    // карта лежит боком (v1.17): длина карты (z) — по ширине экрана, ширина (x) — по высоте. Так она вдвое крупнее
    const ppb = Math.min(innerWidth * SHAHED.mapWide / Z, innerHeight * SHAHED.mapSize / X); // CSS-пикселей на блок
    this.ppb = ppb;
    const w = Math.round(Z * ppb), h = Math.round(X * ppb);
    if (this.cv.width !== Math.round(w * dpr) || this.cv.height !== Math.round(h * dpr)) { this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px'; }
    const ctx = this.ctx, k = ppb * dpr, team = Game.myTeam || 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    // мир → экран: противник справа. Красные: экран x = z, экран y = X − x (миникарта, повёрнутая на 90° по часовой);
    // синие: экран x = Z − z, экран y = x
    if (team === 0) ctx.setTransform(0, -k, k, 0, 0, X * k);
    else ctx.setTransform(0, k, -k, 0, Z * k, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(Minimap.terr, 0, 0);
    const lw = 1.2 / ppb; // толщина линии ~1 пиксель
    const sp = MAP.spawns[team], P = App.player.pos;
    // линия полёта: от базы к точке
    ctx.strokeStyle = 'rgba(255,220,120,0.8)'; ctx.lineWidth = lw * 1.5; ctx.setLineDash([4 / ppb, 4 / ppb]);
    ctx.beginPath(); ctx.moveTo(sp.x, sp.z); ctx.lineTo(this.aim.x + 0.5, this.aim.z + 0.5); ctx.stroke();
    ctx.setLineDash([]);
    // база (откуда взлетает)
    ctx.fillStyle = TEAMS[team].css; ctx.fillRect(sp.x - 2, sp.z - 2, 4, 4);
    // ты
    ctx.beginPath(); ctx.arc(P.x, P.z, 1.6, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
    // мои шахеды в полёте
    for (const s of this.mine) {
      ctx.beginPath(); ctx.arc(s.pos.x, s.pos.z, 1.8, 0, Math.PI * 2); ctx.fillStyle = '#ffb020'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,176,32,0.5)'; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(s.pos.x, s.pos.z); ctx.lineTo(s.aim.x, s.aim.z); ctx.stroke();
    }
    // точка: круг разброса (v1.50 — упадёт где-то в нём) и перекрестие
    const ax = this.aim.x + 0.5, az = this.aim.z + 0.5, R = SHAHED.spread;
    ctx.fillStyle = 'rgba(255,60,20,0.22)';
    ctx.beginPath(); ctx.arc(ax, az, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,80,40,0.9)'; ctx.lineWidth = lw * 1.4;
    ctx.beginPath(); ctx.arc(ax, az, R, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ff3b1f'; ctx.lineWidth = lw * 1.6;
    ctx.beginPath(); ctx.moveTo(ax - R - 3, az); ctx.lineTo(ax - 1.5, az); ctx.moveTo(ax + 1.5, az); ctx.lineTo(ax + R + 3, az);
    ctx.moveTo(ax, az - R - 3); ctx.lineTo(ax, az - 1.5); ctx.moveTo(ax, az + 1.5); ctx.lineTo(ax, az + R + 3); ctx.stroke();
  },

  // ---------- Пуск ----------
  launch() {
    const G = Game, s = G.inv[G.slot];
    if (!s || s.id !== 'shahed') return;
    G.inv[G.slot] = null; // одноразовый
    this.closeTablet();
    const sp = MAP.spawns[G.myTeam];
    let top = 0; // взлёт — над крышей ангара
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) top = Math.max(top, Drone.groundTop(sp.x + dx, sp.z + dz));
    const from = new THREE.Vector3(sp.x, top + 2, sp.z);
    // разброс (v1.50): куда упадёт на самом деле — случайно в круге SHAHED.spread вокруг точки.
    // r = R × случайное (а не √) — к центру гуще, как у настоящих: половина ложится ближе 5 блоков
    const aim = { x: this.aim.x + 0.5, z: this.aim.z + 0.5 };
    const ang = Math.random() * Math.PI * 2, r = SHAHED.spread * Math.random();
    const tx = Math.max(1, Math.min(WORLD.X - 2, Math.floor(aim.x + Math.cos(ang) * r)));
    const tz = Math.max(1, Math.min(WORLD.Z - 2, Math.floor(aim.z + Math.sin(ang) * r)));
    const to = new THREE.Vector3(tx + 0.5, this.floorAt(tx, tz) + 0.2, tz + 0.5);
    // высота полёта: выше всех крыш на пути (смотрим каждые 2 блока)
    let roof = top, L = Math.hypot(to.x - from.x, to.z - from.z);
    for (let d = 0; d <= L; d += 2) {
      const k = d / Math.max(1, L);
      roof = Math.max(roof, Drone.groundTop(from.x + (to.x - from.x) * k, from.z + (to.z - from.z) * k));
    }
    const id = (G.myTeam + 1) * 100000 + (G.rocketSeq = (G.rocketSeq || 0) + 1);
    const m = this.buildModel(G.myTeam);
    App.scene.add(m);
    const yaw = Math.atan2(-(to.x - from.x), -(to.z - from.z));
    this.mine.push({
      id, m, from, to, aim, team: G.myTeam, // aim — куда целился (на картах рисуем его, не настоящую точку падения)
      pos: from.clone(), vel: new THREE.Vector3(-Math.sin(yaw) * 3, SHAHED.climb, -Math.cos(yaw) * 3),
      cruise: Math.min(WORLD.Y + 4, roof + SHAHED.alt), yaw, pitch: 0.3,
      state: 'cruise', hp: SHAHED.hp, life: 0, sendT: 0, pierce: SHAHED.pierce, breach: 0,
      buzz: Sound.buzz(),
    });
    Sound.play('rocket', { x: from.x - 0.5, y: from.y - 0.5, z: from.z - 0.5 });
    UI.feed(`${SHAHED.name} пошёл! До цели ~${Math.round(L / SHAHED.speed)} с`);
    UI.hud();
  },

  // ---------- Каждый кадр ----------
  update(dt) {
    for (const s of [...this.mine]) this.fly(s, dt);
    this.updateOthers(dt);
    if (this.tablet && (!Game.alive || Game.phase === 'end')) this.closeTablet();
  },

  fly(s, dt) {
    s.life += dt;
    const want = new THREE.Vector3();
    let accel = SHAHED.accel;
    const dx = s.to.x - s.pos.x, dz = s.to.z - s.pos.z, h = Math.hypot(dx, dz) || 1e-3;
    if (s.state === 'cruise') {
      const drop = s.pos.y - s.to.y;
      if (s.life > 1.5 && h < Math.max(3, drop * SHAHED.diveK)) s.state = 'dive';
      let sp = SHAHED.speed;
      const climb = s.cruise - s.pos.y;
      if (climb > 3) sp *= Math.max(0.3, 1 - (climb - 3) / 10); // ещё набирает высоту — летит медленнее
      want.set(dx / h * sp, Math.max(-3, Math.min(SHAHED.climb, climb * 1.2)), dz / h * sp);
    }
    if (s.state === 'dive') {
      want.copy(s.to).sub(s.pos);
      const d = want.length();
      if (d < 0.7) { this.explode(s, s.pos.clone(), null, null); return; }
      want.multiplyScalar(SHAHED.dive / d);
      accel = SHAHED.accel * 3;
    }
    const dv = want.sub(s.vel), dl = dv.length(), maxDv = accel * dt;
    if (dl > maxDv) dv.multiplyScalar(maxDv / dl);
    s.vel.add(dv);
    // столкновения — как у FPV (блок, люди, машины)
    const hit = Drone.sweep(s.pos, s.vel, dt);
    if (hit && hit.wall && !hit.direct && !hit.car && s.state === 'dive' && s.pierce > 0 && hit.wall.y > s.to.y + 0.5) {
      this.punch(s, hit); // тонкая крыша над целью — пробил и летит дальше
    } else if (hit) { this.explode(s, hit.at, hit.direct, hit.car); return; }
    s.pos.addScaledVector(s.vel, dt);
    if (App.world.block(Math.floor(s.pos.x), Math.floor(s.pos.y), Math.floor(s.pos.z)) || s.life > SHAHED.maxLife) {
      this.explode(s, s.pos.clone(), null, null); return;
    }
    if (s.pos.y < VOID_Y) { this.remove(s); return; }
    // вид: нос по ходу, тангаж по вертикальной скорости, винт крутится
    const hs = Math.hypot(s.vel.x, s.vel.z);
    if (hs > 0.5) s.yaw = Math.atan2(-s.vel.x, -s.vel.z);
    s.pitch = Math.atan2(s.vel.y, Math.max(hs, 0.1));
    this.pose(s.m, s.pos, s.yaw, s.pitch, dt);
    if (s.buzz) s.buzz.set(SHAHED.buzzHz + Math.sin(s.life * 7) * 3, 0.6 * Sound.far({ x: s.pos.x - 0.5, y: s.pos.y - 0.5, z: s.pos.z - 0.5 }, SHAHED.hear));
    if ((s.sendT -= dt) <= 0) {
      s.sendT = 1 / SHAHED.sendRate;
      const r2 = (v) => Math.round(v * 100) / 100;
      Net.send({ t: 'shd', id: s.id, p: [r2(s.pos.x), r2(s.pos.y), r2(s.pos.z)], y: r2(s.yaw), pt: r2(s.pitch) });
    }
  },

  // Куда на самом деле упадёт шахед в столбце (x, z): сверху вниз проходим до SHAHED.pierce тонких слоёв
  // (в 1 блок толщиной, под ними — пустота) — крыша ангара, перекрытие. Возвращает высоту «пола» под ними.
  floorAt(x, z) {
    const W = App.world, top = Drone.groundTop(x, z);
    let y = top - 1, left = SHAHED.pierce;
    while (left > 0 && y > 1) {
      const solid = (yy) => { const t = W.get(x, yy, z); return t !== B.AIR && t !== B.WIRE && !BLOCKS[t].hidden; };
      if (!solid(y) || solid(y - 1)) break;      // слой толще блока — не пробить
      let yy = y - 1;
      while (yy > 0 && !solid(yy)) yy--;          // летим вниз через пустоту до следующего блока
      if (y - yy < 3) break;                       // щель меньше 2 блоков — это не крыша, а стена/ступеньки
      y = yy; left--;
    }
    return y + 1;
  },

  // Пробил тонкую крышу: дыра 3×3 (как от РПГ), без урона людям; у соперника — тоже дыра (обычный 'boom', свой id)
  punch(s, hit) {
    s.pierce--;
    const G = Game, dir = s.vel.clone().normalize();
    const cells = G.blastCells(hit.wall, dir);
    G.boomFx(hit.at, cells);
    const r2 = (v) => Math.round(v * 100) / 100;
    Net.send({ t: 'boom', id: s.id * 10 + (++s.breach), p: [r2(hit.at.x), r2(hit.at.y), r2(hit.at.z)], c: cells });
  },

  pose(m, pos, yaw, pitch, dt) {
    m.position.copy(pos);
    m.rotation.set(Math.max(-1.4, Math.min(1.2, pitch)), yaw, 0, 'YXZ');
    m.userData.prop.rotation.z += dt * 40;
  },

  remove(s) {
    App.scene.remove(s.m);
    if (s.buzz) s.buzz.stop();
    this.mine = this.mine.filter((o) => o !== s);
  },

  // Какие клетки сносит шар радиусом SHAHED.hole вокруг c: обычные блоки — cells, кровати — beds (команды), сундуки — chests.
  // Неразрушимое (край карты — без time) не трогаем.
  cellsAt(c) {
    const R = SHAHED.hole, R2 = (R + 0.3) * (R + 0.3), W = App.world;
    const cx = Math.floor(c.x), cy = Math.floor(c.y), cz = Math.floor(c.z);
    const cells = [], beds = new Set(), chests = [];
    for (let x = cx - R; x <= cx + R; x++) for (let y = cy - R; y <= cy + R; y++) for (let z = cz - R; z <= cz + R; z++) {
      const ddx = x + 0.5 - c.x, ddy = y + 0.5 - c.y, ddz = z + 0.5 - c.z;
      if (ddx * ddx + ddy * ddy + ddz * ddz > R2) continue;
      const t = W.get(x, y, z);
      if (!t || !BLOCKS[t] || !BLOCKS[t].time) continue;
      const bt = bedTeam(t);
      if (bt >= 0) beds.add(bt);
      else if (t === B.CHEST) chests.push([x, y, z]);
      else cells.push([x, y, z]);
    }
    return { cells, beds, chests };
  },

  // Взрыв моего шахеда в точке at. direct — в кого врезался (как у FPV), car — в какую машину
  explode(s, at, direct, car) {
    this.remove(s);
    const G = Game;
    // центр шара — чуть вглубь по ходу (врезался в стену/крышу — дыра в ней, а не полшара в воздухе)
    const dir = s.vel.lengthSq() > 0.01 ? s.vel.clone().normalize() : new THREE.Vector3(0, -1, 0);
    const c = at.clone().addScaledVector(dir, 1.2);
    const { cells, beds, chests } = this.cellsAt(c);
    // кровати: чужую — как будто сломал сам, свою — просто разрушена (не в инвентарь, как при поломке рукой)
    for (const t of beds) {
      if (!G.beds[t]) continue;
      if (t === G.myTeam) { G.destroyBed(t, false); Net.send({ t: 'bed', team: t }); UI.feed('Свой шахед разнёс твою кровать!'); }
      else { G.destroyBed(t, true); Net.send({ t: 'bed', team: t }); }
    }
    // сундуки — как поломка рукой: вещи сломавшему (чужой хозяин пришлёт 'loot')
    for (const [x, y, z] of chests) if (App.world.get(x, y, z) === B.CHEST) G.breakBlock(x, y, z);
    // машины рядом сгорают (прямое попадание — тоже)
    const burn = new Map();
    if (car) burn.set(car.team + ':' + car.kind, car);
    for (const kind in Car.my) { const o = Car.my[kind]; if (o && o.pos && o.pos.distanceTo(c) < SHAHED.carR) burn.set(G.myTeam + ':' + kind, { team: G.myTeam, kind }); }
    for (const o of Car.others.values()) if (o.pos && o.pos.distanceTo(c) < SHAHED.carR) burn.set(o.team + ':' + o.kind, { team: o.team, kind: o.kind });
    for (const b of burn.values()) Car.directHit(b.team, b.kind);
    G.rocketBoom(s.id, at, null, dir, direct, `подорвался на своём шахеде`, SHAHED.mul, false, { radius: SHAHED.radius, cells, big: true });
  },

  // Пуля попала в мой шахед (соперник — через 'fpvHit', бот или рядовой — напрямую). true — это был шахед
  shotDown(id) {
    const s = this.mine.find((o) => o.id === id);
    if (!s) return false;
    if (--s.hp > 0) return true;
    UI.feed(`Твой ${SHAHED.name.toLowerCase()} сбили!`);
    this.explode(s, s.pos.clone(), null, null); // взрывается в воздухе — внизу ломает, только если летел низко
    return true;
  },

  // ---------- Шахеды соперника (только рисуем и слышим; столкновения считает он сам) ----------
  onNet(m) {
    let o = this.others.get(m.id);
    if (!o) {
      o = { m: this.buildModel(Game.enemyTeam()), pos: new THREE.Vector3(...m.p), tp: new THREE.Vector3(...m.p),
            vel: new THREE.Vector3(), yaw: m.y, ty: m.y, pitch: m.pt, tpt: m.pt, seen: 0, buzz: Sound.buzz() };
      App.scene.add(o.m);
      this.others.set(m.id, o);
      UI.feed(`⚠ Тарахтит в небе — вражеский ${SHAHED.name.toLowerCase()}!`);
    }
    const now = performance.now(), dts = (now - o.seen) / 1000;
    if (o.seen && dts > 0.02 && dts < 0.6) o.vel.set(m.p[0] - o.tp.x, m.p[1] - o.tp.y, m.p[2] - o.tp.z).divideScalar(dts);
    o.tp.set(...m.p); o.ty = m.y; o.tpt = m.pt;
    o.seen = now;
  },

  removeOther(id) {
    const o = this.others.get(id);
    if (!o) return;
    App.scene.remove(o.m);
    if (o.buzz) o.buzz.stop();
    this.others.delete(id);
  },

  updateOthers(dt) {
    const now = performance.now();
    for (const [id, o] of this.others) {
      if (now - o.seen > 3000) { this.removeOther(id); continue; }
      const k = Math.min(1, dt * 10);
      o.pos.lerp(o.tp, k);
      let dy = o.ty - o.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      o.yaw += dy * k; o.pitch += (o.tpt - o.pitch) * k;
      this.pose(o.m, o.pos, o.yaw, o.pitch, dt);
      if (o.buzz) o.buzz.set(SHAHED.buzzHz, 0.6 * Sound.far({ x: o.pos.x - 0.5, y: o.pos.y - 0.5, z: o.pos.z - 0.5 }, SHAHED.hear));
    }
  },

  // Все шахеды в воздухе — для ботов и рядовых, которые стреляют по дронам (Drone.airborne)
  airborne(list) {
    for (const s of this.mine) list.push({ id: s.id, team: s.team, pos: s.pos, vel: s.vel, mine: true, r: SHAHED.hitR });
    for (const [id, o] of this.others) list.push({ id, team: Game.enemyTeam(), pos: o.pos, vel: o.vel, mine: false, r: SHAHED.hitR, shahed: true });
  },

  // Всё убрать (новый раунд / конец матча)
  clear() {
    for (const s of [...this.mine]) this.remove(s);
    for (const id of [...this.others.keys()]) this.removeOther(id);
    this.closeTablet();
  },
};
