// ============================================================
// car.js — ВЕЗДЕХОД (v0.81, просьба владельца: «квадратный уаз без крыши, супер-MVP — садишься и едешь»)
//
// Как это устроено:
//  • Покупка в лавке (Game.buy → Car.buy): машина появляется на свободном месте у твоей базы. Одна на игрока.
//  • ПКМ по своей машине или E рядом — сесть (Car.enter), E — выйти (Car.exit). Чужой машиной пользоваться нельзя.
//  • Пока сидишь: App.player.driving = true — тело не ходит само, его ставит машина на водительское место
//    (Car.seat), мышь смотрит по сторонам, а при повороте машины взгляд поворачивается вместе с ней.
//    Стрелять, строить и ломать из машины нельзя (Game.canAct).
//  • Физика простая, «аркадная»: скорость вдоль носа, руль поворачивает тем сильнее, чем быстрее едешь
//    (как у настоящей машины: на месте не развернёшься). Заезжает на ступеньку до CAR.step (тропинка,
//    полублок), целый блок — стена: врезался — отскок. Под колёсами пусто — падает.
//  • Столкновения — точками по кузову (сетка ~0.45 блока на двух высотах). Считаются только НОВЫЕ касания:
//    если кто-то поставил блок прямо в машину, она не застрянет навсегда, а сможет выехать.
//  • Сеть: 'car' — где моя машина (часто, пока едет; раз в секунду, пока стоит). Соперник только рисует.
//    В сообщении 'pos' поле car: 1 — «я за рулём» (соперник рисует тебя сидящим).
//  • Пока НЕ умеет (следующие шаги): давить, ломаться, возить пассажира, мешать ходить пешком (сквозь неё проходят),
//    ловить пули (пули пролетают). Все числа — CAR в config.js.
// ============================================================

const Car = {
  mine: null,          // моя машина: { m, pos, yaw, speed, steer, vy, sendT, engine }
  driving: false,      // я сижу за рулём
  others: new Map(),   // машины соперника: команда → { m, pos, yaw, tp, tyaw, steer, speed, drv, seen, engine }
  told: false,         // подсказку про управление показали

  // ---------- Модель: квадратный открытый внедорожник. Нос — к −z, начало координат — на земле посередине ----------
  buildModel(team) {
    const g = new THREE.Group();
    const mats = new Map();
    const mat = (c) => { if (!mats.has(c)) mats.set(c, new THREE.MeshLambertMaterial({ color: c })); return mats.get(c); };
    const box = (w, h, d, c, x, y, z, parent = g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); parent.add(m); return m;
    };
    const L = CAR.length, W = CAR.width, hw = W / 2, hl = L / 2;
    const BODY = 0x56602f, DARK = 0x464f26, BLACK = 0x1c1c1a, METAL = 0x8a8a82, SEAT = 0x3a3024, TEAM = TEAMS[team].color;

    // рама и днище
    box(1.5, 0.2, L - 0.4, BLACK, 0, 0.42, 0);
    box(W - 0.1, 0.08, L - 0.1, DARK, 0, 0.54, 0);                // пол
    // капот: сплошной ящик спереди
    box(W, 0.62, 1.2, BODY, 0, 0.89, -hl + 0.6);
    box(W - 0.3, 0.03, 1.0, DARK, 0, 1.215, -hl + 0.62);           // выштамповка на капоте
    // решётка радиатора с прорезями, фары, бампер
    box(W - 0.5, 0.42, 0.04, BLACK, 0, 0.88, -hl - 0.01);
    for (let i = -3; i <= 3; i++) box(0.05, 0.36, 0.05, DARK, i * 0.17, 0.88, -hl - 0.02);
    for (const s of [-1, 1]) {
      box(0.24, 0.24, 0.06, 0x2a2a26, s * (hw - 0.2), 0.9, -hl - 0.02);
      box(0.17, 0.17, 0.04, 0xf2e6b0, s * (hw - 0.2), 0.9, -hl - 0.05); // стекло фары
    }
    box(W + 0.1, 0.16, 0.16, BLACK, 0, 0.5, -hl - 0.1);              // передний бампер
    box(W + 0.1, 0.16, 0.16, BLACK, 0, 0.5, hl + 0.08);              // задний бампер
    // борта салона (крыши нет), задний борт, щиток приборов
    const cabL = L - 1.2, cabZ = -hl + 1.2 + cabL / 2;
    for (const s of [-1, 1]) {
      box(0.08, 0.62, cabL, BODY, s * (hw - 0.04), 0.89, cabZ);
      box(0.1, 0.05, cabL + 0.02, DARK, s * (hw - 0.04), 1.215, cabZ); // кант по верху борта
      box(0.012, 0.5, 0.02, DARK, s * (hw + 0.002), 0.88, -0.75);     // щели дверей
      box(0.012, 0.5, 0.02, DARK, s * (hw + 0.002), 0.88, 0.45);
      box(0.012, 0.16, 0.5, TEAM, s * (hw + 0.004), 0.95, -0.15);     // полоса цвета команды на двери
      box(0.04, 0.04, 0.12, BLACK, s * (hw + 0.02), 1.0, 0.25);       // ручка двери
    }
    box(W, 0.62, 0.08, BODY, 0, 0.89, hl - 0.04);                    // задний борт
    box(W - 0.2, 0.3, 0.1, DARK, 0, 1.05, -hl + 1.25);               // щиток приборов
    // крылья над колёсами (шире кузова)
    for (const s of [-1, 1]) for (const z of [-1.15, 1.15]) box(0.22, 0.06, 1.05, DARK, s * (hw + 0.06), 0.97, z);
    // лобовое стекло в раме
    const wz = -hl + 1.22;
    for (const s of [-1, 1]) box(0.045, 0.74, 0.045, BLACK, s * (hw - 0.05), 1.58, wz);
    box(W - 0.06, 0.045, 0.045, BLACK, 0, 1.95, wz);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(W - 0.14, 0.72, 0.015),
      new THREE.MeshBasicMaterial({ color: 0xa8c8d8, transparent: true, opacity: 0.12, depthWrite: false }));
    glass.position.set(0, 1.58, wz); g.add(glass);
    // сиденья: водитель слева (x < 0), пассажир справа, сзади лавка
    for (const s of [-1, 1]) {
      box(0.6, 0.15, 0.55, SEAT, s * 0.45, 0.67, 0.3);               // подушка (верх — 0.75)
      box(0.6, 0.6, 0.12, SEAT, s * 0.45, 1.05, 0.62);               // спинка
    }
    box(W - 0.3, 0.3, 0.45, SEAT, 0, 0.73, 1.4);                     // задняя лавка
    // руль перед водителем: колонка + обод из 4 перекладин
    const wheelG = new THREE.Group();
    wheelG.position.set(-0.45, 1.15, -0.12);
    wheelG.rotation.x = -1.0;
    g.add(wheelG);
    box(0.36, 0.04, 0.04, BLACK, 0, 0, 0.16, wheelG); box(0.36, 0.04, 0.04, BLACK, 0, 0, -0.16, wheelG);
    box(0.04, 0.04, 0.36, BLACK, 0.16, 0, 0, wheelG); box(0.04, 0.04, 0.36, BLACK, -0.16, 0, 0, wheelG);
    box(0.04, 0.04, 0.3, BLACK, 0, 0, 0, wheelG);                    // спица
    box(0.05, 0.05, 0.5, BLACK, -0.45, 1.06, -0.3).rotation.x = -0.6; // рулевая колонка к щитку
    g.userData.steering = wheelG;
    // запаска на заднем борту
    box(0.72, 0.72, 0.22, BLACK, 0.3, 1.0, hl + 0.14);
    box(0.36, 0.36, 0.24, METAL, 0.3, 1.0, hl + 0.14);
    // колёса: «восьмиугольные» (два бруска, один повёрнут на 45°), передние поворачиваются
    g.userData.wheels = [];
    g.userData.front = [];
    for (const s of [-1, 1]) for (const z of [-1.15, 1.15]) {
      const piv = new THREE.Group();
      piv.position.set(s * (hw - 0.12), 0.42, z);
      g.add(piv);
      const spin = new THREE.Group();
      piv.add(spin);
      box(0.3, 0.84, 0.84, BLACK, 0, 0, 0, spin);
      box(0.3, 0.84, 0.84, BLACK, 0, 0, 0, spin).rotation.x = Math.PI / 4;
      box(0.32, 0.36, 0.36, METAL, 0, 0, 0, spin);                   // диск
      box(0.33, 0.1, 0.1, 0x55554e, 0, 0, 0, spin);                  // ступица
      g.userData.wheels.push(spin);
      if (z < 0) g.userData.front.push(piv);
    }
    // тень под машиной
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.3, L + 0.3),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; g.add(sh);
    return g;
  },

  // ---------- Геометрия: куда смотрит нос, точки на кузове ----------
  fwd(yaw) { return { x: -Math.sin(yaw), z: -Math.cos(yaw) }; },
  // точка (lx, lz) в осях машины → мир
  toWorld(x, z, yaw, lx, lz) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: x + lx * c + lz * s, z: z - lx * s + lz * c };
  },

  // Твёрдый ли мир в точке (с учётом невысоких блоков и ступенек). Проволока не мешает.
  solidAt(px, py, pz) {
    const W = App.world, x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz);
    if (!W.block(x, y, z)) return false;
    for (const b of blockBoxes(W.get(x, y, z)))
      if (px >= x + b[0] && px <= x + b[3] && py >= y + b[1] && py <= y + b[4] && pz >= z + b[2] && pz <= z + b[5]) return true;
    return false;
  },

  // Верх опоры под точкой (px, pz), не выше top. null — опоры нет (пропасть)
  supportAt(px, pz, top) {
    const W = App.world, x = Math.floor(px), z = Math.floor(pz);
    for (let y = Math.floor(top); y > top - 8; y--) {
      if (!W.block(x, y, z)) continue;
      let best = null;
      for (const b of blockBoxes(W.get(x, y, z))) {
        if (px < x + b[0] || px > x + b[3] || pz < z + b[2] || pz > z + b[5]) continue;
        const t = y + b[4];
        if (t <= top + 0.001 && (best === null || t > best)) best = t;
      }
      if (best !== null) return best;
    }
    return null;
  },

  // Земля под машиной: самая высокая опора под 4 колёсами и серединой (не выше y + CAR.step)
  groundAt(x, y, z, yaw) {
    const hw = CAR.width / 2 - 0.15, hl = CAR.length / 2 - 0.3;
    let g = null;
    for (const [lx, lz] of [[-hw, -hl], [hw, -hl], [-hw, hl], [hw, hl], [0, 0]]) {
      const p = this.toWorld(x, z, yaw, lx, lz);
      const t = this.supportAt(p.x, p.z, y + CAR.step);
      if (t !== null && (g === null || t > g)) g = t;
    }
    return g;
  },

  // Какие точки кузова упёрлись в блоки: массив true/false (по номеру точки — одинаковый при любом положении)
  bodyHits(x, y, z, yaw) {
    if (!this.samples) { // сетка точек в осях машины, один раз
      this.samples = [];
      const nx = 5, nz = 9, hw = CAR.width / 2 - 0.02, hl = CAR.length / 2 - 0.02;
      for (const h of [CAR.step + 0.05, 1.25])
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++)
          this.samples.push([-hw + (2 * hw * i) / (nx - 1), h, -hl + (2 * hl * j) / (nz - 1)]);
    }
    return this.samples.map(([lx, h, lz]) => { const p = this.toWorld(x, z, yaw, lx, lz); return this.solidAt(p.x, y + h, p.z); });
  },

  // ---------- Покупка: найти свободное место у базы ----------
  spawnSpot() {
    const sp = MAP.spawns[Game.myTeam], P = App.player;
    const shop = MAP.shops[Game.myTeam];
    for (let r = 4; r <= 18; r += 1.5)
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = sp.x + Math.cos(a) * r, z = sp.z + Math.sin(a) * r;
        if (x < 3 || x > WORLD.X - 3 || z < 3 || z > WORLD.Z - 3) continue;
        if (Math.hypot(P.pos.x - x, P.pos.z - z) < 3 || (shop && Math.hypot(shop.x - x, shop.z - z) < 3.5)) continue;
        const yaw = sp.yaw; // носом туда же, куда смотрит возрождение (к центру карты)
        const g = this.groundAt(x, sp.y + 0.5, z, yaw);
        if (g === null || Math.abs(g - sp.y) > 1.5) continue;
        if (this.bodyHits(x, g, z, yaw).some((b) => b)) continue;
        // впереди должно быть куда ехать (иначе встанет носом в холмик — так и было в первой проверке)
        const f = this.fwd(yaw);
        if ([1.5, 3, 4.5].some((d) => {
          const gx = x + f.x * d, gz = z + f.z * d, gg = this.groundAt(gx, g, gz, yaw);
          return gg === null || Math.abs(gg - g) > 0.6 || this.bodyHits(gx, gg, gz, yaw).some((b) => b);
        })) continue;
        // ровное место: под каждым колесом опора не ниже 0.6
        const hw = CAR.width / 2 - 0.15, hl = CAR.length / 2 - 0.3;
        if ([[-hw, -hl], [hw, -hl], [-hw, hl], [hw, hl]].some(([lx, lz]) => {
          const p = this.toWorld(x, z, yaw, lx, lz), t = this.supportAt(p.x, p.z, g);
          return t === null || g - t > 0.6;
        })) continue;
        return { x, y: g, z, yaw };
      }
    return null;
  },

  buy() {
    const s = this.spawnSpot();
    if (!s) return false;
    const m = this.buildModel(Game.myTeam);
    App.scene.add(m);
    this.mine = { m, pos: new THREE.Vector3(s.x, s.y, s.z), yaw: s.yaw, speed: 0, steer: 0, vy: 0, sendT: 0, spin: 0, engine: null };
    this.place(this.mine);
    this.send(true);
    return true;
  },

  // ---------- Сесть / выйти ----------
  near() {
    const c = this.mine, p = App.player.pos;
    return c && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < CAR.enterDist + 1 && Math.abs(c.pos.y - p.y) < 2;
  },

  // E: сидишь — выйти, рядом со своей — сесть
  toggle() {
    if (this.driving) { this.exit(); return; }
    if (this.near()) this.enter();
  },

  enter() {
    const c = this.mine, P = App.player;
    if (!c || this.driving || !Game.alive) return;
    this.driving = true;
    P.driving = true;
    P.aiming = false; P.sneaking = false; P.sprinting = false;
    P.vel.set(0, 0, 0);
    Game.breaking = null;
    Game.stopHeal();
    if (!c.engine) c.engine = Sound.engine();
    Sound.play('door');
    if (!this.told) { this.told = true; UI.feed('W/S — газ и тормоз, A/D — руль, Пробел — ручник, E — выйти'); }
    this.seat();
  },

  // Выйти: встаём слева от машины (там водительская дверь), занято — справа, сзади, спереди, сверху
  exit(silent) {
    if (!this.driving) return;
    this.driving = false;
    const P = App.player, c = this.mine;
    P.driving = false;
    if (c && c.engine) c.engine.set(30, 0);
    if (silent || !c) return;
    const hw = CAR.width / 2 + 0.45, hl = CAR.length / 2 + 0.45;
    for (const [lx, lz] of [[-hw, 0], [hw, 0], [0, hl], [0, -hl]]) {
      const p = this.toWorld(c.pos.x, c.pos.z, c.yaw, lx, lz);
      for (const dy of [0, 1, -1]) {
        const y = c.pos.y + dy;
        if (!P.collides(p.x, y, p.z) && !P.collides(p.x, y + 0.5, p.z)) { P.pos.set(p.x, y + 0.01, p.z); P.vel.set(0, 0, 0); Sound.play('door'); return; }
      }
    }
    P.pos.set(c.pos.x, c.pos.y + 1.9, c.pos.z); // всё занято — вылезаем наверх
    P.vel.set(0, 0, 0);
  },

  // Посадить тело на водительское место и поставить камеру в глаза (раньше, чем мир нарисуется — без дрожи)
  seat() {
    const c = this.mine, P = App.player;
    const s = this.toWorld(c.pos.x, c.pos.z, c.yaw, -0.45, 0.35);
    P.pos.set(s.x, c.pos.y, s.z); // ноги «на земле»: бёдра как раз на подушке (0.75), глаза — на PLAYER.eye
    P.vel.set(0, 0, 0);
    P.onGround = true;
    App.camera.position.set(P.pos.x, P.pos.y + PLAYER.eye, P.pos.z);
    App.camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
  },

  // Всё убрать (новый раунд)
  clear() {
    this.exit(true);
    if (this.mine) { App.scene.remove(this.mine.m); if (this.mine.engine) this.mine.engine.stop(); }
    this.mine = null;
    for (const t of [...this.others.keys()]) this.remove(t);
  },

  // ---------- Каждый кадр ----------
  update(dt) {
    const c = this.mine;
    if (c) this.drive(c, dt);
    this.updateOthers(dt);
  },

  drive(c, dt) {
    const G = Game, P = App.player;
    if (this.driving && (!G.alive || G.phase === 'end')) this.exit(true);
    const ctl = this.driving && Input.locked && G.fighting() && !G.panelOpen();
    // ----- педали и руль -----
    let gas = 0, turn = 0;
    if (ctl) {
      if (Input.down('KeyW')) gas += 1;
      if (Input.down('KeyS')) gas -= 1;
      if (Input.down('KeyA')) turn += 1;
      if (Input.down('KeyD')) turn -= 1;
    }
    const toward = (v, to, rate) => (v < to ? Math.min(to, v + rate * dt) : Math.max(to, v - rate * dt));
    if (gas > 0) c.speed = c.speed < 0 ? toward(c.speed, 0, CAR.brake) : toward(c.speed, CAR.maxSpeed, CAR.accel * (1 - 0.6 * c.speed / CAR.maxSpeed));
    else if (gas < 0) c.speed = c.speed > 0 ? toward(c.speed, 0, CAR.brake) : toward(c.speed, -CAR.maxBack, CAR.accel);
    else c.speed = toward(c.speed, 0, CAR.roll);
    if (ctl && Input.down('Space')) c.speed = toward(c.speed, 0, CAR.handbrake);
    c.steer = toward(c.steer, turn * CAR.steer, CAR.steerRate);

    // ----- двигаемся мелкими шагами -----
    const yaw0 = c.yaw;
    const dist = Math.abs(c.speed * dt), steps = Math.max(1, Math.ceil(dist / 0.2)), sdt = dt / steps;
    let crashed = false;
    for (let i = 0; i < steps; i++) {
      // поворот: на скорости руль действует слабее (иначе на 40 км/ч разворот на пятачке)
      const dyaw = (c.speed * Math.tan(c.steer / (1 + Math.abs(c.speed) / 18))) / CAR.wheelBase * sdt;
      const f = this.fwd(c.yaw + dyaw);
      const nx = c.pos.x + f.x * c.speed * sdt, nz = c.pos.z + f.z * c.speed * sdt, nyaw = c.yaw + dyaw;
      if (Math.abs(c.speed) > 1e-4) {
        const g = this.groundAt(nx, c.pos.y, nz, nyaw);
        const baseY = g !== null && g > c.pos.y ? g : c.pos.y;
        const before = this.bodyHits(c.pos.x, c.pos.y, c.pos.z, c.yaw);
        const after = this.bodyHits(nx, baseY, nz, nyaw);
        if (after.some((h, k) => h && !before[k])) { crashed = true; break; } // новое касание — упёрлись
        c.pos.x = nx; c.pos.z = nz; c.yaw = nyaw;
      }
      // ----- по вертикали: заезжаем на невысокое, падаем, если под колёсами пусто -----
      const g = this.groundAt(c.pos.x, c.pos.y, c.pos.z, c.yaw);
      if (g !== null && g >= c.pos.y - 0.001) { c.pos.y = g; c.vy = 0; }
      else {
        c.vy = Math.max(-40, c.vy - CAR.gravity * sdt);
        c.pos.y += c.vy * sdt;
        if (g !== null && c.pos.y < g) { c.pos.y = g; c.vy = 0; }
      }
    }
    if (crashed) {
      if (Math.abs(c.speed) > 4) { Sound.play('crash', this.driving ? undefined : { x: c.pos.x - 0.5, y: c.pos.y, z: c.pos.z - 0.5 }); if (this.driving) P.shake = Math.min(0.06, Math.abs(c.speed) * 0.004); }
      c.speed = -c.speed * CAR.bump;
    }
    if (c.pos.y < VOID_Y) { // упала за мир (на всякий случай)
      this.exit(true);
      App.scene.remove(c.m); if (c.engine) c.engine.stop();
      this.mine = null;
      UI.feed('Вездеход потерян');
      return;
    }

    // ----- вид, звук, сеть -----
    c.spin -= c.speed * dt / 0.42;
    this.place(c);
    if (c.engine) c.engine.set(32 + 7 * Math.abs(c.speed) + (gas ? 6 : 0), this.driving ? 0.09 + 0.05 * Math.abs(gas) : 0);
    if (this.driving) {
      P.yaw += c.yaw - yaw0; // взгляд поворачивается вместе с машиной
      this.seat();
    }
    if ((c.sendT -= dt) <= 0) this.send(Math.abs(c.speed) > 0.05);
  },

  // Расставить части модели по состоянию машины
  place(c) {
    c.m.position.copy(c.pos);
    c.m.rotation.y = c.yaw;
    const u = c.m.userData;
    u.wheels.forEach((w) => (w.rotation.x = c.spin || 0));
    u.front.forEach((p) => (p.rotation.y = c.steer || 0));
    u.steering.rotation.z = -(c.steer || 0) * 3;
  },

  send(moving) {
    const c = this.mine;
    if (!c) return;
    c.sendT = moving ? 1 / CAR.sendRate : 1; // стоит — раз в секунду (чтобы новый игрок тоже увидел)
    if (!Net.peers || !Net.peers.size) return;
    const r = (v) => Math.round(v * 100) / 100;
    Net.send({ t: 'car', p: [r(c.pos.x), r(c.pos.y), r(c.pos.z)], y: r(c.yaw), s: r(c.steer), v: r(c.speed), d: this.driving ? 1 : 0 });
  },

  // Луч из глаз попал в машину? (для ПКМ «сесть») → расстояние или null. mine — только в свою
  rayHit(origin, dir, maxDist, c = this.mine) {
    if (!c) return null;
    // переводим луч в оси машины
    const s = Math.sin(-c.yaw), co = Math.cos(-c.yaw);
    const ox = origin.x - c.pos.x, oz = origin.z - c.pos.z;
    const o = new THREE.Vector3(ox * co + oz * s, origin.y - c.pos.y, -ox * s + oz * co);
    const d = new THREE.Vector3(dir.x * co + dir.z * s, dir.y, -dir.x * s + dir.z * co);
    const hw = CAR.width / 2, hl = CAR.length / 2;
    const hit = new THREE.Ray(o, d).intersectBox(new THREE.Box3(new THREE.Vector3(-hw, 0.1, -hl), new THREE.Vector3(hw, 1.3, hl)), new THREE.Vector3());
    if (!hit) return null;
    const dist = hit.distanceTo(o);
    return dist <= maxDist ? dist : null;
  },

  // ---------- Машина соперника (только рисуем) ----------
  onNet(m, team) {
    let o = this.others.get(team);
    if (!o) {
      o = { m: this.buildModel(team), pos: new THREE.Vector3(...m.p), yaw: m.y, tp: new THREE.Vector3(), tyaw: 0, steer: 0, speed: 0, spin: 0, drv: 0, seen: 0, engine: null };
      App.scene.add(o.m);
      this.others.set(team, o);
    }
    o.tp.set(...m.p); o.tyaw = m.y; o.steer = m.s || 0; o.speed = m.v || 0; o.drv = m.d;
    o.seen = performance.now();
    if (o.drv && !o.engine) o.engine = Sound.engine();
  },

  remove(team) {
    const o = this.others.get(team);
    if (!o) return;
    App.scene.remove(o.m);
    if (o.engine) o.engine.stop();
    this.others.delete(team);
  },

  updateOthers(dt) {
    const now = performance.now();
    for (const [team, o] of this.others) {
      if (now - o.seen > 5000) { this.remove(team); continue; } // хозяин пропал
      const k = Math.min(1, dt * 12);
      o.pos.lerp(o.tp, k);
      let dy = o.tyaw - o.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      o.yaw += dy * k;
      o.spin -= o.speed * dt / 0.42;
      this.place(o);
      if (o.engine) o.engine.set(32 + 7 * Math.abs(o.speed), o.drv ? 0.4 * Sound.far({ x: o.pos.x - 0.5, y: o.pos.y - 0.5, z: o.pos.z - 0.5 }, 40) : 0);
    }
  },
};
