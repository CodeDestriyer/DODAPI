// ============================================================
// drone.js — FPV-ДРОН КАМИКАДЗЕ (v0.59, просьба владельца)
// Дорогой, одноразовый, плохо видно и сложно рулить — зато взрыв как у РПГ.
//
// Как это устроено:
//  • ЛКМ с дроном в руке (Game.interact → Drone.launch) — дрон вылетает перед тобой, камера переезжает в него.
//    Твоё тело стоит на месте (App.player.piloting = true) — его могут убить, пока ты летаешь.
//  • Физика «как у настоящего» (режим акро): тяга всегда вдоль «верха» дрона. Наклонил нос — полетел вперёд,
//    но и вниз тоже, если не добавил газ. Нос сам не выравнивается, крен — чуть-чуть. Ветер и болтанка.
//  • Картинка: низкое разрешение, блёклые цвета, дымка, помехи (снег). Чем дальше от тебя и если между вами
//    стена — тем больше снега. За FPV.range связь пропадает: моторы встают, дрон падает.
//  • Взрыв — Game.rocketBoom (тот же, что у РПГ): урон, отбрасывание, дыра в стене. Касание чего угодно — взрыв.
//  • Сеть: 'fpv' (где мой дрон, ~15 раз в секунду), взрыв — обычный 'boom' с тем же id (соперник убирает дрон),
//    'fpvHit' — соперник попал пулей в мой дрон (я его взрываю). Столкновения считает только хозяин дрона.
// Все числа — FPV в config.js.
// ============================================================

const Drone = {
  mine: null,          // мой дрон в полёте (или null)
  view: false,         // камера сейчас в дроне
  others: new Map(),   // дроны соперника: id → { m, pos, q, tp, tq, thr, seen, buzz }
  bots: [],            // мои дроны, которые ведут мои операторы БПЛА (v1.05, автопилот — botFly)
  endT: 0,             // после взрыва — ещё чуть-чуть «снега» на экране, потом обратно в глаза
  osdT: 0,

  piloting() { return this.view; },

  // ---------- Модель: рама крестом, 4 мотора с пропеллерами, снизу примотана боевая часть от РПГ ----------
  // team — цвет огонька сзади (-1 — белый: дрон в руке)
  buildModel(team) {
    const g = new THREE.Group();
    const mat = (c) => new THREE.MeshBasicMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x, y, z); g.add(m); return m; };
    box(0.16, 0.05, 0.26, 0x2a2c30, 0, 0, 0);          // корпус рамы
    box(0.13, 0.045, 0.13, 0x3a3d44, 0, 0.048, 0.03);  // батарея сверху
    box(0.135, 0.012, 0.025, 0xd0a020, 0, 0.073, 0.03); // жёлтая стяжка батареи
    for (const s of [1, -1]) box(0.56, 0.022, 0.045, 0x1e2024, 0, 0, 0).rotation.y = s * Math.PI / 4; // лучи рамы
    g.userData.props = [];
    const r = 0.2;
    for (const [x, z] of [[r, r], [-r, r], [r, -r], [-r, -r]]) {
      box(0.055, 0.05, 0.055, 0x4a4d54, x, 0.02, z);   // мотор
      const p = box(0.25, 0.006, 0.035, 0x18191b, x, 0.05, z); // пропеллер
      p.rotation.y = Math.random() * 3;
      g.userData.props.push(p);
    }
    // боевая часть — как ракета РПГ, носом вперёд (−z), примотана изолентой
    box(0.085, 0.085, 0.3, 0x4f5a2e, 0, -0.07, -0.04);
    box(0.072, 0.072, 0.08, 0x2a2c30, 0, -0.07, -0.23);
    box(0.03, 0.03, 0.04, 0x2a2c30, 0, -0.07, -0.29);
    box(0.17, 0.02, 0.025, 0x8a8a86, 0, -0.03, -0.1);   // изолента
    box(0.17, 0.02, 0.025, 0x8a8a86, 0, -0.03, 0.06);
    box(0.05, 0.045, 0.04, 0x0e0e10, 0, 0.02, -0.15);  // камера спереди
    box(0.02, 0.02, 0.012, 0x6a8ab0, 0, 0.02, -0.172); // её стёклышко
    box(0.012, 0.12, 0.012, 0x0e0e10, 0, 0.07, 0.14).rotation.x = -0.5; // антенна сзади
    box(0.07, 0.022, 0.012, team >= 0 ? TEAMS[team].color : 0xdddddd, 0, 0.01, 0.136); // огонёк цвета команды
    return g;
  },

  // ---------- Запуск ----------
  launch() {
    const G = Game, P = App.player;
    if (this.mine || this.endT > 0) return;
    const s = G.inv[G.slot];
    if (!s || s.id !== 'fpv') return;
    const eye = P.eyePos(), dir = P.lookDir();
    // перед лицом должно быть место — иначе дрон взорвался бы прямо у тебя в руках
    if (App.world.raycast(eye, dir, 1.4)) { UI.feed('Мало места для взлёта — отойди от стены'); Sound.play('deny'); return; }
    G.inv[G.slot] = null; // одноразовый
    const id = (G.myTeam + 1) * 100000 + (G.rocketSeq = (G.rocketSeq || 0) + 1);
    const m = this.buildModel(G.myTeam);
    App.scene.add(m);
    this.mine = {
      id, m,
      pos: eye.clone().addScaledVector(dir, 0.9),
      vel: dir.clone().multiplyScalar(3).add(new THREE.Vector3(0, 2, 0)), // подбросили вперёд-вверх
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, P.yaw, 0, 'YXZ')), // ровно, носом туда, куда смотришь
      w: new THREE.Vector3(),       // скорость поворота (в осях дрона)
      turb: new THREE.Vector3(),    // болтанка
      gust: new THREE.Vector3(), gustTo: new THREE.Vector3(), gustT: 0, // ветер
      thr: FPV.gravity / FPV.thrust, // газ — сразу «висеть»
      bat: FPV.battery,
      signal: 1,
      ctl: true,                    // связь есть (false — потеряна, падает)
      armT: 0.3,                    // первые доли секунды ЛКМ не взрывает (тот же клик, что запустил)
      life: 0, sendT: 0,
      buzz: Sound.buzz(),
    };
    this.enterView();
    UI.feed('Дрон в воздухе! W/S — газ, мышь — нос и поворот, A/D — крен, ЛКМ — взорвать');
    UI.hud();
  },

  // Камера — в дрон: мыльная картинка, блёклые цвета, дымка, широкий объектив
  enterView() {
    this.view = true;
    App.player.piloting = true;
    App.player.aiming = false;
    App.renderer.setPixelRatio(FPV.pixel * Math.min(devicePixelRatio, 2));
    App.canvas.classList.add('fpvCam');
    $('hud').classList.add('fpvOn');
    $('fpv').hidden = false;
    const f = App.scene.fog;
    this.fogWas = [f.near, f.far];
    f.near = FPV.fogNear; f.far = FPV.fogFar;
    App.camera.fov = FPV.fov;
    App.camera.updateProjectionMatrix();
  },

  // Камера — обратно в глаза
  exitView() {
    this.endT = 0;
    if (!this.view) return;
    this.view = false;
    App.player.piloting = false;
    App.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    App.canvas.classList.remove('fpvCam');
    App.canvas.style.transform = '';
    $('hud').classList.remove('fpvOn');
    $('fpv').hidden = true;
    const f = App.scene.fog;
    if (this.fogWas) { f.near = this.fogWas[0]; f.far = this.fogWas[1]; }
    App.camera.fov = PLAYER.fov;
    App.camera.updateProjectionMatrix();
  },

  // Пилот умер — связи больше нет: дрон падает сам (и взорвётся, когда упадёт), камера уходит
  lostLink() {
    if (this.mine) this.mine.ctl = false;
    this.exitView();
  },

  // Всё убрать (новый раунд)
  clear() {
    if (this.mine) { App.scene.remove(this.mine.m); if (this.mine.buzz) this.mine.buzz.stop(); }
    this.mine = null;
    for (const b of this.bots) this.botEnd(b);
    this.bots = [];
    for (const id of [...this.others.keys()]) this.remove(id);
    this.exitView();
  },

  // ---------- Каждый кадр ----------
  update(dt) {
    const d = this.mine;
    if (d) this.fly(d, dt);
    if (this.bots.length) { // дроны операторов БПЛА
      const targets = Soldiers.targets();
      for (const b of [...this.bots]) this.botFly(b, dt, targets);
    }
    if (this.endT > 0) { // дрон взорвался — пару мгновений «снег», потом в глаза
      this.endT -= dt;
      this.drawNoise(0);
      $('fpvMsg').textContent = 'СИГНАЛ ПОТЕРЯН';
      if (this.endT <= 0) this.exitView();
    } else if (this.view && this.mine) {
      this.camera(this.mine);
      this.drawNoise(this.mine.ctl ? this.mine.signal : 0);
      if ((this.osdT -= dt) <= 0) { this.osdT = 0.1; this.osd(this.mine); }
    } else if (this.view) this.exitView();
    this.updateOthers(dt);
  },

  // Полёт моего дрона: связь, управление, физика, столкновения, сеть
  fly(d, dt) {
    const P = App.player, W = App.world;
    d.life += dt;
    d.armT -= dt;
    d.bat -= dt;
    // ----- связь: расстояние до пилота и стены между вами -----
    const eye = P.eyePos(), to = d.pos.clone().sub(eye), dist = to.length();
    let sig = 1 - Math.max(0, dist - FPV.noiseFrom) / (FPV.range - FPV.noiseFrom);
    if (dist > 1.5 && W.raycast(eye, to.normalize(), dist - 1)) sig -= FPV.wallLoss;
    d.signal += (Math.max(0, sig) - d.signal) * Math.min(1, dt * 4);
    if (d.ctl && sig <= 0) { d.ctl = false; UI.feed('Связь с дроном потеряна — он падает'); }
    if (d.ctl && d.bat <= 0) { d.ctl = false; UI.feed('Батарея дрона села — он падает'); }
    const linked = d.ctl;
    const inp = linked && this.view && Input.locked;

    // ----- ручки: мышь — нос и поворот, A/D — крен, W/S — газ -----
    const cmd = new THREE.Vector3();
    if (inp) {
      const k = FPV.mouse / Math.max(dt, 1 / 240); // сдвиг мыши за кадр → скорость поворота
      cmd.x = -Input.dy * k;
      cmd.y = -Input.dx * k;
      if (Input.down('KeyA')) cmd.z += FPV.rollRate;
      if (Input.down('KeyD')) cmd.z -= FPV.rollRate;
      if (Input.down('KeyW')) d.thr += FPV.throttleRate * dt;
      if (Input.down('KeyS')) d.thr -= FPV.throttleRate * dt;
      d.thr = Math.max(0, Math.min(1, d.thr));
      if (Input.mouseLeftPressed && d.armT <= 0) { this.detonate(d); return; }
    }
    // крен чуть-чуть сам возвращается к нулю (нос — нет)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(d.q);
    if (linked) cmd.z -= right.y * FPV.rollLevel;
    // дрон слушается с запаздыванием
    d.w.lerp(cmd, Math.min(1, dt * FPV.response));
    if (!linked) d.w.multiplyScalar(Math.exp(-dt)); // без связи — кувыркается как упал
    // болтанка: плавно гуляющие толчки, на скорости сильнее
    const speed = d.vel.length();
    const rnd = () => Math.random() - 0.5;
    d.turb.x += rnd() * dt * 30; d.turb.y += rnd() * dt * 18; d.turb.z += rnd() * dt * 30;
    d.turb.multiplyScalar(Math.exp(-2.5 * dt));
    const rate = d.w.clone().addScaledVector(d.turb, FPV.wobble * (0.6 + speed / 20));
    const ang = rate.length() * dt;
    if (ang > 1e-6) d.q.multiply(new THREE.Quaternion().setFromAxisAngle(rate.normalize(), ang)).normalize();

    // ----- тяга, тяжесть, ветер, сопротивление -----
    let thr = linked ? (inp && Input.down('Space') ? 1 : d.thr) : 0;
    if (d.bat < FPV.lowBattery) thr *= 0.55 + 0.45 * Math.max(0, d.bat) / FPV.lowBattery; // батарея садится — тянет слабее
    d.thrNow = thr;
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(d.q);
    const acc = up.multiplyScalar(FPV.thrust * thr);
    acc.y -= FPV.gravity;
    if ((d.gustT -= dt) <= 0) { d.gustT = 1 + Math.random() * 2; d.gustTo.set(rnd() * 2, rnd() * 0.8, rnd() * 2).multiplyScalar(FPV.wind); }
    d.gust.lerp(d.gustTo, Math.min(1, dt * 1.5));
    acc.add(d.gust);
    d.vel.addScaledVector(acc, dt);
    d.vel.multiplyScalar(Math.exp(-FPV.drag * dt));

    // ----- столкновения: во что врежемся на этом отрезке (как у ракеты РПГ) -----
    const hit = this.sweep(d.pos, d.vel, dt);
    if (hit) {
      this.explode(d, hit.at, hit.wall, hit.dir, hit.direct);
      if (hit.car) Car.directHit(hit.car.team, hit.car.kind);
      return;
    }
    d.pos.addScaledVector(d.vel, dt);
    // застрял в блоке (на всякий случай), улетел за мир или летит слишком долго — взрыв / пропал
    if (W.block(Math.floor(d.pos.x), Math.floor(d.pos.y), Math.floor(d.pos.z)) || d.life > FPV.battery + 20) { // проволоку пролетает
      this.explode(d, d.pos.clone(), null, d.vel.clone().normalize(), null);
      return;
    }
    if (d.pos.y < VOID_Y) { this.clearMine(); return; }

    // ----- вид, звук, сеть -----
    d.m.position.copy(d.pos);
    d.m.quaternion.copy(d.q);
    d.m.visible = !this.view; // сам себя из камеры не видишь
    d.m.userData.props.forEach((p, i) => (p.rotation.y += (i % 3 ? 1 : -1) * dt * (8 + 70 * thr)));
    if (d.buzz) d.buzz.set(130 + 230 * thr, thr > 0 ? (this.view ? 0.12 : 0.5 * Sound.far({ x: d.pos.x - 0.5, y: d.pos.y - 0.5, z: d.pos.z - 0.5 }, 45)) : 0);
    if ((d.sendT -= dt) <= 0) {
      d.sendT = 1 / FPV.sendRate;
      const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
      Net.send({ t: 'fpv', id: d.id, p: [r2(d.pos.x), r2(d.pos.y), r2(d.pos.z)], q: [r3(d.q.x), r3(d.q.y), r3(d.q.z), r3(d.q.w)], th: r2(thr) });
    }
  },

  // Во что врежется дрон на отрезке этого кадра (как ракета РПГ): блок, соперник, боевик, рядовой, вездеход.
  // null — ни во что; иначе { at — где взорваться, wall — блок (для дыры), dir, direct — в кого прямо, car — машина }
  sweep(pos, vel, dt) {
    const W = App.world, G = Game;
    const step = vel.length() * dt, R = 0.18; // R — «радиус» дрона
    if (step <= 1e-5) return null;
    const dir = vel.clone().normalize(), reach = step + R;
    const wall = W.raycast(pos, dir, reach);
    let hd = wall ? wall.dist : Infinity, hitWall = wall, direct = null;
    if (G.remote && G.remoteAlive && G.remote.visible) {
      const t = G.remote.rayHit(pos, dir, Math.min(hd, reach));
      if (t !== null && t < hd) { hd = t; hitWall = null; direct = 'remote'; }
    }
    const mob = Mobs.rayHit(pos, dir, Math.min(hd, reach));
    if (mob && mob.dist < hd) { hd = mob.dist; hitWall = null; direct = mob.i; }
    const sol = Soldiers.rayHit(pos, dir, Math.min(hd, reach));
    if (sol && sol.dist < hd) { hd = sol.dist; hitWall = null; direct = 'S' + sol.s.id; }
    // машина (v0.86): врезался прямо в машину — экипаж погибает, машина горит (Car.directHit)
    let carHit = null;
    const car = Car.rayHitAny(pos, dir, Math.min(hd + 0.3, reach));
    if (car && car.dist <= hd + 0.3) { carHit = car; if (car.dist < hd) { hd = car.dist; hitWall = null; direct = null; } }
    if (direct === 'remote' && G.remote.sit) carHit = Car.enemyCar(G.enemyTeam(), G.remote.pos) || carHit; // сидит — его машина ближайшая к нему
    if (hd > reach) return null;
    return { at: pos.clone().addScaledVector(dir, Math.max(0, hd - R * 0.5)), wall: hitWall, dir, direct, car: carHit };
  },

  // ЛКМ в полёте: подорвать. Если прямо перед носом стена — пробьёт её, как ракета
  detonate(d) {
    const fw = new THREE.Vector3(0, 0, -1).applyQuaternion(d.q);
    const wall = App.world.raycast(d.pos, fw, 1.2);
    this.explode(d, d.pos.clone(), wall, fw, null);
  },

  // Взрыв моего дрона — тот же, что у ракеты РПГ (урон, дыра, сообщение 'boom' сопернику)
  explode(d, at, wall, dir, direct) {
    this.clearMine();
    Game.rocketBoom(d.id, at, wall, dir, direct, 'подорвался на своём дроне', FPV.splashMul);
    if (this.view) this.endT = 0.6;
  },

  clearMine() {
    const d = this.mine;
    if (!d) return;
    App.scene.remove(d.m);
    if (d.buzz) d.buzz.stop();
    this.mine = null;
  },

  // Соперник попал пулей в мой дрон — взрывается там, где был
  shotDown(id) {
    if (Shahed.shotDown(id)) return; // это мой шахед (v1.16) — у него несколько жизней
    const b = this.bots.find((o) => o.id === id);
    if (b) { if (!b.foe) UI.feed('Дрон оператора сбили!'); this.botExplode(b, b.pos.clone(), null, b.vel.clone().normalize(), null); return; }
    const d = this.mine;
    if (!d || d.id !== id) return;
    UI.feed('Твой дрон сбили!');
    this.explode(d, d.pos.clone(), null, d.vel.clone().normalize(), null);
  },

  // Камера в дроне: смотрит по носу, задрана вверх на camTilt; трясётся от моторов
  camera(d) {
    const cam = App.camera;
    cam.position.copy(d.pos).add(new THREE.Vector3(0, 0.03, -0.12).applyQuaternion(d.q));
    cam.quaternion.copy(d.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), FPV.camTilt));
    const sh = 0.004 + 0.01 * (d.thrNow || 0); // дрожь от моторов
    cam.rotateX((Math.random() - 0.5) * sh);
    cam.rotateZ((Math.random() - 0.5) * sh);
    if (Math.abs(cam.fov - FPV.fov) > 0.1) { cam.fov = FPV.fov; cam.updateProjectionMatrix(); }
  },

  // Надписи поверх картинки (как настоящий OSD): батарея, сигнал, высота, скорость, газ
  osd(d) {
    const bat = Math.max(0, d.bat / FPV.battery);
    const b = $('fpvBat');
    b.textContent = 'БАТ ' + Math.ceil(bat * 100) + '%';
    b.classList.toggle('low', d.bat < FPV.lowBattery);
    const bars = Math.round(d.signal * 5);
    $('fpvSig').textContent = 'СИГН ' + '▮'.repeat(bars) + '▯'.repeat(5 - bars);
    // высота над тем, что под дроном
    let alt = 0;
    for (let y = Math.floor(d.pos.y); y > d.pos.y - 60; y--) { if (App.world.solid(Math.floor(d.pos.x), y, Math.floor(d.pos.z))) { alt = d.pos.y - y - 1; break; } }
    $('fpvAlt').textContent = 'ВЫС ' + Math.max(0, alt).toFixed(1) + ' м';
    $('fpvSpd').textContent = Math.round(d.vel.length() * 3.6) + ' км/ч';
    $('fpvThr').firstElementChild.style.width = Math.round((d.thrNow || 0) * 100) + '%';
    $('fpvMsg').textContent = !d.ctl ? 'НЕТ СИГНАЛА' : d.bat < FPV.lowBattery ? 'БАТАРЕЯ!' : d.signal < 0.3 ? 'СЛАБЫЙ СИГНАЛ' : '';
  },

  // «Снег» поверх картинки: чем хуже сигнал, тем гуще; иногда кадр пропадает целиком, полосы, картинку дёргает
  drawNoise(sig) {
    if (!this.noiseCtx) {
      const c = $('fpvNoise');
      this.noiseCtx = c.getContext('2d');
      this.noiseImg = this.noiseCtx.createImageData(c.width, c.height);
    }
    const img = this.noiseImg, px = img.data, w = img.width, h = img.height;
    const bad = 1 - Math.max(0, Math.min(1, sig));
    const full = sig <= 0 || Math.random() < bad * bad * 0.3; // кадр пропал целиком
    const dens = full ? 1 : 0.08 + bad * 0.8;                  // сколько точек снега
    const alpha = full ? 255 : 70 + bad * 150;
    for (let i = 0; i < w * h; i++) {
      const o = i * 4, v = (Math.random() * 255) | 0;
      px[o] = px[o + 1] = px[o + 2] = v;
      px[o + 3] = Math.random() < dens ? alpha : 0;
    }
    // горизонтальные полосы помех
    const rows = full ? 0 : Math.floor(Math.random() * (1 + bad * 6));
    for (let r = 0; r < rows; r++) {
      const y = (Math.random() * h) | 0, v = Math.random() < 0.5 ? 230 : 20;
      for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 120 + bad * 100; }
    }
    this.noiseCtx.putImageData(img, 0, 0);
    // при плохом сигнале картинку дёргает вбок
    App.canvas.style.transform = bad > 0.4 && Math.random() < bad * 0.5 ? `translateX(${Math.round((Math.random() - 0.5) * 30 * bad)}px)` : '';
  },

  // ============================================================
  // ДРОНЫ ОПЕРАТОРОВ БПЛА (v1.05, просьба владельца). Оператор — рядовой s.uav (soldiers.js): берёт дрон из сундука,
  // выходит под открытое небо и запускает (botLaunch). Дальше дрон летит сам (botFly), оператор стоит с пультом:
  //  'up'     — взлёт вертикально на UAV.lift над головой;
  //  'cruise' — на высоте UAV.alt над землёй/крышами впереди летит к базе противника (дальше FPV.range от оператора —
  //             кружит на краю связи) и ищет цель: ближайшего врага, которого видно с дрона (UAV.see);
  //  'chase'  — нашёл: летит к цели на той же высоте; по горизонтали ближе «высота × UAV.diveK» — пикирует;
  //  'dive'   — пике в грудь цели с упреждением, ближе UAV.fuse — взрыв (тот же, что у FPV игрока: Game.rocketBoom);
  //  связи нет (оператор убит, батарея села, улетел за FPV.range) — моторы встают, падает и взрывается, где упадёт.
  // Сопернику — те же сообщения, что у дрона игрока ('fpv', 'boom'), он не отличает. Сбить можно так же.
  // v1.10: тот же автопилот ведёт и дроны ВРАЖЕСКИХ операторов офлайн (mobs.js, uavLaunch): у них b.foe = true,
  // «оператор» s — обёртка над ботом (s.mob). Цели — ты и твои рядовые; взрыв бьёт тебя в полную силу (rocketBoom, foe).
  // ============================================================
  botLaunch(s) {
    const p = s.body.pos, G = Game;
    const id = (G.myTeam + 1) * 100000 + (G.rocketSeq = (G.rocketSeq || 0) + 1);
    const m = this.buildModel(s.team);
    App.scene.add(m);
    // взлёт — не только на UAV.lift, но и выше крыш вокруг (v1.10): с балкона/из двора иначе врезается в соседнюю стену
    let top = 0;
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) top = Math.max(top, this.groundTop(p.x + dx, p.z + dz));
    const b = {
      id, m, s, team: s.team, foe: s.team !== G.myTeam,
      pos: new THREE.Vector3(p.x, p.y + 2.2, p.z), vel: new THREE.Vector3(0, 2, 0), q: new THREE.Quaternion(),
      yaw: s.yaw, bat: FPV.battery, life: 0, sendT: 0, ctl: true, thr: 0.5,
      state: 'up', upTo: Math.max(p.y + 1.8 + UAV.lift, top + 2),
      tgt: null, tgtAt: null, tgtVel: new THREE.Vector3(), seenT: 0, scanT: 0,
      buzz: Sound.buzz(),
    };
    this.bots.push(b);
    return b;
  },

  // Оператор отпускает дрон (тот взорвался, упал или пропал): берёт АК обратно
  botRelease(b) {
    const s = b.s;
    if (s && s.uavD === b) { s.uavD = null; if (s.mob) Mobs.uavDone(s.mob); else Soldiers.uavDone(s); }
  },
  // Связь пропала: дальше дрон падает сам
  botLost(b, why) {
    if (!b.ctl) return;
    b.ctl = false;
    b.state = 'fall';
    this.botRelease(b);
    if (why) UI.feed(why);
  },
  // Убрать дрон со сцены (без взрыва)
  botEnd(b) {
    App.scene.remove(b.m);
    if (b.buzz) b.buzz.stop();
    this.botRelease(b);
    this.bots = this.bots.filter((o) => o !== b);
  },
  botExplode(b, at, wall, dir, direct) {
    this.botEnd(b);
    Game.rocketBoom(b.id, at, wall, dir, direct, b.foe ? 'убит вражеским дроном' : 'подорвался на дроне своего оператора', FPV.splashMul, b.foe);
  },

  // Высота верха земли/крыши в столбце (x, z): клетка над самым верхним блоком (проволока и невидимая чаща не в счёт)
  groundTop(x, z) {
    const W = App.world, cx = Math.floor(x), cz = Math.floor(z);
    for (let y = WORLD.Y - 1; y > 0; y--) {
      const t = W.get(cx, y, cz);
      if (t !== B.AIR && t !== B.WIRE && !BLOCKS[t].hidden) return y + 1;
    }
    return 0;
  },

  // Видно ли цель t с дрона (луч до середины тела, дым тоже закрывает)
  botSees(pos, t) {
    const aim = new THREE.Vector3(t.pos.x, t.pos.y + t.h * 0.6, t.pos.z), d = pos.distanceTo(aim);
    if (d > UAV.see) return false;
    const wall = App.world.raycast(pos, aim.clone().sub(pos).normalize(), d);
    if (wall && wall.dist < d - 0.4) return false;
    return !Smoke.blocks(pos, aim);
  },

  // Цель в пределах связи от оператора (с запасом на пике)? Дальше — дрон потеряет связь, не долетев
  botInRange(b, t) {
    const op = b.s && b.s.body.pos;
    return !op || Math.hypot(t.pos.x - op.x, t.pos.z - op.z) < FPV.range - 6;
  },

  // Ближайший враг, которого видно с дрона (свои — не цель: ни ты, ни свои рядовые)
  botFind(b, targets) {
    let best = null, bd = Infinity;
    for (const t of targets) {
      if (t.team === b.team || !this.botInRange(b, t)) continue;
      if (b.foe ? t.kind === 'M' : t.kind === 'me') continue; // своему дрону ты не цель; вражескому не цель боты (они его команда)
      const d = b.pos.distanceTo(t.pos);
      if (d < bd && this.botSees(b.pos, t)) { bd = d; best = t; }
    }
    return best;
  },

  botFly(b, dt, targets) {
    const s = b.s, op = s && s.alive ? s.body.pos : null;
    b.life += dt; b.bat -= dt;
    // ----- связь -----
    if (b.ctl) {
      if (!op) this.botLost(b, b.foe ? 'Вражеский оператор БПЛА убит — его дрон падает' : 'Оператор БПЛА погиб — его дрон падает');
      else if (b.bat <= 0) this.botLost(b, b.foe ? '' : 'Батарея дрона оператора села — дрон падает');
      else if (Math.hypot(b.pos.x - op.x, b.pos.z - op.z) > FPV.range) this.botLost(b, b.foe ? '' : 'Дрон оператора улетел за связь — падает');
    }
    const want = new THREE.Vector3(); // какая скорость нужна
    let accel = UAV.accel;
    if (b.ctl) {
      // ----- цель: следим за той, что есть; нет — ищем (раз в 0.25 с) -----
      if (b.tgt) {
        const t = targets.find((o) => o.key === b.tgt.key);
        if (!t || (b.state === 'chase' && !this.botInRange(b, t))) { b.tgt = null; if (b.state === 'chase') b.state = 'cruise'; } // убита / пропала / ушла за связь
        else {
          if (b.tgtAt) { // скорость цели — для упреждения
            const v = t.pos.clone().sub(b.tgtAt).divideScalar(Math.max(dt, 1e-3));
            if (v.length() < 15) b.tgtVel.lerp(v, Math.min(1, dt * 4));
          }
          b.tgtAt = t.pos.clone();
          b.tgt = t;
        }
      }
      if ((b.scanT -= dt) <= 0) {
        b.scanT = 0.25;
        if (b.tgt) {
          if (this.botSees(b.pos, b.tgt)) b.seenT = 0;
          else if ((b.seenT += 0.25) > UAV.forget && b.state !== 'dive') { b.tgt = null; b.state = 'cruise'; }
        }
        if (!b.tgt && (b.state === 'cruise' || b.state === 'chase')) {
          const t = this.botFind(b, targets);
          if (t) { b.tgt = t; b.tgtAt = t.pos.clone(); b.tgtVel.set(0, 0, 0); b.seenT = 0; b.state = 'chase'; }
        }
      }
      // ----- куда лететь -----
      const hs = Math.hypot(b.vel.x, b.vel.z);
      const fx = hs > 1 ? b.vel.x / hs : -Math.sin(b.yaw), fz = hs > 1 ? b.vel.z / hs : -Math.cos(b.yaw);
      // высота: над землёй и крышами впереди (смотрим на 14 блоков по ходу)
      let top = 0;
      for (const k of [0, 3, 6, 10, 14]) top = Math.max(top, this.groundTop(b.pos.x + fx * k, b.pos.z + fz * k));
      let alt = top + UAV.alt;
      let gx, gz; // куда по горизонтали
      if (b.state === 'up') {
        want.set(0, UAV.climb, 0);
        if (b.pos.y >= b.upTo) b.state = b.tgt ? 'chase' : 'cruise';
      } else if (b.state === 'dive' && b.tgt) {
        const t = b.tgt, aim = new THREE.Vector3(t.pos.x, t.pos.y + t.h * 0.55, t.pos.z);
        const d = b.pos.distanceTo(aim);
        if (d < UAV.fuse) { this.botExplode(b, b.pos.clone(), null, b.vel.clone().normalize(), null); return; } // взрыватель
        aim.addScaledVector(b.tgtVel, Math.min(1.2, d / UAV.diveSpeed) * 0.8); // упреждение
        want.copy(aim.sub(b.pos).normalize().multiplyScalar(UAV.diveSpeed));
        accel = UAV.diveAccel;
      } else {
        if (b.state === 'dive') b.state = 'cruise'; // цель в пике пропала
        if (b.tgt) { // к цели, не ниже её головы + 4
          gx = b.tgt.pos.x; gz = b.tgt.pos.z;
          alt = Math.max(alt, b.tgt.pos.y + 4);
          const h = Math.hypot(gx - b.pos.x, gz - b.pos.z), above = b.pos.y - (b.tgt.pos.y + 1);
          if (h < Math.max(0, above) * UAV.diveK + 2 && this.botSees(b.pos, b.tgt)) {
            b.state = 'dive';
            if (!b.foe) UI.feed('Оператор БПЛА: «Цель вижу — захожу в пике!»');
            else if (b.tgt.kind === 'me') { UI.feed('⚠ Вражеский дрон пикирует на тебя!'); }
          }
        } else { // к базе противника, но не дальше связи — там кружит
          const sp = MAP.spawns[1 - b.team] || { x: WORLD.X / 2, z: b.team ? 0 : WORLD.Z };
          gx = sp.x; gz = sp.z;
          if (op) {
            const ox = gx - op.x, oz = gz - op.z, ol = Math.hypot(ox, oz), lim = FPV.range - 12;
            if (ol > lim) { gx = op.x + ox / ol * lim; gz = op.z + oz / ol * lim; }
          }
          if (b.bat < UAV.giveUp && b.state !== 'drop') { b.state = 'drop'; if (!b.foe) UI.feed('Оператор БПЛА: «Целей нет, батарея садится — роняю дрон»'); }
        }
        let dx = gx - b.pos.x, dz = gz - b.pos.z;
        const dl = Math.hypot(dx, dz) || 1;
        dx /= dl; dz /= dl;
        if (!b.tgt && dl < 7) { const k = Math.max(0, (dl - 4) / 3); [dx, dz] = [-dz + dx * k, dx + dz * k]; } // кружит над точкой
        let sp = UAV.speed;
        const climb = alt - b.pos.y;
        if (climb > 2) sp *= Math.max(0.15, 1 - (climb - 2) / 6); // надо сильно набрать высоту — притормаживает
        if (b.state === 'drop') { sp = 2; }
        const vl = Math.hypot(dx, dz) || 1;
        want.set(dx / vl * sp, Math.max(-5, Math.min(UAV.climb, climb * 2)), dz / vl * sp);
        if (b.state === 'drop') want.y = -12;
      }
      b.thr = b.state === 'dive' ? 1 : 0.45 + 0.4 * Math.max(0, Math.min(1, want.y / UAV.climb + 0.3));
    } else {
      // без связи: моторы встали — просто падает
      b.thr = 0;
      want.copy(b.vel); want.y -= FPV.gravity * 4; accel = FPV.gravity;
    }
    // скорость тянется к нужной, но не резче accel
    const dv = want.sub(b.vel), dl = dv.length(), maxDv = accel * dt;
    if (dl > maxDv) dv.multiplyScalar(maxDv / dl);
    b.vel.add(dv);

    // ----- столкновения (как у дрона игрока) -----
    const hit = this.sweep(b.pos, b.vel, dt);
    if (hit) {
      this.botExplode(b, hit.at, hit.wall, hit.dir, hit.direct);
      if (hit.car) Car.directHit(hit.car.team, hit.car.kind);
      return;
    }
    b.pos.addScaledVector(b.vel, dt);
    const W = App.world;
    if (W.block(Math.floor(b.pos.x), Math.floor(b.pos.y), Math.floor(b.pos.z)) || b.life > FPV.battery + 20) {
      this.botExplode(b, b.pos.clone(), null, b.vel.clone().normalize(), null); return;
    }
    if (b.pos.y < VOID_Y) { this.botEnd(b); return; }

    // ----- вид: нос по ходу, наклон вперёд на скорости, в пике — носом вниз -----
    const hs = Math.hypot(b.vel.x, b.vel.z);
    if (hs > 0.5) b.yaw = Math.atan2(-b.vel.x, -b.vel.z);
    const pitch = b.state === 'dive' || !b.ctl ? Math.atan2(b.vel.y, Math.max(hs, 0.1)) : -0.35 * Math.min(1, hs / UAV.speed);
    b.q.setFromEuler(new THREE.Euler(Math.max(-1.45, Math.min(0.3, pitch)), b.yaw, 0, 'YXZ'));
    b.m.position.copy(b.pos);
    b.m.quaternion.copy(b.q);
    b.m.userData.props.forEach((p, i) => (p.rotation.y += (i % 3 ? 1 : -1) * dt * (8 + 70 * b.thr)));
    if (b.buzz) b.buzz.set(130 + 230 * b.thr, b.thr > 0 ? 0.5 * Sound.far({ x: b.pos.x - 0.5, y: b.pos.y - 0.5, z: b.pos.z - 0.5 }, 45) : 0);
    if ((b.sendT -= dt) <= 0) {
      b.sendT = 1 / FPV.sendRate;
      const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
      Net.send({ t: 'fpv', id: b.id, p: [r2(b.pos.x), r2(b.pos.y), r2(b.pos.z)], q: [r3(b.q.x), r3(b.q.y), r3(b.q.z), r3(b.q.w)], th: r2(b.thr) });
    }
  },

  // ---------- Дроны соперника (только рисуем; столкновения считает он сам) ----------
  onNet(m) {
    let o = this.others.get(m.id);
    if (!o) {
      o = { m: this.buildModel(Game.enemyTeam()), pos: new THREE.Vector3(...m.p), q: new THREE.Quaternion(...m.q),
            tp: new THREE.Vector3(...m.p), tq: new THREE.Quaternion(), vel: new THREE.Vector3(), thr: 0, seen: 0, buzz: Sound.buzz() };
      App.scene.add(o.m);
      this.others.set(m.id, o);
      UI.feed('Слышишь жужжание? Вражеский дрон в воздухе!');
    }
    // скорость — по двум последним сообщениям (боты целятся с упреждением назад, см. aiShoot)
    const now = performance.now(), dts = (now - o.seen) / 1000;
    if (o.seen && dts > 0.02 && dts < 0.5) {
      o.vel.set(m.p[0] - o.tp.x, m.p[1] - o.tp.y, m.p[2] - o.tp.z).divideScalar(dts);
      if (o.vel.length() > 40) o.vel.set(0, 0, 0);
    }
    o.tp.set(...m.p); o.tq.set(...m.q).normalize(); o.thr = m.th || 0;
    o.seen = now;
  },

  remove(id) {
    const o = this.others.get(id);
    if (!o) return;
    App.scene.remove(o.m);
    if (o.buzz) o.buzz.stop();
    this.others.delete(id);
  },

  updateOthers(dt) {
    const now = performance.now();
    for (const [id, o] of this.others) {
      if (now - o.seen > 3000) { this.remove(id); continue; } // давно молчит (хозяин ушёл) — убираем
      const k = Math.min(1, dt * 12);
      o.pos.lerp(o.tp, k); o.q.slerp(o.tq, k);
      o.m.position.copy(o.pos); o.m.quaternion.copy(o.q);
      o.m.userData.props.forEach((p, i) => (p.rotation.y += (i % 3 ? 1 : -1) * dt * (8 + 70 * o.thr)));
      if (o.buzz) o.buzz.set(130 + 230 * o.thr, o.thr > 0 ? 0.55 * Sound.far({ x: o.pos.x - 0.5, y: o.pos.y - 0.5, z: o.pos.z - 0.5 }, 45) : 0);
    }
  },

  // ============================================================
  // БОТЫ СТРЕЛЯЮТ ПО ДРОНАМ (v0.78): боевики/террористы (mobs.js) и рядовые (soldiers.js). Числа — FPV.ai*.
  // ============================================================
  // Все дроны в воздухе, что есть у меня: мой и соперника. team — чей
  airborne() {
    const list = [], d = this.mine;
    if (d) list.push({ id: d.id, team: Game.myTeam, pos: d.pos, vel: d.vel, mine: true });
    for (const b of this.bots) list.push({ id: b.id, team: b.team, pos: b.pos, vel: b.vel, mine: true }); // и вражеских операторов офлайн (b.team — их)
    for (const [id, o] of this.others) if (!o.downed) list.push({ id, team: Game.enemyTeam(), pos: o.pos, vel: o.vel, mine: false });
    Shahed.airborne(list); // и шахеды (v1.16): у них t.r — «толщина» побольше
    Car.airborne(list);    // и вертолёты в воздухе (v1.55): большая цель, видно дальше (t.range), держат много пуль
    return list;
  },

  // Какой дрон виден отсюда: ближайший в FPV.aiRange, кроме дронов команды team (-1 — все чужие: так у боевиков).
  // lean — боевик высовывается из окна: стена в первых 0.8 блока не мешает (как в Mobs.visible)
  aiSpot(eye, team, lean) {
    let best = null, bd = Infinity;
    for (const t of this.airborne()) {
      if (t.team === team) continue;
      const d = eye.distanceTo(t.pos);
      if (d >= bd || d >= (t.range || FPV.aiRange)) continue;
      const dir = t.pos.clone().sub(eye).normalize(), l = lean ? Math.min(0.8, d - 0.5) : 0;
      const wall = App.world.raycast(eye.clone().addScaledVector(dir, l), dir, d - l);
      if (wall && wall.dist < d - l - 0.3) continue;
      if (Smoke.blocks(eye, t.pos)) continue; // дрон в дыму / за дымом не видно (v0.84)
      best = t; bd = d;
    }
    return best;
  },

  // Выстрел бота по дрону t из точки eye. aimT — сколько секунд он уже ведёт этот дрон (чем дольше — тем точнее).
  // Пуля летит туда, где дрон был FPV.aiLag назад, с разбросом; попала — дрон взрывается.
  // Возвращает { end — куда долетела пуля (для трассера), wall — в какой блок попала (для крошек) }
  aiShoot(eye, t, aimT, lean) {
    const aim = t.pos.clone().addScaledVector(t.vel, -FPV.aiLag);
    const dir = aim.sub(eye).normalize();
    const sp = FPV.aiSpread * (1 - (1 - FPV.aiSteady) * Math.min(1, aimT / FPV.aiSteadyTime));
    const ang = Math.random() * Math.PI * 2, r = sp * Math.sqrt(Math.random());
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    dir.addScaledVector(right, Math.cos(ang) * r).addScaledVector(up, Math.sin(ang) * r).normalize();
    const start = eye.clone().addScaledVector(dir, lean ? Math.min(0.8, eye.distanceTo(t.pos) - 0.5) : 0.45);
    const maxD = (t.range || FPV.aiRange) + 8;
    const wall = App.world.raycast(start, dir, maxD);
    let dist = wall ? wall.dist : maxD, hit = false;
    // шар радиусом aiHitR вокруг дрона (там, где он сейчас)
    const v = t.pos.clone().sub(start), tt = v.dot(dir), d2 = v.lengthSq() - tt * tt, R = t.r || FPV.aiHitR;
    if (tt > 0 && d2 < R * R && tt - Math.sqrt(R * R - d2) < dist) { dist = Math.max(0, tt - Math.sqrt(R * R - d2)); hit = true; }
    if (hit) this.aiDowned(t);
    return { end: start.addScaledVector(dir, dist), wall: hit ? null : wall };
  },

  // Бот сбил дрон: мой — взрываю сам, соперника — сообщаю ему (взорвёт он, как от пули игрока)
  aiDowned(t) {
    if (t.heli) { Car.aiHit(t); return; } // вертолёт (v1.55) держит HELI.hp попаданий
    if (t.mine) { this.shotDown(t.id); return; }
    if (t.shahed) { Net.send({ t: 'fpvHit', id: t.id }); return; } // шахед держит несколько попаданий — стреляем дальше
    const o = this.others.get(t.id);
    if (o) o.downed = true; // больше по нему не стреляем — ждём его 'boom'
    Net.send({ t: 'fpvHit', id: t.id });
    UI.feed('Вражеский дрон сбит!');
  },

  // Пуля в чужой дрон? (шар радиусом 0.35 вокруг него) → { id, dist } ближайшего или null.
  // Чужие — дроны соперника и (офлайн) вражеских операторов БПЛА
  rayHit(origin, dir, maxDist) {
    let best = null;
    const list = [...this.others];
    for (const b of this.bots) if (b.foe) list.push([b.id, b]);
    for (const [id, o] of list) {
      const v = o.pos.clone().sub(origin), t = v.dot(dir);
      if (t < 0 || t > maxDist) continue;
      const d2 = v.lengthSq() - t * t, r = 0.35;
      if (d2 > r * r) continue;
      const hit = t - Math.sqrt(r * r - d2);
      if (!best || hit < best.dist) best = { id, dist: hit };
    }
    for (const [id, o] of Shahed.others) { // шахеды соперника (v1.16): крупная цель
      const v = o.pos.clone().sub(origin), t = v.dot(dir), r = SHAHED.hitR;
      if (t < 0 || t > maxDist) continue;
      const d2 = v.lengthSq() - t * t;
      if (d2 > r * r) continue;
      const hit = t - Math.sqrt(r * r - d2);
      if (!best || hit < best.dist) best = { id, dist: hit, shahed: true };
    }
    return best;
  },
};
