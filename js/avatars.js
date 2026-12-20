// ============================================================
// avatars.js — КАК ВЫГЛЯДЯТ ДРУГИЕ ИГРОКИ
// Человечек из коробок — с виду как рядовой (v1.21), таблички с ником нет (v1.19).
// Позиция приходит по сети 15 раз в секунду, а мы плавно
// «доводим» человечка до неё, чтобы он не дёргался.
// ============================================================

class Avatar {
  // hat — что на голове (выбирается в меню, Hero.hat): 'helmet' — каска как у рядового, 'cap' — генеральская фуражка
  constructor(scene, name, team, hat = 'helmet') {
    this.scene = scene;
    this.team = team;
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

    // ноги (за бедро — чтобы шагать)
    const leg = (x) => {
      const pv = new THREE.Group();
      pv.position.set(x, 0.75, 0);
      box(pv, 0.24, 0.6, 0.26, 'camoDark', 0, -0.3, 0);
      box(pv, 0.26, 0.16, 0.32, BOOT, 0, -0.67, -0.03);
      this.root.add(pv);
      return pv;
    };
    this.legL = leg(-0.13);
    this.legR = leg(0.13);

    // руки (за плечо): рукав, повязка команды, перчатка
    const arm = (x) => {
      const pv = new THREE.Group();
      pv.position.set(x, 1.37, 0);
      box(pv, 0.2, 0.42, 0.2, 'camo', 0, -0.21, 0);
      box(pv, 0.215, 0.07, 0.215, TEAM, 0, -0.12, 0);
      box(pv, 0.18, 0.16, 0.18, 0x2a2a26, 0, -0.5, 0);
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
    box(body, 0.5, 0.7, 0.26, 'camo', 0, 0, 0);
    box(body, 0.54, 0.46, 0.3, VEST, 0, 0.07, 0);
    for (const x of [-0.14, 0, 0.14]) box(body, 0.11, 0.13, 0.06, 'camoDark', x, -0.05, -0.17);
    box(body, 0.54, 0.06, 0.3, BOOT, 0, -0.33, 0);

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
    if (hat === 'cap' || hat === 'papakha') Avatar.cap(box, head, team); // 'papakha' — старое имя (v1.23), теперь тоже фуражка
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
    const m = ItemMeshes.build(what);
    if (what && what.kind === 'sword') m.rotation.x = -Math.PI / 2; // клинок вперёд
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
// ТОРГОВЕЦ ОРУЖИЕМ — живой человечек-лавка на площадке каждой базы
// Строгий костюм с галстуком, но с военными деталями: фуражка с кокардой,
// золотые погоны, орденская планка и медали, ремень с кинжалом в ножнах,
// повязка цвета команды на рукаве, армейские берцы, чемоданчик с «товаром».
// Дышит, моргает, оглядывается, следит за игроком, машет рукой и говорит
// фразы в облачке. Внешность и реплики — в config.js (TRADERS).
// ============================================================
class Trader {
  constructor(scene, spot, team) {
    const look = TRADERS[team];
    this.team = team;
    this.pos = new THREE.Vector3(spot.x, spot.y, spot.z);
    this.homeYaw = spot.face ? Math.atan2(-(spot.face.x - spot.x), -(spot.face.z - spot.z)) : 0;
    this.root = new THREE.Group();
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.homeYaw;
    const SKIN = 0xe3b48c, team_c = TEAMS[team].color, gold = 0xf2c84a, goldDark = 0xb88a26;
    const SHIRT = 0xf2f0ea, BOOT = 0x1f1d1b, steel = 0x9aa2aa;
    const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
    // коробка размером w×h×d с центром в (x,y,z), прикреплённая к parent
    const box = (parent, w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); parent.add(m); return m;
    };
    // перед лица и тела смотрит в сторону −z

    // тень под ногами
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02;
    this.root.add(shadow);

    // всё тело — в группе body, чтобы оно могло «дышать» и кланяться
    const body = this.body = new THREE.Group();
    this.root.add(body);
    const suit = look.suit, suitDark = new THREE.Color(suit).multiplyScalar(0.72).getHex();

    // ноги: армейские берцы (подошва, шнуровка) и брюки со стрелкой
    for (const sx of [-0.12, 0.12]) {
      box(body, 0.22, 0.05, 0.3, 0x111111, sx, 0.025, -0.03);       // толстая подошва
      box(body, 0.2, 0.2, 0.27, BOOT, sx, 0.14, -0.02);              // берц
      box(body, 0.06, 0.14, 0.01, 0x3a3632, sx, 0.15, -0.16);        // шнуровка
      box(body, 0.18, 0.48, 0.18, look.trousers, sx, 0.46, 0);       // штанина
      box(body, 0.015, 0.46, 0.01, new THREE.Color(look.trousers).multiplyScalar(1.3).getHex(), sx, 0.46, -0.092); // стрелка
    }

    // пиджак: низ (полы), корпус, лацканы, белая рубашка и галстук цвета команды
    box(body, 0.55, 0.3, 0.33, suit, 0, 0.83, 0.005);                // полы пиджака
    box(body, 0.53, 0.5, 0.3, suit, 0, 1.22, 0);                     // корпус
    box(body, 0.03, 0.2, 0.02, suitDark, 0, 0.83, -0.165);           // разрез пол спереди
    box(body, 0.17, 0.3, 0.02, SHIRT, 0, 1.33, -0.152);              // рубашка в вырезе
    box(body, 0.07, 0.06, 0.02, team_c, 0, 1.44, -0.162);            // узел галстука
    box(body, 0.06, 0.3, 0.02, team_c, 0, 1.27, -0.164);             // галстук
    box(body, 0.04, 0.03, 0.02, gold, 0, 1.3, -0.172);               // золотой зажим
    for (const sx of [-1, 1]) {                                       // лацканы
      const lap = box(body, 0.06, 0.32, 0.02, suitDark, sx * 0.1, 1.31, -0.163);
      lap.rotation.z = sx * 0.28;
    }
    for (const y of [1.12, 1.05]) for (const sx of [-0.07, 0.07])    // двубортные пуговицы (ниже лацканов)
      box(body, 0.04, 0.04, 0.02, gold, sx, y, -0.165);
    box(body, 0.32, 0.07, 0.3, SHIRT, 0, 1.505, 0);                  // воротник рубашки
    box(body, 0.08, 0.05, 0.01, SHIRT, 0.2, 1.36, -0.16);             // платочек в нагрудном кармане

    // орденская планка и две медали на груди (слева у него, справа для нас)
    const ribbons = [0xc83434, 0xf2c84a, 0x3456c8];
    ribbons.forEach((c, i) => box(body, 0.033, 0.035, 0.015, c, -0.234 + i * 0.034, 1.4, -0.158));
    for (const [sx, rc] of [[-0.226, 0xc83434], [-0.175, 0x3456c8]]) {
      box(body, 0.03, 0.05, 0.012, rc, sx, 1.33, -0.158);             // ленточка медали
      box(body, 0.042, 0.05, 0.015, gold, sx, 1.285, -0.16);          // медаль
    }

    // ремень поверх пиджака: пряжка со звездой, кобура-ножны с кинжалом, подсумок
    box(body, 0.57, 0.08, 0.35, 0x3b2a1a, 0, 0.98, 0);
    box(body, 0.1, 0.1, 0.03, gold, 0, 0.98, -0.185);
    box(body, 0.04, 0.04, 0.02, goldDark, 0, 0.98, -0.2);
    // ножны — чуть позади, чтобы рука не проходила сквозь них
    box(body, 0.07, 0.3, 0.07, 0x2a1d12, 0.31, 0.83, 0.12);           // ножны на правом боку
    box(body, 0.05, 0.03, 0.08, gold, 0.31, 0.98, 0.12);              // гарда
    box(body, 0.04, 0.1, 0.04, 0x1a1a1a, 0.31, 1.04, 0.12);           // рукоять
    box(body, 0.06, 0.04, 0.06, gold, 0.31, 1.1, 0.12);               // навершие
    box(body, 0.14, 0.13, 0.08, 0x4d5530, -0.17, 0.89, -0.16);        // подсумок цвета хаки
    box(body, 0.15, 0.04, 0.09, 0x3c4226, -0.17, 0.95, -0.16);        // его клапан

    // погоны: золотая пластина + бахрома + звёздочка
    for (const sx of [-0.27, 0.27]) {
      box(body, 0.2, 0.04, 0.22, gold, sx, 1.49, 0);
      box(body, 0.05, 0.08, 0.24, goldDark, sx + Math.sign(sx) * 0.1, 1.45, 0);
      box(body, 0.05, 0.015, 0.05, 0xffffff, sx, 1.515, -0.03);
    }

    // руки: «плечо» вращается, рукав + повязка цвета команды + манжета рубашки + кисть
    const arm = (sx) => {
      const pv = new THREE.Group();
      pv.position.set(sx, 1.42, 0);
      box(pv, 0.17, 0.44, 0.17, suit, 0, -0.2, 0);
      box(pv, 0.18, 0.07, 0.18, team_c, 0, -0.12, 0);                // нарукавная повязка
      box(pv, 0.18, 0.05, 0.18, SHIRT, 0, -0.44, 0);                 // манжета
      box(pv, 0.04, 0.04, 0.02, gold, 0, -0.44, -0.095);             // запонка
      box(pv, 0.14, 0.14, 0.14, SKIN, 0, -0.54, 0);
      body.add(pv);
      return pv;
    };
    this.armL = arm(-0.345);
    this.armR = arm(0.345);
    // в левой руке — чемоданчик с оружием: корпус, уголки, ручка, замки, наклейка
    const cs = new THREE.Group();
    cs.position.set(0, -0.62, 0);
    this.armL.add(cs);
    box(cs, 0.04, 0.06, 0.03, 0x111111, 0, 0.0, -0.06);              // ручка
    box(cs, 0.04, 0.06, 0.03, 0x111111, 0, 0.0, 0.06);
    box(cs, 0.046, 0.03, 0.156, 0x111111, 0, 0.035, 0);
    box(cs, 0.09, 0.28, 0.4, 0x26282b, 0, -0.17, 0);                 // корпус
    // окантовка чуть ниже крышки и выше дна — иначе грани совпадают и мерцают
    box(cs, 0.1, 0.02, 0.41, steel, 0, -0.05, 0);                    // стальная окантовка
    box(cs, 0.1, 0.02, 0.41, steel, 0, -0.29, 0);
    for (const sz of [-0.12, 0.12]) box(cs, 0.11, 0.04, 0.04, gold, 0, -0.085, sz); // замки
    box(cs, 0.095, 0.08, 0.12, team_c, 0, -0.18, 0.06);              // наклейка команды

    // голова
    const head = this.head = new THREE.Group();
    head.position.y = 1.54;
    body.add(head);
    box(head, 0.42, 0.42, 0.42, SKIN, 0, 0.21, 0);
    box(head, 0.44, 0.2, 0.12, look.hair, 0, 0.3, 0.17);                 // коротко стриженный затылок
    for (const sx of [-0.215, 0.215]) box(head, 0.03, 0.12, 0.16, look.hair, sx, 0.33, 0.08); // виски
    // глаза: белок + зрачок; группа сжимается при моргании
    this.eyes = new THREE.Group();
    this.eyes.position.set(0, 0.255, -0.212);
    head.add(this.eyes);
    for (const sx of [-0.095, 0.095]) {
      box(this.eyes, 0.1, 0.07, 0.01, 0xf4f4f0, sx, 0, 0);
      box(this.eyes, 0.05, 0.064, 0.01, 0x2a2018, sx, 0, -0.006);
    }
    for (const sx of [-0.095, 0.095]) {                                   // брови
      const brow = box(head, 0.13, 0.035, 0.02, look.hair, sx, 0.31, -0.215);
      brow.rotation.z = sx < 0 ? -0.18 : 0.18; // строгие брови — к переносице вниз
    }
    box(head, 0.07, 0.1, 0.07, 0xd09a74, 0, 0.19, -0.235);               // нос
    box(head, 0.02, 0.12, 0.01, 0xc77a6a, -0.17, 0.19, -0.214);          // шрам на щеке (сбоку от глаза, не на нём)
    box(head, 0.3, 0.05, 0.03, look.mustache, 0, 0.125, -0.225);         // густые усы
    for (const sx of [-0.14, 0.14]) box(head, 0.05, 0.05, 0.03, look.mustache, sx, 0.1, -0.228);
    // подбородок со щетиной — отдельно, чтобы «говорить» (двигать челюстью)
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, 0.06, -0.2);
    head.add(this.jaw);
    box(this.jaw, 0.1, 0.03, 0.01, 0x6a3a2a, 0, 0.03, -0.015);             // рот
    box(this.jaw, 0.3, 0.08, 0.04, new THREE.Color(SKIN).multiplyScalar(0.86).getHex(), 0, -0.03, 0.005); // щетина
    // фуражка: тулья, околыш цвета команды, лакированный козырёк, кокарда, золотой шнур
    box(head, 0.46, 0.1, 0.46, look.cap, 0, 0.46, 0);                    // околыш (основа)
    box(head, 0.47, 0.06, 0.47, team_c, 0, 0.46, 0);                     // цветная лента
    box(head, 0.56, 0.08, 0.58, look.cap, 0, 0.55, -0.02);               // широкая тулья
    box(head, 0.5, 0.04, 0.5, new THREE.Color(look.cap).multiplyScalar(0.8).getHex(), 0, 0.6, -0.01);
    const visor = box(head, 0.44, 0.03, 0.16, 0x0e0e10, 0, 0.42, -0.27); // козырёк
    visor.rotation.x = -0.2;
    box(head, 0.42, 0.02, 0.01, gold, 0, 0.445, -0.237);                 // шнур над козырьком
    box(head, 0.1, 0.1, 0.02, gold, 0, 0.53, -0.322);                    // кокарда (стоит перед тульей)
    box(head, 0.05, 0.05, 0.01, team_c, 0, 0.53, -0.337);

    // табличка: имя + «торговец оружием»
    this.tag = this.makeTag(look.name);
    this.tag.position.y = 2.55;
    this.root.add(this.tag);
    // облачко с репликой (появляется, когда торговец говорит)
    this.bubble = null;
    this.sayT = 0;

    this.t = Math.random() * 10;
    this.blinkT = 2 + Math.random() * 3;
    this.headYaw = 0; this.headPitch = 0;
    this.lookAround = 0; this.lookAroundT = 3;
    this.waveT = 0;      // сколько ещё махать рукой
    this.nodT = 0;       // кивок
    this.shakeT = 0;     // мотает головой «нет»
    this.near = false;   // игрок рядом?
    this.greetCd = 0;    // чтобы не здороваться каждую секунду
    this.idleT = 10;     // через сколько скажет что-нибудь сам
    this.friendly = true; // свой ли игрок рядом (ставит game.js)
    this.dist = 99;       // как далеко игрок (для громкости голоса)
    this.lastLine = '';   // последняя фраза — чтобы не повторять подряд
    this.seen = true;     // видно ли торговца, не загораживают ли блоки (ставит game.js)
    scene.add(this.root);
  }

  makeTag(name) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(28, 6, 200, 84);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd84a';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(name, 128, 34);
    ctx.fillStyle = '#e8e0c8';
    ctx.font = '20px sans-serif';
    ctx.fillText('торговец оружием', 128, 70);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    s.scale.set(1.2, 0.45, 1);
    return s;
  }

  // Сказать фразу (строку или имя списка из TRADER_LINES) — облачко над головой и голос.
  // radio — слышно, даже если игрок далеко (как по рации: «кровать сломали!», «опять погиб?»)
  say(text, secs = 2.8, radio = false) {
    if (TRADER_LINES[text]) {
      const list = TRADER_LINES[text].concat(TRADER_MAT && TRADER_LINES_MAT[text] || []);
      let k = (Math.random() * list.length) | 0;
      if (list.length > 1 && list[k] === this.lastLine) k = (k + 1) % list.length; // не повторять одно и то же подряд
      text = this.lastLine = list[k];
    }
    if (this.bubble) { this.root.remove(this.bubble); this.bubble.material.map.dispose(); this.bubble.material.dispose(); }
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    const FONT = 'bold 30px sans-serif', MAXW = 520, LH = 36;
    ctx.font = FONT;
    // длинную фразу переносим по словам (не больше 3 строк)
    const lines = [];
    for (const word of text.split(' ')) {
      const last = lines.length ? lines[lines.length - 1] + ' ' + word : word;
      if (lines.length && ctx.measureText(last).width <= MAXW) lines[lines.length - 1] = last;
      else lines.push(word);
    }
    lines.length = Math.min(lines.length, 3);
    const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const w = Math.ceil(textW) + 40, boxH = 18 + lines.length * LH;
    c.width = w; c.height = boxH + 20;
    ctx.font = FONT;
    ctx.fillStyle = 'rgba(255,255,250,0.95)';
    ctx.strokeStyle = 'rgba(60,40,20,0.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(2, 2, w - 4, boxH, 14); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w / 2 - 10, boxH + 1); ctx.lineTo(w / 2, boxH + 18); ctx.lineTo(w / 2 + 10, boxH + 1); ctx.fill(); // хвостик
    ctx.fillStyle = '#2a1a0a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, w / 2, 11 + LH / 2 + i * LH));
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    this.bubble.scale.set(w / 150, c.height / 150, 1);
    this.bubble.position.y = 2.38 + c.height / 300; // низ облачка — над головой, длинное растёт вверх
    this.root.add(this.bubble);
    this.tag.visible = false;
    this.sayT = Math.max(secs, 1.2 + text.length * 0.07); // длинную фразу держим дольше — пока договаривает
    const [a, b] = TRADER_VOICE.idleEvery;
    this.idleT = a + Math.random() * (b - a);
    // голос: до 70% радиуса — в полную силу, к краю чуть тише (до 0.7), дальше — не слышно (если не «по рации»)
    const R = TRADER_VOICE.radius, near = R * 0.7;
    const vol = radio ? 1 : this.dist < near ? 1 : this.dist < R ? 1 - 0.3 * (this.dist - near) / (R - near) : 0;
    Voice.speak(text, this.team, vol);
  }

  // Реакция на событие: hello / open / buy / gun / rpg / ammo / poor / sword / enemy / bed / died / kill
  react(what, radio = false) {
    if (what === 'buy' || what === 'open' || what === 'ammo' || what === 'gun' || what === 'rpg' || what === 'kill') this.nodT = 0.6;
    if (what === 'poor' || what === 'enemy' || what === 'sword' || what === 'died') this.shakeT = 0.7;
    if (what === 'hello' || what === 'kill') this.waveT = 1.8;
    if (what === 'bed') { this.waveT = 1.2; this.shakeT = 1; }
    if (what === 'open' && this.bubble && this.sayT > 0.8) return; // только что поздоровался — просто кивнёт
    const ch = TRADER_VOICE.chance[what];
    if (ch !== undefined && Math.random() > ch) return; // не каждый раз болтает — иногда только кивнёт/помашет
    this.say(what, 2.8, radio);
  }

  update(dt, playerPos) {
    this.t += dt;
    const dx = playerPos.x - this.pos.x, dz = playerPos.z - this.pos.z, dy = playerPos.y - this.pos.y;
    const dist = Math.hypot(dx, dz);
    this.dist = Math.hypot(dist, dy); // для громкости голоса
    const turn = (a, b, k) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * Math.min(1, k); };

    // игрок подошёл — здороваемся (с запасом, чтобы не дёргалось на границе)
    const wasNear = this.near;
    this.near = dist < (this.near ? TRADER_TALK_RADIUS + 1 : TRADER_TALK_RADIUS) && Math.abs(dy) < 3;
    this.greetCd -= dt;
    if (this.near && !wasNear && this.greetCd <= 0) { this.react(this.friendly ? 'hello' : 'enemy'); this.greetCd = 25; }
    // своему игроку иногда что-нибудь советует сам
    if (this.near && this.friendly && (this.idleT -= dt) <= 0) this.say('idle');

    // куда смотреть: на игрока (если близко) или по сторонам
    let bodyYaw = this.root.rotation.y, wantHead = 0, wantPitch = 0;
    if (dist < 10 && Math.abs(dy) < 6) {
      const want = Math.atan2(-dx, -dz);
      let rel = Math.atan2(Math.sin(want - bodyYaw), Math.cos(want - bodyYaw));
      if (Math.abs(rel) > 0.8) bodyYaw = turn(bodyYaw, want, dt * 2.5); // далеко сбоку — поворачивается целиком
      rel = Math.atan2(Math.sin(want - bodyYaw), Math.cos(want - bodyYaw));
      wantHead = Math.max(-0.9, Math.min(0.9, rel));
      wantPitch = Math.max(-0.4, Math.min(0.4, Math.atan2(dy, Math.max(dist, 0.5)) * 0.8)); // плюс — смотрит вверх
    } else {
      bodyYaw = turn(bodyYaw, this.homeYaw, dt * 1.2);
      if ((this.lookAroundT -= dt) <= 0) { this.lookAround = (Math.random() - 0.5) * 1.4; this.lookAroundT = 2 + Math.random() * 3; }
      wantHead = this.lookAround;
    }
    this.root.rotation.y = bodyYaw;
    this.headYaw = turn(this.headYaw, wantHead, dt * 6);
    this.headPitch += (wantPitch - this.headPitch) * Math.min(1, dt * 6);

    // кивок и «нет-нет»
    this.nodT = Math.max(0, this.nodT - dt);
    this.shakeT = Math.max(0, this.shakeT - dt);
    const nod = this.nodT > 0 ? Math.sin((0.6 - this.nodT) / 0.6 * Math.PI * 2) * 0.35 : 0;
    const shake = this.shakeT > 0 ? Math.sin(this.shakeT * 22) * 0.35 * Math.min(1, this.shakeT * 3) : 0;
    this.head.rotation.set(this.headPitch - Math.max(0, nod), this.headYaw + shake, 0, 'YXZ');

    // дыхание и лёгкое покачивание
    const br = Math.sin(this.t * 1.8);
    this.body.position.y = br * 0.008;
    this.body.rotation.x = -Math.max(0, nod) * 0.25; // с кивком — лёгкий поклон
    this.armL.rotation.set(0.08 + br * 0.03, 0, -0.08);
    // правая рука: машет или висит
    this.waveT = Math.max(0, this.waveT - dt);
    if (this.waveT > 0) {
      const up = Math.min(1, this.waveT * 4, (1.8 - this.waveT) * 6);
      this.armR.rotation.set(0, 0, 2.6 * up + Math.sin(this.t * 14) * 0.35 * up);
    } else this.armR.rotation.set(0.08 - br * 0.03, 0, 0.08);

    // моргание
    if ((this.blinkT -= dt) <= 0) this.blinkT = 2 + Math.random() * 4;
    this.eyes.scale.y = this.blinkT < 0.12 ? 0.15 : 1;

    // облачко с речью: пока говорит — двигает бородой
    if (this.bubble) {
      this.sayT -= dt;
      this.jaw.position.y = 0.06 - Math.abs(Math.sin(this.t * 12)) * 0.03 * (this.sayT > 0.6 ? 1 : 0);
      this.bubble.visible = dist < 16 && this.seen; // за стеной облачко не видно
      this.bubble.material.opacity = Math.min(1, this.sayT * 3);
      if (this.sayT <= 0) {
        this.root.remove(this.bubble); this.bubble.material.map.dispose(); this.bubble.material.dispose();
        this.bubble = null; this.jaw.position.y = 0.06; this.tag.visible = true;
      }
    }
  }

  rayHit(origin, dir, maxDist) {
    const p = this.pos, hw = 0.35;
    const hit = new THREE.Ray(origin, dir).intersectBox(
      new THREE.Box3(new THREE.Vector3(p.x - hw, p.y, p.z - hw), new THREE.Vector3(p.x + hw, p.y + 2.25, p.z + hw)), new THREE.Vector3());
    if (!hit) return null;
    const d = hit.distanceTo(origin);
    return d <= maxDist ? d : null;
  }
}
