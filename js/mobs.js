// ============================================================
// mobs.js — БОЕВИКИ в заброшенной многоэтажке (центр карты)
//
// Кто что решает:
//  • ХОСТ ведёт всех боевиков: ходит ими по постам, ищет, кого видно
//    из окна, стреляет (шанс попасть зависит от расстояния) и считает их здоровье.
//    10 раз в секунду рассылает, где они стоят (сообщение 'mobs').
//  • Гость только рисует их там, где сказал хост. Когда гость бьёт боевика —
//    шлёт хосту 'mhit'. Выстрел боевика хост шлёт как 'shot': гость рисует
//    трассер и, если попали в него, сам отнимает себе здоровье.
// Настройки (урон, меткость, дальность) — MOB в config.js. Посты — MAP.mobs в map.js.
// ============================================================

// ---------- Как выглядит боевик ----------
// Камуфляж, тёмный жилет с подсумками, балаклава с прорезью для глаз, ствол в обеих руках.
// ak = true — у него АК-47 (деревянные приклад и цевьё, изогнутый магазин), иначе — простая чёрная винтовка.
// team (0/1) — это РЯДОВОЙ команды (soldiers.js): камуфляж команды, каска с полосой, лицо открыто, повязка на рукаве.
// style 'ww' — враг миссии «Окопы» (v0.64): серо-зелёная шинель, круглая каска, противогаз; ak — пулемёт, иначе винтовка со штыком.
class MobView {
  constructor(scene, ak, team = -1, style = '') {
    this.scene = scene;
    this.team = team;
    this.maxHp = team >= 0 ? SOLDIER.hp : MOB.hp;
    this.root = new THREE.Group();
    const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
    // у рядового форма — камуфляж команды (как у игроков); 'camo' / 'camoDark' — такие куски
    const camo = team >= 0 ? new THREE.MeshLambertMaterial({ map: camoTexture(team) }) : null;
    const camoD = team >= 0 ? new THREE.MeshLambertMaterial({ map: camoTexture(team), color: 0xa0a0a0 }) : null;
    let shift = 0;
    const box = (parent, w, h, d, c, x, y, z, rx = 0) => {
      const m = c === 'camo' || c === 'camoDark'
        ? new THREE.Mesh(camoBox(w, h, d, ++shift), c === 'camo' ? camo : camoD)
        : new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.rotation.x = rx; parent.add(m); return m;
    };
    const soldier = team >= 0, ww = style === 'ww';
    const CAMO = soldier ? 'camo' : ww ? 0x5f6455 : 0x5b6040, CAMO_D = soldier ? 'camoDark' : ww ? 0x4a4e42 : 0x434731;
    const VEST = soldier ? 0x3c4226 : ww ? 0x5a6050 : 0x2f3324, BOOT = 0x1d1b18, MASK = 0x1a1a1c, SKIN = 0xc99a74, GUN = 0x232325;

    // ноги (крепим за бедро, чтобы шагать)
    const leg = (x) => {
      const pivot = new THREE.Group(); pivot.position.set(x, 0.75, 0);
      box(pivot, 0.24, 0.6, 0.26, CAMO_D, 0, -0.3, 0);
      box(pivot, 0.26, 0.16, 0.32, BOOT, 0, -0.67, -0.03);
      this.root.add(pivot); return pivot;
    };
    this.legL = leg(-0.13); this.legR = leg(0.13);

    // туловище: куртка + жилет с подсумками
    this.torso = new THREE.Group(); this.torso.position.y = 0.75; this.root.add(this.torso);
    box(this.torso, 0.5, 0.7, 0.26, CAMO, 0, 0.35, 0);
    if (ww) { // шинель: длинные полы до колен, кожаный ремень с подсумками, скатка через плечо
      box(this.torso, 0.54, 0.46, 0.3, VEST, 0, 0.42, 0);
      box(this.torso, 0.56, 0.42, 0.32, CAMO, 0, -0.18, 0);                        // полы шинели
      box(this.torso, 0.56, 0.07, 0.32, 0x3e2e1e, 0, 0.06, 0);                      // ремень
      for (const x of [-0.14, 0.14]) box(this.torso, 0.12, 0.1, 0.06, 0x4a3826, x, 0.06, -0.18); // подсумки
      box(this.torso, 0.1, 0.62, 0.33, 0x4a4e40, 0.12, 0.38, 0, 0).rotation.z = 0.6; // скатка
    } else {
      box(this.torso, 0.54, 0.46, 0.3, VEST, 0, 0.42, 0);
      for (const x of [-0.14, 0, 0.14]) box(this.torso, 0.11, 0.13, 0.06, CAMO_D, x, 0.3, -0.17); // подсумки
      box(this.torso, 0.54, 0.06, 0.3, BOOT, 0, 0.02, 0); // ремень
    }

    this.head = new THREE.Group(); this.head.position.y = 0.7; this.torso.add(this.head);
    if (soldier) {
      // рядовой: открытое лицо, каска цвета хаки с полосой команды
      const TEAM = TEAMS[team].color, HELM = 0x4a5230;
      box(this.head, 0.42, 0.42, 0.42, SKIN, 0, 0.21, 0);
      for (const sx of [-0.09, 0.09]) {
        box(this.head, 0.08, 0.05, 0.02, 0xf2f2ee, sx, 0.24, -0.212);  // белок
        box(this.head, 0.04, 0.05, 0.02, 0x2a2018, sx, 0.24, -0.222);  // зрачок
      }
      box(this.head, 0.06, 0.08, 0.05, 0xb48460, 0, 0.17, -0.23);        // нос
      box(this.head, 0.12, 0.025, 0.01, 0x7a3a2e, 0, 0.08, -0.212);      // рот
      box(this.head, 0.5, 0.2, 0.5, HELM, 0, 0.45, 0);                   // каска
      box(this.head, 0.54, 0.05, 0.54, HELM, 0, 0.36, 0);                // поля каски
      box(this.head, 0.51, 0.05, 0.51, TEAM, 0, 0.42, 0);                // полоса команды
      box(this.head, 0.03, 0.14, 0.02, 0x2a2a22, -0.2, 0.25, -0.2);     // ремешок каски
      box(this.head, 0.03, 0.14, 0.02, 0x2a2a22, 0.2, 0.25, -0.2);
    } else if (ww) {
      // противогаз (лица не видно): резиновая маска, два круглых стекла, коробка фильтра; сверху круглая каска с полями
      const HELM = 0x474c42;
      box(this.head, 0.43, 0.43, 0.43, 0x34352f, 0, 0.21, 0);
      for (const sx of [-0.1, 0.1]) {
        box(this.head, 0.13, 0.12, 0.03, 0x22231f, sx, 0.25, -0.222);   // оправа
        box(this.head, 0.09, 0.08, 0.02, 0x8fa0a0, sx, 0.25, -0.236);   // стекло
      }
      box(this.head, 0.14, 0.13, 0.12, 0x2a2b26, 0, 0.09, -0.27);       // хобот / фильтр
      box(this.head, 0.1, 0.1, 0.03, 0x55584e, 0, 0.09, -0.335);
      box(this.head, 0.48, 0.16, 0.48, HELM, 0, 0.46, 0);               // каска
      box(this.head, 0.4, 0.06, 0.4, HELM, 0, 0.56, 0);                 // купол
      box(this.head, 0.6, 0.04, 0.6, HELM, 0, 0.39, 0);                 // широкие поля
    } else {
      // голова: балаклава, прорезь с глазами, кепка
      box(this.head, 0.44, 0.44, 0.44, MASK, 0, 0.22, 0);
      box(this.head, 0.36, 0.1, 0.02, SKIN, 0, 0.27, -0.222);
      box(this.head, 0.07, 0.05, 0.02, 0x101010, -0.09, 0.27, -0.232);
      box(this.head, 0.07, 0.05, 0.02, 0x101010, 0.09, 0.27, -0.232);
      box(this.head, 0.47, 0.1, 0.47, CAMO_D, 0, 0.47, 0);
      box(this.head, 0.47, 0.04, 0.16, CAMO_D, 0, 0.43, -0.3); // козырёк
    }

    // автомат — в группе gun (её наклоняем, когда целится вверх/вниз)
    this.gun = new THREE.Group(); this.gun.position.set(0.04, 0.42, -0.3); this.torso.add(this.gun);
    if (ww && ak) {
      // пулемёт: толстый кожух ствола с дырками, короб, сошки, лента
      box(this.gun, 0.13, 0.16, 0.4, GUN, 0, 0, -0.05);          // короб
      box(this.gun, 0.16, 0.16, 0.5, 0x3a3d38, 0, 0.01, -0.5);    // кожух охлаждения
      for (let k = 0; k < 4; k++) box(this.gun, 0.17, 0.03, 0.04, 0x1a1a18, 0, 0.06, -0.32 - k * 0.11); // прорези кожуха
      box(this.gun, 0.05, 0.05, 0.16, GUN, 0, 0.02, -0.82);      // дульце
      box(this.gun, 0.03, 0.26, 0.03, GUN, -0.07, -0.13, -0.66, 0.35); // сошки
      box(this.gun, 0.03, 0.26, 0.03, GUN, 0.07, -0.13, -0.66, 0.35);
      box(this.gun, 0.2, 0.05, 0.08, 0xb08a3a, -0.14, -0.02, -0.08); // лента с патронами
      box(this.gun, 0.07, 0.13, 0.22, 0x5a3a22, 0, -0.05, 0.22);  // приклад
    } else if (ww) {
      // винтовка со штыком: длинное деревянное ложе, затвор, тонкий ствол, штык
      box(this.gun, 0.08, 0.1, 0.9, 0x6e4626, 0, -0.01, -0.2);    // ложе
      box(this.gun, 0.06, 0.06, 0.22, GUN, 0, 0.06, -0.02);     // ствольная коробка
      box(this.gun, 0.03, 0.03, 0.08, GUN, 0.06, 0.07, 0.02);   // рукоять затвора
      box(this.gun, 0.035, 0.035, 0.3, GUN, 0, 0.03, -0.72);    // ствол
      box(this.gun, 0.02, 0.04, 0.3, 0xb8bcbe, 0, 0.0, -0.98);  // штык
      box(this.gun, 0.08, 0.14, 0.26, 0x6e4626, 0, -0.06, 0.32); // приклад
    } else if (ak) {
      const WOOD = 0x8a4b22, WOOD_D = 0x6a3818;
      box(this.gun, 0.1, 0.14, 0.44, GUN, 0, 0, -0.1);           // ствольная коробка
      box(this.gun, 0.11, 0.11, 0.26, WOOD, 0, -0.01, -0.44);    // цевьё (дерево)
      box(this.gun, 0.05, 0.04, 0.24, GUN, 0, 0.075, -0.42);     // газовая трубка над цевьём
      box(this.gun, 0.045, 0.045, 0.3, GUN, 0, 0.02, -0.7);      // ствол
      box(this.gun, 0.03, 0.07, 0.03, GUN, 0, 0.07, -0.8);       // мушка
      box(this.gun, 0.08, 0.13, 0.08, WOOD_D, 0, -0.12, 0.06, -0.3); // пистолетная рукоять
      box(this.gun, 0.085, 0.16, 0.1, 0x2a2420, 0, -0.14, -0.22, 0.25); // изогнутый магазин: верхняя часть…
      box(this.gun, 0.085, 0.14, 0.1, 0x2a2420, 0, -0.27, -0.29, 0.6);  // …и нижняя, загнута вперёд
      box(this.gun, 0.08, 0.13, 0.3, WOOD, 0, -0.05, 0.25);      // приклад (дерево, упирается в плечо)
    } else {
      box(this.gun, 0.1, 0.15, 0.62, GUN, 0, 0, -0.2);           // ствольная коробка
      box(this.gun, 0.05, 0.05, 0.36, GUN, 0, 0.03, -0.68);      // ствол
      box(this.gun, 0.09, 0.22, 0.1, GUN, 0, -0.17, -0.28);      // магазин
      box(this.gun, 0.08, 0.14, 0.3, 0x4a3524, 0, -0.04, 0.22);  // приклад (упирается в плечо)
    }
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0.03, -0.88); this.gun.add(this.muzzle);
    this.flashMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.22),
      new THREE.MeshBasicMaterial({ color: 0xffd25a, transparent: true, opacity: 0.9 }));
    this.flashMesh.visible = false; this.muzzle.add(this.flashMesh);

    // руки держат автомат: правая — за рукоять, левая — под цевьё
    // rx — поднять руку вперёд, ry — завести внутрь к автомату (сначала поднимаем, потом заводим: порядок YXZ)
    const arm = (x, rx, ry) => {
      const pivot = new THREE.Group(); pivot.position.set(x, 0.62, 0);
      pivot.rotation.order = 'YXZ';
      pivot.rotation.set(rx, ry, 0);
      box(pivot, 0.2, 0.42, 0.2, CAMO, 0, -0.21, 0);
      if (soldier) box(pivot, 0.215, 0.07, 0.215, TEAMS[team].color, 0, -0.12, 0); // повязка команды
      box(pivot, 0.18, 0.16, 0.18, 0x2a2a26, 0, -0.5, 0); // перчатка
      this.torso.add(pivot); return pivot;
    };
    this.armR = arm(0.36, 1.15, 0.5);
    this.armL = arm(-0.36, 1.4, -0.55);

    // полоска здоровья над головой (видна, только когда ранен)
    const c = document.createElement('canvas'); c.width = 64; c.height = 10;
    this.barCanvas = c;
    const tex = new THREE.CanvasTexture(c);
    this.bar = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    this.bar.scale.set(0.8, 0.12, 1); this.bar.position.y = 2.15; this.bar.visible = false;
    this.root.add(this.bar);

    this.target = new THREE.Vector3();
    this.targetYaw = 0; this.yaw = 0; this.aimPitch = 0;
    this.walk = 0; this.hurtT = 0; this.flashT = 0;
    this.alive = true; this.deadT = 0;
    this.lastPos = new THREE.Vector3();
    scene.add(this.root);
  }

  // Сразу поставить на место (без плавного подхода)
  snap(x, y, z, yaw) {
    this.target.set(x, y, z); this.root.position.copy(this.target); this.lastPos.copy(this.target);
    this.targetYaw = this.yaw = yaw;
  }
  setTarget(x, y, z, yaw) { this.target.set(x, y, z); this.targetYaw = yaw; }

  setHp(hp) {
    const f = Math.max(0, hp / this.maxHp);
    this.bar.visible = this.alive && f < 1;
    if (this.barHp === hp) return;
    this.barHp = hp;
    const ctx = this.barCanvas.getContext('2d');
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, 64, 10);
    ctx.fillStyle = f > 0.5 ? '#6ad04a' : f > 0.25 ? '#e0b030' : '#e04030';
    ctx.fillRect(1, 1, 62 * f, 8);
    this.bar.material.map.needsUpdate = true;
  }

  setAlive(a) {
    if (a === this.alive) return;
    this.alive = a;
    this.deadT = 0;
    if (a) { this.root.visible = true; this.root.rotation.x = 0; this.root.position.copy(this.target); }
    this.bar.visible = false;
  }

  hurt() { this.hurtT = 0.25; }
  flash() { this.flashT = 0.06; }

  // Откуда вылетает пуля (в координатах мира)
  muzzlePos() { this.root.updateMatrixWorld(true); return this.muzzle.getWorldPosition(new THREE.Vector3()); }

  update(dt) {
    const p = this.root.position;
    if (!this.alive) {
      // падает навзничь и через пару секунд исчезает
      this.deadT += dt;
      this.root.rotation.x = Math.min(Math.PI / 2, this.deadT * 6);
      if (this.deadT > 2.5) this.root.visible = false;
      return;
    }
    const k = Math.min(1, dt * 10);
    p.lerp(this.target, k);
    let dy = this.targetYaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * Math.min(1, dt * 8);
    this.root.rotation.y = this.yaw;
    this.gun.rotation.x = this.aimPitch;

    const moved = Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z) / Math.max(dt, 0.001);
    this.lastPos.copy(p);
    this.walk += dt * Math.min(moved, 4) * 3;
    const amp = Math.min(1, moved / 2) * 0.6;
    this.legL.rotation.x = Math.sin(this.walk) * amp;
    this.legR.rotation.x = -Math.sin(this.walk) * amp;

    this.flashT -= dt;
    this.flashMesh.visible = this.flashT > 0;
    this.flashMesh.rotation.z = Math.random() * Math.PI;
    this.hurtT = Math.max(0, this.hurtT - dt);
    const glow = this.hurtT > 0 ? 0x880000 : 0x000000;
    if (this.glow !== glow) {
      this.glow = glow;
      this.root.traverse((o) => { if (o.isMesh && o.material.emissive) o.material.emissive.setHex(glow); });
    }
  }

  // Попал ли луч в боевика? Расстояние или null
  rayHit(origin, dir, maxDist) {
    if (!this.alive) return null;
    const p = this.root.position, hw = 0.4;
    const box = new THREE.Box3(new THREE.Vector3(p.x - hw, p.y, p.z - hw), new THREE.Vector3(p.x + hw, p.y + 1.9, p.z + hw));
    const hit = new THREE.Ray(origin, dir).intersectBox(box, new THREE.Vector3());
    if (!hit) return null;
    const d = hit.distanceTo(origin);
    return d <= maxDist ? d : null;
  }

  occupies(x, y, z) {
    if (!this.alive) return false;
    const p = this.target, hw = 0.3;
    return x + 1 > p.x - hw && x < p.x + hw && z + 1 > p.z - hw && z < p.z + hw && y + 1 > p.y && y < p.y + 1.9;
  }
}

// ---------- Все боевики: мозги (у хоста) и картинка (у обоих) ----------
const Mobs = {
  list: [],
  tracers: [],
  sendT: 0,

  init(scene) {
    this.scene = scene;
    this.list.forEach((m) => scene.remove(m.view.root));
    // каждый второй (нечётный номер) — с АК-47; у обоих игроков одинаково, потому что MAP.mobs одинаковый
    // в «Зачистке» автомат у всех
    // в «Окопах» (v0.64) очередями бьют только пулемётчики — у их поста mg: true, остальные — стрелки с винтовками
    const ak = (i) => Game.mode === 'hunt' || (Game.mode === 'trench' ? !!MAP.mobs[i].mg : i % 2 === 1);
    const style = Game.mode === 'trench' ? 'ww' : '';
    this.list = MAP.mobs.map((post, i) => ({ post, ak: ak(i), view: new MobView(scene, ak(i), -1, style) }));
    this.tracerMat = new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9 });
    this.reset();
  },

  // Новый матч: все на постах, здоровы
  reset() {
    for (const m of this.list) {
      const p = m.post;
      Object.assign(m, { x: p.x, y: p.y, z: p.z, vy: 0, yaw: p.yaw, s: 0, dirSign: 1, hp: MOB.hp, alive: true,
        respawnT: 0, tgt: null, react: 0, fireT: MOB.fireEvery, pitch: 0, burstLeft: 0, burstT: 0,
        seenAt: null, seenT: -1e9, seenKey: null }); // где и когда последний раз видел цель (память)
      m.view.setAlive(true);
      m.view.snap(m.x, m.y, m.z, m.yaw);
      m.view.setHp(m.hp);
    }
    this.time = 0;
    this.alertT = -1e9; // до какого времени тревога (все начеку)
  },

  // Тревога: все боевики реагируют быстрее (в онлайне MOB.alertTime = 0 — тревоги нет)
  alarm() { if (MOB.alertTime) this.alertT = Math.max(this.alertT, this.time + MOB.alertTime); },

  // ----- Мозги (только у хоста). targets — [{team, pos (ноги), eye (высота глаз над ногами), key, sid — номер рядового}] -----
  think(dt, targets) {
    const W = App.world;
    this.time += dt;
    for (const m of this.list) {
      if (!m.alive) {
        m.respawnT -= dt;
        // новый приходит на пост, только если рядом с постом никого нет (не появляться перед носом)
        const near = targets.some((t) => Math.hypot(t.pos.x - m.post.x, t.pos.y - m.post.y, t.pos.z - m.post.z) < 7);
        if (m.respawnT <= 0 && !near && !Game.single()) { // в одиночных миссиях убитые не возвращаются
          Object.assign(m, { x: m.post.x, y: m.post.y, z: m.post.z, yaw: m.post.yaw, s: 0, hp: MOB.hp, alive: true, tgt: null, vy: 0, burstLeft: 0 });
          m.view.setAlive(true); m.view.snap(m.x, m.y, m.z, m.yaw);
        }
        continue;
      }
      // под ногами выломали пол — падает (как игрок, с ускорением). Упал в пустоту — погиб, без награды
      if (!W.solid(Math.floor(m.x), Math.floor(m.y - 0.01), Math.floor(m.z))) {
        m.vy = (m.vy || 0) - PLAYER.gravity * dt;
        let ny = m.y + m.vy * dt;
        if (W.solid(Math.floor(m.x), Math.floor(ny), Math.floor(m.z))) { ny = Math.floor(ny) + 1; m.vy = 0; }
        m.y = ny;
        if (m.y < VOID_Y) { m.alive = false; m.respawnT = MOB.respawn; m.view.setAlive(false); this.sendT = 0; continue; }
      } else m.vy = 0;
      // кого видно: ближайший в пределах дальности, если луч от глаз до глаз не упирается в блок
      const eye = new THREE.Vector3(m.x, m.y + 1.55, m.z);
      let best = null, bestD = m.ak ? MOB_AK.range : MOB.range;
      for (const t of targets) {
        const te = new THREE.Vector3(t.pos.x, t.pos.y + t.eye, t.pos.z);
        const d = eye.distanceTo(te);
        if (d >= bestD) continue;
        // луч проверяем не от глаз, а чуть впереди — боевик высовывается с автоматом из окна
        // (иначе у окна подоконник закрывает всё, что ниже). Стена вплотную всё равно закроет.
        const dir = te.clone().sub(eye).normalize();
        const lean = Math.min(0.8, d - 0.5);
        const wall = W.raycast(eye.clone().addScaledVector(dir, lean), dir, d - lean);
        if (wall && wall.dist < d - lean - 0.4) continue;
        best = { t, te, d }; bestD = d;
      }
      if (best) {
        // новая цель — сначала прицелиться (сравниваем с номером команды: 0 — это красные, а не «никого»)
        // (цель узнаём по ключу: игрок — 'P'+команда, рядовой — 'S'+номер)
        const key = best.t.key || 'P' + best.t.team;
        if (m.tgt !== key) {
          // помнит, что ты тут был, — огонь без задержки; тревога — почти без задержки; иначе — обычная реакция
          const remembered = key === m.seenKey && this.time - m.seenT < MOB.memory;
          m.tgt = key;
          m.react = remembered ? 0 : this.time < this.alertT ? MOB.alertReaction : MOB.reaction;
          if (MOB.instantFire && m.burstLeft <= 0) m.fireT = Math.min(m.fireT, 0); // очередь — сразу, как прицелится
        }
        m.seenAt = best.te.clone(); m.seenT = this.time; m.seenKey = key;
        this.alarm();
        m.yaw = Math.atan2(-(best.te.x - m.x), -(best.te.z - m.z));
        m.pitch = Math.atan2(best.te.y - 0.4 - eye.y, Math.hypot(best.te.x - m.x, best.te.z - m.z));
        m.react -= dt;
        if (m.react <= 0) {
          if (m.burstLeft > 0) {
            // идёт очередь из АК — следующая пуля через burstDelay
            if ((m.burstT -= dt) <= 0) { m.burstT = MOB_AK.burstDelay; m.burstLeft--; this.fire(m, best); }
          } else if ((m.fireT -= dt) <= 0) {
            if (m.ak) {
              m.fireT = MOB_AK.fireEvery * (0.8 + Math.random() * 0.4);
              m.burstLeft = MOB_AK.burst - 1; m.burstT = MOB_AK.burstDelay; // первая пуля — сейчас, остальные следом
            } else m.fireT = MOB.fireEvery * (0.8 + Math.random() * 0.4);
            this.fire(m, best);
          }
        }
      } else if (m.seenAt && this.time - m.seenT < MOB.memory) {
        // цель спряталась: держит прицел там, где её видел, и первые секунды лупит по укрытию
        m.tgt = null;
        const s = m.seenAt;
        m.yaw = Math.atan2(-(s.x - m.x), -(s.z - m.z));
        m.pitch = Math.atan2(s.y - 0.4 - eye.y, Math.hypot(s.x - m.x, s.z - m.z));
        if (m.ak && this.time - m.seenT < MOB.suppress) {
          if (m.burstLeft > 0) {
            if ((m.burstT -= dt) <= 0) { m.burstT = MOB_AK.burstDelay; m.burstLeft--; this.suppressShot(m, eye); }
          } else if ((m.fireT -= dt) <= 0) {
            m.fireT = MOB_AK.fireEvery * (0.8 + Math.random() * 0.4);
            m.burstLeft = MOB_AK.burst - 1; m.burstT = MOB_AK.burstDelay;
            this.suppressShot(m, eye);
          }
        } else m.burstLeft = 0;
      } else {
        m.tgt = null; m.pitch = 0; m.burstLeft = 0; // цель пропала — очередь обрывается
        this.patrol(m, dt, W);
      }
      m.view.setTarget(m.x, m.y, m.z, m.yaw);
      m.view.aimPitch = m.pitch;
    }
    this.broadcast(dt);
  },

  // Ходит туда-сюда вдоль поста. Упёрся в блок — разворачивается
  patrol(m, dt, W) {
    const p = m.post;
    if (m.y !== p.y) return; // упал со своего этажа — стоит, где упал
    if (!p.len) { m.yaw = p.yaw; return; } // пост без обхода (пулемёт в гнезде) — смотрит, куда смотрит пост
    let s = m.s + m.dirSign * MOB.walk * dt;
    if (s > p.len || s < 0) { m.dirSign *= -1; s = Math.max(0, Math.min(p.len, s)); }
    const nx = p.x + p.dx * s, nz = p.z + p.dz * s;
    const ahead = Math.floor(nx + p.dx * m.dirSign * 0.35), az = Math.floor(nz + p.dz * m.dirSign * 0.35);
    if (W.solid(ahead, m.y, az) || W.solid(ahead, m.y + 1, az)) { m.dirSign *= -1; return; }
    if (!W.block(ahead, Math.floor(m.y - 0.01), az)) { m.dirSign *= -1; return; } // впереди нет пола (край, ход в траншее) — назад
    m.s = s; m.x = nx; m.z = nz;
    m.yaw = Math.atan2(-p.dx * m.dirSign, -p.dz * m.dirSign);
  },

  // Выстрел: решаем, попал ли, рисуем и сообщаем
  fire(m, best) {
    const i = this.list.indexOf(m);
    let chance = Math.max(MOB.accMin, MOB.accNear - best.d * MOB.accPerBlock);
    if (m.ak) chance *= MOB_AK.accMul;
    const hit = Math.random() < chance;
    const head = hit && Math.random() < MOB.headChance; // попал — в голову или в корпус («Зачистка»; в онлайне шанс 0)
    const dmg = (m.ak ? MOB_AK.dmg : MOB.dmg) * (head ? MOB.headMul : 1);
    const chest = new THREE.Vector3(best.t.pos.x, best.t.pos.y + (head ? 1.6 : 1.1), best.t.pos.z);
    // промах — пуля уходит чуть в сторону
    const end = hit ? chest : chest.add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.3) * 1.4, (Math.random() - 0.5) * 2));
    const e = [end.x, end.y, end.z].map((v) => Math.round(v * 100) / 100);
    this.shotFx(i, e);
    const sid = best.t.sid; // стреляет в рядового (soldiers.js) — урон считает его хозяин
    Net.send({ t: 'shot', i, e, tgt: best.t.team, hit, dmg, sid });
    if (hit && sid !== undefined) Soldiers.hitByMob(sid, dmg, m);
    else if (hit && best.t.team === Game.myTeam) Game.mobShotMe(dmg, m, head);
  },

  // Огонь по укрытию: пуля летит туда, где видел цель (с разбросом), и бьёт в первый блок на пути — крошки, урона нет
  suppressShot(m, eye) {
    const i = this.list.indexOf(m), s = m.seenAt;
    const aim = new THREE.Vector3(s.x + (Math.random() - 0.5) * 1.4, s.y - 0.5 + (Math.random() - 0.5) * 1.2, s.z + (Math.random() - 0.5) * 1.4);
    const dist = eye.distanceTo(aim), dir = aim.clone().sub(eye).normalize();
    const lean = Math.min(0.8, dist - 0.5);
    const from = eye.clone().addScaledVector(dir, lean);
    const hit = App.world.raycast(from, dir, dist + 3 - lean);
    const end = hit ? from.clone().addScaledVector(dir, hit.dist) : aim;
    const e = [end.x, end.y, end.z].map((v) => Math.round(v * 100) / 100);
    this.shotFx(i, e);
    if (hit) Game.spawnDebris(hit.x, hit.y, hit.z, App.world.get(hit.x, hit.y, hit.z), 2, hit);
    Net.send({ t: 'shot', i, e, tgt: -1, hit: false, dmg: 0 });
  },

  // Вспышка, трассер и звук выстрела (у обоих игроков)
  shotFx(i, e) {
    const m = this.list[i];
    if (!m || !m.view.alive) return;
    m.view.flash();
    const from = m.view.muzzlePos();
    const end = new THREE.Vector3(e[0], e[1], e[2]);
    this.tracer(from, end);
    Sound.play(m.ak ? 'ak' : 'shot', { x: from.x - 0.5, y: from.y - 0.5, z: from.z - 0.5 });
    Sound.bullet(from, end); // пролетела у головы — свист
  },

  // След пули от from до to (гаснет за 0.08 с). Им пользуются и боевики, и пистолет игроков
  tracer(from, to) {
    const g = new THREE.BufferGeometry().setFromPoints([from, to]);
    const line = new THREE.Line(g, this.tracerMat.clone());
    this.scene.add(line);
    this.tracers.push({ line, life: 0.08 });
  },

  // Кто-то ударил боевика (только у хоста). from — откуда бил (повернётся туда)
  damage(i, dmg, team, from) {
    const m = this.list[i];
    if (!m || !m.alive) return;
    m.hp -= dmg;
    m.view.hurt();
    m.view.setHp(Math.max(0, m.hp));
    if (from) m.yaw = Math.atan2(-(from.x - m.x), -(from.z - m.z));
    if (m.tgt === null) { m.tgt = 'P' + team; m.react = MOB.reaction * 0.5; }
    // по нему попали — тревога, и он запоминает, откуда стреляли (будет лупить туда)
    this.alarm();
    if (from && MOB.memory) { m.seenAt = new THREE.Vector3(from.x, from.y + 1.5, from.z); m.seenT = this.time; m.seenKey = 'P' + team; }
    if (m.hp <= 0) {
      m.alive = false; m.respawnT = MOB.respawn;
      m.view.setAlive(false);
      Net.send({ t: 'mdead', i, by: team, coin: MOB.reward });
      Game.mobKilled(team, MOB.reward);
    }
    this.sendT = 0; // разослать сразу
  },

  // Хост рассылает, где боевики: [x, z, yaw, жив, здоровье, наклон автомата, y]
  broadcast(dt) {
    if (!Net.peers.size || (this.sendT -= dt) > 0) return;
    this.sendT = 1 / MOB_SEND_RATE;
    const r = (v) => Math.round(v * 100) / 100;
    Net.send({ t: 'mobs', s: this.list.map((m) => [r(m.x), r(m.z), r(m.yaw), m.alive ? 1 : 0, m.hp, r(m.pitch), r(m.y)]) });
  },

  // Гость: пришло состояние от хоста
  applyState(s) {
    s.forEach((st, i) => {
      const m = this.list[i];
      if (!m) return;
      const alive = st[3] === 1;
      if (alive && !m.view.alive) m.view.snap(st[0], st[6], st[1], st[2]);
      m.alive = alive;
      m.hp = st[4];
      m.view.setAlive(alive);
      m.view.setTarget(st[0], st[6], st[1], st[2]);
      m.view.aimPitch = st[5];
      m.view.setHp(m.hp);
    });
  },

  // Каждый кадр у обоих: анимация и трассеры
  update(dt) {
    for (const m of this.list) m.view.update(dt);
    this.tracers = this.tracers.filter((t) => {
      t.life -= dt;
      t.line.material.opacity = Math.max(0, t.life / 0.08) * 0.9;
      if (t.life > 0) return true;
      this.scene.remove(t.line); t.line.geometry.dispose(); t.line.material.dispose();
      return false;
    });
  },

  // На какого боевика смотрим? {i, dist} или null
  rayHit(origin, dir, maxDist) {
    let best = null;
    this.list.forEach((m, i) => {
      const d = m.view.rayHit(origin, dir, maxDist);
      if (d !== null && (!best || d < best.dist)) best = { i, dist: d };
    });
    return best;
  },

  occupies(x, y, z) { return this.list.some((m) => m.view.occupies(x, y, z)); },
};
