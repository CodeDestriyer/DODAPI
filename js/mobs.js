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
// style 'medic' (v0.80) — медик-рядовой: всё как у рядового + белые круги с красным крестом на каске, повязки с крестом,
// нашивка на груди и сумка с крестом за спиной.
// style 'uav' (v1.05) — оператор БПЛА: рация с антенной за спиной, FPV-очки на каске (в полёте — на глазах, в руках пульт).
// style 'mg' (v1.10) — боец-пулемётчик (враг офлайн в «Малой Токмачке»): как рядовой, но в руках пулемёт.
// Офлайн (v1.10) враги — бойцы команды соперника: team = их команда, а здоровье у них своё (MOB.hp, Mobs.init ставит maxHp).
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
    const soldier = team >= 0, ww = style === 'ww', medic = soldier && style === 'medic', uav = soldier && style === 'uav';
    const WHITE = 0xf2f2ee, RED = 0xd02020;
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
    if (medic) {
      // нашивка с крестом на груди слева
      box(this.torso, 0.11, 0.11, 0.02, WHITE, -0.13, 0.55, -0.158);
      box(this.torso, 0.03, 0.08, 0.008, RED, -0.13, 0.55, -0.172);
      box(this.torso, 0.08, 0.03, 0.008, RED, -0.13, 0.55, -0.172);
      // санитарная сумка за спиной: хаки, белый круг, красный крест, клапан
      box(this.torso, 0.34, 0.32, 0.14, 0x55603a, 0, 0.4, 0.22);
      box(this.torso, 0.35, 0.08, 0.15, 0x48512f, 0, 0.53, 0.22);
      box(this.torso, 0.17, 0.17, 0.02, WHITE, 0, 0.38, 0.298);
      box(this.torso, 0.05, 0.13, 0.01, RED, 0, 0.38, 0.311);
      box(this.torso, 0.13, 0.05, 0.01, RED, 0, 0.38, 0.311);
    }

    if (uav) {
      // рация за спиной: коробка, клапан, две антенны (длинная и короткая)
      box(this.torso, 0.32, 0.36, 0.14, 0x3a3f2a, 0, 0.4, 0.22);
      box(this.torso, 0.33, 0.07, 0.15, 0x2e3222, 0, 0.55, 0.22);
      box(this.torso, 0.08, 0.05, 0.02, 0x8ac04a, -0.08, 0.44, 0.298);   // зелёный огонёк
      box(this.torso, 0.025, 0.7, 0.025, 0x1a1a1a, 0.1, 0.92, 0.25);     // антенна
      box(this.torso, 0.025, 0.3, 0.025, 0x1a1a1a, -0.1, 0.72, 0.25);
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
      if (uav) { // FPV-очки: отдельная группа — в полёте опускаются на глаза (setPilot)
        this.goggles = new THREE.Group();
        const gm = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x, y, z); this.goggles.add(m); };
        gm(0.36, 0.13, 0.1, 0x18191c, 0, 0, 0);            // корпус очков
        for (const sx of [-0.08, 0.08]) gm(0.1, 0.07, 0.01, 0x4a6a9a, sx, 0, -0.054); // стёкла
        gm(0.03, 0.03, 0.08, 0x18191c, 0.12, 0.08, 0.02);   // антенна очков
        this.goggles.position.set(0, 0.5, -0.3);           // поднятые — на каске
        this.head.add(this.goggles);
      }
      if (medic) { // белые круги с красным крестом спереди и по бокам каски (чуть выдвинуты — без мерцания)
        box(this.head, 0.16, 0.13, 0.02, WHITE, 0, 0.47, -0.262);
        box(this.head, 0.04, 0.1, 0.01, RED, 0, 0.47, -0.275);
        box(this.head, 0.1, 0.035, 0.01, RED, 0, 0.47, -0.275);
        for (const sx of [-1, 1]) {
          box(this.head, 0.02, 0.13, 0.16, WHITE, sx * 0.262, 0.47, 0);
          box(this.head, 0.01, 0.1, 0.04, RED, sx * 0.275, 0.47, 0);
          box(this.head, 0.01, 0.035, 0.1, RED, sx * 0.275, 0.47, 0);
        }
      }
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
    if ((ww || style === 'mg') && ak) {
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
      MobView.akBoxes(box, this.gun);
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
      if (soldier) box(pivot, 0.215, 0.07, 0.215, TEAMS[team].color, 0, medic ? -0.03 : -0.12, 0); // повязка команды (у медика — выше)
      if (medic) { // белая повязка с красным крестом снаружи руки
        const sx = Math.sign(x);
        box(pivot, 0.215, 0.09, 0.215, WHITE, 0, -0.14, 0);
        box(pivot, 0.01, 0.07, 0.02, RED, sx * 0.113, -0.14, 0);
        box(pivot, 0.01, 0.02, 0.07, RED, sx * 0.113, -0.14, 0);
      }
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
    this.bake([this.legL, this.legR, this.torso, this.head, this.gun, this.armR, this.armL]);
    scene.add(this.root);
  }

  // Автомат рядового (коробки в группе g) — общий с человечком соперника (Avatar, v1.21: игрок с АК выглядит как рядовой)
  static akBoxes(box, g) {
    const WOOD = 0x8a4b22, WOOD_D = 0x6a3818, GUN = 0x232325;
    box(g, 0.1, 0.14, 0.44, GUN, 0, 0, -0.1);         // ствольная коробка
    box(g, 0.11, 0.11, 0.26, WOOD, 0, -0.01, -0.44);    // цевьё (дерево)
    box(g, 0.05, 0.04, 0.24, GUN, 0, 0.075, -0.42);     // газовая трубка над цевьём
    box(g, 0.045, 0.045, 0.3, GUN, 0, 0.02, -0.7);    // ствол
    box(g, 0.03, 0.07, 0.03, GUN, 0, 0.07, -0.8);     // мушка
    box(g, 0.08, 0.13, 0.08, WOOD_D, 0, -0.12, 0.06, -0.3); // пистолетная рукоять
    box(g, 0.085, 0.16, 0.1, 0x2a2420, 0, -0.14, -0.22, 0.25); // изогнутый магазин: верхняя часть…
    box(g, 0.085, 0.14, 0.1, 0x2a2420, 0, -0.27, -0.29, 0.6);  // …и нижняя, загнута вперёд
    box(g, 0.08, 0.13, 0.3, WOOD, 0, -0.05, 0.25);    // приклад (дерево, упирается в плечо)
  }

  // Склеить коробки каждой части тела в одну сетку (камуфляж — во вторую) (v0.96). Было ~50 отдельных коробок на бойца —
  // 50 «рисований» за кадр на каждого, с сотней бойцов видеокарта захлёбывалась. Вид тот же: цвет каждой коробки
  // теперь записан в цвет её вершин. Части тела (ноги, руки, голова, автомат) по-прежнему двигаются отдельно.
  bake(parts) {
    const plain = new THREE.MeshLambertMaterial({ vertexColors: true }), byMap = new Map();
    for (const part of parts) {
      const groups = new Map(); // текстура (или 'plain') → коробки
      for (const m of [...part.children]) {
        if (!m.isMesh) continue;
        const key = m.material.map || 'plain';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(m);
      }
      for (const [key, list] of groups) {
        if (key !== 'plain' && !byMap.has(key)) byMap.set(key, new THREE.MeshLambertMaterial({ map: key, vertexColors: true }));
        const mesh = new THREE.Mesh(mergeBoxes(list), key === 'plain' ? plain : byMap.get(key));
        for (const m of list) { part.remove(m); m.geometry.dispose(); m.material.dispose(); }
        part.add(mesh);
      }
    }
  }

  // Убрать со сцены насовсем и освободить память видеокарты (текстуры общие — их не трогаем)
  dispose() {
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (o.isSprite && o.material.map) o.material.map.dispose(); o.material.dispose(); } // у табличек и полоски здоровья — свой холст
    });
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

  // Медик перевязывает (v0.89): автомат за спиной (прячем), в правой руке — рулон бинта, в левой — размотанный конец,
  // руки опущены вперёд и «наматывают» (анимация в update)
  setBandage(on) {
    on = !!on;
    if (on === !!this.bandaging) return;
    this.bandaging = on;
    if (on && !this.roll) {
      const white = new THREE.MeshLambertMaterial({ color: 0xf4f2ea }), grey = new THREE.MeshLambertMaterial({ color: 0xd8d4c8 });
      this.roll = new THREE.Group();
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.13), white);            // рулон
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.09, 0.09), grey); r2.rotation.x = Math.PI / 4; // скруглим углы
      const r3 = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.05, 0.05), new THREE.MeshLambertMaterial({ color: 0xb8b2a2 })); // дырка посередине
      this.roll.add(r1, r2, r3);
      this.roll.position.set(0, -0.64, -0.03);
      this.armR.add(this.roll);
      this.strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.015), white);         // размотанный конец в левой руке
      this.strip.position.set(0.02, -0.68, -0.08);
      this.armL.add(this.strip);
      this.armBase = [this.armR.rotation.clone(), this.armL.rotation.clone()];
    }
    if (this.roll) { this.roll.visible = on; this.strip.visible = on; }
    this.gun.visible = !on;
    if (!on && this.armBase) { this.armR.rotation.copy(this.armBase[0]); this.armL.rotation.copy(this.armBase[1]); }
  }

  // Оператор БПЛА ведёт дрон (v1.05): автомат за спиной (прячем), очки на глазах, в руках пульт с двумя стиками
  setPilot(on) {
    on = !!on;
    if (on === !!this.piloting || !this.goggles) return;
    this.piloting = on;
    if (on && !this.pult) {
      const dark = new THREE.MeshLambertMaterial({ color: 0x202226 });
      this.pult = new THREE.Group();
      const add = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); this.pult.add(b); return b; };
      add(0.34, 0.07, 0.17, dark, 0, 0, 0);                                              // пульт
      add(0.36, 0.05, 0.07, dark, 0, -0.01, 0.07);                                      // ручки
      for (const x of [-0.09, 0.09]) add(0.03, 0.06, 0.03, new THREE.MeshLambertMaterial({ color: 0x55585e }), x, 0.06, -0.01); // стики
      add(0.02, 0.2, 0.02, dark, 0.15, 0.1, 0.06).rotation.x = -0.4;                    // антенна пульта
      this.pult.position.set(0, 0.3, -0.36);
      this.torso.add(this.pult);
      this.pilotArms = [this.armR.rotation.clone(), this.armL.rotation.clone()];
    }
    if (this.pult) this.pult.visible = on;
    this.gun.visible = !on;
    this.goggles.position.set(0, on ? 0.25 : 0.5, on ? -0.255 : -0.3); // очки на глаза / обратно на каску
    if (on) { this.armR.rotation.set(0.95, 0.42, 0); this.armL.rotation.set(0.95, -0.42, 0); }
    else if (this.pilotArms) { this.armR.rotation.copy(this.pilotArms[0]); this.armL.rotation.copy(this.pilotArms[1]); }
  }

  // Лычки сержанта (v0.97, огневые группы): золотые полоски на каске спереди и на рукавах снаружи. Делаются один раз,
  // потом только показываем/прячем (у рядовых их нет — лишних «рисований» нет)
  setSergeant(on) {
    on = !!on;
    if (on === !!this.sgtOn) return;
    this.sgtOn = on;
    if (on && !this.sgtMarks) {
      const mk = (parent, boxes) => {
        const list = boxes.map(([w, h, d, x, y, z, rz]) => {
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: 0xe8b830 }));
          m.position.set(x, y, z); m.rotation.z = rz || 0; return m;
        });
        const mesh = new THREE.Mesh(mergeBoxes(list), new THREE.MeshLambertMaterial({ vertexColors: true }));
        for (const m of list) { m.geometry.dispose(); m.material.dispose(); }
        parent.add(mesh);
        return mesh;
      };
      // на каске спереди — две «галочки» над полосой команды (чуть выдвинуты — без мерцания)
      const chev = [];
      for (const y of [0.485, 0.525]) for (const sx of [-1, 1]) chev.push([0.08, 0.022, 0.012, sx * 0.032, y, -0.258, sx * 0.45]);
      const arm = (sx) => [[0.012, 0.025, 0.17, sx * 0.107, -0.25, 0], [0.012, 0.025, 0.17, sx * 0.107, -0.29, 0]];
      this.sgtMarks = [mk(this.head, chev), mk(this.armR, arm(1)), mk(this.armL, arm(-1))];
    }
    if (this.sgtMarks) for (const m of this.sgtMarks) m.visible = on;
  }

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
    if (this.bandaging) { // руки вперёд-вниз, по кругу — бинтует
      this.bandT = (this.bandT || 0) + dt * 5;
      this.armR.rotation.set(0.75 + Math.sin(this.bandT) * 0.18, 0.28 + Math.cos(this.bandT) * 0.12, 0);
      this.armL.rotation.set(0.7 - Math.sin(this.bandT) * 0.12, -0.3, 0);
    }

    const moved = Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z) / Math.max(dt, 0.001);
    this.lastPos.copy(p);
    this.walk += dt * Math.min(moved, 4) * 3;
    const amp = Math.min(1, moved / 2) * 0.6;
    this.legL.rotation.x = Math.sin(this.walk) * amp;
    this.legR.rotation.x = -Math.sin(this.walk) * amp;
    // сидит в вездеходе (рядовой, v0.93): ноги вперёд по ходу машины, поворачивается только верх (голова, руки, автомат)
    if (this.sit) {
      this.legL.rotation.x = this.legR.rotation.x = Math.PI / 2;
      this.root.rotation.y = this.seatYaw;
      const t = this.yaw - this.seatYaw;
      this.torso.rotation.y = Math.atan2(Math.sin(t), Math.cos(t));
    } else this.torso.rotation.y = 0;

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

// Склеить коробки (Mesh с BoxGeometry/camoBox, у каждой свой цвет) в одну геометрию — для MobView.bake.
// Положение и поворот каждой коробки «впекаются» в вершины, цвет материала — в цвет вершин.
function mergeBoxes(list) {
  let nv = 0, ni = 0;
  for (const m of list) { nv += m.geometry.attributes.position.count; ni += m.geometry.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const v3 = new THREE.Vector3(), nm = new THREE.Matrix3();
  let v = 0, i = 0;
  for (const m of list) {
    m.updateMatrix();
    nm.getNormalMatrix(m.matrix);
    const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, c = m.material.color;
    for (let k = 0; k < P.count; k++) {
      v3.fromBufferAttribute(P, k).applyMatrix4(m.matrix); pos[(v + k) * 3] = v3.x; pos[(v + k) * 3 + 1] = v3.y; pos[(v + k) * 3 + 2] = v3.z;
      v3.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); nor[(v + k) * 3] = v3.x; nor[(v + k) * 3 + 1] = v3.y; nor[(v + k) * 3 + 2] = v3.z;
      uv[(v + k) * 2] = U.getX(k); uv[(v + k) * 2 + 1] = U.getY(k);
      col[(v + k) * 3] = c.r; col[(v + k) * 3 + 1] = c.g; col[(v + k) * 3 + 2] = c.b;
    }
    const I = g.index.array;
    for (let k = 0; k < I.length; k++) idx[i++] = I[k] + v;
    v += P.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

// ---------- Все боевики: мозги (у хоста) и картинка (у обоих) ----------
const Mobs = {
  list: [],
  tracers: [],
  sendT: 0,

  init(scene) {
    this.scene = scene;
    this.list.forEach((m) => m.view.dispose());
    // Боты есть только офлайн (v0.99; с другом на карте ботов нет — MAP.mobs пустой).
    // В «Большой Токмачке» автомат у всех; в «Малой Токмачке» очередями бьют только пулемётчики — у их поста mg: true, остальные — стрелки с винтовками
    const trench = Game.map === 'trench';
    // v1.10: боты — бойцы команды соперника (выбрал синих — воюешь с красными). Карта строит посты на синей половине;
    // играешь за синих — отражаем посты на красную (карта — зеркало по z: клетка z ↔ WORLD.Z − 1 − z)
    const team = Game.enemyTeam(), flip = Game.myTeam === 1;
    const posts = MAP.mobs.map((p) => (flip ? { ...p, z: WORLD.Z - p.z, yaw: Math.PI - p.yaw, dz: -p.dz } : p));
    // роль по номеру в списке: каждый FOE.uavEvery-й — оператор БПЛА, каждый FOE.medicEvery-й (со сдвигом) — медик
    const roleOf = (i, mg) => (mg ? '' : FOE.uavEvery && i % FOE.uavEvery === FOE.uavEvery - 1 ? 'uav'
      : FOE.medicEvery && i % FOE.medicEvery === 1 ? 'medic' : '');
    const make = (post, ak, i, assault) => {
      const mg = trench && ak, role = roleOf(i, mg);
      const view = new MobView(scene, ak, team, mg ? 'mg' : role);
      view.maxHp = MOB.hp; // здоровье у ботов своё (не как у рядовых)
      return { post, ak, assault, role, view };
    };
    this.list = posts.map((post, i) => make(post, trench ? !!post.mg : true, i, false));
    // места для атакующих — в начале все «мертвы», оживают, когда враг идёт в атаку (waves)
    if (Game.single()) for (let k = 0; k < ASSAULT.max; k++) {
      const post = { x: 0, y: 0, z: 0, yaw: 0, dx: 1, dz: 0, len: 0, assault: true };
      this.list.push(make(post, !trench, this.list.length, true)); // в «Большой Токмачке» — с АК, как вся оборона
    }
    this.tracerMat = new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9 });
    this.reset();
  },

  // Новый матч: все на постах, здоровы
  reset() {
    for (const m of this.list) {
      const p = m.post;
      Object.assign(m, { x: p.x, y: p.y, z: p.z, vy: 0, yaw: p.yaw, s: 0, dirSign: 1, hp: MOB.hp, alive: true,
        respawnT: 0, tgt: null, react: 0, fireT: MOB.fireEvery, pitch: 0, burstLeft: 0, burstT: 0,
        seenAt: null, seenT: -1e9, seenKey: null, // где и когда последний раз видел цель (память)
        state: 'post', path: null, waitT: 0, searchT: 0, spot: null, spotN: 0, burnt: [], aimAt: null, peeked: false, bursts: 0, burstN: 0,
        healing: false, healT: 0, patient: null, medicT: 0, skip: new Map(), // медик (v1.10)
        uavD: null, uavOp: null, drones: m.role === 'uav' ? FOE.drones : 0, uavCd: 0, uavGo: false, noSkyT: 0 }); // оператор БПЛА (v1.10)
      m.view.setAlive(true);
      m.view.setBandage(false); m.view.setPilot(false);
      m.view.snap(m.x, m.y, m.z, m.yaw);
      m.view.setHp(m.hp);
      if (m.assault) { m.alive = false; m.view.setAlive(false); } // атакующие появятся в атаке
    }
    this.time = 0;
    if (Game.single()) this.waveT = this.rand(ASSAULT.first); // когда первая атака
    this.alertT = -1e9; // до какого времени тревога (все начеку)
    this.ground = undefined; // уровень земли (считается в thinkSmart)
    this.intel = null;  // v0.69: где тебя видели последний раз — знают все {p, t, key}
    this.track = new Map(); // скорость целей (для упреждения «где был только что»)
  },

  // Тревога: все боевики реагируют быстрее (в онлайне MOB.alertTime = 0 — тревоги нет)
  alarm() { if (MOB.alertTime) this.alertT = Math.max(this.alertT, this.time + MOB.alertTime); },

  // ----- Мозги (только у хоста). targets — [{team, pos (ноги), eye (высота глаз над ногами), key, sid — номер рядового}] -----
  think(dt, targets) {
    if (MOB.smart) return this.thinkSmart(dt, targets); // «Зачистка» (v0.69) — умные террористы, см. ниже
    const W = App.world;
    this.time += dt;
    if (Game.single()) this.waves(dt); // враг идёт в атаку из своего ангара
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
      // (атакующий на бегу по пути не падает: высоту — подъём на ступеньку, спуск в траншею — ведёт сам путь, walk)
      if (!m.path && !W.solid(Math.floor(m.x), Math.floor(m.y - 0.01), Math.floor(m.z))) {
        m.vy = (m.vy || 0) - PLAYER.gravity * dt;
        let ny = m.y + m.vy * dt;
        if (W.solid(Math.floor(m.x), Math.floor(ny), Math.floor(m.z))) { ny = Math.floor(ny) + 1; m.vy = 0; }
        m.y = ny;
        if (m.y < VOID_Y) { m.alive = false; m.respawnT = MOB.respawn; m.view.setAlive(false); this.sendT = 0; continue; }
      } else m.vy = 0;
      // кого видно: ближайший в пределах дальности, если луч от глаз до глаз не упирается в блок
      const eye = new THREE.Vector3(m.x, m.y + 1.55, m.z);
      if (this.antiDrone(m, dt, eye)) { m.view.setTarget(m.x, m.y, m.z, m.yaw); m.view.aimPitch = m.pitch; continue; } // дрон — важнее всего
      if (m.assault) { this.assaultThink(m, dt, eye, targets); m.view.setTarget(m.x, m.y, m.z, m.yaw); m.view.aimPitch = m.pitch; continue; }
      const best = this.see(m, eye, targets, m.ak ? MOB_AK.range : MOB.range);
      if (this.roleThink(m, dt, best, targets)) { m.view.setTarget(m.x, m.y, m.z, m.yaw); m.view.aimPitch = m.pitch; continue; } // медик / оператор БПЛА
      if (best) {
        this.engage(m, best, dt, eye);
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
        if (m.state === 'home') { if (m.path) this.walk(m, dt); else this.goHome(m); } // медик/оператор отходил от поста — назад
        else this.patrol(m, dt, W);
      }
      m.view.setTarget(m.x, m.y, m.z, m.yaw);
      m.view.aimPitch = m.pitch;
    }
    this.broadcast(dt);
  },

  // Кого видно: ближайший в пределах range, луч от глаз (высунувшись на lean — у окна подоконник закрывает всё, что ниже)
  see(m, eye, targets, range) {
    const W = App.world;
    let best = null, bestD = range;
    for (const t of targets) {
      const te = new THREE.Vector3(t.pos.x, t.pos.y + t.eye, t.pos.z);
      const d = eye.distanceTo(te);
      if (d >= bestD) continue;
      const dir = te.clone().sub(eye).normalize();
      const lean = Math.min(0.8, d - 0.5);
      const wall = W.raycast(eye.clone().addScaledVector(dir, lean), dir, d - lean);
      if (wall && wall.dist < d - lean - 0.4) continue;
      if (Smoke.blocks(eye, te)) continue; // сквозь дым не видно (v0.84)
      best = { t, te, d }; bestD = d;
    }
    return best;
  },

  // Цель видна: прицелиться (реакция) и стрелять — одиночными или очередями
  engage(m, best, dt, eye, acc = 1) {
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
        if ((m.burstT -= dt) <= 0) { m.burstT = MOB_AK.burstDelay; m.burstLeft--; this.fire(m, best, acc); }
      } else if ((m.fireT -= dt) <= 0) {
        if (m.ak) {
          m.fireT = MOB_AK.fireEvery * (0.8 + Math.random() * 0.4);
          m.burstLeft = MOB_AK.burst - 1; m.burstT = MOB_AK.burstDelay; // первая пуля — сейчас, остальные следом
        } else m.fireT = MOB.fireEvery * (0.8 + Math.random() * 0.4);
        this.fire(m, best, acc);
      }
    }
  },

  rand([a, b]) { return a + Math.random() * (b - a); },

  // ============================================================
  // АТАКА ВРАГА (офлайн, обе карты; v0.84 в «Окопах», v0.99 — везде). Числа — ASSAULT в config.js.
  // Раз в случайное время (every) из вражеского ангара выходят 3–4 солдата и идут на ближайшего
  // из вас (ты или твои рядовые) перебежками: advance секунд бегут по пути (поиск пути рядовых — обходят проволоку),
  // увидели цель — залегают и shoot секунд стреляют, потом снова бегут. Ближе close — стреляют без перебежек.
  // Подкрепление идёт, пока их кровать стоит. Атакующие считаются врагами: для победы их тоже надо перебить.
  // ============================================================
  waves(dt) {
    const A = ASSAULT, e = Game.enemyTeam();
    if (Game.phase !== 'play' || !Game.canRespawn(e)) return; // захват точек (v1.60): подкрепление идёт всегда
    if ((this.waveT -= dt) > 0) return;
    this.waveT = this.rand(A.every);
    const free = this.list.filter((m) => m.assault && !m.alive);
    const n = Math.min(free.length, this.randInt(A.size));
    if (!n) return;
    // выходят из ворот своего ангара (у точки возрождения синих), цепью поперёк
    const W = App.world, sp = MAP.spawns[e], z = Math.floor(sp.z), cx = Math.floor(sp.x);
    // где встать в колонке x: первая свободная клетка над полом (ищем от пола ангара вниз — над головой крыша),
    // и над ней тоже свободно (не в ящике)
    const ground = (x) => { let y = Math.floor(sp.y) + 2; while (y > 1 && !W.block(x, y - 1, z)) y--;
      return y > 1 && !W.block(x, y, z) && !W.block(x, y + 1, z) ? y : -1; };
    for (let k = 0; k < n; k++) {
      const m = free[k];
      let x = Math.round(cx + (k - (n - 1) / 2) * 2), y = ground(x);
      for (let t = 0; y < 0 && t < 6; t++) { x++; y = ground(x); }
      if (y < 0) continue;
      Object.assign(m, { x: x + 0.5, y, z: z + 0.5, vy: 0, yaw: 0, hp: MOB.hp, alive: true, tgt: null, react: 0, pitch: 0,
        fireT: 0, burstLeft: 0, seenAt: null, seenT: -1e9, seenKey: null, path: null, repathT: 0,
        shootT: 0, advT: this.rand(A.advance), state: 'post',
        healing: false, patient: null, medicT: 0, uavD: null, drones: m.role === 'uav' ? FOE.drones : 0, uavCd: 0, uavGo: false, noSkyT: 0,
        lane: (k - (n - 1) / 2) * A.lane }); // своя полоса: идут цепью, а не гуськом
      m.post.x = m.x; m.post.y = m.y; m.post.z = m.z;
      m.view.setAlive(true); m.view.snap(m.x, m.y, m.z, 0); m.view.setHp(m.hp);
      m.view.setBandage(false); m.view.setPilot(false);
    }
    Sound.play('whistle');
    UI.feed(`⚠ Свисток! Враг пошёл в атаку — ${n} ${n > 4 ? 'солдат' : 'солдата'} выбежали из их ангара`);
    this.sendT = 0;
  },
  // Штрафы для поиска пути: клетки на путях других атакующих и вокруг них дороже — каждый ищет свою дорожку
  // (как боевая группа рядовых, SQUAD в config.js). Иначе проходы в проволоке и кратчайший путь сводят всех гуськом
  laneMap(m) {
    const map = new Map(), R = 2;
    const mark = (c) => {
      for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
        const pen = 1.5 * (1 - Math.max(Math.abs(dx), Math.abs(dz)) / (R + 1)), k = Soldiers.key(c.x + dx, c.y, c.z + dz);
        if (pen > (map.get(k) || 0)) map.set(k, pen);
      }
    };
    for (const o of this.list) if (o !== m && o.assault && o.alive) { mark(this.cell(o)); if (o.path) for (const c of o.path) mark(c); }
    return map;
  },
  defendersLeft() { return this.list.filter((m) => !m.assault && m.alive).length; },
  attackersLeft() { return this.list.filter((m) => m.assault && m.alive).length; },
  defenders() { return this.list.filter((m) => !m.assault).length; },

  assaultThink(m, dt, eye, targets) {
    const A = ASSAULT;
    const best = this.see(m, eye, targets, A.range);
    if (this.roleThink(m, dt, best, targets)) return; // медик бинтует / оператор ведёт дрон
    // видит цель: залёг и стреляет (или она совсем близко — стреляет без перебежек)
    if (best && (m.shootT > 0 || m.advT <= 0 || best.d < A.close)) {
      if (m.shootT <= 0) m.shootT = this.rand(A.shoot);
      m.shootT -= dt;
      if (m.shootT <= 0 && best.d >= A.close) m.advT = this.rand(A.advance); // отстрелялся — снова бежать
      this.engage(m, best, dt, eye, A.acc);
      return;
    }
    // бежит: к ближайшей цели (ты или твои рядовые). Путь — пересчёт раз в 2–3 с
    m.shootT = 0; m.burstLeft = 0; m.tgt = null; m.pitch = 0;
    if (m.healBy > this.time) return; // ранен, к нему бежит медик / бинтует — ждёт (v1.10)
    if (best) m.advT -= dt; // перебежка идёт, пока видит цель; не видит — бежит, сколько нужно
    let goal = null, gd = Infinity;
    // захват точек (v1.60): идут не на ближайшего из вас, а на точку — отбить свою или взять следующую; дошли — держат её
    const pt = Points.goalFor(Game.enemyTeam(), m.x, m.z);
    if (pt) {
      if (Points.inside(pt, m.x, m.y, m.z)) { m.path = null; return; }
      goal = { x: pt.x, y: pt.y, z: pt.z }; gd = Math.hypot(pt.x - m.x, pt.z - m.z);
    } else for (const t of targets) { const d = Math.hypot(t.pos.x - m.x, t.pos.z - m.z); if (d < gd) { gd = d; goal = t.pos; } }
    if ((m.repathT -= dt) <= 0 || !m.path) {
      m.repathT = 2 + Math.random();
      if (goal) {
        const g = Soldiers.cellOf(goal), from = this.cell(m);
        if (gd > A.close + 5) g.x = Math.max(2, Math.min(WORLD.X - 3, g.x + Math.round(m.lane))); // цепь: пока далеко — каждый в своей полосе
        const res = Soldiers.findPath(from, (x, y, z) => Math.abs(x - g.x) <= 1 && Math.abs(z - g.z) <= 1 && Math.abs(y - g.y) <= 1,
          (x, y, z) => Math.hypot(x - g.x, z - g.z) + Math.abs(y - g.y), { ban: new Map(), dig: false, team: -1, limit: 6000, avoid: this.laneMap(m) });
        m.path = res.path.length ? res.path : null; m.moveT = 0;
      }
    }
    if (!m.path) return;
    const wire = App.world.get(Math.floor(m.x), Math.floor(m.y + 0.1), Math.floor(m.z)) === B.WIRE; // в проволоке — медленно
    this.walk(m, dt, A.move * (wire ? WIRE.slow : 1));
  },

  // ============================================================
  // УМНЫЕ ТЕРРОРИСТЫ (офлайн в «Большой Токмачке», v0.69). Только у хоста. Числа — HUNT.mob в config.js.
  // Атакующие из ангара (m.assault) думают по-своему — assaultThink, как в «Малой Токмачке».
  // Каждый живёт по простым состояниям (m.state):
  //  'post'  — ходит по посту, ничего не знает;
  //  'fight' — видит цель и бьёт очередями; отстрелял 1–2 очереди — 'hide';
  //  'hide'  — бежит в укрытие (клетка, которую оттуда, где ты, не видно), сидит там hideTime;
  //  'peek'  — бежит к окну, откуда тебя видно (то, где «засветился», — не берёт), увидел — 'fight';
  //  'watch' — стоит у окна и держит прицел там, где тебя видели (ты высунулся — огонь сразу);
  //  'home'  — всё тихо: возвращается на пост.
  // Где тебя видели, знают все (this.intel): кто не видит, сам идёт к окну, откуда видно.
  // Пули — настоящие лучи с разбросом (fireReal), как у рядовых.
  // ============================================================
  thinkSmart(dt, targets) {
    const W = App.world;
    this.time += dt;
    this.trackTargets(dt, targets);
    this.waves(dt); // подкрепление из их ангара, пока их кровать стоит
    // где стоят ноги на земле (поле): самый низкий пост — это холл, он на земле (места атакующих не в счёт — у них поста нет)
    if (this.ground === undefined) this.ground = Math.min(...this.list.filter((m) => !m.assault).map((m) => Math.floor(m.post.y)));
    const intel = this.intel && this.time - this.intel.t < MOB.intelTime ? this.intel : null;
    for (const m of this.list) {
      if (!m.alive) continue; // офлайн убитые не возвращаются
      // выломали пол — падает (пока не бежит по пути: на пути пол есть)
      if (!m.path && !W.solid(Math.floor(m.x), Math.floor(m.y - 0.01), Math.floor(m.z))) {
        m.vy = (m.vy || 0) - PLAYER.gravity * dt;
        let ny = m.y + m.vy * dt;
        if (W.solid(Math.floor(m.x), Math.floor(ny), Math.floor(m.z))) { ny = Math.floor(ny) + 1; m.vy = 0; }
        m.y = ny;
        if (m.y < VOID_Y) { m.alive = false; m.view.setAlive(false); this.sendT = 0; continue; }
      } else m.vy = 0;

      const eye = new THREE.Vector3(m.x, m.y + 1.55, m.z);
      if (this.antiDrone(m, dt, eye)) { m.view.setTarget(m.x, m.y, m.z, m.yaw); m.view.aimPitch = m.pitch; continue; } // дрон — важнее всего
      if (m.assault) { this.assaultThink(m, dt, eye, targets); m.view.setTarget(m.x, m.y, m.z, m.yaw); m.view.aimPitch = m.pitch; continue; }
      // что он знает о тебе: своё (видел сам) свежее общего
      const own = m.seenAt && this.time - m.seenT < MOB.memory ? m.seenAt : null;
      const threat = own || (intel ? intel.p : null);
      // убегая в укрытие, по сторонам не смотрит
      const best = m.state === 'hide' && m.path ? null : this.visible(m, eye, targets);
      if (this.roleThink(m, dt, best, targets)) { m.view.setTarget(m.x, m.y, m.z, m.yaw); m.view.aimPitch = m.pitch; continue; } // медик / оператор БПЛА
      if (m.path) this.walk(m, dt);
      m.searchT -= dt;

      if (best) {
        const key = best.t.key || 'P' + best.t.team;
        if (m.state !== 'fight' || m.tgt !== key) {
          // откуда он «вышел» на цель — от этого и реакция
          let react;
          if (m.peeked) react = MOB.peekReaction;                                         // сам высунулся — прицеливается
          else if (m.aimAt && m.aimAt.distanceTo(best.te) < 3) react = 0;                // держал тут прицел — сразу
          else react = this.time < this.alertT ? MOB.alertReaction : MOB.reaction;
          if (m.state !== 'fight') { m.bursts = 0; m.peekBursts = this.randInt(MOB.burstsPerPeek); m.spot = this.cell(m); }
          m.state = 'fight'; m.tgt = key; m.react = react; m.path = null; m.peeked = false;
          if (MOB.instantFire && m.burstLeft <= 0) m.fireT = Math.min(m.fireT, 0);
        }
        m.seenAt = best.te.clone(); m.seenT = this.time; m.seenKey = key;
        this.intel = { p: best.te.clone(), t: this.time, key };
        this.alarm();
        this.aim(m, eye, best.te);
        m.aimAt = best.te.clone();
        if ((m.react -= dt) <= 0) {
          if (m.burstLeft > 0) {
            if ((m.burstT -= dt) <= 0) { m.burstT = MOB_AK.burstDelay; m.burstLeft--; m.burstN++; this.fireReal(m, best, eye, targets); if (!m.burstLeft) this.burstDone(m, best.te); }
          } else if ((m.fireT -= dt) <= 0) {
            m.fireT = MOB_AK.fireEvery * (0.8 + Math.random() * 0.4);
            m.burstLeft = MOB_AK.burst - 1; m.burstT = MOB_AK.burstDelay; m.burstN = 0;
            m.headAim = Math.random() < MOB.headAim;
            this.fireReal(m, best, eye, targets);
            if (!m.burstLeft) this.burstDone(m, best.te);
          }
        }
      } else if (m.state === 'fight') {
        // цель спряталась: первые секунды лупит по укрытию, потом уходит искать другое окно
        m.tgt = null;
        if (own) this.aim(m, eye, own);
        if (own && this.time - m.seenT < MOB.suppress) {
          if (m.burstLeft > 0) {
            if ((m.burstT -= dt) <= 0) { m.burstT = MOB_AK.burstDelay; m.burstLeft--; this.suppressShot(m, eye); }
          } else if ((m.fireT -= dt) <= 0) {
            m.fireT = MOB_AK.fireEvery * (0.8 + Math.random() * 0.4);
            m.burstLeft = MOB_AK.burst - 1; m.burstT = MOB_AK.burstDelay;
            this.suppressShot(m, eye);
          }
        } else { m.burstLeft = 0; this.useSpot(m); this.goPeek(m, threat); }
      } else {
        m.tgt = null; m.burstLeft = 0;
        if (m.state === 'hide') {
          if (threat) this.aim(m, eye, threat);
          if (!m.path && (m.waitT -= dt) <= 0) this.goPeek(m, threat);
        } else if (m.state === 'peek') {
          if (threat && !m.path) this.aim(m, eye, threat);
          if (!m.path) { m.state = 'watch'; m.waitT = 3 + Math.random() * 2; m.peeked = false; }
        } else if (m.state === 'watch') {
          // держит прицел там, где тебя видели; долго не видно — пробует другое окно, всё тихо — домой
          if (threat) { this.aim(m, eye, threat); m.aimAt = threat.clone(); }
          if ((m.waitT -= dt) <= 0) { if (threat) { this.useSpot(m); this.goPeek(m, threat); } else this.goHome(m); }
        } else if (m.state === 'home') {
          if (!m.path) this.atPost(m);
          if (threat && m.searchT <= 0) this.goPeek(m, threat);
        } else { // 'post'
          m.pitch = 0; m.aimAt = null;
          // кто-то тебя видел — идёт к окну, откуда видно (если ты в его дальности)
          if (threat && m.searchT <= 0 && eye.distanceTo(threat) < MOB_AK.range) this.goPeek(m, threat);
          else if (!m.path) this.patrol(m, dt, W);
        }
      }
      m.view.setTarget(m.x, m.y, m.z, m.yaw);
      m.view.aimPitch = m.pitch;
    }
    this.broadcast(dt);
  },

  // ============================================================
  // ВРАЖЕСКИЕ МЕДИКИ И ОПЕРАТОРЫ БПЛА (офлайн, v1.10). Роль — m.role ('medic' / 'uav'), раздаёт Mobs.init. Числа — FOE.
  // true — этот кадр бот занят своим делом (бинтует, идёт к раненому, ведёт дрон, идёт под открытое небо)
  // ============================================================
  roleThink(m, dt, best, targets) {
    if (m.role === 'uav') return this.uavThink(m, dt, best, targets);
    if (m.role !== 'medic') return false;
    if (!best && !(m.state === 'hide' && m.path) && this.medicThink(m, dt)) return true;
    this.stopHeal(m);
    if (m.state === 'medic') this.leaveRole(m); // увидел врага / лечить некого — за дело
    return false;
  },
  // Закончил своё (вылечил, дрон кончился) — к посту; атакующий — снова в атаку (путь найдёт сам)
  leaveRole(m) {
    m.path = null;
    if (m.assault) m.state = 'post';
    else this.goHome(m);
  },

  // ----- Медик -----
  // Кого лечить: самый тяжёлый поближе из своих (MEDIC.seek), потом себя. Недоступных (нет пути) пропускает на 15 с
  pickPatient(m) {
    let best = null, bs = Infinity;
    for (const o of this.list) {
      if (o === m || !o.alive || o.hp >= MOB.hp || (m.skip.get(o) || 0) > this.time) continue;
      const d = Math.hypot(o.x - m.x, o.y - m.y, o.z - m.z);
      if (d > MEDIC.seek) continue;
      const sc = d + 12 * o.hp / MOB.hp;
      if (sc < bs) { bs = sc; best = o; }
    }
    return best || (m.hp < MOB.hp ? m : null);
  },
  stopHeal(m) {
    if (!m.healing) return;
    m.healing = false;
    m.view.setBandage(false);
  },
  medicThink(m, dt) {
    if ((m.medicT -= dt) <= 0 || (m.patient && !m.patient.alive)) {
      m.medicT = 1;
      const p = this.pickPatient(m);
      if (p !== m.patient) { m.patient = p; m.path = null; m.repathT = 0; }
    }
    const p = m.patient;
    if (!p) return false;
    m.state = 'medic'; m.tgt = null; m.burstLeft = 0; m.pitch = 0;
    const near = p === m || (Math.hypot(p.x - m.x, p.z - m.z) <= MEDIC.reach && Math.abs(p.y - m.y) < 1.5);
    if (!near) {
      this.stopHeal(m);
      if ((m.repathT -= dt) <= 0 || !m.path) {
        m.repathT = 2;
        const g = this.cell(p);
        const res = Soldiers.findPath(this.cell(m), (x, y, z) => Math.abs(x - g.x) <= 1 && Math.abs(z - g.z) <= 1 && Math.abs(y - g.y) <= 1,
          (x, y, z) => Math.hypot(x - g.x, z - g.z) + Math.abs(y - g.y), { ban: new Map(), dig: false, team: -1, limit: 2500 });
        if (!res.found) { m.skip.set(p, this.time + 15); m.patient = null; m.path = null; return false; }
        m.path = res.path.length ? res.path : [g]; m.moveT = 0; // уже в соседней клетке — шаг прямо к нему
      }
      if (Math.hypot(p.x - m.x, p.z - m.z) < 8) p.healBy = this.time + 0.5; // раненый ждёт медика (не уходит по посту)
      this.walk(m, dt);
      return true;
    }
    m.path = null;
    if (p !== m) { m.yaw = Math.atan2(-(p.x - m.x), -(p.z - m.z)); p.healBy = this.time + 0.5; }
    if (!m.healing) { m.healing = true; m.view.setBandage(true); m.healT = -MEDIC.swap; } // убрал АК, достал бинт
    if ((m.healT += dt) >= MEDIC.every) {
      m.healT = 0;
      p.hp = Math.min(MOB.hp, p.hp + MEDIC.heal);
      p.view.setHp(p.hp);
      Soldiers.healFx(new THREE.Vector3(p.x, p.y, p.z));
      this.sendT = 0;
      if (p.hp >= MOB.hp) { m.patient = null; m.medicT = 0; }
    }
    return true;
  },

  // ----- Оператор БПЛА -----
  // Враг ближе UAV.wake — запускает дрон (если над ним небо), иначе идёт под небо недалеко от поста (FOE.skyRoam).
  // Пока дрон летит — стоит с пультом и не стреляет. Дрон ведёт тот же автопилот, что у твоих операторов (Drone.botFly).
  uavThink(m, dt, best, targets) {
    if (m.uavD) { // ведёт дрон: стоит, смотрит туда, куда летит дрон
      const b = m.uavD;
      m.tgt = null; m.burstLeft = 0; m.pitch = 0.15;
      m.yaw = Math.atan2(-(b.pos.x - m.x), -(b.pos.z - m.z));
      return true;
    }
    m.uavCd -= dt;
    if (m.uavGo && m.state !== 'uav') m.uavGo = false; // сбили с дела (прячется) — потом
    if (!m.drones || m.uavCd > 0 || Game.phase !== 'play') return this.uavStop(m);
    if (!targets.some((t) => Math.hypot(t.pos.x - m.x, t.pos.z - m.z) < UAV.wake)) return this.uavStop(m);
    const c = this.cell(m), W = App.world;
    if (Soldiers.sky(c.x, c.y, c.z) && W.solid(c.x, c.y - 1, c.z)) { this.uavLaunch(m); return true; }
    if (m.assault) return false; // атакующий запустит, когда выбежит под небо
    if (!m.uavGo) {
      if (best || this.time < m.noSkyT) return false; // ведёт бой — потом; искал недавно — не нашёл
      const p = m.post, R = FOE.skyRoam;
      const res = Soldiers.findPath(c, (x, y, z) => Soldiers.sky(x, y, z), () => 0,
        { ban: new Map(), dig: false, team: -1, limit: 2500, ok: (x, y, z) => Math.abs(x + 0.5 - p.x) <= R && Math.abs(z + 0.5 - p.z) <= R });
      if (!res.found || !res.path.length) { m.noSkyT = this.time + 8; return false; }
      this.setPath(m, res.path, 'uav'); m.uavGo = true;
    }
    if (m.path) { this.walk(m, dt); return true; }
    m.uavGo = false; m.noSkyT = this.time + 3; // дошёл, а неба нет (путь бросил) — позже
    if (m.state === 'uav') this.leaveRole(m);
    return false;
  },
  uavStop(m) {
    if (m.uavGo) { m.uavGo = false; this.leaveRole(m); }
    return false;
  },
  uavLaunch(m) {
    // «оператор» для drone.js — как рядовой: body.pos (ноги), team, alive
    const op = { mob: m, team: Game.enemyTeam(), yaw: m.yaw, uavD: null,
      get alive() { return m.alive; }, body: { get pos() { return new THREE.Vector3(m.x, m.y, m.z); } } };
    m.uavD = op.uavD = Drone.botLaunch(op);
    m.drones--; m.uavGo = false; m.path = null; m.burstLeft = 0;
    if (m.state === 'uav') m.state = 'post';
    m.view.setPilot(true);
    this.sendT = 0;
    UI.feed('⚠ Вражеский оператор БПЛА поднял дрон!');
  },
  // Дрон взорвался / упал (зовёт Drone.botRelease): убирает пульт, берёт АК; отходил от поста — назад
  uavDone(m) {
    m.uavD = null;
    m.uavCd = FOE.reload;
    m.view.setPilot(false);
    if (!m.alive) return;
    if (!m.assault && (Math.hypot(m.x - m.post.x, m.z - m.post.z) > 1.2 || Math.abs(m.y - m.post.y) > 0.6)) this.goHome(m);
  },

  // Дрон в воздухе (v0.78): кто его видит — бросает всё и стреляет по нему одиночными (числа — FPV.ai* в config.js).
  // true — этот кадр занят дроном. Пули — Drone.aiShoot; гостю уходит обычный 'shot' без попадания (только трассер и звук)
  antiDrone(m, dt, eye) {
    const t = Drone.aiSpot(eye, Game.enemyTeam(), true); // боты — команда соперника (v1.10): свои дроны не сбивают
    if (!t) { m.drone = null; return false; }
    if (m.drone !== t.id) { m.drone = t.id; m.droneReact = FPV.aiReaction; m.droneAim = 0; m.droneFireT = 0; }
    m.tgt = null; m.burstLeft = 0;
    this.aim(m, eye, new THREE.Vector3(t.pos.x, t.pos.y + 0.4, t.pos.z)); // aim целится на 0.4 ниже точки
    this.alarm();
    m.droneAim += dt;
    if ((m.droneReact -= dt) > 0) return true;
    if ((m.droneFireT -= dt) <= 0) {
      m.droneFireT = (t.every || FPV.aiFireEvery) * (0.8 + Math.random() * 0.4); // по вертолёту — реже (HELI.aiEvery)
      const i = this.list.indexOf(m), r = Drone.aiShoot(eye, t, m.droneAim, true);
      const e = [r.end.x, r.end.y, r.end.z].map((v) => Math.round(v * 100) / 100);
      this.shotFx(i, e);
      if (r.wall) Game.spawnDebris(r.wall.x, r.wall.y, r.wall.z, App.world.get(r.wall.x, r.wall.y, r.wall.z), 2, r.wall);
      Net.send({ t: 'shot', i, e, tgt: -1, hit: false, dmg: 0 });
    }
    return true;
  },

  randInt([a, b]) { return a + Math.floor(Math.random() * (b - a + 1)); },
  cell(m) { return { x: Math.floor(m.x), y: Math.floor(m.y + 0.55), z: Math.floor(m.z) }; },
  aim(m, eye, p) {
    m.yaw = Math.atan2(-(p.x - m.x), -(p.z - m.z));
    m.pitch = Math.atan2(p.y - 0.4 - eye.y, Math.hypot(p.x - m.x, p.z - m.z));
  },

  // Скорость целей: «где был» — для упреждения (aimLag)
  trackTargets(dt, targets) {
    for (const t of targets) {
      const key = t.key || 'P' + t.team, o = this.track.get(key);
      if (!o) { this.track.set(key, { p: t.pos.clone(), v: new THREE.Vector3() }); continue; }
      if (dt > 0) {
        const v = t.pos.clone().sub(o.p).divideScalar(dt);
        if (v.length() > 20) v.set(0, 0, 0); // телепорт (возрождение) — не скорость
        o.v.lerp(v, Math.min(1, dt * 8));
      }
      o.p.copy(t.pos);
    }
  },

  // Кого видно: ближайший в пределах дальности (как в think: смотрим, «высунувшись» на lean)
  visible(m, eye, targets) {
    const W = App.world;
    let best = null, bestD = MOB_AK.range;
    for (const t of targets) {
      const te = new THREE.Vector3(t.pos.x, t.pos.y + t.eye, t.pos.z);
      const d = eye.distanceTo(te);
      if (d >= bestD) continue;
      const dir = te.clone().sub(eye).normalize();
      const lean = Math.min(0.8, d - 0.5);
      const wall = W.raycast(eye.clone().addScaledVector(dir, lean), dir, d - lean);
      if (wall && wall.dist < d - lean - 0.4) continue;
      if (Smoke.blocks(eye, te)) continue; // сквозь дым не видно (v0.84)
      best = { t, te, d }; bestD = d;
    }
    return best;
  },

  // 1) Честная пуля: луч с разбросом в точку, где цель была aimLag секунд назад
  fireReal(m, best, eye, targets) {
    const i = this.list.indexOf(m), t = best.t, W = App.world;
    const tr = this.track.get(t.key || 'P' + t.team), v = tr ? tr.v : new THREE.Vector3();
    const h = t.h || 1.8;
    const aim = new THREE.Vector3(t.pos.x - v.x * MOB.aimLag, t.pos.y + (m.headAim ? h - 0.2 : h * 0.6), t.pos.z - v.z * MOB.aimLag);
    const d = eye.distanceTo(aim), dir = aim.clone().sub(eye).normalize();
    const run = Math.min(1, Math.hypot(v.x, v.z) / PLAYER.sprint);
    const sp = MOB.spread + MOB.spreadBurst * m.burstN + MOB.spreadMove * run;
    const ang = Math.random() * Math.PI * 2, r = sp * Math.sqrt(Math.random());
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    dir.addScaledVector(right, Math.cos(ang) * r).addScaledVector(up, Math.sin(ang) * r).normalize();
    // из окна стреляет, высунувшись: подоконник у самого боевика пулю не держит
    const start = eye.clone().addScaledVector(dir, Math.min(0.8, d - 0.5));
    const maxD = MOB_AK.range + 8;
    const wall = W.raycast(start, dir, maxD);
    let dist = wall ? wall.dist : maxD, hit = null;
    for (const o of targets) {
      const dd = Soldiers.rayBody(start, dir, o.pos, o.h || 1.8, dist);
      if (dd !== null && dd < dist) { dist = dd; hit = o; }
    }
    const end = start.clone().addScaledVector(dir, dist);
    const e = [end.x, end.y, end.z].map((x) => Math.round(x * 100) / 100);
    this.shotFx(i, e);
    const head = hit && end.y > hit.pos.y + (hit.h || 1.8) - 0.4;
    const dmg = MOB_AK.dmg * (head ? MOB.headMul : 1);
    if (!hit && wall) Game.spawnDebris(wall.x, wall.y, wall.z, W.get(wall.x, wall.y, wall.z), 2, wall);
    const sid = hit ? hit.sid : undefined;
    Net.send({ t: 'shot', i, e, tgt: hit ? hit.team : -1, hit: !!hit, dmg, sid });
    if (!hit) return;
    if (sid !== undefined) Soldiers.hitByMob(sid, dmg, m);
    else if (hit.team === Game.myTeam) Game.mobShotMe(dmg, m, head);
  },

  // Отстрелял очередь. Хватит с этого окна — в укрытие
  burstDone(m, from) {
    if (++m.bursts < m.peekBursts) return;
    this.useSpot(m);
    this.goHide(m, from);
  },

  // По нему попали: «засветил» окно, с шансом hitHide (или сильно ранен) сразу прячется
  hurtSmart(m, from, team) {
    if (from) this.intel = { p: new THREE.Vector3(from.x, from.y + 1.5, from.z), t: this.time, key: 'P' + team };
    if (m.state === 'hide' && m.path) return; // уже бежит
    if (m.state === 'fight' || m.state === 'watch' || m.state === 'peek') this.burn(m, this.cell(m));
    if (Math.random() < MOB.hitHide || m.hp < MOB.hp * 0.4) {
      m.burstLeft = 0;
      this.goHide(m, from ? new THREE.Vector3(from.x, from.y + 1.5, from.z) : m.seenAt);
    } else if (m.state !== 'fight' && from) { this.aim(m, new THREE.Vector3(m.x, m.y + 1.55, m.z), from); m.aimAt = null; }
  },

  // Окно отработано: после spotUses раз (или если по нему тут попали — см. hurtSmart) больше туда не встаёт
  useSpot(m) {
    const c = this.cell(m), k = c.x + ',' + c.y + ',' + c.z;
    if (m.spotKey === k) m.spotN++; else { m.spotKey = k; m.spotN = 1; }
    if (m.spotN >= MOB.spotUses) { this.burn(m, c); m.spotN = 0; }
  },
  burn(m, c) { m.burnt.push({ x: c.x, y: c.y, z: c.z, t: this.time }); },

  // ----- перебежки -----
  // Ищем ближайшую (по пути) клетку, где good(x,y,z) — правда. Не выходим из застройки и далеко от поста.
  search(m, good) {
    const W = App.world, p = m.post, from = this.cell(m);
    const taken = new Set();
    for (const o of this.list) if (o !== m && o.alive) {
      const c = o.goal || this.cell(o);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) taken.add((c.x + dx) + ',' + c.y + ',' + (c.z + dz));
    }
    const ok = (x, y, z) => {
      if (Math.abs(x + 0.5 - p.x) > MOB.roam || Math.abs(z + 0.5 - p.z) > MOB.roam) return false;
      if (W.get(x, y, z) !== B.AIR) return false;               // не на подоконнике/кровати/ступеньке
      if (y >= this.ground + 2) return true;                     // этажи и крыши — можно
      for (let k = 2; k <= 8; k++) if (W.solid(x, y + k, z)) return true; // на земле — только под крышей (не во двор)
      return false;
    };
    const goal = (x, y, z) => !taken.has(x + ',' + y + ',' + z) && good(x, y, z);
    const res = Soldiers.findPath(from, goal, () => 0, { ban: new Map(), dig: false, team: -1, limit: 900, ok });
    return res.found ? res.path : null;
  },
  // Откуда видно точку p? (глаза над клеткой, высунувшись на lean — как в visible)
  seesFrom(x, y, z, p) {
    const eye = new THREE.Vector3(x + 0.5, Soldiers.floorY(x, y, z) + 1.55, z + 0.5);
    const d = eye.distanceTo(p);
    if (d > MOB_AK.range - 1) return false;
    const dir = p.clone().sub(eye).normalize(), lean = Math.min(0.8, d - 0.5);
    const wall = App.world.raycast(eye.clone().addScaledVector(dir, lean), dir, d - lean);
    return (!wall || wall.dist >= d - lean - 0.4) && !Smoke.blocks(eye, p); // и не сквозь дым (v0.84)
  },
  // Видно ли того, кто стоит в клетке, из точки p? (голова и грудь)
  exposed(x, y, z, p) {
    const fy = Soldiers.floorY(x, y, z);
    return [1.75, 1.1].some((hy) => {
      const q = new THREE.Vector3(x + 0.5, fy + hy, z + 0.5), d = p.distanceTo(q);
      const wall = App.world.raycast(p, q.clone().sub(p).normalize(), d);
      return (!wall || wall.dist >= d - 0.3) && !Smoke.blocks(p, q); // в дыму — не на виду (v0.84)
    });
  },
  setPath(m, path, state) {
    m.state = state; m.path = path && path.length ? path : null; m.moveT = 0;
    m.goal = path && path.length ? path[path.length - 1] : this.cell(m);
  },

  // 2) В укрытие: ближайшая клетка, где тебя оттуда, где ты, не видно
  goHide(m, from) {
    m.waitT = (MOB.hideTime[0] + Math.random() * (MOB.hideTime[1] - MOB.hideTime[0])) * (m.hp < MOB.hp * 0.5 ? 2 : 1);
    m.peeked = false; m.tgt = null;
    if (!from) { this.setPath(m, null, 'hide'); return; }
    const path = this.search(m, (x, y, z) => !this.exposed(x, y, z, from));
    this.setPath(m, path, 'hide');
    if (!path) m.peekBursts++; // спрятаться негде — постреляет ещё
  },

  // 4) К окну, откуда тебя видно (не «засвеченное»); его будут держать на прицеле
  goPeek(m, threat) {
    m.searchT = 1 + Math.random();
    if (!threat) { this.goHome(m); return; }
    m.burnt = m.burnt.filter((b) => this.time - b.t < MOB.burnTime);
    const fresh = (x, y, z) => !m.burnt.some((b) => b.y === y && Math.abs(b.x - x) <= 1 && Math.abs(b.z - z) <= 1);
    let path = this.search(m, (x, y, z) => fresh(x, y, z) && this.seesFrom(x, y, z, threat));
    if (!path) path = this.search(m, (x, y, z) => this.seesFrom(x, y, z, threat)); // все засвечены — хоть какое-то
    if (!path) { this.setPath(m, null, 'watch'); m.waitT = 2; return; }
    this.setPath(m, path, 'peek');
    m.peeked = path.length > 0; // выходит к окну — сначала прицелится (peekReaction)
    m.aimAt = threat.clone();
  },

  goHome(m) {
    const p = m.post, gx = Math.floor(p.x), gy = Math.floor(p.y), gz = Math.floor(p.z);
    const c = this.cell(m);
    if (c.x === gx && c.y === gy && c.z === gz) { this.atPost(m); return; }
    const res = Soldiers.findPath(c, (x, y, z) => x === gx && y === gy && z === gz,
      (x, y, z) => Math.hypot(x - gx, z - gz) + Math.abs(y - gy), { ban: new Map(), dig: false, team: -1, limit: 1500 });
    this.setPath(m, res.found ? res.path : null, 'home');
    if (!res.found) this.atPost(m);
  },
  atPost(m) {
    const p = m.post;
    if (Math.hypot(m.x - p.x, m.z - p.z) < 1.2 && Math.abs(m.y - p.y) < 0.6) { m.x = p.x; m.y = p.y; m.z = p.z; }
    m.s = 0; m.state = 'post'; m.path = null; m.goal = null; m.aimAt = null; m.pitch = 0;
  },

  // Идёт по пути: по клеткам, на подъём — сначала вверх, на спуск — сначала вперёд
  walk(m, dt, speed = MOB.move) {
    const c = m.path[0];
    const tx = c.x + 0.5, tz = c.z + 0.5, ty = Soldiers.floorY(c.x, c.y, c.z);
    const dx = tx - m.x, dz = tz - m.z, dist = Math.hypot(dx, dz), dy = ty - m.y;
    if (dy > 0.02) m.y = Math.min(ty, m.y + 5 * dt);
    else {
      const step = speed * dt;
      if (dist > step) { m.x += dx / dist * step; m.z += dz / dist * step; }
      else { m.x = tx; m.z = tz; }
      if (dist > 0.05 && m.state !== 'fight') m.yaw = Math.atan2(-dx, -dz);
      if (dist <= step && dy < -0.02) m.y = Math.max(ty, m.y - 9 * dt);
    }
    if (Math.hypot(tx - m.x, tz - m.z) < 0.02 && Math.abs(ty - m.y) < 0.02) m.path.shift();
    if (!m.path.length || (m.moveT += dt) > 12) m.path = null; // дошёл (или застрял — бросает путь)
  },

  // Ходит туда-сюда вдоль поста. Упёрся в блок — разворачивается
  patrol(m, dt, W) {
    const p = m.post;
    if (m.y !== p.y) return; // упал со своего этажа — стоит, где упал
    if (m.healBy > this.time) return; // ждёт медика / его бинтуют (v1.10)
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
  fire(m, best, acc = 1) {
    const i = this.list.indexOf(m);
    let chance = Math.max(MOB.accMin, MOB.accNear - best.d * MOB.accPerBlock) * acc; // acc — у атакующих с ходу хуже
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
    if (MOB.smart && m.hp > 0) this.hurtSmart(m, from, team);
    if (m.hp <= 0) {
      m.alive = false; m.respawnT = MOB.respawn;
      m.view.setAlive(false);
      Net.send({ t: 'mdead', i, by: team, coin: MOB.reward });
      Game.mobKilled(team, MOB.reward, m);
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
