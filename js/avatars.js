// ============================================================
// avatars.js — КАК ВЫГЛЯДЯТ ДРУГИЕ ИГРОКИ
// Человечек из коробок — с виду как рядовой (v1.21), таблички с ником нет (v1.19).
// Позиция приходит по сети 15 раз в секунду, а мы плавно
// «доводим» человечка до неё, чтобы он не дёргался.
// ============================================================

class Avatar {
  // цвета генеральского пальто (v1.41)
  static COAT = { cloth: 0x434a36, dark: 0x343a2a, trousers: 0x2c3026, belt: 0x8a6a2a, gold: 0xd8b440, silver: 0xcfd3d6 };
  // hat — что на голове (выбирается в меню, Hero.hat): 'helmet' — каска как у рядового, 'cap' — генеральская фуражка,
  // 'papakha' — папаха, 'beret' — берет (v1.43)
  // face — что на лице (Hero.face): 'none' — ничего, 'aviators' — очки-авиаторы (v1.33), 'mustache' — усы, 'both' — очки и усы (v1.43)
  // suit — одежда (Hero.suit): 'camo' — камуфляж с жилетом, как у рядового; 'coat' — генеральское пальто с медалями (v1.41)
  // skins — скины (v1.59, Skins.cur у себя / hello.sk у соперника): перчатки и окраски стволов
  constructor(scene, name, team, hat = 'helmet', face = 'none', suit = 'camo', skins = null) {
    this.scene = scene;
    this.team = team;
    this.skins = Skins.clean(skins);
    this.root = new THREE.Group();
    // Вид — ТОЧНО как у рядового (MobView с командой, v1.21, владелец: «игрок и бот неотличимы»): камуфляж, жилет
    // с подсумками, каска с полосой команды, перчатки, повязка. Числа коробок — те же, что в MobView (mobs.js);
    // поменял рядового — поменяй и тут. Тени под ногами у рядовых нет — и тут нет.
    // Пивоты частей — наши (от них зависят анимация, меню героя и предмет в руке): туловище — группа body на 1.1
    // (у рядового torso на 0.75 → y коробок здесь на 0.35 ниже), голова на 1.45, плечи на 1.37 (как у рядового).
    // Материалы у каждого человечка свои: красная вспышка при ударе красит только его.
    const mats = new Map();
    const mat = (c) => { if (!mats.has(c)) mats.set(c, new THREE.MeshLambertMaterial({ color: c })); return mats.get(c); };
    const camoMat = new THREE.MeshLambertMaterial({ map: camoTexture(team) });
    const camoDark = new THREE.MeshLambertMaterial({ map: camoTexture(team), color: 0xa0a0a0 });
    let shift = 0;
    // коробка w×h×d с центром (x,y,z) на parent; c — цвет или 'camo' / 'camoDark'; rx — наклон
    const box = (parent, w, h, d, c, x, y, z, rx = 0) => {
      const m = c === 'camo' || c === 'camoDark'
        ? new THREE.Mesh(camoBox(w, h, d, ++shift), c === 'camo' ? camoMat : camoDark)
        : new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.rotation.x = rx; parent.add(m); return m;
    };
    const SKIN = 0xc99a74, BOOT = 0x1d1b18, VEST = 0x3c4226, HELM = 0x4a5230, TEAM = TEAMS[team].color;
    const coat = suit === 'coat'; // генеральское пальто: брюки с лампасами, полы пальто на ногах, рукава пальто (v1.41)
    const COAT = Avatar.COAT;

    // ноги (за бедро — чтобы шагать)
    const leg = (x) => {
      const pv = new THREE.Group();
      pv.position.set(x, 0.75, 0);
      box(pv, 0.24, 0.6, 0.26, coat ? COAT.trousers : 'camoDark', 0, -0.3, 0);
      box(pv, 0.26, 0.16, 0.32, BOOT, 0, -0.67, -0.03);
      if (coat) {
        // полы пальто — на ноге (шагают вместе с ней, а не нога сквозь пальто), до колена
        box(pv, 0.27, 0.4, 0.3, COAT.cloth, 0, -0.2, 0);
        box(pv, 0.012, 0.18, 0.04, TEAM, Math.sign(x) * 0.123, -0.5, 0);   // лампас цвета команды снаружи, ниже пальто
      }
      this.root.add(pv);
      return pv;
    };
    this.legL = leg(-0.13);
    this.legR = leg(0.13);

    // руки (за плечо): рукав, повязка команды, перчатка
    const arm = (x) => {
      const pv = new THREE.Group();
      pv.position.set(x, 1.37, 0);
      box(pv, 0.2, 0.42, 0.2, coat ? COAT.cloth : 'camo', 0, -0.21, 0);
      box(pv, 0.215, 0.07, 0.215, TEAM, 0, -0.12, 0);
      if (coat) box(pv, 0.208, 0.04, 0.208, COAT.gold, 0, -0.39, 0);      // золотой галун на обшлаге
      Skins.dressGlove(box(pv, 0.18, 0.16, 0.18, 0x2a2a26, 0, -0.5, 0), this.skins.gloves); // перчатка (без скина — тёмная, как у рядового)
      this.root.add(pv);
      return pv;
    };
    this.armL = arm(-0.36);
    this.armR = arm(0.36);
    // предмет в правой руке (в перчатке)
    this.heldSlot = new THREE.Group();
    this.heldSlot.position.set(0, -0.55, -0.08);
    this.heldSlot.scale.setScalar(0.75);
    this.armR.add(this.heldSlot);
    this.heldCode = null;

    // туловище (группа — чтобы наклоняться при приседе): куртка, жилет, подсумки, ремень
    const body = this.body = new THREE.Group();
    body.position.y = 1.1;
    this.root.add(body);
    if (coat) Avatar.coat(box, body, team);
    else {
      box(body, 0.5, 0.7, 0.26, 'camo', 0, 0, 0);
      box(body, 0.54, 0.46, 0.3, VEST, 0, 0.07, 0);
      for (const x of [-0.14, 0, 0.14]) box(body, 0.11, 0.13, 0.06, 'camoDark', x, -0.05, -0.17);
      box(body, 0.54, 0.06, 0.3, BOOT, 0, -0.33, 0);
    }

    // голова: лицо, каска хаки с полосой команды и ремешками
    this.head = new THREE.Group();
    this.head.position.y = 1.45;
    this.root.add(this.head);
    const head = this.head;
    box(head, 0.42, 0.42, 0.42, SKIN, 0, 0.21, 0);
    for (const sx of [-0.09, 0.09]) {
      box(head, 0.08, 0.05, 0.02, 0xf2f2ee, sx, 0.24, -0.212);  // белок
      box(head, 0.04, 0.05, 0.02, 0x2a2018, sx, 0.24, -0.222);  // зрачок
    }
    box(head, 0.06, 0.08, 0.05, 0xb48460, 0, 0.17, -0.23);        // нос
    box(head, 0.12, 0.025, 0.01, 0x7a3a2e, 0, 0.08, -0.212);      // рот
    if (face === 'aviators' || face === 'both') Avatar.aviators(box, head);
    if (face === 'mustache' || face === 'both') Avatar.mustache(box, head);
    if (hat === 'cap') Avatar.cap(box, head, team);
    else if (hat === 'papakha') Avatar.papakha(box, head, team);
    else if (hat === 'beret') Avatar.beret(box, head, team);
    else {
      box(head, 0.5, 0.2, 0.5, HELM, 0, 0.45, 0);                   // каска
      box(head, 0.54, 0.05, 0.54, HELM, 0, 0.36, 0);                // поля каски
      box(head, 0.51, 0.05, 0.51, TEAM, 0, 0.42, 0);                // полоса команды
      box(head, 0.03, 0.14, 0.02, 0x2a2a22, -0.2, 0.25, -0.2);     // ремешок каски
      box(head, 0.03, 0.14, 0.02, 0x2a2a22, 0.2, 0.25, -0.2);
    }

    // АК как у рядового: с АК в руке соперник держит его так же, как боец (setHeld → akPose).
    // Место — как у рядового (torso 0.75 + 0.42, вперёд 0.3), чтобы руки легли на рукоять и цевьё.
    this.rifle = new THREE.Group();
    this.rifle.position.set(0.04, 1.17, -0.3);
    this.rifle.visible = false;
    this.root.add(this.rifle);
    MobView.akBoxes(box, this.rifle);
    Skins.paintGroup(this.rifle, this.skins.ak, Skins.SIZE.gun); // окраска АК (до склейки)
    this.rifleMuzzle = new THREE.Object3D(); this.rifleMuzzle.position.set(0, 0.03, -0.88); this.rifle.add(this.rifleMuzzle);
    this.rifleFlash = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.22),
      new THREE.MeshBasicMaterial({ color: 0xffd25a, transparent: true, opacity: 0.9 }));
    this.rifleFlash.visible = false; this.rifleMuzzle.add(this.rifleFlash);

    // склеить коробки по частям тела, как у рядового (меньше «рисований»; предмет в руке и вспышка не трогаются)
    MobView.prototype.bake.call(this, [this.legL, this.legR, this.armL, this.armR, this.body, this.head, this.rifle]);

    // Таблички с ником над головой нет (v1.19, владелец): соперник не должен отличаться от бойца.

    this.target = new THREE.Vector3();
    this.targetYaw = 0;
    this.yaw = 0;
    this.walk = 0;
    this.swingT = 1;
    this.hurtT = 0;
    this.visible = true;
    this.lastPos = new THREE.Vector3();
    scene.add(this.root);
  }

  // Пришла новая позиция по сети
  setState(st) {
    this.target.set(st.p[0], st.p[1], st.p[2]);
    this.targetYaw = st.yaw;
    this.pitch = st.pitch;
    this.sneak = st.sneak;
    this.leanTarget = st.ln || 0; // наклон из-за угла (v0.80): сдвиг головы вбок, − влево, + вправо
    this.sit = !!st.car;          // v0.81: в вездеходе — сидит
    this.sitDrive = st.car === 1; // v0.86: 1 — за рулём (руки на руле), 2 — пассажир (руки свободны, может стрелять)
    this.setHeld(st.held || '');
    if (this.lastPos.lengthSq() === 0) { this.root.position.copy(this.target); this.lastPos.copy(this.target); }
  }

  setHeld(code) {
    if (code === this.heldCode) return;
    this.heldCode = code;
    this.heldSlot.clear();
    const what = itemFromCode(code);
    // АК — держит как рядовой (свой автомат у груди, руки как у бойца), а не в вытянутой руке
    this.akPose = !!(what && what.kind === 'gun' && what.gun === 'ak');
    this.rifle.visible = this.akPose;
    if (this.akPose) { this.hasGun = false; this.gunMesh = null; return; }
    const m = ItemMeshes.build(what, this.skins);
    if (what && what.kind === 'gun') { // рука поднята — ствол вперёд (автомат длиннее — его не увеличиваем так сильно)
      m.rotation.x = -Math.PI / 2; m.position.set(0, 0.05, 0); m.scale.setScalar(what.gun === 'ak' || what.gun === 'rpg' ? 0.95 : 1.3);
    }
    this.hasGun = !!(what && what.kind === 'gun');
    this.gunMesh = this.hasGun ? m : null;
    this.heldSlot.add(m);
  }

  swing() { this.swingT = 0; }

  // Выстрел: вспышка у дула и рывок рук
  fire() {
    this.kickT = 1;
    if (this.akPose) { this.rifleFlash.visible = true; this.flashT = 0.06; return; }
    if (this.gunMesh && this.gunMesh.userData.flash) { this.gunMesh.userData.flash.visible = true; this.flashT = 0.06; }
  }
  // Где дуло (или примерно перед лицом, если пистолета не видно)
  muzzlePos() {
    this.root.updateMatrixWorld(true);
    if (this.akPose) return this.rifleMuzzle.getWorldPosition(new THREE.Vector3());
    const m = this.gunMesh && this.gunMesh.userData.muzzle;
    if (m) return m.getWorldPosition(new THREE.Vector3());
    return new THREE.Vector3(this.root.position.x, this.root.position.y + 1.4, this.root.position.z);
  }
  hurt() { this.hurtT = 0.3; }

  setVisible(v) { this.visible = v; this.root.visible = v; }

  update(dt) {
    const p = this.root.position;
    const k = Math.min(1, dt * 12);
    p.lerp(this.target, k);
    // угол поворачиваем по короткой дуге
    let dy = this.targetYaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * k;
    // наклон из-за угла: весь человечек кренится от ног так, чтобы голова ушла вбок на lean блоков
    this.lean = (this.lean || 0) + ((this.leanTarget || 0) - (this.lean || 0)) * k;
    this.root.rotation.set(0, this.yaw, -Math.asin(Math.max(-0.6, Math.min(0.6, this.lean / 1.6))), 'YXZ');

    const moved = Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z) / Math.max(dt, 0.001);
    this.lastPos.copy(p);
    this.walk += dt * Math.min(moved, 6) * 2.4;
    const amp = Math.min(1, moved / 3) * 0.7;
    this.legL.rotation.x = Math.sin(this.walk) * amp;
    this.legR.rotation.x = -Math.sin(this.walk) * amp;
    this.armL.rotation.x = -Math.sin(this.walk) * amp;
    this.swingT = Math.min(1, this.swingT + dt * 4);
    this.armR.rotation.x = Math.sin(this.walk) * amp - Math.sin(this.swingT * Math.PI) * 1.6;
    this.armR.rotation.y = 0; this.armL.rotation.y = 0;
    this.armR.rotation.order = this.armL.rotation.order = 'XYZ';
    // голова кивает за взглядом; с АК — нет (у рядового голова не наклоняется)
    this.head.rotation.x = this.akPose ? 0 : (this.pitch || 0) * 0.8;
    if (this.akPose) {
      // как рядовой: руки на рукояти и цевье, автомат смотрит туда, куда игрок; при выстреле — рывок вверх
      this.kickT = Math.max(0, (this.kickT || 0) - dt * 9);
      this.rifle.rotation.x = (this.pitch || 0) + Math.sin(this.kickT * Math.PI) * 0.12;
      this.armR.rotation.set(1.15, 0.5, 0, 'YXZ');
      this.armL.rotation.set(1.4, -0.55, 0, 'YXZ');
      if ((this.flashT -= dt) <= 0) this.rifleFlash.visible = false;
      else this.rifleFlash.rotation.z = Math.random() * Math.PI;
    } else if (this.hasGun) {
      // обе руки вперёд, держат пистолет; наклон — куда смотрит; при выстреле — рывок вверх
      this.kickT = Math.max(0, (this.kickT || 0) - dt * 9);
      const aim = Math.PI / 2 + (this.pitch || 0) + Math.sin(this.kickT * Math.PI) * 0.25;
      this.armR.rotation.x = aim; this.armR.rotation.y = 0.15;
      this.armL.rotation.x = aim; this.armL.rotation.y = -0.45;
      if ((this.flashT -= dt) <= 0 && this.gunMesh) this.gunMesh.userData.flash.visible = false;
    }
    this.rifle.visible = !!this.akPose; // за рулём ниже спрячем
    this.body.position.y = this.sneak ? 1.02 : 1.1;
    this.body.rotation.x = this.sneak ? 0.35 : 0;
    if (this.sit) { // сидит в машине: ноги вперёд, руки на руле
      this.legL.rotation.x = this.legR.rotation.x = Math.PI / 2;
      if (this.sitDrive) { // за рулём: руки на руле, автомат не в руках
        this.armL.rotation.set(1.1, 0, 0, 'XYZ'); this.armR.rotation.set(1.1, 0, 0, 'XYZ');
        this.rifle.visible = false;
      }
      this.body.rotation.x = 0;
    }

    // красная вспышка при ударе
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.root.traverse((o) => {
      if (o.isMesh && o.material.emissive) o.material.emissive.setHex(this.hurtT > 0 ? 0x880000 : 0x000000);
    });
  }

  // Где тело для пуль и чужих глаз: с наклоном — там, куда высунулся (как bodyPos у своего игрока)
  bodyPos() {
    const p = this.root.position, l = this.lean || 0;
    if (Math.abs(l) < 0.01) return p;
    return (this._bp || (this._bp = new THREE.Vector3())).set(p.x + Math.cos(this.yaw) * l, p.y, p.z - Math.sin(this.yaw) * l);
  }

  // Попадает ли луч в коробку игрока? Возвращает расстояние или null
  rayHit(origin, dir, maxDist) {
    const p = this.bodyPos(), hw = 0.4;
    const min = new THREE.Vector3(p.x - hw, p.y, p.z - hw);
    const max = new THREE.Vector3(p.x + hw, p.y + 1.9, p.z + hw);
    const ray = new THREE.Ray(origin, dir);
    const hit = ray.intersectBox(new THREE.Box3(min, max), new THREE.Vector3());
    if (!hit) return null;
    const d = hit.distanceTo(origin);
    return d <= maxDist ? d : null;
  }

  // Мешает ли этот игрок поставить блок в клетку (x,y,z)?
  occupies(x, y, z) {
    const p = this.target, hw = 0.3;
    return x + 1 > p.x - hw && x < p.x + hw && z + 1 > p.z - hw && z < p.z + hw && y + 1 > p.y && y < p.y + 1.8;
  }

  dispose() { this.scene.remove(this.root); }

  // Генеральское пальто (выбор в меню, v1.41): двубортное, тёмно-оливковое, с золотыми пуговицами, ремнём и погонами,
  // петлицы цвета команды; слева на груди — планки и медали, справа — орден-звезда. Туловище: группа body на 1.1,
  // коробка −0.35..0.35, лицо в −z. Полы пальто, рукава и лампасы — в ногах/руках (конструктор Avatar).
  static coat(box, body, team) {
    const C = Avatar.COAT, TEAM = TEAMS[team].color, F = -0.156; // F — перед пальто (+ чуть наружу)
    box(body, 0.54, 0.72, 0.3, C.cloth, 0, 0, 0);                         // пальто
    box(body, 0.56, 0.12, 0.32, C.cloth, 0, -0.31, 0);                     // подол над ногами (шире)
    box(body, 0.36, 0.08, 0.3, C.dark, 0, 0.33, 0.005);                    // отложной воротник
    for (const sx of [-1, 1]) {
      box(body, 0.1, 0.14, 0.012, C.dark, sx * 0.1, 0.24, F);              // лацканы
      box(body, 0.06, 0.05, 0.01, TEAM, sx * 0.12, 0.3, F - 0.008);        // петлицы цвета команды
      box(body, 0.13, 0.025, 0.22, C.gold, sx * 0.2, 0.365, 0);            // погоны
      box(body, 0.03, 0.03, 0.03, TEAM, sx * 0.2, 0.38, -0.03);            // звезда на погоне
      for (const y of [0.12, 0.0, -0.12]) box(body, 0.035, 0.035, 0.012, C.gold, sx * 0.1, y, F); // два ряда пуговиц
    }
    box(body, 0.012, 0.42, 0.01, C.dark, 0.03, -0.02, F);                  // борт (запах пальто)
    box(body, 0.56, 0.05, 0.32, C.belt, 0, -0.22, 0);                      // парадный ремень
    box(body, 0.08, 0.065, 0.012, C.gold, 0, -0.22, -0.166);               // пряжка
    // слева на груди (у человечка левая сторона — −x): три ряда наградных планок
    const ribbons = [0xb01e1e, 0x1e5fb0, 0xe0c040, 0x2a8a3a, 0xd8d8d8, 0x8a1e8a, 0xe07a1e, 0x1e5fb0, 0xb01e1e];
    ribbons.forEach((c, i) => box(body, 0.04, 0.025, 0.01, c, -0.21 + (i % 3) * 0.045, 0.2 - Math.floor(i / 3) * 0.03, F));
    // под планками — медали на колодках
    [[-0.21, 0xb01e1e], [-0.165, 0x1e5fb0], [-0.12, 0xe0c040]].forEach(([x, c]) => {
      box(body, 0.034, 0.045, 0.01, c, x, 0.085, F);                       // колодка
      box(body, 0.04, 0.04, 0.012, C.gold, x, 0.045, F - 0.004);          // медаль
    });
    // справа — орден-звезда: два квадрата, один повёрнут на 45°
    box(body, 0.075, 0.075, 0.01, C.silver, 0.17, 0.13, F);
    box(body, 0.075, 0.075, 0.01, C.silver, 0.17, 0.13, F - 0.003).rotation.z = Math.PI / 4;
    box(body, 0.035, 0.035, 0.01, TEAM, 0.17, 0.13, F - 0.01);
  }

  // Очки-авиаторы (выбор в меню, v1.33): тонкая золотая оправа, тёмные линзы «каплей» (низ линзы
  // спускается к носу), двойной мостик, дужки вдоль висков к ушам. Лицо смотрит в −z, глаза на y 0.24, лицо на z −0.21.
  static aviators(box, head) {
    const GOLD = 0xc9a640, LENS = 0x1f2622, GLINT = 0x6f7f78;
    for (const sx of [-1, 1]) {
      box(head, 0.135, 0.085, 0.012, LENS, sx * 0.1, 0.255, -0.232);        // линза
      box(head, 0.09, 0.04, 0.012, LENS, sx * 0.085, 0.195, -0.232);        // низ «капли» — ближе к носу
      box(head, 0.035, 0.02, 0.006, GLINT, sx * 0.135, 0.28, -0.24);        // блик
      box(head, 0.145, 0.014, 0.014, GOLD, sx * 0.1, 0.302, -0.233);        // верх оправы
      box(head, 0.012, 0.09, 0.032, GOLD, sx * 0.172, 0.25, -0.224);        // край оправы у виска (до лица — сбоку не видно глаз)
      box(head, 0.014, 0.014, 0.4, GOLD, sx * 0.216, 0.29, -0.02);          // дужка вдоль виска
    }
    box(head, 0.07, 0.012, 0.014, GOLD, 0, 0.302, -0.234);                  // верхний мостик (двойной, как у авиаторов)
    box(head, 0.05, 0.012, 0.014, GOLD, 0, 0.268, -0.234);                  // нижний мостик
  }

  // Папаха (v1.22, убрана в v1.25, вернулась в v1.43 — владелец): высокая серая каракулевая шапка, сверху донце
  // цвета команды с золотым крестом из галуна, спереди золотая кокарда. Мех темнее, чем в v1.22 (тогда был почти белым).
  static papakha(box, head, team) {
    const FUR = 0x6e6a64, CURL = 0x55524d, LIGHT = 0x86827b, TEAM = TEAMS[team].color, GOLD = 0xd8b440;
    box(head, 0.5, 0.32, 0.5, FUR, 0, 0.53, 0);                   // мех (от лба до верха)
    box(head, 0.52, 0.06, 0.52, FUR, 0, 0.4, 0);                  // нижний край, чуть шире
    // завитки каракуля: тёмные и светлые квадратики по четырём сторонам (раскладка постоянная, не случайная)
    const curls = [[-0.17, 0.47], [-0.05, 0.56], [0.08, 0.46], [0.18, 0.6], [-0.12, 0.64], [0.04, 0.66], [0.16, 0.5], [-0.2, 0.56]];
    curls.forEach(([u, y], i) => {
      const c = i % 3 === 0 ? LIGHT : CURL;
      box(head, 0.07, 0.05, 0.01, c, u, y, -0.254);              // спереди
      box(head, 0.07, 0.05, 0.01, c, -u, y, 0.254);              // сзади
      box(head, 0.01, 0.05, 0.07, c, -0.254, y, u);              // слева
      box(head, 0.01, 0.05, 0.07, c, 0.254, y, -u);              // справа
    });
    box(head, 0.44, 0.02, 0.44, TEAM, 0, 0.695, 0);               // донце цвета команды (мех виден ободком)
    box(head, 0.44, 0.012, 0.035, GOLD, 0, 0.71, 0);              // золотой галун крестом
    box(head, 0.035, 0.012, 0.44, GOLD, 0, 0.711, 0);
    box(head, 0.1, 0.1, 0.015, GOLD, 0, 0.5, -0.262);             // кокарда
    box(head, 0.05, 0.05, 0.01, TEAM, 0, 0.5, -0.272);            // звезда на ней
  }

  // Берет (v1.43, владелец; в CLAUDE.md давно было «вернуть потом как скин»): цвета команды, кожаный кант,
  // заломлен вправо (у человечка правая сторона — +x) и свисает над правым ухом, слева спереди — золотой знак.
  static beret(box, head, team) {
    const TEAM = TEAMS[team].color, DARK = new THREE.Color(TEAM).multiplyScalar(0.72).getHex(), BAND = 0x241c16, GOLD = 0xd8b440;
    box(head, 0.44, 0.035, 0.44, BAND, 0, 0.428, 0);                       // кожаный кант по лбу
    box(head, 0.47, 0.07, 0.46, TEAM, 0.025, 0.47, 0.01).rotation.z = -0.14;  // сам берет, наклонён вправо
    box(head, 0.4, 0.03, 0.38, DARK, 0.03, 0.51, 0.02).rotation.z = -0.14;    // верх (чуть темнее — складка)
    box(head, 0.09, 0.12, 0.42, TEAM, 0.235, 0.43, 0.01).rotation.z = -0.25;  // заломленный край над правым ухом
    box(head, 0.075, 0.085, 0.012, GOLD, -0.11, 0.47, -0.238);             // знак на берете
    box(head, 0.035, 0.04, 0.01, DARK, -0.11, 0.47, -0.246);
  }

  // Усы (v1.43, владелец): густые генеральские, кончики свисают вниз. Над ртом (рот — y 0.08), под носом (нос — 0.13..0.21).
  static mustache(box, head) {
    const HAIR = 0x4a3626;
    box(head, 0.22, 0.045, 0.02, HAIR, 0, 0.113, -0.222);                  // усы
    for (const sx of [-1, 1]) box(head, 0.045, 0.075, 0.02, HAIR, sx * 0.115, 0.085, -0.222); // свисающие кончики
  }

  // Генеральская фуражка (выбор в меню, v1.25 — вместо папахи, владелец: «сделай фуражку»): оливковая тулья
  // с высоким «седлом» спереди, околыш цвета команды, чёрный лакированный козырёк с золотым шитьём,
  // золотой шнур, крупная кокарда с венком. Лицо смотрит в −z. Детали поверх — на 0.003–0.005 наружу (без мерцания).
  static cap(box, head, team) {
    const OLIVE = 0x5b6238, OLIVE_D = 0x474d2b, BLACK = 0x0e0e10, GOLD = 0xd8b440, GOLD_D = 0xa8862a;
    const TEAM = TEAMS[team].color;
    box(head, 0.46, 0.12, 0.46, OLIVE_D, 0, 0.47, 0);                // основа околыша
    box(head, 0.47, 0.08, 0.47, TEAM, 0, 0.47, 0);                   // околыш цвета команды
    box(head, 0.58, 0.07, 0.6, OLIVE, 0, 0.56, -0.02);               // широкая тулья
    box(head, 0.52, 0.04, 0.52, OLIVE_D, 0, 0.61, 0);                // верх тульи (чуть уже)
    box(head, 0.5, 0.11, 0.06, OLIVE, 0, 0.63, -0.29);               // «седло»: высокий передний край тульи
    box(head, 0.5, 0.012, 0.065, OLIVE_D, 0, 0.684, -0.29);          // кант по верху седла
    const visor = box(head, 0.46, 0.03, 0.18, BLACK, 0, 0.425, -0.28); // козырёк
    visor.rotation.x = -0.22;
    const leaf = box(head, 0.4, 0.034, 0.05, GOLD, 0, 0.428, -0.33); // золотое шитьё по краю козырька
    leaf.rotation.x = -0.22;
    box(head, 0.44, 0.022, 0.01, GOLD, 0, 0.5, -0.238);              // шнур над козырьком
    for (const sx of [-0.2, 0.2]) box(head, 0.03, 0.03, 0.012, GOLD, sx, 0.5, -0.243); // пуговицы шнура
    box(head, 0.18, 0.14, 0.02, GOLD_D, 0, 0.58, -0.33);             // венок вокруг кокарды
    box(head, 0.1, 0.1, 0.02, GOLD, 0, 0.585, -0.343);               // кокарда
    box(head, 0.05, 0.05, 0.01, TEAM, 0, 0.585, -0.357);             // звезда цвета команды
  }
}

// ============================================================
// СКЛАД НА БАЗЕ (v1.27, вместо торговца — владелец: «убери продавца, закупки в планшете, с доставкой»)
// Стоит там, где стоял торговец (MAP.shops[team]): поддон, штабель ящиков под брезентом цвета команды
// и полевая рация с антенной — по ней база и говорит с тобой (Radio в sound.js).
// Сюда приходят покупки из планшета (Game.depot). ПКМ по своему складу — окно как у сундука.
// v1.55 (владелец: «склад тоже можно сломать и перемещать»): держи ЛКМ — свой уходит в руки (вещи внутри целы),
// чужой — разграблен (вещи тебе), а сам возвращается к своему ангару пустым. up — стоит ли он сейчас на карте.
// ============================================================
class Depot {
  constructor(scene, spot, team) {
    this.team = team;
    this.spot = spot; // родное место — у ангара (MAP.shops[team])
    this.pos = new THREE.Vector3();
    this.rot = 0;
    this.up = true;
    this.root = new THREE.Group();
    this.home();
    const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); this.root.add(m); return m;
    };
    const WOOD = 0x9a7448, WOOD_D = 0x6e5232, OLIVE = 0x4d5a30, OLIVE_D = 0x37411f, METAL = 0x2c2f30, TEAM = TEAMS[team].color;
    // поддон: доски сверху и три бруса снизу
    for (const z of [-0.5, 0, 0.5]) box(1.7, 0.07, 0.22, WOOD, 0, 0.13, z);
    for (const x of [-0.75, 0, 0.75]) box(0.14, 0.1, 1.3, WOOD_D, x, 0.05, 0);
    // большой деревянный ящик (слева) с рёбрами
    box(0.8, 0.8, 0.8, WOOD, -0.42, 0.57, 0.1);
    for (const y of [0.22, 0.92]) box(0.82, 0.07, 0.82, WOOD_D, -0.42, y, 0.1);
    box(0.06, 0.8, 0.82, WOOD_D, -0.42, 0.57, 0.1);
    // два зелёных цинка с патронами (справа, один на другом) и их ручки
    box(0.7, 0.32, 0.45, OLIVE, 0.45, 0.33, -0.25);
    box(0.7, 0.32, 0.45, OLIVE_D, 0.45, 0.66, -0.25);
    for (const y of [0.5, 0.83]) box(0.2, 0.03, 0.06, METAL, 0.45, y, -0.25);
    // длинный оружейный ящик (справа сзади) с полосой цвета команды
    box(0.75, 0.25, 0.45, 0x3a4048, 0.45, 0.3, 0.32);
    box(0.755, 0.06, 0.455, TEAM, 0.45, 0.3, 0.32);
    // брезент цвета команды, накинутый на большой ящик
    box(0.86, 0.04, 0.86, new THREE.Color(TEAM).multiplyScalar(0.7).getHex(), -0.42, 0.99, 0.1);
    box(0.86, 0.35, 0.03, new THREE.Color(TEAM).multiplyScalar(0.6).getHex(), -0.42, 0.84, -0.33);
    // полевая рация на ящике: корпус, ручки, трубка и антенна
    box(0.34, 0.22, 0.2, 0x3e4a2a, -0.42, 1.12, 0.12);
    box(0.24, 0.1, 0.01, 0x1c1f16, -0.42, 1.15, 0.015);
    for (const x of [-0.5, -0.36]) box(0.04, 0.04, 0.03, 0xc8c2a8, x, 1.08, 0.01);
    box(0.06, 0.16, 0.06, 0x151515, -0.2, 1.1, 0.12);                    // трубка
    const ant = box(0.025, 1.3, 0.025, 0x1a1a1a, -0.54, 1.86, 0.18);    // антенна
    ant.rotation.z = 0.08;
    box(0.06, 0.06, 0.06, TEAM, -0.59, 2.5, 0.18);                       // огонёк на кончике
    scene.add(this.root);
  }

  // Поставить в точку p (ноги поддона), повёрнутым на rot (как root.rotation.y)
  place(p, rot) {
    this.pos.set(p.x, p.y, p.z);
    this.rot = rot;
    this.up = true;
    this.root.position.copy(this.pos);
    this.root.rotation.y = rot;
    this.root.visible = true;
  }
  // Вернуть к своему ангару (начало матча, разграбили, хозяин умер с ним в руках)
  home() {
    const s = MAP.shops[this.team] || this.spot; // карта перестраивается каждый раунд — берём свежее место
    this.place(s, s.face ? Math.atan2(-(s.face.x - s.x), -(s.face.z - s.z)) : 0);
  }
  // Убрать с карты (унесли в руках или разграбили — пока хозяин не вернёт)
  hide() { this.up = false; this.root.visible = false; this.root.position.copy(this.pos); }
  // Трясётся, пока ломают (k — 0..1, сколько осталось до конца)
  shake(k) {
    this.root.position.set(this.pos.x + (Math.random() - 0.5) * 0.06 * k, this.pos.y, this.pos.z + (Math.random() - 0.5) * 0.06 * k);
  }
  // Куда он «смотрит» (рацией вперёд) — единичный вектор по полу
  facing() { return { x: -Math.sin(this.rot), z: -Math.cos(this.rot) }; }

  // Попал ли луч (взгляд) в склад: расстояние или null
  rayHit(origin, dir, maxDist) {
    if (!this.up) return null;
    const p = this.pos, hw = 0.9;
    const hit = new THREE.Ray(origin, dir).intersectBox(
      new THREE.Box3(new THREE.Vector3(p.x - hw, p.y, p.z - hw), new THREE.Vector3(p.x + hw, p.y + 1.3, p.z + hw)), new THREE.Vector3());
    if (!hit) return null;
    const d = hit.distanceTo(origin);
    return d <= maxDist ? d : null;
  }

  dispose() { this.root.parent && this.root.parent.remove(this.root); }
}
