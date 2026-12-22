// ============================================================
// game.js — ПРАВИЛА ИГРЫ
// Кровати, смерть и возрождение, удары, ресурсы, магазин,
// генераторы, победа + обмен сообщениями по сети.
//
// Кто что решает:
//  • каждый игрок сам двигает себя, сам ставит/ломает блоки и сам
//    считает своё здоровье (а сопернику сообщает, что случилось);
//  • хост (создатель комнаты) считает генераторы и объявляет победу.
//
// Две карты — «Большая Токмачка» (map = 'field') и «Малая Токмачка» (map = 'trench'), одинаковые для обоих режимов (v0.99):
//  • mode 'beds' — с другом по сети, ботов на карте нет;
//  • mode 'bots' — офлайн: сети нет, игрок сам себе хост (Net.isHost = true). Вместо соперника — боты (mobs.js):
//    держат оборону на своей половине, из их ангара идут атаки, пока их кровать стоит. Победа — сломать кровать
//    и добить оставшихся. Бюджет вместо фарма. Числа ботов — MISSIONS[map] в config.js (HUNT для «Большой Токмачки», TRENCH для «Малой Токмачки»).
// ============================================================

const Game = {
  free: false,        // тестовый режим: лавка бесплатная, монеток нет вообще
  startCash: 0,       // с другом: стартовые монетки (v1.13) — решает хост ползунком в меню, гостю приходят в 'start'
  phase: 'solo',      // 'solo' — один в комнате (тренировка), 'countdown', 'play', 'end'
  mode: 'beds',       // 'beds' — с другом по сети, 'bots' — офлайн против ботов (v0.99)
  map: 'field',       // карта: 'field' — «Большая Токмачка», 'trench' — «Малая Токмачка» (онлайн выбирает хост)
  goal: 'beds',       // v1.60: 'beds' — кровати (как раньше), 'points' — захват точек (points.js): кроватей нет, победа — их ангар
  kills: 0,           // офлайн: сколько ботов убил (ты и твои рядовые)
  deaths: 0,          // офлайн: сколько раз умер
  huntStart: 0,       // офлайн: когда начался бой (для времени на экране победы)
  topT: 0,            // когда обновить строку сверху
  myTeam: 0,
  myName: 'Игрок',
  hp: PLAYER.maxHp,
  inv: null,
  slot: 0,
  alive: true,
  eliminated: false,
  respawnT: 0,
  blackT: 0,          // сколько ещё держать чёрный экран после смерти (v1.38)
  beds: [true, true],
  gens: [],
  remote: null,        // Avatar соперника
  remoteName: '',
  remoteAlive: true,
  countdownT: 0,
  winner: -1,
  breaking: null,      // {x,y,z,t} — какой блок сейчас ломаем
  hitCd: 0,
  lastHitAt: -999,     // когда нас последний раз ранили
  lastPvpAt: -999,     // когда нас последний раз ударил соперник (для засчитывания убийства от падения)
  healT: null,        // аптечка: сколько секунд уже держим ЛКМ (null — не лечимся)
  sendT: 0,
  gensSendT: 0, gensChanged: false,
  pickT: [],
  shopOpen: false,
  chestOpen: false,
  ordersOpen: false,  // окно приказов рядовому (soldiers.js)
  mapOpen: false,     // большая карта на весь экран (M, tacmap.js)
  chest: null,        // ячейки своего сундука (хранятся только у себя, смерть их не трогает)
  chestAlive: [false, false],
  depots: [],         // склады на базах (v1.27, вместо торговцев): Depot из avatars.js
  depot: null,        // ячейки своего склада — сюда приходят покупки из планшета
  time: 0,

  // ---------- Запуск ----------
  init(name, team, mode, map, goal) {
    this.myName = name;
    this.myTeam = team;
    this.mode = mode === 'bots' ? 'bots' : 'beds';
    this.map = map === 'trench' ? 'trench' : 'field';
    this.goal = goal === 'points' ? 'points' : 'beds';
    // числа ботов офлайна накладываем поверх обычных (config.js, HUNT — «Большая Токмачка», TRENCH — «Малая Токмачка»)
    const M = this.mission();
    Object.assign(MOB, MOB_DEFAULT, M ? M.mob : {});
    Object.assign(MOB_AK, MOB_AK_DEFAULT, M ? M.ak : {});
    Object.assign(SOLDIER, SOLDIER_DEFAULT, M ? M.soldier : {});
    setAtmosphere(this.map); // небо, туман, пепел (main.js)
    App.world.changed = null; // стройка карты — не «изменения мира» (resume.js)
    buildMap(App.world, this.map, this.single()); // карта нужна сразу: по ней расставляются склады, боты, генераторы
    App.player.hand.setTeam(team);
    App.player.hand.setSuit(Hero.suit); // рукав под одежду из меню (v1.43)
    App.player.hand.setGloves(Skins.cur.gloves); // перчатки из скинов (v1.59)
    this.depots = [];
    MAP.shops.forEach((s, i) => { if (s) this.depots[i] = new Depot(App.scene, s, i); }); // склад там, где раньше стоял торговец
    Mobs.init(App.scene);
    Soldiers.init(App.scene);
    Points.init(App.scene);
    this.makeGenVisuals();
    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
      new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6 }));
    App.scene.add(this.highlight);
    // трещины на блоке, который ломаем (картинка меняется по мере поломки)
    this.crackTex = crackTextures();
    this.crack = new THREE.Mesh(new THREE.BoxGeometry(1.006, 1.006, 1.006),
      new THREE.MeshBasicMaterial({ map: this.crackTex[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.crack.visible = false;
    App.scene.add(this.crack);
    this.particles = []; // кусочки сломанных блоков
    this.placeCd = 0;
    this.breakCd = 0;   // пауза после сломанного блока
    this.resetRound();
    this.phase = 'solo'; // пока ждём соперника — можно собрать монетки и потренироваться
    UI.hud();
  },

  resetRound() {
    App.world.changed = null;
    buildMap(App.world, this.map, this.single());
    App.world.changed = new Set(); // дальше запоминаем, какие клетки менялись — вернувшемуся сопернику (resume.js)
    Net.queue = [];
    this.beds = [true, true]; // офлайн у ботов тоже есть кровать — в их ангаре (v0.99)
    this.kills = 0; this.deaths = 0; this.huntStart = this.time;
    this.gens = MAP.gens.map((g) => ({ ...g, ...GEN_TYPES[g.type], count: 0, t: 0 }));
    if (this.goal === 'points') { // захват точек (v1.60): кроватей нет, генераторов нет — монетки за точки
      for (const t of [0, 1]) { for (const c of MAP.beds[t] || []) App.world.set(...c, B.AIR); MAP.beds[t] = null; }
      this.beds = [false, false];
      this.gens = [];
      for (const v of this.genVis || []) { v.cube.visible = false; UI.setTextSprite(v.label, ''); }
    }
    Points.setup();
    this.pickT = this.gens.map(() => 0);
    this.inv = Inv.make(INV_SIZE);     // пустые руки
    this.chest = Inv.make(CHEST_SIZE);
    this.depot = Inv.make(DEPOT.size); // склад на базе — пустой (v1.27)
    this.depots.forEach((dp) => dp && dp.home()); // оба склада — у своих ангаров (v1.55: их переносят)
    this.depBreak = null;
    this.chestAlive = [false, false]; // сундуки не поставлены — их покупают в лавке (v0.33)
    this.ammo = this.fullAmmo(); this.reloadT = 0; this.gunCd = 0; this.bloom = 0;
    this.hp = PLAYER.maxHp;
    this.alive = true; this.eliminated = false; this.remoteAlive = true;
    this.winner = -1;
    this.breaking = null;
    this.clearRockets();
    Drone.clear(); // FPV-дроны — тоже
    Shahed.clear(); // шахеды (v1.16)
    Car.clear();   // вездеходы — тоже (v0.81)
    Mobs.reset();
    Soldiers.clear(); // рядовые — только на один матч
    App.player.spawnAt(MAP.spawns[this.myTeam]);
    if (this.remote) { this.remote.setVisible(true); this.remote.lastPos.set(0, 0, 0); }
    // кошелёк — монетки НЕ в ячейках: офлайн — бюджет на весь бой, с другом — стартовые монетки хоста (v1.13)
    this.cash = this.single() ? this.mission().budget : this.startCash;
  },

  // Хост и гость вызывают это одновременно по сообщению 'start'
  startMatch() {
    this.resetRound();
    Resume.fresh = false; // новый матч — возвращаться не во что
    this.phase = 'countdown';
    this.countdownT = COUNTDOWN;
    App.player.frozen = true;
    UI.closeShop();
    UI.closeChest();
    UI.hideEnd();
    UI.lobby('');
    if (this.goal === 'points') { UI.feed('Захват точек: возьми все 5 точек — откроется их ангар. Каждая точка приносит монетки.'); UI.hud(); return; }
    if (this.single()) UI.feed(`Ты за ${this.myTeam ? 'синих' : 'красных'}, против тебя — ${this.enemyTeam() ? 'синие' : 'красные'}: их кровать — в их ангаре на другом конце. Пока она стоит, к ним идёт подкрепление. Сломай её и добей всех. У них есть медики и операторы БПЛА — дроны сбивай.`);
    if (this.map === 'trench') UI.feed(this.single() ? 'Малая Токмачка: враг в своей траншее, колючая проволока режет — обходи или режь.'
      : 'Малая Токмачка: ангар соперника на другом конце. Посреди полосы — генератор монеток, проволока режет.');
    else UI.feed(this.single() ? 'Большая Токмачка: враги засели в домах на их половине города, у окон на площадь.'
      : 'Большая Токмачка: ангар соперника за городом на другом конце. Генераторы — на крыше многоэтажки и в павильонах на площади.');
    UI.hud();
  },

  // ---------- Офлайн против ботов (v0.99) ----------
  single() { return this.mode === 'bots'; },
  mission() { return this.single() ? MISSIONS[this.map] : null; },
  // кем был убитый бот (v1.10: боты — бойцы команды соперника, среди них медики и операторы БПЛА)
  enemyName(m) { return m && m.role === 'medic' ? 'Вражеский медик' : m && m.role === 'uav' ? 'Вражеский оператор БПЛА' : 'Вражеский боец'; },
  mobsLeft() { return Mobs.list.filter((m) => m.alive).length; },
  // Их кровать сломана и все добиты — победа (проверяем часто: бот может и сам упасть с крыши)
  checkHunt() {
    if (this.goal === 'points') return; // там победа — их ангар (points.js)
    if (this.phase === 'play' && !this.bedStanding(this.enemyTeam()) && this.mobsLeft() === 0) this.endMatch(this.myTeam);
  },

  endMatch(winner) {
    if (this.phase === 'end') return;
    this.phase = 'end';
    this.winner = winner;
    Drone.clear();
    Shahed.clear();
    App.player.frozen = true;
    Resume.clear(); // матч кончился — «Вернуться в бой» в меню больше не нужно
    if (Net.isHost) Net.send({ t: 'win', team: winner });
    UI.showEnd(winner === this.myTeam, winner);
  },

  enemyTeam() { return 1 - this.myTeam; },
  // Можно ли возродиться: кровать стоит; в захвате точек кроватей нет — всегда (v1.60)
  canRespawn(team) { return this.goal === 'points' || this.bedStanding(team); },
  // Идёт бой по правилам (матч или тренировка в одиночку): смерть настоящая — вещи пропадают, без кровати выбываешь
  fighting() { return this.phase === 'play' || this.phase === 'solo'; },

  // ---------- Каждый кадр ----------
  update(dt) {
    this.time += dt;
    const P = App.player;
    this.hitCd = Math.max(0, this.hitCd - dt);

    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdownT);
      this.countdownT -= dt;
      if (Math.ceil(this.countdownT) !== before && this.countdownT > 0) UI.center(String(Math.ceil(this.countdownT)), 0.9);
      if (this.countdownT <= 0) { this.phase = 'play'; P.frozen = false; UI.center('В БОЙ!', 1.2); this.huntStart = this.time; }
    }

    // смерть и возрождение
    this.blackT = Math.max(0, (this.blackT || 0) - dt);
    const waiting = !this.alive && !this.eliminated && this.fighting();
    UI.setBlack(waiting || this.blackT > 0); // первую секунду — чёрный (и при выбывании), потом на чёрном — отсчёт
    if (waiting) {
      this.respawnT -= dt;
      UI.setRespawn(this.blackT > 0 ? 0 : Math.ceil(this.respawnT));
      if (this.respawnT <= 0) {
        if (this.canRespawn(this.myTeam)) this.respawn();
        else { // кровать сломали (или она не стоит), пока мы ждали возрождения — выбываем
          if (this.beds[this.myTeam]) { this.beds[this.myTeam] = false; Net.send({ t: 'bed', team: this.myTeam }); }
          this.eliminated = true;
          UI.setRespawn(0);
          UI.center('ТЫ ВЫБЫЛ', 3);
          Net.send({ t: 'dead', final: true, byEnemy: false, loot: null, how: 'не смог возродиться — кровати нет' });
          if (this.phase === 'solo') this.soloRestartT = SOLO_RESTART;
          else if (Net.isHost) this.endMatch(this.enemyTeam());
        }
      }
    }
    // офлайн: строка сверху (сколько осталось, время) и проверка победы
    if (this.single() && (this.topT -= dt) <= 0) { this.topT = 0.25; UI.top(); this.checkHunt(); }
    this.wireUpdate(dt);

    // тренировка: выбыл — через несколько секунд всё начинается заново (иначе висел бы над базой вечно)
    if (this.eliminated && this.phase === 'solo') {
      this.soloRestartT -= dt;
      if (this.soloRestartT <= 0) {
        this.resetRound();
        App.player.frozen = false;
        UI.closeShop(); UI.closeChest();
        UI.center('ТРЕНИРОВКА ЗАНОВО', 1.5);
        UI.hud();
      }
    }

    // падение в пустоту
    if (this.alive && P.pos.y < VOID_Y) {
      if (this.fighting()) this.die(this.time - this.lastPvpAt < 10, 'упал в пустоту');
      else P.spawnAt(this.spawnPoint());
    }

    // само здоровье не восстанавливается (v0.75) — только аптечка (medkitUpdate)

    this.interact(dt);
    if (Net.isHost && this.phase !== 'end' && this.phase !== 'countdown') { this.runGenerators(dt); Mobs.think(dt, this.mobTargets()); Points.think(dt); }
    Points.update(dt); // флаги, ряд флажков сверху, сообщения о захвате (у обоих)
    Mobs.update(dt);
    if (this.fighting()) Soldiers.think(dt);
    Soldiers.update(dt);
    this.pickup();
    this.updateGenVisuals(dt);
    this.updateParticles(dt);
    this.updateRockets(dt);
    Smoke.update(dt); // дымовые гранаты и облака (v0.84)
    Mines.update(dt); // мины (v1.35): взвод, кто наступил/наехал, цепочка взрывов
    Cig.update(dt);   // сигарета на X (v1.24)
    UI.binoc(P.binoc && P.aiming && this.alive ? this.rangeFind() : null); // бинокль: маска и дальномер
    Drone.update(dt); // FPV-дрон: полёт, камера, помехи; дроны соперника
    Shahed.update(dt); // шахеды (v1.16): свои в полёте и соперника
    Car.update(dt);   // вездеход (v0.81): езда, свой и соперника

    // сеть: шлём свою позицию
    this.sendT -= dt;
    if (this.sendT <= 0 && Net.peers.size) {
      this.sendT = 1 / NET_SEND_RATE;
      const r = (v) => Math.round(v * 100) / 100;
      Net.send({ t: 'pos', p: [r(P.pos.x), r(P.pos.y), r(P.pos.z)], yaw: r(P.yaw), pitch: r(P.pitch), sneak: P.sneaking, ln: r(P.lean ? P.leanSide : 0), held: Car.driving ? '' : itemCode(this.heldItem()), car: Car.driving ? 1 : Car.passenger ? 2 : 0, cg: Cig.code() }); // car: 1 — за рулём, 2 — сзади; cg — сигарета (v1.24)
    }
    if (Net.isHost && this.gensChanged && (this.gensSendT -= dt) <= 0) {
      this.gensSendT = 0.25; this.gensChanged = false;
      Net.send({ t: 'gens', c: this.gens.map((g) => g.count) });
    }
    Net.checkTimeouts();
    Net.keep = this.mode === 'beds' && (this.phase === 'play' || this.phase === 'countdown'); // соперник отвалился — важное копим (net.js)
    if (this.mode === 'beds') Resume.tick(dt); // своё — в браузер, чтобы вернуться после перезагрузки
    if (this.remote) this.remote.update(dt);
  },

  // ---------- Удары, стройка, поломка ----------
  canAct() { return this.alive && this.phase !== 'countdown' && this.phase !== 'end' && Input.locked && !this.panelOpen() && !Drone.piloting() && !Car.driving; }, // за рулём — не стреляем и не строим
  panelOpen() { return this.shopOpen || this.chestOpen || this.ordersOpen || this.mapOpen; },

  // Как в Майнкрафте:
  //  ЛКМ — удар (соперник/боевик в прицеле) или ломание блока (зажать). Что в руке — неважно, блок тоже.
  //  ПКМ — открыть склад/сундук, поставить блок к грани под прицелом (зажать — раз в PLACE_REPEAT),
  //        Присел с блоком в руке — ПКМ по сундуку ставит блок, а не открывает.
  //  С пистолетом: ЛКМ — выстрел, ПКМ (держать) — прицел, R — перезарядка. Ломать с пистолетом в руке нельзя.
  interact(dt) {
    const P = App.player, W = App.world;
    this.highlight.visible = false;
    this.crack.visible = false;
    this.placeCd = Math.max(0, this.placeCd - dt);
    const held = this.heldItem();
    if (!held || held.kind !== 'shahed' || !this.canAct()) Shahed.closeTablet(); // планшет убрали из рук — карта закрылась
    const binocWas = P.binoc && P.aiming; // смотрели в бинокль в прошлом кадре — руки не видно
    P.binoc = false;                      // ниже снова включится, если бинокль в руке и ПКМ зажата
    P.hand.show(held);
    P.hand.setVisible(this.alive && !Drone.piloting() && !Car.driving && !binocWas); // летим на дроне / за рулём / в бинокль — руки не видно
    const isGun = held && held.kind === 'gun';
    const G = isGun ? GUNS[held.gun] : null; // числа ствола в руке (пистолет / автомат)
    this.updateGun(dt, isGun ? held.gun : null);
    // прицел-крестик (v0.65, решение владельца): со стволом в руке его НЕТ — целишься мушкой (ПКМ) или на глаз с бедра.
    // С блоком, гранатой и пустой рукой — есть (ставить/ломать/бить без него неудобно).
    UI.crosshair(!isGun);
    if (!held || held.kind !== 'medkit' || !this.alive || !this.canAct()) this.stopHeal();       // аптечку убрали — лечение сорвалось
    // за рулём действовать нельзя, но ПКМ по другому месту в машине — пересесть (v0.91)
    if (Car.driving && Input.mouseRightPressed && Input.locked && this.alive && !this.panelOpen()) Car.click(P.eyePos(), P.lookDir(), Infinity);
    P.canLean = false; // наклон Q/E — только со стволом в руке (ниже; с v1.07 и без прицела)
    this.depotGuard();
    if (!this.canAct()) { this.breaking = null; P.aiming = false; Mines.stopDefuse(); this.stopDepotBreak(); return; }

    const eye = P.eyePos(), dir = P.lookDir();
    const hit = W.raycast(eye, dir, PLAYER.reach, true); // true — видим и проволоку (её режут рукой)
    let enemyDist = this.remote && this.remoteAlive && this.remote.visible ? this.remote.rayHit(eye, dir, PLAYER.hitReach) : null;
    if (enemyDist !== null && hit && hit.dist < enemyDist) enemyDist = null; // блок ближе — бьём блок
    // боевик в прицеле (если он ближе блока и соперника)
    let mob = Mobs.rayHit(eye, dir, PLAYER.hitReach);
    if (mob && hit && hit.dist < mob.dist) mob = null;
    if (mob && enemyDist !== null) { if (mob.dist < enemyDist) enemyDist = null; else mob = null; }
    // рядовой в прицеле (свой или чужой): ЛКМ — ударить (огонь по своим разрешён), ПКМ по своему — приказы
    let sol = Soldiers.rayHit(eye, dir, PLAYER.reach);
    if (sol && hit && hit.dist < sol.dist) sol = null;
    if (sol && ((enemyDist !== null && enemyDist < sol.dist) || (mob && mob.dist < sol.dist))) sol = null;
    if (sol) { enemyDist = null; mob = null; }
    if (sol && Input.mouseRightPressed && sol.s.mine) { Soldiers.openOrders(sol.s); return; }
    const solHit = sol && sol.dist <= PLAYER.hitReach ? sol.s : null;
    const fight = enemyDist !== null || mob !== null || !!sol; // в прицеле тот, кого можно ударить
    // на чей склад смотрим (если он ближе блока)
    let depot = -1;
    this.depots.forEach((dp, i) => {
      const d = dp.rayHit(eye, dir, PLAYER.reach);
      if (d !== null && (!hit || d < hit.dist)) depot = i;
    });
    // ПКМ по своему вездеходу (v0.81) — сесть; по сундуку в нём (v0.89) — открыть (и с заднего сиденья); сидя — по другому месту пересесть (v0.91); по чужому — нельзя
    if (Input.mouseRightPressed && !fight && depot < 0 && !Car.driving && Car.click(eye, dir, hit ? hit.dist : Infinity)) return;
    const block = hit && !fight && depot < 0 ? hit : null; // блок под прицелом (ничто его не загораживает)
    if (block) { this.highlight.visible = true; this.highlight.position.set(block.x + 0.5, block.y + 0.5, block.z + 0.5); }

    // ---------- ствол: ЛКМ — выстрел (у автомата — очередь, пока зажата), ПКМ — прицел ----------
    if (isGun) {
      if (Input.mouseRightPressed && !fight && this.useStation(depot, block)) return;
      P.aiming = Input.mouseRight;
      P.aimFov = G.aimFov;
      P.canLean = !!G.lean && !Car.inCar(); // Q/E — выглянуть из-за угла (пистолет, АК; v1.01), в вездеходе — нет
      if (Input.mouseLeftPressed || (G.auto && Input.mouseLeft)) this.shoot(held.gun, Input.mouseLeftPressed);
      this.breaking = null;
      Mines.stopDefuse();
      this.stopDepotBreak();
      return;
    }
    P.aiming = false;

    // ---------- бинокль (v0.84): ПКМ — смотреть (приближение, дальномер), без ПКМ — как пустая рука ----------
    if (held && held.kind === 'binoc') {
      if (Input.mouseRightPressed && !fight && this.useStation(depot, block)) return;
      P.aiming = P.binoc = Input.mouseRight; // aiming: не бежишь, идёшь медленно, камера — BINOC.fov
      P.aimFov = BINOC.fov;
      if (P.binoc) { this.breaking = null; this.stopDepotBreak(); return; } // смотришь — не бьёшь и не ломаешь
    }

    // ---------- мина под прицелом (v1.35): держи ЛКМ — снять (любую, и чужую) ----------
    const mh = !fight && depot < 0 ? Mines.rayHit(eye, dir, PLAYER.reach) : null;
    if (mh && (!hit || mh.dist <= hit.dist + 0.05)) {
      this.highlight.visible = false; // подсвечен был блок под миной
      if (Input.mouseLeft) { this.breaking = null; Mines.defuse(mh.mn, dt); return; }
    }
    Mines.stopDefuse();
    if (held && ['mine', 'smoke', 'frag', 'fpv', 'shahed', 'medkit'].includes(held.kind)) this.stopDepotBreak(); // этим склад не ломают

    // ---------- мина в руке (v1.35): ПКМ — поставить на верх блока, ПКМ по складу/сундуку — открыть ----------
    if (held && held.kind === 'mine') {
      this.breaking = null;
      if (Input.mouseRightPressed && !fight && this.useStation(depot, block)) return;
      if (Input.mouseRightPressed && block) Mines.place(block);
      return;
    }

    // ---------- дымовая (v0.84) и осколочная (v1.58) граната: ЛКМ — бросить (smoke.js), ПКМ — склад/сундук как обычно ----------
    if (held && (held.kind === 'smoke' || held.kind === 'frag')) {
      this.breaking = null;
      if (Input.mouseRightPressed && !fight && this.useStation(depot, block)) return;
      if (Input.mouseLeftPressed) Smoke.throw(held.kind);
      return;
    }

    // ---------- FPV-дрон в руке (v0.59): ЛКМ — запуск (drone.js), ПКМ — склад/сундук как обычно ----------
    if (held && held.kind === 'fpv') {
      this.breaking = null;
      if (Input.mouseRightPressed && !fight && this.useStation(depot, block)) return;
      if (Input.mouseLeftPressed) Drone.launch();
      return;
    }

    // ---------- шахед в руке (v1.16): планшет. ПКМ — карта (мышь — точка), ЛКМ на карте — пуск (shahed.js) ----------
    if (held && held.kind === 'shahed') {
      this.breaking = null;
      if (!Shahed.tablet && Input.mouseRightPressed && !fight && this.useStation(depot, block)) return;
      Shahed.handle();
      return;
    }

    // ---------- аптечка (v0.75): держи ЛКМ — лечишься, ПКМ — склад/сундук как обычно ----------
    if (held && held.kind === 'medkit') {
      this.breaking = null;
      if (Input.mouseRightPressed && !fight && this.useStation(depot, block)) return;
      this.medkitUpdate(dt);
      return;
    }

    // ---------- ЛКМ: удар ----------
    if (Input.mouseLeftPressed) {
      P.hand.swing();
      Net.send({ t: 'swing' });
      if (enemyDist !== null) { if (this.hitCd <= 0) this.attack(dir); }
      else if (mob) { if (this.hitCd <= 0) this.attackMob(mob.i); }
      else if (solHit) { if (this.hitCd <= 0) this.attackSoldier(solHit); }
      else if (!block) Sound.play('swing');
    }

    // ---------- зажатая ЛКМ на складе (v1.55): свой — в руки, чужой — разграбить ----------
    if (Input.mouseLeft && depot >= 0 && !fight) this.breakDepot(depot, dt, Input.mouseLeftPressed);
    else this.stopDepotBreak();

    // ---------- зажатая ЛКМ: ломаем блок ----------
    this.breakCd -= dt;
    if (Input.mouseLeft && block && this.canBreak(block.x, block.y, block.z, Input.mouseLeftPressed)) {
      const b = this.breaking;
      if (!b || b.x !== block.x || b.y !== block.y || b.z !== block.z) this.breaking = { x: block.x, y: block.y, z: block.z, f: 0, tick: 0 };
      const type = W.get(block.x, block.y, block.z), def = BLOCKS[type];
      if (this.breakCd <= 0) {
        // время: в воздухе — в AIR_BREAK_SLOW раз медленнее
        let need = def.time;
        if (!P.onGround) need *= AIR_BREAK_SLOW;
        this.breaking.f += dt / need;
        // каждые 0.2 с — стук, взмах и пара крошек
        if ((this.breaking.tick -= dt) <= 0) {
          this.breaking.tick = 0.2;
          P.hand.swing();
          Sound.block('dig', type, block);
          this.spawnDebris(block.x, block.y, block.z, type, 2, block);
        }
      }
      this.showCrack(block.x, block.y, block.z, this.breaking.f);
      if (this.breaking.f >= 1) {
        this.breakBlock(block.x, block.y, block.z);
        this.breaking = null; this.crack.visible = false;
        this.breakCd = BREAK_DELAY;
      }
    } else this.breaking = null;

    // ---------- ПКМ: открыть склад или сундук ----------
    const isBlock = held && held.kind === 'block';
    if (Input.mouseRightPressed && !fight && !(isBlock && P.sneaking && depot < 0) && this.useStation(depot, block)) return;

    // ---------- ПКМ: поставить блок к грани под прицелом ----------
    if (isBlock && block && Input.mouseRight && (Input.mouseRightPressed || this.placeCd <= 0))
      if (this.placeAt(block.x + block.nx, block.y + block.ny, block.z + block.nz)) this.placeCd = PLACE_REPEAT;
  },

  // ---------- Стволы (пистолет, автомат) ----------
  // Сколько заряжено в магазин каждого ствола: { gun: 6, ak: 32 } (полные) или n у всех.
  // Запас патронов — отдельно, предметом 'ammo' в инвентаре (он общий на оба ствола).
  fullAmmo(n) {
    const a = {};
    for (const id in GUNS) a[id] = n === undefined ? GUNS[id].mag : n;
    return a;
  },

  // Каждый кадр: перезарядка, задержка между выстрелами, спадание разброса. gunId — какой ствол в руке (или null)
  updateGun(dt, gunId) {
    const G = GUNS[gunId] || GUN;
    this.gunCd = Math.max(0, this.gunCd - dt);
    this.bloom = Math.max(0, this.bloom - G.bloomDecay * dt);
    if (this.reloadT > 0) {
      // убрал ствол (или взял другой) — перезарядка сорвалась
      if (gunId !== this.reloadGun || !this.alive) { this.reloadT = 0; App.player.hand.reloadK = 0; }
      else {
        this.reloadT -= dt;
        App.player.hand.reloadK = 1 - Math.max(0, this.reloadT) / G.reload;
        if (this.reloadT <= 0) {
          // в магазин идёт столько, сколько есть в запасе (общие патроны в инвентаре)
          this.ammo[gunId] += Inv.take(this.inv, 'ammo', G.mag - this.ammo[gunId]);
          App.player.hand.reloadK = 0; Sound.play('reload2'); UI.hud();
        }
      }
    }
  },

  // Сколько патронов в запасе (в инвентаре, не считая заряженных в магазины)
  ammoLeft() { return Inv.count(this.inv, 'ammo'); },

  // R или пустой магазин — перезаряжаем ствол, который в руке. tell — сказать, если патронов нет
  reload(tell = true) {
    const h = this.heldItem();
    if (!h || h.kind !== 'gun' || !this.alive) return;
    const id = h.gun;
    if (GUNS[id].rocket) return; // РПГ одноразовая — перезаряжать нечего
    if (this.reloadT > 0 || this.ammo[id] >= GUNS[id].mag) return;
    if (this.ammoLeft() <= 0) { // запас пуст — перезаряжать нечем: только щёлкает, без надписей (решение владельца)
      if (tell) Sound.play('empty');
      return;
    }
    this.reloadT = GUNS[id].reload;
    this.reloadGun = id;
    Sound.play('reload');
    UI.hud();
  },

  // Разброс прямо сейчас: с бедра/в прицеле + бег + прыжок + серия выстрелов
  gunSpread(G) {
    const P = App.player;
    let sp = P.aiming ? G.spreadAim : G.spreadHip;
    sp += Math.hypot(P.vel.x, P.vel.z) * G.spreadMove;
    if (!P.onGround) sp += G.spreadAir;
    return sp + this.bloom;
  },

  // Выстрел: луч с разбросом → ближайшее из (блок, соперник, боевик). В голову — урон ×headMul.
  // id — какой ствол, click — ЛКМ нажата только что (пустой магазин щёлкает только по клику, не очередью)
  shoot(id, click) {
    const P = App.player, G = GUNS[id];
    if (this.gunCd > 0 || this.reloadT > 0) return;
    if (G.rocket) { if (click) this.fireRocket(id, G); return; } // РПГ — своя логика (ниже)
    if (this.ammo[id] <= 0) { if (click) { Sound.play('empty'); this.gunCd = 0.25; } this.reload(click); return; }
    this.ammo[id]--;
    this.gunCd = G.fireDelay;
    const eye = P.eyePos(), dir = P.lookDir();
    // случайное отклонение внутри конуса разброса
    const sp = this.gunSpread(G), ang = Math.random() * Math.PI * 2, r = sp * Math.sqrt(Math.random());
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    dir.addScaledVector(right, Math.cos(ang) * r).addScaledVector(up, Math.sin(ang) * r).normalize();
    this.bloom = Math.min(G.bloomMax, this.bloom + G.bloom);
    // отдача: прицел подкидывает. Часть (recoilKeep) остаётся — прицел ползёт вверх, остальное плавно вернётся.
    const kick = G.recoil * (P.aiming ? 0.7 : 1);
    P.recoil += kick * (1 - G.recoilKeep);
    P.pitch = Math.min(1.5, P.pitch + kick * G.recoilKeep);
    P.yaw -= G.recoilSide * (Math.random() - G.sideBias) * 2; // минус — вправо
    P.recoilBack = G.recoilBack;
    P.shake = Math.max(P.shake || 0, G.shake);
    P.hand.fire(G.kick);
    Sound.play(G.sound);
    UI.hud();

    // во что попали первым
    const wall = App.world.raycast(eye, dir, G.range);
    let dist = wall ? wall.dist : G.range, target = null;
    if (this.remote && this.remoteAlive && this.remote.visible) {
      const d = this.remote.rayHit(eye, dir, dist);
      if (d !== null) { dist = d; target = { kind: 'enemy' }; }
    }
    const mob = Mobs.rayHit(eye, dir, dist);
    if (mob && mob.dist < dist) { dist = mob.dist; target = { kind: 'mob', i: mob.i }; }
    const sol = Soldiers.rayHit(eye, dir, dist);
    if (sol && sol.dist < dist) { dist = sol.dist; target = { kind: 'sol', s: sol.s }; }
    const dr = Drone.rayHit(eye, dir, dist); // вражеский FPV-дрон — можно сбить
    if (dr && dr.dist < dist) { dist = dr.dist; target = { kind: 'drone', id: dr.id, shahed: dr.shahed }; }
    const hh = Car.shotRay(eye, dir, dist); // вертолёт (v1.56): пули его не пробивают, HELI.hp попаданий — сбит
    if (hh && hh.dist < dist) { dist = hh.dist; target = { kind: 'heli', team: hh.team, kd: hh.kind }; }
    const mh = Mines.rayHit(eye, dir, dist); // мина — обезвредить выстрелами (v1.38)
    if (mh && mh.dist < dist) { dist = mh.dist; target = { kind: 'mine', mn: mh.mn }; }
    const end = eye.clone().addScaledVector(dir, dist);

    // след пули из дула и сообщение сопернику (он нарисует трассер и услышит выстрел)
    const from = P.hand.muzzlePos() || eye;
    Mobs.tracer(from, end);
    const r2 = (v) => Math.round(v * 100) / 100;
    Net.send({ t: 'gun', w: id, e: [r2(end.x), r2(end.y), r2(end.z)] });

    if (!target) {
      if (wall) { // пыль от блока
        const type = App.world.get(wall.x, wall.y, wall.z);
        this.spawnDebris(wall.x, wall.y, wall.z, type, 3, wall);
        Sound.impact(type, wall); // стук по материалу, от камня и металла — иногда рикошет
      }
      if (this.ammo[id] === 0) this.reload();
      return;
    }
    if (target.kind === 'drone') { // сбили дрон: хозяин сам его взорвёт и пришлёт 'boom'
      if (Drone.bots.some((b) => b.id === target.id)) Drone.shotDown(target.id); // дрон вражеского оператора (офлайн) — взрываем сами
      else Net.send({ t: 'fpvHit', id: target.id });
      UI.hitMarker(false); Sound.play('hitmark');
      UI.feed(target.shahed ? `Попал в ${SHAHED.name.toLowerCase()}!` : 'Вражеский дрон сбит!'); // шахед держит SHAHED.hp попаданий
      if (this.ammo[id] === 0) this.reload();
      return;
    }
    if (target.kind === 'heli') { // мой — считаю сам (огонь по своим), чужой — хозяину 'carShot'
      if (target.team === this.myTeam) Car.shot(target.kd, false);
      else Net.send({ t: 'carShot', team: target.team, kd: target.kd });
      UI.hitMarker(false); Sound.play('hitmark');
      Sound.impact(B.METAL, { x: end.x - 0.5, y: end.y - 0.5, z: end.z - 0.5 });
      if (this.ammo[id] === 0) this.reload();
      return;
    }
    if (target.kind === 'mine') {
      Mines.shot(target.mn);
      if (this.ammo[id] === 0) this.reload();
      return;
    }
    // урон: в голову больше, вдалеке меньше
    const feet = target.kind === 'enemy' ? this.remote.root.position : target.kind === 'sol' ? target.s.view.root.position : Mobs.list[target.i].view.root.position;
    const headY = target.kind === 'enemy' ? (this.remote.sneak ? 1.3 : 1.45) : 1.45;
    const head = end.y - feet.y >= headY;
    const fall = dist <= G.falloffFrom ? 1 : 1 - (1 - G.falloffMin) * Math.min(1, (dist - G.falloffFrom) / (G.range - G.falloffFrom));
    const dmg = Math.max(1, Math.round(G.dmg * (head ? G.headMul : 1) * fall));
    UI.hitMarker(head);
    Sound.play(head ? 'headshot' : 'hitmark');
    if (target.kind === 'enemy') {
      const k = new THREE.Vector3(dir.x, 0, dir.z).normalize().multiplyScalar(G.knockback);
      Net.send({ t: 'hit', dmg, kx: k.x, ky: G.auto ? 1 : 2, kz: k.z, crit: head, gun: true });
      this.remote.hurt();
    } else if (target.kind === 'sol') Soldiers.hit(target.s.id, dmg, App.player.pos, this.myTeam);
    else this.attackMob(target.i, dmg);
    if (this.ammo[id] === 0) this.reload();
  },

  // Дальномер бинокля: сколько блоков (= метров) до того, на что смотришь; null — дальше BINOC.range
  rangeFind() {
    const P = App.player, eye = P.eyePos(), dir = P.lookDir();
    const hit = App.world.raycast(eye, dir, BINOC.range);
    let d = hit ? hit.dist : null;
    if (this.remote && this.remoteAlive && this.remote.visible) {
      const r = this.remote.rayHit(eye, dir, d === null ? BINOC.range : d);
      if (r !== null) d = r;
    }
    const mob = Mobs.rayHit(eye, dir, d === null ? BINOC.range : d);
    if (mob) d = mob.dist;
    return { d };
  },

  // ---------- РПГ: ракета, полёт, взрыв ----------
  // Выстрел из РПГ: труба пропадает из рук, ракета летит из глаз по прицелу (с небольшим разбросом).
  // Столкновения считает только стрелявший; сопернику шлём 'rpg' (рисует ракету) и потом 'boom' (взрыв + дыра).
  fireRocket(id, G) {
    const P = App.player;
    const s = this.inv[this.slot];
    if (!s || s.id !== id) return;
    this.inv[this.slot] = null; // одноразовая
    this.gunCd = G.fireDelay;
    const eye = P.eyePos(), dir = P.lookDir();
    const sp = this.gunSpread(G), ang = Math.random() * Math.PI * 2, r = sp * Math.sqrt(Math.random());
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    dir.addScaledVector(right, Math.cos(ang) * r).addScaledVector(up, Math.sin(ang) * r).normalize();
    const muzzle = P.hand.muzzlePos() || eye;
    // отдача
    P.recoil += G.recoil * (P.aiming ? 0.7 : 1);
    P.recoilBack = G.recoilBack;
    P.shake = Math.max(P.shake || 0, G.shake);
    P.hand.fire(G.kick);
    Sound.play('rocket');
    const rid = (this.myTeam + 1) * 100000 + (this.rocketSeq = (this.rocketSeq || 0) + 1);
    this.spawnRocket(rid, eye, dir, muzzle, true);
    const r2 = (v) => Math.round(v * 100) / 100;
    Net.send({ t: 'rpg', id: rid, p: [r2(eye.x), r2(eye.y), r2(eye.z)], d: [r2(dir.x * 1000) / 1000, r2(dir.y * 1000) / 1000, r2(dir.z * 1000) / 1000],
               m: [r2(muzzle.x), r2(muzzle.y), r2(muzzle.z)] });
    UI.hud();
  },

  // Ракета: зелёный корпус, тёмная боеголовка, огонёк сзади. Летит по линии из from (глаза),
  // а картинка первые доли секунды «подтягивается» от дула к этой линии — так выглядит, будто вылетела из трубы.
  spawnRocket(id, from, dir, muzzle, mine) {
    if (!this.rockets) this.rockets = [];
    const g = new THREE.Group();
    const box = (w, h, d, c, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: c })); m.position.z = z; g.add(m); return m; };
    box(0.12, 0.12, 0.42, 0x4f5a2e, 0);        // корпус
    box(0.1, 0.1, 0.14, 0x2a2c30, -0.27);      // боеголовка
    box(0.05, 0.05, 0.06, 0x2a2c30, -0.37);    // носик
    box(0.2, 0.02, 0.1, 0x3a4222, 0.17);       // стабилизаторы
    box(0.02, 0.2, 0.1, 0x3a4222, 0.17);
    const fire = box(0.09, 0.09, 0.14, 0xffb030, 0.28); // огонёк двигателя
    g.lookAt(dir.clone().negate()); // «нос» модели смотрит по −z, разворачиваем по полёту
    const pos = from.clone(), off = (muzzle || from).clone().sub(from);
    g.position.copy(pos).add(off);
    App.scene.add(g);
    this.rockets.push({ id, m: g, fire, pos, dir: dir.clone(), off, mine, life: RPG.range / RPG.speed, smokeT: 0 });
  },

  clearRockets() {
    for (const r of this.rockets || []) App.scene.remove(r.m);
    this.rockets = [];
    for (const s of this.smoke || []) App.scene.remove(s.m);
    this.smoke = [];
    Smoke.clear(); // дымовые гранаты и облака (v0.84)
    Mines.clear(); // мины (v1.35)
    Cig.clear();   // сигарета, дым и бычки (v1.24)
  },

  updateRockets(dt) {
    const P = App.player;
    this.rockets = (this.rockets || []).filter((r) => {
      const step = RPG.speed * dt;
      if (r.mine) {
        // во что ракета врежется на этом отрезке пути: блок, соперник, боевик — что ближе
        const wall = App.world.raycast(r.pos, r.dir, step);
        let dist = wall ? wall.dist : Infinity, hitWall = wall, direct = null; // direct — в кого попали прямо
        if (this.remote && this.remoteAlive && this.remote.visible) {
          const d = this.remote.rayHit(r.pos, r.dir, Math.min(dist, step));
          if (d !== null && d < dist) { dist = d; hitWall = null; direct = 'remote'; }
        }
        const mob = Mobs.rayHit(r.pos, r.dir, Math.min(dist, step));
        if (mob && mob.dist < dist) { dist = mob.dist; hitWall = null; direct = mob.i; }
        const sol = Soldiers.rayHit(r.pos, r.dir, Math.min(dist, step));
        if (sol && sol.dist < dist) { dist = sol.dist; hitWall = null; direct = 'S' + sol.s.id; }
        // вездеход (v0.86): прямое попадание — экипаж погибает, машина горит. Водитель торчит из машины —
        // попали в него, а не в кузов, — тоже считается попаданием в машину
        let carHit = null;
        const car = Car.rayHitAny(r.pos, r.dir, Math.min(dist + 0.3, step));
        if (car && car.dist <= dist + 0.3) { carHit = car; if (car.dist < dist) { dist = car.dist; hitWall = null; direct = null; } }
        if (direct === 'remote' && this.remote.sit) carHit = Car.enemyCar(this.enemyTeam(), this.remote.pos) || carHit; // сидит — его машина ближайшая к нему
        if (dist <= step || (r.life -= dt) <= 0) {
          const at = r.pos.clone().addScaledVector(r.dir, Math.min(dist, step));
          App.scene.remove(r.m);
          this.rocketBoom(r.id, at, hitWall, r.dir, dist <= step ? direct : null);
          if (carHit && dist <= step) Car.directHit(carHit.team, carHit.kind);
          return false;
        }
      } else if ((r.life -= dt) <= 0) { App.scene.remove(r.m); return false; } // чужая — ждём 'boom', но не вечно
      r.pos.addScaledVector(r.dir, step);
      r.off.multiplyScalar(Math.exp(-14 * dt));
      r.m.position.copy(r.pos).add(r.off);
      r.fire.scale.setScalar(0.7 + Math.random() * 0.6);
      // дымный след
      if ((r.smokeT -= dt) <= 0) { r.smokeT = 0.025; this.puff(r.m.position.clone().addScaledVector(r.dir, -0.35), 0.18, 0x9a9a96, 0.7); }
      return true;
    });
    // дым и вспышки: растут, бледнеют, дым чуть поднимается
    this.smoke = (this.smoke || []).filter((s) => {
      s.t += dt;
      const k = s.t / s.life;
      if (k >= 1) { App.scene.remove(s.m); s.m.material.dispose(); return false; }
      s.m.scale.setScalar(s.size * (1 + k * s.grow));
      s.m.material.opacity = s.op * (1 - k);
      s.m.position.addScaledVector(s.v, dt);
      return true;
    });
  },

  // Клуб дыма (или огня, если цвет яркий). size — размер, life — сколько живёт
  puff(pos, size, color, life, grow = 2.5, v = null) {
    if (!this.smoke) this.smoke = [];
    if (!this.puffGeo) this.puffGeo = new THREE.BoxGeometry(1, 1, 1);
    const m = new THREE.Mesh(this.puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
    m.position.copy(pos);
    m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    m.scale.setScalar(size);
    App.scene.add(m);
    this.smoke.push({ m, t: 0, life, size, grow, op: 0.8, v: v || new THREE.Vector3(0, 0.6, 0) });
  },

  // Какие блоки сносит взрыв: попали в блок wall — дыра RPG.hole × RPG.hole на RPG.depth слоёв вглубь
  // (вглубь — против нормали грани, в которую попали). Кровать, сундук, генератор и неразрушимое не трогаем.
  blastCells(wall, dir) {
    const cells = [];
    if (!wall) return cells;
    let n = [wall.nx, wall.ny, wall.nz];
    if (!n[0] && !n[1] && !n[2]) { // ракета родилась внутри блока — грань неизвестна, берём главную ось полёта
      const a = [Math.abs(dir.x), Math.abs(dir.y), Math.abs(dir.z)], k = a.indexOf(Math.max(...a));
      n = [0, 0, 0]; n[k] = -Math.sign([dir.x, dir.y, dir.z][k]);
    }
    const axis = n.findIndex((v) => v !== 0);
    const u = axis === 0 ? [0, 1, 0] : [1, 0, 0], w = axis === 2 ? [0, 1, 0] : [0, 0, 1];
    const h = Math.floor(RPG.hole / 2);
    for (let d = 0; d < RPG.depth; d++)
      for (let a = -h; a <= h; a++) for (let b = -h; b <= h; b++) {
        const x = wall.x - n[0] * d + u[0] * a + w[0] * b;
        const y = wall.y - n[1] * d + u[1] * a + w[1] * b;
        const z = wall.z - n[2] * d + u[2] * a + w[2] * b;
        const t = App.world.get(x, y, z);
        if (!t || !BLOCKS[t] || !BLOCKS[t].time) continue;
        if (bedTeam(t) >= 0 || t === B.CHEST || t === B.GOLD_PAD) continue;
        cells.push([x, y, z]);
      }
    return cells;
  },

  // Взрыв моей ракеты: ломаем блоки, раздаём урон, рассказываем сопернику
  // direct — в кого ракета попала прямо: 'remote' (соперник), номер боевика или null (взорвалась у блока / сама)
  // how — что написать, если задело тебя самого насмерть (у дрона — своё)
  // mul — во сколько раз сильнее взрыв рядом (v0.72: у FPV-дрона FPV.splashMul, у РПГ 1)
  // foe = true (v1.10) — это дрон вражеского оператора БПЛА (офлайн): тебя бьёт в полную силу, ботов (его команду) не трогает
  // blast (v1.16, шахед) — { radius, cells, big }: свой радиус урона, готовый список сносимых блоков, огненный шар
  //   (v1.35, мина) + selfMul — во сколько бьёт тебя самого (у ракеты RPG.selfMul), quiet — без отметки попадания
  rocketBoom(id, at, wall, dir, direct = null, how = 'подорвался на своей ракете', mul = 1, foe = false, blast = null) {
    const cells = blast ? blast.cells : this.blastCells(wall, dir);
    const R = blast ? blast.radius : RPG.radius;
    this.boomFx(at, cells, !!(blast && blast.big));
    const r2 = (v) => Math.round(v * 100) / 100;
    Net.send({ t: 'boom', id, p: [r2(at.x), r2(at.y), r2(at.z)], c: cells, ...(blast && blast.big ? { big: 1 } : {}) });
    // k — сила взрыва для этого тела: 1 в центре, 0 на краю радиуса, -1 — вне радиуса (не задело). Считаем от середины тела.
    // blast.cover (осколочная граната, v1.58) — за целым блоком не задевает: открыты ни середина тела, ни голова — -1
    const hurtK = (feet) => {
      const d = Math.hypot(feet.x - at.x, feet.y + 0.9 - at.y, feet.z - at.z);
      if (d >= R) return -1;
      if (blast && blast.cover && !this.blastSees(at, feet)) return -1;
      return 1 - d / R;
    };
    // урон по силе k: от splashMax в центре до splashMin на краю; прямое попадание — direct
    // (прямое попадание не слабее взрыва в самом центре — иначе у дрона «рядом» било бы больнее, чем «прямо в лоб»)
    const hurt = (k, isDirect) => Math.round(PLAYER.maxHp * (isDirect ? Math.max(RPG.direct, RPG.splashMax * mul)
      : (RPG.splashMin + (RPG.splashMax - RPG.splashMin) * k) * mul));
    const push = (feet, k) => {
      const v = new THREE.Vector3(feet.x - at.x, 0, feet.z - at.z);
      if (v.lengthSq() < 0.01) v.set(0, 0, 0); else v.normalize();
      return { kx: v.x * RPG.knockback * k, ky: 4 + 5 * k, kz: v.z * RPG.knockback * k };
    };
    let hitAny = false;
    if (this.remote && this.remoteAlive && this.remote.visible) {
      const feet = this.remote.root.position, isDirect = direct === 'remote', k = isDirect ? 1 : hurtK(feet);
      if (k >= 0) {
        const dmg = hurt(k, isDirect);
        Net.send({ t: 'hit', dmg, ...push(feet, k), crit: false, gun: true });
        this.remote.hurt(); hitAny = true;
      }
    }
    Mobs.list.forEach((m, i) => {
      if (!m.view.alive || foe) return;
      const isDirect = direct === i, k = isDirect ? 1 : hurtK(m.view.root.position);
      if (k >= 0) { this.attackMob(i, hurt(k, isDirect)); hitAny = true; }
    });
    for (const s of Soldiers.list) { // рядовых тоже (и своих — огонь по своим разрешён)
      if (!s.alive) continue;
      const isDirect = direct === 'S' + s.id, k = isDirect ? 1 : hurtK(s.view.root.position);
      if (k >= 0) { Soldiers.hit(s.id, hurt(k, isDirect), at, foe ? this.enemyTeam() : this.myTeam); hitAny = true; }
    }
    if (hitAny && !foe && !(blast && blast.quiet)) { UI.hitMarker(false); Sound.play('hitmark'); } // мина (quiet) — не мой выстрел, отметки нет
    Mines.chain(at, R); // мины рядом рвутся следом (v1.35)
    // себя тоже задевает (свой взрыв — вполсилы, вражеский дрон — в полную)
    const P = App.player, k = hurtK(P.pos);
    if (k >= 0 && this.alive) {
      const kb = push(P.pos, k);
      P.vel.x += kb.kx; P.vel.z += kb.kz; P.vel.y = Math.max(P.vel.y, kb.ky); P.onGround = false;
      const dmg = Math.round(hurt(k, false) * (foe ? 1 : blast && blast.selfMul !== undefined ? blast.selfMul : RPG.selfMul)); // мина бьёт в полную (v1.35)
      if (dmg > 0 && (this.phase === 'play' || this.phase === 'solo')) {
        this.hp -= dmg; this.lastHitAt = this.time;
        UI.flashDamage(); Sound.play('hurt'); UI.hud();
        if (this.hp <= 0) {
          this.die(this.time - this.lastPvpAt < 10, how);
        }
      }
    }
  },

  // Видно ли тело (ноги feet) из точки взрыва at: луч до середины тела или до головы не упёрся в блок
  blastSees(at, feet) {
    for (const up of [0.9, 1.5]) {
      const to = new THREE.Vector3(feet.x, feet.y + up, feet.z), dir = to.clone().sub(at), d = dir.length();
      if (d < 0.3) return true;
      if (!App.world.raycast(at, dir.divideScalar(d), d - 0.3)) return true;
    }
    return false;
  },

  // Как выглядит и звучит взрыв (у обоих игроков): огненный шар, дым, обломки, тряска камеры, дыра в стене
  // big (v1.16, шахед) — огромный огненный шар: блоков много, крошек с каждого меньше
  boomFx(at, cells, big = false) {
    for (const [x, y, z] of cells) {
      const t = App.world.get(x, y, z);
      if (!t) continue;
      if (!big) this.spawnDebris(x, y, z, t, 4);
      else if (Math.random() < 0.35) this.spawnDebris(x, y, z, t, 2);
      App.world.set(x, y, z, B.AIR);
      if (this.breaking && this.breaking.x === x && this.breaking.y === y && this.breaking.z === z) this.breaking = null;
    }
    const rnd = () => (Math.random() - 0.5);
    if (big) { this.bigFireball(at); return; }
    this.puff(at, 1.2, 0xfff0a0, 0.18, 2);                     // яркая вспышка
    for (let i = 0; i < 6; i++) this.puff(at.clone().add(new THREE.Vector3(rnd(), rnd(), rnd())), 0.7, i % 2 ? 0xff8a20 : 0xffc040, 0.35, 2.2,
      new THREE.Vector3(rnd() * 4, rnd() * 4 + 1, rnd() * 4));  // огонь
    for (let i = 0; i < 12; i++) this.puff(at.clone().add(new THREE.Vector3(rnd() * 2, rnd() * 2, rnd() * 2)), 0.6, i % 3 ? 0x5a5a58 : 0x8a8a86,
      1.2 + Math.random() * 0.8, 2.5, new THREE.Vector3(rnd() * 2, 0.8 + Math.random(), rnd() * 2)); // дым
    Sound.play('boom', { x: at.x - 0.5, y: at.y - 0.5, z: at.z - 0.5 });
    const d = App.player.pos.distanceTo(at);
    App.player.shake = Math.max(App.player.shake || 0, 0.08 * Math.max(0, 1 - d / 20));
  },

  // Огненный шар шахеда (v1.16): ослепительная вспышка, клубящийся огонь во все стороны, огненный столб вверх,
  // потом тёмная шапка дыма, которая долго висит. Слышно и трясёт далеко.
  bigFireball(at) {
    const rnd = () => (Math.random() - 0.5), V = (x, y, z) => new THREE.Vector3(x, y, z);
    this.puff(at, 5, 0xfffbe0, 0.22, 2.2);                                     // вспышка
    this.puff(at, 3.2, 0xffe070, 0.45, 2.6);
    for (let i = 0; i < 22; i++) {                                             // огненный шар: клубы во все стороны
      const d = V(rnd(), rnd() * 0.7 + 0.15, rnd()).normalize();
      const col = [0xffd040, 0xffa020, 0xff7a10, 0xe04a10][i % 4];
      this.puff(at.clone().addScaledVector(d, 0.5 + Math.random() * 1.5), 1.4 + Math.random() * 1.3, col,
        0.7 + Math.random() * 0.6, 2.2, d.multiplyScalar(3 + Math.random() * 4).add(V(0, 1.5, 0)));
    }
    for (let i = 0; i < 9; i++)                                                // огненный столб — поднимается
      this.puff(at.clone().add(V(rnd() * 1.5, i * 0.5, rnd() * 1.5)), 1.6 + Math.random(), i % 2 ? 0xff8a20 : 0xffb030,
        1.1 + Math.random() * 0.5, 1.8, V(rnd(), 5 + Math.random() * 3, rnd()));
    for (let i = 0; i < 28; i++)                                               // дым: тёмная шапка и стелющийся
      this.puff(at.clone().add(V(rnd() * 5, Math.random() * 3, rnd() * 5)), 1.5 + Math.random() * 1.5, i % 3 ? 0x3a3936 : 0x5e5d58,
        3 + Math.random() * 2.5, 2.6, V(rnd() * 3, 1.2 + Math.random() * 2.5, rnd() * 3));
    const pos = { x: at.x - 0.5, y: at.y - 0.5, z: at.z - 0.5 };
    Sound.play('boom', pos); Sound.play('boom', pos);                           // вдвое громче РПГ
    setTimeout(() => Sound.play('boom', pos), 120);                            // раскат
    const d = App.player.pos.distanceTo(at);
    App.player.shake = Math.max(App.player.shake || 0, 0.3 * Math.max(0, 1 - d / 60));
  },

  // Клик по складу или сундуку (хранилище). true — клик «потрачен» на них. Чужие не открываются
  useStation(depot, hit) {
    if (depot >= 0) {
      if (depot === this.myTeam) UI.openChest(this.depot, DEPOT.name);
      else Sound.play('deny');
      return true;
    }
    if (hit && App.world.get(hit.x, hit.y, hit.z) === B.CHEST) {
      if (this.chestTeam(hit.x, hit.y, hit.z) === this.myTeam) UI.openChest();
      else Sound.play('deny');
      return true;
    }
    return false;
  },

  // Аптечка (v0.75): ЛКМ зажата — копим время, дошло до MEDKIT.useTime — лечим и тратим одну.
  // Отпустил раньше — не потратилась. Здоров — не тратится. Рука подносит аптечку (P.hand.heal — доля 0..1).
  medkitUpdate(dt) {
    const P = App.player;
    if (Input.mouseLeftPressed && this.hp >= PLAYER.maxHp) { UI.feed('Здоровье и так полное'); Sound.play('deny'); }
    if (!Input.mouseLeft || this.hp >= PLAYER.maxHp) { this.stopHeal(); return; }
    if (this.healT === null) { this.healT = 0; Sound.play('medkit'); }
    this.healT += dt;
    P.healing = true;
    P.hand.heal = Math.min(1, this.healT / MEDKIT.useTime);
    if (this.healT < MEDKIT.useTime) return;
    this.hp = Math.min(PLAYER.maxHp, this.hp + MEDKIT.heal);
    this.useHeld();
    this.stopHeal();
    Sound.play('healed');
    UI.feed(`Аптечка: +${MEDKIT.heal / 2} ❤`);
    UI.hud();
  },
  stopHeal() {
    this.healT = null;
    const P = App.player;
    if (P) { P.healing = false; if (P.hand) P.hand.heal = 0; }
  },

  // Что в руке: предмет из выбранной ячейки хотбара. Монетки в руке — как пустая рука (кулак)
  heldItem() {
    const s = this.inv[this.slot], it = s && ITEMS[s.id];
    if (!it) return null;
    if (it.tool) return { kind: it.tool }; // дрон, аптечка: { kind: 'fpv' | 'medkit' }
    if (it.gun) return { kind: 'gun', gun: it.gun };
    if (it.block) return { kind: 'block', type: this.blockOf(s.id) };
    return null;
  },

  // Потратить одну штуку из ячейки в руке (поставили блок)
  useHeld() {
    const s = this.inv[this.slot];
    if (s && --s.n <= 0) this.inv[this.slot] = null;
  },

  // Получить предметы (монетки с генератора, добычу). Не влезло — пропадает, об этом пишем
  give(id, n) {
    if (this.free && id === 'coin') return; // в тестовом режиме монетки не нужны
    if (this.single() && id === 'coin') return; // в одиночных миссиях фарма нет — только бюджет (v0.64)
    if (id === 'coin') { this.cash += n; UI.hud(); return; } // v1.14 (решение владельца): все монетки — в кошелёк, не в ячейки
    const left = Inv.add(this.inv, id, n);
    if (left > 0) UI.feed(`Инвентарь полон — ${ITEMS[id].name.toLowerCase()} ×${left} пропало`);
    UI.hud();
  },

  // Сколько монеток можно потратить: кошелёк (бюджет офлайна / стартовые монетки с другом) + монетки в ячейках
  coins() { return this.cash + (this.single() ? 0 : Inv.count(this.inv, 'coin')); },
  // Заплатить (inv — черновик инвентаря, если покупаем «на черновике»).
  // Сначала монетки из ячеек (освобождаются ячейки), остальное — из кошелька. Возвращает, сколько взято из кошелька
  pay(n, inv = this.inv) {
    if (this.free) return 0;
    const fromCells = this.single() ? 0 : Math.min(n, Inv.count(inv, 'coin'));
    if (fromCells) Inv.take(inv, 'coin', fromCells);
    if (inv === this.inv) this.cash -= n - fromCells; // кошелёк не в ячейках — черновику не мешает
    return n - fromCells;
  },
  // Гость представляется хосту (и при возвращении — тем же rid; fresh — после перезагрузки, мира ещё нет)
  helloMsg(name = this.myName) {
    return { t: 'hello', name, team: Hero.team, hat: Hero.hat, face: Hero.face, suit: Hero.suit, sk: Skins.cur,
      rid: Resume.rid, fresh: Resume.fresh ? 1 : 0, alive: this.alive ? 1 : 0, out: this.eliminated ? 1 : 0 };
  },
  // Хост — вернувшемуся гостю: кто я, что с матчем
  backMsg() {
    return { t: 'back', name: this.myName, hat: Hero.hat, face: Hero.face, suit: Hero.suit, sk: Skins.cur,
      fresh: Resume.fresh ? 1 : 0, alive: this.alive ? 1 : 0, out: this.eliminated ? 1 : 0, phase: this.phase, winner: this.winner };
  },
  // Соперник снова на связи: его человечек, жив ли (m — 'hello' или 'back')
  remoteBack(m) {
    this.remoteName = m.name || this.remoteName;
    if (!this.remote) this.remote = new Avatar(App.scene, this.remoteName, this.enemyTeam(), m.hat, m.face, m.suit, m.sk); // m.sk — скины соперника (v1.59)
    this.remoteAlive = m.alive !== 0 && !m.out;
    this.remote.setVisible(this.remoteAlive);
    UI.lobby('');
    UI.feed(`${this.remoteName} снова на связи`);
  },
  // Сообщение 'start': тестовый режим, карту, команду и стартовые монетки решает хост
  startMsg() { return { t: 'start', hostName: this.myName, hostTeam: this.myTeam, hostHat: Hero.hat, hostFace: Hero.face, hostSuit: Hero.suit, hostSkins: Skins.cur, free: this.free, map: this.map, cash: this.startCash, goal: this.goal }; },

  blockOf(item) {
    if (item === 'bed') return this.myTeam ? B.BED_B_HEAD : B.BED_R_HEAD;
    if (item === 'depot') return B.CHEST; // склад в руке — ящик (v1.55)
    return item === 'wood' ? B.PLANKS : item === 'chest' ? B.CHEST : B.HARD;
  },

  // Поставили сундук (team — чей): запоминаем, где он, — по этой клетке его узнаём, открываем и ломаем
  chestPlaced(team, x, y, z) {
    MAP.chests[team] = { x, y, z, cells: [[x, y, z]] };
    this.chestAlive[team] = true;
  },

  canBreak(x, y, z, tell) {
    const team = bedTeam(App.world.get(x, y, z));
    if (team >= 0) {
      if (team !== this.myTeam) return true;
      // свою кровать можно сломать и унести (v0.40) — если есть куда положить
      if (Inv.room(this.inv, 'bed') > 0) return true;
      if (tell) { Sound.play('deny'); UI.feed('Некуда положить кровать — освободи ячейку'); }
      return false;
    }
    return !!BLOCKS[App.world.get(x, y, z)].time; // ломается всё, у чего есть время поломки (не ломается только коренная порода)
  },

  // Чей сундук стоит в клетке? 0 / 1 или -1
  chestTeam(x, y, z) { return MAP.chests.findIndex((c) => c && c.cells.some(([cx, cy, cz]) => cx === x && cy === y && cz === z)); },

  // Сундук сломали: вещи достаются тому, кто сломал (как будто выпали, и он подобрал).
  // Содержимое знает только хозяин, поэтому чужой сундук «вытряхивает» хозяин — по сообщению 'block'.
  // Сундук сломан: убираем его клетки у обоих игроков (флаг chestAlive — чтобы не вытряхнуть дважды).
  chestBroken(team, byMe) {
    if (team < 0 || !this.chestAlive[team]) return;
    this.chestAlive[team] = false;
    for (const [x, y, z] of MAP.chests[team].cells)
      if (App.world.get(x, y, z) === B.CHEST) { this.spawnDebris(x, y, z, B.CHEST); App.world.set(x, y, z, B.AIR); }
    MAP.chests[team] = null; // можно купить новый
    if (team !== this.myTeam) return; // чужой — его хозяин сам пришлёт 'loot'
    UI.closeChest();
    const items = Inv.list(this.chest);
    this.chest = Inv.make(CHEST_SIZE);
    if (byMe) { for (const it of items) this.give(it.id, it.n); UI.feed('Ты сломал свой сундук — вещи у тебя'); }
    else {
      const bed = items.some((it) => it.id === 'bed');
      Net.send({ t: 'loot', items: items.filter((it) => it.id !== 'bed') });
      UI.feed('Соперник сломал твой сундук и забрал всё!');
      if (bed) { this.destroyBed(this.myTeam, false); Net.send({ t: 'bed', team: this.myTeam }); } // кровать в сундуке — сломана
    }
  },

  breakBlock(x, y, z) {
    const team = bedTeam(App.world.get(x, y, z));
    if (team === this.myTeam) { this.takeBed(); return; }
    if (team >= 0) {
      this.destroyBed(team, true);
      Net.send({ t: 'bed', team });
      return;
    }
    const type = App.world.get(x, y, z);
    this.spawnDebris(x, y, z, type);
    Sound.block('break', type, { x, y, z });
    App.world.set(x, y, z, B.AIR);
    Net.send({ t: 'block', x, y, z, b: 0 });
    if (type === B.CHEST) this.chestBroken(this.chestTeam(x, y, z), true);
  },

  // Трещины на ломаемом блоке: f — от 0 до 1
  showCrack(x, y, z, f) {
    const h = blockHeight(App.world.get(x, y, z));
    const stage = Math.min(this.crackTex.length - 1, Math.floor(f * this.crackTex.length));
    if (this.crack.material.map !== this.crackTex[stage]) { this.crack.material.map = this.crackTex[stage]; this.crack.material.needsUpdate = true; }
    this.crack.scale.set(1, h, 1);
    this.crack.position.set(x + 0.5, y + h / 2, z + 0.5);
    this.crack.visible = true;
  },

  // Блок сломан — разлетаются кусочки с его текстурой
  // n — сколько кусочков; face — если есть, крошки летят от грани, по которой бьём (нормаль nx,ny,nz)
  spawnDebris(x, y, z, type, n = 10, face = null) {
    const def = BLOCKS[type];
    if (!def) return;
    if (!this.debrisGeo) this.debrisGeo = new THREE.BoxGeometry(0.13, 0.13, 0.13);
    const mat = ItemMeshes.tileMaterial(def.tiles[1]);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.debrisGeo, mat);
      m.position.set(x + 0.2 + Math.random() * 0.6, y + 0.2 + Math.random() * 0.5, z + 0.2 + Math.random() * 0.6);
      const v = new THREE.Vector3(m.position.x - x - 0.5, 0, m.position.z - z - 0.5).multiplyScalar(5);
      v.y = 2 + Math.random() * 2.5;
      if (face) { // крошка вылетает с той грани, по которой бьём
        m.scale.setScalar(0.6);
        m.position.set(x + 0.5 + face.nx * 0.55 + (Math.random() - 0.5) * 0.6 * (1 - Math.abs(face.nx)),
                       y + 0.5 + face.ny * 0.55 + (Math.random() - 0.5) * 0.6 * (1 - Math.abs(face.ny)),
                       z + 0.5 + face.nz * 0.55 + (Math.random() - 0.5) * 0.6 * (1 - Math.abs(face.nz)));
        v.set(face.nx * 1.5 + (Math.random() - 0.5), 1.5 + Math.random(), face.nz * 1.5 + (Math.random() - 0.5));
      }
      App.scene.add(m);
      this.particles.push({ m, v, life: face ? 0.35 : 0.5 + Math.random() * 0.35, size: face ? 0.6 : 1 });
    }
  },
  updateParticles(dt) {
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) { App.scene.remove(p.m); return false; }
      p.v.y -= 18 * dt;
      p.m.position.addScaledVector(p.v, dt);
      const below = App.world.solid(Math.floor(p.m.position.x), Math.floor(p.m.position.y - 0.06), Math.floor(p.m.position.z));
      if (below && p.v.y < 0) { p.v.set(p.v.x * 0.5, 0, p.v.z * 0.5); } // упал на блок
      p.m.scale.setScalar(Math.min(p.size, p.life * 3));
      return true;
    });
  },

  destroyBed(team, byMe) {
    if (!this.beds[team]) return;
    this.beds[team] = false;
    this.removeBedBlocks(team);
    if (team === this.myTeam) Radio.say('bed'); // свою кровать сломали — база кричит по рации
    Sound.play('bed');
    if (team === this.myTeam) UI.center('ТВОЯ КРОВАТЬ РАЗРУШЕНА!', 2.5);
    else UI.feed(byMe ? 'Ты сломал вражескую кровать!' : `Кровать команды «${TEAMS[team].name}» разрушена`);
    UI.hud();
  },

  // ---------- Переносная кровать (v0.42) ----------
  // MAP.beds[team] — клетки кровати [изголовье, изножье] или null, если она не стоит (в руках или в сундуке).
  // Возрождаешься на кровати. Умер, когда она не стоит, — выбываешь.
  bedStanding(team) { return this.beds[team] && !!MAP.beds[team]; },

  // Убрать блоки кровати с карты (с крошками)
  removeBedBlocks(team) {
    if (!MAP.beds[team]) return;
    for (const [x, y, z] of MAP.beds[team]) {
      if (bedTeam(App.world.get(x, y, z)) !== team) continue;
      this.spawnDebris(x, y, z, App.world.get(x, y, z)); App.world.set(x, y, z, B.AIR);
    }
    MAP.beds[team] = null;
  },

  // Сломал свою кровать — она у тебя в инвентаре
  takeBed() {
    const c = MAP.beds[this.myTeam];
    if (c) Sound.block('break', App.world.get(...c[0]), { x: c[0][0], y: c[0][1], z: c[0][2] });
    this.removeBedBlocks(this.myTeam);
    Inv.add(this.inv, 'bed', 1);
    Net.send({ t: 'bedTake', team: this.myTeam });
    UI.center('КРОВАТЬ У ТЕБЯ', 2);
    UI.feed('Поставь её где хочешь. Умрёшь, пока она не стоит, — выбываешь!');
    UI.hud();
  },

  // Поставить кровать: изголовье в клетку под прицелом, изножье — рядом по оси z
  // (подушка нарисована вдоль z: у красных изножье на +z, у синих на -z). Не влезло — пробуем наоборот.
  placeBed(x, y, z) {
    const d = this.myTeam ? -1 : 1;
    const tries = [[[x, y, z], [x, y, z + d]], [[x, y, z - d], [x, y, z]]];
    // над кроватью должно быть свободно на 2 клетки — под низкий потолок не спрятать (v1.28)
    const W = App.world, open = (cx, cy, cz) => !W.solid(cx, cy + 1, cz) && !W.solid(cx, cy + 2, cz);
    const cells = tries.find((c) => c.every(([cx, cy, cz]) => this.canPlaceAt(cx, cy, cz) && open(cx, cy, cz)));
    if (!cells) { Sound.play('deny'); UI.feed('Кровати нужно две свободные клетки и место над ней'); return false; }
    this.putBedBlocks(this.myTeam, cells);
    this.useHeld();
    App.player.hand.swing();
    Sound.block('place', App.world.get(...cells[0]), { x, y, z });
    Net.send({ t: 'bedPut', team: this.myTeam, c: cells });
    UI.feed('Кровать стоит — возрождаться будешь на ней');
    UI.hud();
    return true;
  },
  putBedBlocks(team, cells) {
    App.world.set(...cells[0], team ? B.BED_B_HEAD : B.BED_R_HEAD);
    App.world.set(...cells[1], team ? B.BED_B : B.BED_R);
    MAP.beds[team] = cells;
  },

  // Где возрождаться: на изголовье своей кровати (если над ней заложено — выше, где есть место)
  spawnPoint() {
    const s = MAP.spawns[this.myTeam], c = MAP.beds[this.myTeam];
    if (!c) return s;
    const [x, y, z] = c[0], W = App.world;
    let fy = y + 1;
    while (fy < WORLD.Y - 2 && (W.solid(x, fy, z) || W.solid(x, fy + 1, z))) fy++;
    return { x: x + 0.5, y: fy === y + 1 ? y + BED_HEIGHT : fy, z: z + 0.5, yaw: s.yaw };
  },

  // Можно ли поставить блок в клетку (x,y,z)?
  canPlaceAt(x, y, z) {
    const W = App.world, P = App.player;
    if (!W.inside(x, y, z) || W.get(x, y, z) !== B.AIR || y >= BUILD_LIMIT) return false;
    // нельзя поставить блок внутрь себя или соперника
    const hw = PLAYER.width / 2;
    if (x + 1 > P.pos.x - hw && x < P.pos.x + hw && z + 1 > P.pos.z - hw && z < P.pos.z + hw &&
        y + 1 > P.pos.y && y < P.pos.y + PLAYER.height) return false;
    if (this.remote && this.remoteAlive && this.remote.occupies(x, y, z)) return false;
    if (Mobs.occupies(x, y, z)) return false;
    if (Soldiers.occupies(x, y, z)) return false;
    for (const dp of this.depots) { // в склад (v1.27, поддон ~1.8×1.8) нельзя — туда, где он стоит сейчас (v1.55)
      const s = dp && dp.up ? dp.pos : null;
      if (s && x + 1 > s.x - 0.9 && x < s.x + 0.9 && z + 1 > s.z - 0.9 && z < s.z + 0.9 && y >= s.y && y < s.y + 2) return false;
    }
    // над кроватью (любой команды) два блока строить нельзя — не замуровать её сверху (v1.28, решение владельца)
    for (const c of MAP.beds) if (c)
      for (const [bx, by, bz] of c) if (bx === x && bz === z && (y === by + 1 || y === by + 2)) return false;
    // нельзя закрывать генераторы
    for (const g of this.gens) if (g.x === x && g.z === z && (y === g.y || y === g.y + 1)) return false;
    return true;
  },

  // Поставить блок из ячейки в руке. true — поставили
  placeAt(x, y, z) {
    const s = this.inv[this.slot];
    if (!s || !ITEMS[s.id].block) return false;
    if (s.id === 'bed') return this.placeBed(x, y, z);
    if (s.id === 'depot') return this.placeDepot(x, y, z);
    if (!this.canPlaceAt(x, y, z)) return false;
    const type = this.blockOf(s.id);
    App.world.set(x, y, z, type);
    this.useHeld();
    App.player.hand.swing();
    Sound.block('place', type, { x, y, z });
    if (type === B.CHEST) { this.chestPlaced(this.myTeam, x, y, z); UI.feed('Сундук поставлен — открывай ПКМ'); }
    Net.send({ t: 'block', x, y, z, b: type });
    UI.hud();
    return true;
  },

  // Сила нашего удара: кулак (ножа нет с v1.58), в падении — критический (×1.5)
  hitDamage() {
    const P = App.player, dmg = PLAYER.fistDmg;
    const crit = !P.onGround && P.vel.y < -1;
    return { dmg: crit ? Math.round(dmg * 1.5) : dmg, crit };
  },

  attack(dir) {
    const { dmg, crit } = this.hitDamage();
    const h = new THREE.Vector3(dir.x, 0, dir.z).normalize().multiplyScalar(PLAYER.knockback);
    Net.send({ t: 'hit', dmg, kx: h.x, ky: 5.5, kz: h.z, crit });
    this.hitCd = PLAYER.hitCooldown;
    this.remote.hurt();
    Sound.play('hit');
    if (crit) UI.feed('Критический удар!');
  },

  // Ударили (или подстрелили — тогда dmg задан) боевика. Его здоровье считает хост: гость шлёт ему 'mhit'
  attackMob(i, dmg) {
    if (dmg === undefined) { dmg = this.hitDamage().dmg; this.hitCd = PLAYER.hitCooldown; Sound.play('hit'); }
    if (Net.isHost) Mobs.damage(i, dmg, this.myTeam, App.player.pos);
    else { Net.send({ t: 'mhit', i, dmg }); Mobs.list[i].view.hurt(); }
  },

  // Ударили рядового (своего тоже можно)
  attackSoldier(s) {
    const { dmg } = this.hitDamage();
    this.hitCd = PLAYER.hitCooldown;
    Sound.play('hit');
    Soldiers.hit(s.id, dmg, App.player.pos, this.myTeam);
  },

  // Урон боевику от кого угодно (рядовой, ракета). Его здоровье считает хост: гость шлёт 'mhit'.
  // team — кто бил (ему награда), from — откуда (боевик повернётся туда)
  mobDamage(i, dmg, team, from) {
    if (Net.isHost) Mobs.damage(i, dmg, team, from);
    else {
      Net.send({ t: 'mhit', i, dmg, f: from ? [from.x, from.y, from.z].map((v) => Math.round(v * 100) / 100) : null });
      if (Mobs.list[i]) Mobs.list[i].view.hurt();
    }
  },

  // В нас попал рядовой. team — чей он (свой — это огонь по своим), from — где стоит
  soldierShotMe(dmg, from, team) {
    if (!this.alive || !this.fighting()) return;
    if (Car.cur && Car.sheltered(this.myTeam, App.player.pos)) { Car.shot(Car.cur.kind, team !== this.myTeam, HELI.aiDmg); return; } // в летящем вертолёте — пуля в корпус (v1.56)
    const own = team === this.myTeam;
    this.hp -= dmg;
    this.lastHitAt = this.time;
    if (!own) this.lastPvpAt = this.time;
    const P = App.player, v = P.vel;
    const away = new THREE.Vector3(P.pos.x - from.x, 0, P.pos.z - from.z);
    if (away.lengthSq() > 0.001) { away.normalize().multiplyScalar(SOLDIER.knockback); v.x += away.x; v.z += away.z; }
    UI.flashDamage();
    Sound.play('hurt');
    if (own && this.time - (this.ffT || -99) > 3) { this.ffT = this.time; UI.feed('Свой рядовой попал в тебя! Не стой на линии огня'); }
    UI.hud();
    if (this.hp > 0) return;
    this.die(!own, own ? 'подстрелен своим рядовым' : 'убит'); // и в тренировке по-честному (как с боевиком, v0.53)
  },

  // Колючая проволока (v0.64): стоишь в ней — раз в WIRE.every теряешь WIRE.dmg (по-честному, как от пули)
  wireUpdate(dt) {
    const P = App.player;
    if (!P.inWire || !this.alive || !this.fighting()) { this.wireT = 0; return; }
    if ((this.wireT = (this.wireT || 0) + dt) < WIRE.every) return;
    this.wireT = 0;
    this.hp -= WIRE.dmg;
    this.lastHitAt = this.time;
    UI.flashDamage();
    Sound.play('hurt');
    UI.hud();
    if (this.hp <= 0) this.die(false, 'запутался в колючей проволоке');
  },

  // Кого боевики могут увидеть и подстрелить (вызывает хост)
  mobTargets() {
    const t = [];
    // h — рост «коробки» для честных пуль (v0.64): присел — цель ниже
    if (this.alive) t.push({ team: this.myTeam, pos: App.player.bodyPos(), eye: App.player.sneaking ? PLAYER.eyeSneak : PLAYER.eye, h: App.player.sneaking ? 1.55 : PLAYER.height });
    if (this.remote && this.remoteAlive && this.remote.visible)
      t.push({ team: this.enemyTeam(), pos: this.remote.bodyPos(), eye: this.remote.sneak ? PLAYER.eyeSneak : PLAYER.eye, h: this.remote.sneak ? 1.55 : PLAYER.height });
    // рядовые обеих команд — тоже цели
    for (const s of Soldiers.list) if (s.alive) t.push({ team: s.team, key: 'S' + s.id, sid: s.id, pos: s.view.root.position, eye: 1.55, h: 1.9 });
    return t;
  },

  // В нас попал боевик. from — где он стоит (толкнёт от него)
  mobShotMe(dmg, from, head) {
    if (!this.alive || (this.phase !== 'play' && this.phase !== 'solo')) return;
    if (Car.cur && Car.sheltered(this.myTeam, App.player.pos)) { Car.shot(Car.cur.kind, true, HELI.aiDmg); return; } // в летящем вертолёте — пуля в корпус (v1.56)
    if (head && this.time - (this.headMsgT || -9) > 3) { this.headMsgT = this.time; UI.feed('💥 Попали в голову!'); }
    this.hp -= dmg;
    this.lastHitAt = this.time;
    const P = App.player, v = P.vel;
    const away = new THREE.Vector3(P.pos.x - from.x, 0, P.pos.z - from.z).normalize().multiplyScalar(MOB.knockback);
    v.x += away.x; v.z += away.z;
    UI.flashDamage();
    Sound.play('hurt');
    UI.hud();
    if (this.hp > 0) return;
    this.die(false, this.single() ? 'убит вражеским бойцом' : 'убит боевиком'); // и в тренировке тоже по-честному (v0.53): вещи пропадают, без кровати — выбыл
  },

  // Боевик убит (team — кто убил). Награда — монетки
  mobKilled(team, coin, m) {
    const who = this.enemyName(m);
    if (this.single() && team === this.myTeam) this.kills++;
    if (team === this.myTeam && this.single()) UI.feed(`${who} убит`); // в одиночных миссиях за врагов не платят (v0.64)
    else if (team === this.myTeam) { this.give('coin', coin); Sound.play('coin'); UI.feed(this.free ? `${who} убит` : `${who} убит +${coin} 🪙`); UI.hud(); }
    else UI.feed(`${this.remoteName} убил боевика`);
  },

  // По нам попали
  takeHit(m) {
    if (!this.alive || this.phase !== 'play') return;
    this.hp -= m.dmg;
    this.lastHitAt = this.lastPvpAt = this.time;
    const v = App.player.vel;
    v.x = m.kx; v.z = m.kz; v.y = m.ky;
    App.player.onGround = false;
    UI.flashDamage();
    Sound.play('hurt');
    UI.hud();
    if (this.hp <= 0) this.die(true, 'убит');
  },

  die(byEnemy, how) {
    if (!this.alive) return;
    this.alive = false;
    Drone.lostLink(); // летал на дроне — он остаётся без пилота и падает
    Car.exit(true);   // сидел в машине — она остаётся стоять (катится, пока не встанет)
    if (this.single()) this.deaths++;
    UI.closeShop();
    UI.closeChest(); // то, что держали мышкой в окне, вернётся в инвентарь — и пропадёт вместе с ним
    Soldiers.closeOrders();
    const loot = { coin: Inv.count(this.inv, 'coin') };
    const final = !this.canRespawn(this.myTeam);
    const carried = this.beds[this.myTeam] && !MAP.beds[this.myTeam]; // кровать была в руках или в сундуке
    if (carried) { this.beds[this.myTeam] = false; Net.send({ t: 'bed', team: this.myTeam }); }
    this.inv = Inv.make(INV_SIZE); // всё пропадает (меч и пистолет тоже); сундук на базе — цел
    // магазины пустеют (иначе ствол из сундука после смерти был бы заряжен бесплатно)
    this.ammo = this.fullAmmo(0); this.reloadT = 0; App.player.hand.reloadK = 0; App.player.aiming = false;
    this.hp = PLAYER.maxHp;
    this.breaking = null;
    Net.send({ t: 'dead', final, byEnemy, loot: byEnemy ? loot : null, how });
    // камера — над своей базой
    const s = MAP.spawns[this.myTeam];
    App.player.spawnAt({ x: s.x, y: s.y + 8, z: s.z, yaw: s.yaw });
    App.player.pitch = -0.6;
    App.player.frozen = true;
    this.blackT = PLAYER.deathBlack; // резко — чёрный экран
    UI.setBlack(true);
    UI.setRespawn(0);
    if (final) {
      this.eliminated = true;
      UI.center('ТЫ ВЫБЫЛ', 3);
      UI.feed(carried ? `Ты ${how}, а кровать не стояла — ты выбываешь.` : `Ты ${how}. Кровати нет — ты выбываешь.`);
      if (this.phase === 'solo') { this.soloRestartT = SOLO_RESTART; UI.feed('Тренировка начнётся заново через несколько секунд'); }
      else if (Net.isHost) this.endMatch(this.enemyTeam());
    } else {
      this.respawnT = PLAYER.respawnTime;
      UI.feed(`Ты ${how}.` + (byEnemy && loot.coin ? ' Твои монетки забрал соперник.' : ''));
    }
    UI.hud();
  },

  respawn() {
    this.alive = true;
    this.hp = PLAYER.maxHp;
    App.player.spawnAt(this.spawnPoint());
    App.player.frozen = false;
    UI.setRespawn(0);
    this.blackT = 0; UI.setBlack(false);
    Net.send({ t: 'respawn' });
    Radio.say('died'); // база ворчит по рации
    UI.hud();
  },

  // ---------- Генераторы ----------
  runGenerators(dt) {
    if (this.free) return; // тестовый режим: генераторы стоят, монетки не нужны
    for (const g of this.gens) {
      if (g.count >= g.max) continue;
      g.t += dt;
      if (g.t >= g.every) { g.t = 0; g.count++; this.gensChanged = true; }
    }
  },

  pickup() {
    if (!this.alive || this.phase === 'countdown' || this.phase === 'end') return;
    const p = App.player.pos;
    this.gens.forEach((g, i) => {
      if (g.count <= 0) return;
      const dx = p.x - (g.x + 0.5), dz = p.z - (g.z + 0.5);
      if (Math.hypot(dx, dz) > PICKUP_RADIUS || Math.abs(p.y - g.y) > 1.5) return;
      const room = g.res === 'coin' ? Infinity : Inv.room(this.inv, g.res); // монетки — в кошелёк (без предела), прочее — сколько влезет
      if (room <= 0) {
        if (this.time - (this.fullT || -99) > 3) { this.fullT = this.time; UI.feed('Инвентарь полон'); }
        return;
      }
      if (Net.isHost) {
        const n = Math.min(g.count, room);
        this.give(g.res, n);
        g.count -= n; this.gensChanged = true;
        Sound.play('coin');
        UI.hud();
      } else if (this.time - this.pickT[i] > 0.5) {
        this.pickT[i] = this.time;
        Net.send({ t: 'pick', g: i, room: room === Infinity ? undefined : room }); // без room — хост отдаёт всё
      }
    });
  },

  makeGenVisuals() {
    this.genVis = MAP.gens.map((g) => {
      // монетка: плоский золотой цилиндр, крутится над генератором
      const cube = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 16), new THREE.MeshLambertMaterial({ color: 0xf2c230, emissive: 0xf2c230, emissiveIntensity: 0.35 }));
      cube.rotation.x = Math.PI / 2;
      cube.position.set(g.x + 0.5, g.y + 0.6, g.z + 0.5);
      App.scene.add(cube);
      const label = UI.textSprite('');
      label.position.set(g.x + 0.5, g.y + 1.25, g.z + 0.5);
      App.scene.add(label);
      return { cube, label, shown: -1 };
    });
  },

  updateGenVisuals(dt) {
    this.gens.forEach((g, i) => {
      const v = this.genVis[i];
      v.cube.visible = g.count > 0;
      v.cube.rotation.y += dt * 2;
      v.cube.position.y = g.y + 0.6 + Math.sin(this.time * 2 + i) * 0.08;
      if (v.shown !== g.count) { v.shown = g.count; UI.setTextSprite(v.label, g.count > 0 ? `×${g.count}` : ''); }
    });
  },

  // ---------- Закупки (v1.27: в планшете, B; торговца нет — покупки доставляются на склад у базы) ----------
  // v1.44 (владелец: «покупное ВСЕГДА на складе, в разгрузке ничего»): в руки покупка не попадает никогда, даже у склада.

  // ---------- Склад ломается и переносится (v1.55, владелец: «склад тоже можно сломать и перемещать») ----------
  // Держишь ЛКМ на складе DEPOT.breakTime секунд. Свой — в руки предметом 'depot' (вещи на складе целы, пока он в руках — закупок нет).
  // Чужой — его хозяин присылает вещи ('loot'), а сам склад пустым возвращается к их ангару. Офлайн у ботов склад пустой — просто пропадает.
  breakDepot(team, dt, first) {
    const dp = this.depots[team];
    if (team === this.myTeam && Inv.room(this.inv, 'depot') <= 0) {
      if (first) { Sound.play('deny'); UI.feed('Некуда положить склад — освободи ячейку'); }
      this.stopDepotBreak();
      return;
    }
    let b = this.depBreak;
    if (!b || b.team !== team) { this.stopDepotBreak(); b = this.depBreak = { team, f: 0, tick: 0 }; }
    b.f += dt / DEPOT.breakTime;
    dp.shake(0.3 + b.f);
    const c = { x: Math.floor(dp.pos.x), y: Math.floor(dp.pos.y), z: Math.floor(dp.pos.z) };
    if ((b.tick -= dt) <= 0) { // стук, взмах и пара щепок
      b.tick = 0.25;
      App.player.hand.swing();
      Sound.block('dig', B.PLANKS, c);
      this.spawnDebris(c.x, c.y, c.z, B.PLANKS, 2);
    }
    if (b.f < 1) return;
    this.depBreak = null;
    Sound.block('break', B.PLANKS, c);
    this.spawnDebris(c.x, c.y, c.z, B.PLANKS, 14);
    dp.hide();
    if (team === this.myTeam) { // свой — в руки
      Inv.add(this.inv, 'depot', 1);
      Net.send({ t: 'dep', team, up: 0 });
      UI.feed('Склад у тебя — поставь ПКМ на землю, где хочешь');
    } else if (this.single()) UI.feed('Склад врага разбит — там пусто');
    else { Net.send({ t: 'depBreak', team }); UI.feed('Ты разбил склад соперника!'); } // вещи пришлёт его хозяин
    UI.hud();
  },
  stopDepotBreak() {
    const b = this.depBreak;
    if (!b) return;
    const dp = this.depots[b.team];
    if (dp && dp.up) dp.place(dp.pos, dp.rot); // перестал трястись
    this.depBreak = null;
  },

  // Поставить свой склад: в пустую клетку (x,y,z) на твёрдый пол, рацией к тебе
  placeDepot(x, y, z) {
    const W = App.world, P = App.player, dp = this.depots[this.myTeam];
    if (!dp) return false;
    // поддон ~1.8×1.8 заходит в соседние клетки — вокруг на 3×3 и на 2 в высоту должно быть пусто (не в стену, не в кровать)
    let room = this.canPlaceAt(x, y, z) && W.solid(x, y - 1, z);
    for (let dx = -1; dx <= 1 && room; dx++)
      for (let dz = -1; dz <= 1 && room; dz++)
        if (W.solid(x + dx, y, z + dz) || W.solid(x + dx, y + 1, z + dz)) room = false;
    if (!room) {
      Sound.play('deny'); UI.feed('Складу нужна ровная земля и место вокруг');
      return false;
    }
    const p = { x: x + 0.5, y, z: z + 0.5 };
    if (Math.hypot(P.pos.x - p.x, P.pos.z - p.z) < 1.3) { Sound.play('deny'); UI.feed('Отойди — склад на тебя не встанет'); return false; } // поддон ~1.8×1.8
    const rot = Math.atan2(-(P.pos.x - p.x), -(P.pos.z - p.z));
    dp.place(p, rot);
    this.useHeld();
    P.hand.swing();
    Sound.block('place', B.PLANKS, { x, y, z });
    Net.send({ t: 'dep', team: this.myTeam, up: 1, p: [p.x, p.y, p.z], r: +rot.toFixed(3) });
    UI.feed('Склад стоит — покупки едут сюда');
    UI.hud();
    return true;
  },

  // Склад не стоит и его нет ни в руках, ни на мышке в окне (умер с ним, выпал) — он сам возвращается к ангару, вещи целы
  depotGuard() {
    const dp = this.depots[this.myTeam];
    if (!dp || dp.up || Inv.count(this.inv, 'depot') || (UI.cursor && UI.cursor.id === 'depot')) return;
    this.depotHome();
    UI.feed('Склад вернулся к ангару');
  },
  depotHome() {
    const dp = this.depots[this.myTeam];
    dp.home();
    Net.send({ t: 'dep', team: this.myTeam, up: 1, p: [dp.pos.x, dp.pos.y, dp.pos.z], r: +dp.rot.toFixed(3) });
  },

  // Место перед складом (на 2 блока туда, куда он смотрит) — там появляются купленные бойцы
  depotFront() {
    const dp = this.depots[this.myTeam];
    if (!dp || !dp.up) return null;
    const f = dp.facing(), s = dp.pos;
    return { x: s.x + f.x * 2, y: s.y, z: s.z + f.z * 2 };
  },

  // Сколько таких вещей у тебя: в руках и на складе
  have(id) { return Inv.count(this.inv, id) + Inv.count(this.depot, id); },

  // Можно ли купить товар i? Покупаем «на черновике»: возвращает либо причину отказа
  // { why: 'owned' | 'poor' | 'full', msg, line }, либо { inv, depot, id, cash } — какими станут руки и склад.
  // Одна проверка и для покупки, и для цвета плиток в планшете — чтобы они не расходились.
  planBuy(i) {
    const item = SHOP[i];
    // склад в руках (v1.55) — доставлять некуда; машины едут к базе — им склад не нужен
    const dp = this.depots[this.myTeam];
    if (!item.car && dp && !dp.up) return { why: 'nodepot', msg: DEPOT.name + ' не стоит — поставь его' };
    if (item.soldier) { // рядовой не ложится в инвентарь — он приходит сам (к складу). Лимита нет (решение владельца)
      const price = this.free ? 0 : item.cost.coin, coins = this.coins();
      return coins < price ? { why: 'poor', msg: `Не хватает ${price - coins} монеток`, line: 'poor' } : { soldier: true };
    }
    if (item.car) { // машина не в инвентарь — приезжает на базу (v0.81). Каждого вида — одна на игрока (v1.11: вездеход и пикап)
      if (Car.my[item.car]) return { why: 'owned', msg: CARS[item.car].name + ' у тебя уже есть', line: 'have' };
      const price = this.free ? 0 : item.cost.coin, coins = this.coins();
      return coins < price ? { why: 'poor', msg: `Не хватает ${price - coins} монеток`, line: 'poor' } : { car: true };
    }
    // «уже есть» — считаем и то, что лежит на складе
    if (item.gun && this.have(item.gun)) return { why: 'owned', msg: ITEMS[item.gun].name + ' у тебя уже есть', line: 'have' };
    if (item.give && item.give.binoc && this.have('binoc')) return { why: 'owned', msg: 'Бинокль у тебя уже есть', line: 'have' };
    if (item.give && item.give.chest && (MAP.chests[this.myTeam] || this.have('chest')))
      return { why: 'owned', msg: 'Сундук у тебя уже есть', line: 'have' };
    const price = this.free ? 0 : item.cost.coin, coins = this.coins();
    // Сначала проверяем место, потом деньги: если покупке негде лечь, честно пишем «нет места»,
    // даже когда и монеток мало (иначе игрок накопит, а купить всё равно не сможет).
    // Монетки снимаем заранее — вдруг их ячейка опустеет и как раз освободит место.
    const tmp = Inv.clone(this.inv);
    const fromCash = this.pay(price, tmp); // на черновике снимаются только ячейки, кошелёк — в buy()
    let id, n = 1;
    if (item.gun) id = item.gun;
    else { id = Object.keys(item.give)[0]; n = item.give[id]; }
    // всегда — доставка на склад (пачка только целиком)
    const dep = Inv.clone(this.depot);
    if (Inv.add(dep, id, n) > 0) return { why: 'full', msg: DEPOT.name + ' полон — забери вещи', line: 'full' };
    if (coins < price) return { why: 'poor', msg: `Не хватает ${price - coins} монеток`, line: 'poor' };
    return { inv: tmp, depot: dep, id, cash: fromCash };
  },

  buy(i) {
    const item = SHOP[i];
    if (!item || !this.alive) return;
    const plan = this.planBuy(i);
    if (plan.why) { UI.shopMsg(plan.msg); Radio.say(plan.line); UI.shopResult(i, false); Sound.play('deny'); return; }
    if (plan.soldier) {
      this.pay(item.cost.coin);
      Soldiers.buy(item.medic ? 'medic' : item.uav ? 'uav' : '', this.depotFront()); // появляется у склада
      UI.shopMsg((item.medic ? 'Медик' : item.uav ? 'Оператор БПЛА' : 'Рядовой') + ' ждёт у склада');
      Radio.say('buy');
      Sound.play('coin');
      UI.hud();
      UI.shopResult(i, true);
      return;
    }
    if (plan.car) {
      if (!Car.buy(item.car)) { UI.shopMsg(CARS[item.car].air ? 'У базы нет места для вертолёта' : 'У базы нет места для машины'); UI.shopResult(i, false); Sound.play('deny'); return; }
      this.pay(item.cost.coin);
      UI.shopMsg(CARS[item.car].name + ' ждёт у базы');
      UI.feed(CARS[item.car].name + ' ждёт у базы');
      Radio.say('buy');
      Sound.play('coin');
      UI.hud();
      UI.shopResult(i, true);
      return;
    }
    const id = plan.id;
    this.inv = plan.inv; // монетки из ячеек уже сняты на черновике
    this.depot.splice(0, this.depot.length, ...plan.depot); // склад меняем на месте — на него могут ссылаться (оператор БПЛА)
    this.cash -= plan.cash; // а часть из кошелька (бюджет офлайна / стартовые монетки) — здесь
    // v0.44 (решение владельца): пистолет и АК приходят с ПУСТЫМ магазином — патроны покупай отдельно.
    // РПГ одноразовая, её заряд один и перезарядки нет — она приходит заряженной.
    if (item.gun) this.ammo[id] = GUNS[id].rocket ? GUNS[id].mag : 0;
    const what = item.name + (item.count ? ' ×' + item.count : '');
    UI.shopMsg(what + ' — на складе');
    Radio.say(id === 'ammo' ? (Math.random() < 0.5 ? 'ammo' : 'buy') : id === 'rpg' ? 'rpg' : item.gun && Math.random() < 0.6 ? 'gun' : 'buy');
    Sound.play('coin');
    UI.hud();
    UI.shopResult(i, true);
  },

  // ---------- Сообщения по сети ----------
  onPeerJoin(id) {
    // к хосту подключился гость — ждём от него 'hello'
  },

  onPeerLeave(id) {
    // v1.54: идёт матч — не сбрасываем, ждём, что соперник вернётся (гость сам переподключается, хост ждёт)
    if (!Net.isHost || this.phase === 'play' || this.phase === 'countdown') {
      if (this.remote) this.remote.setVisible(false);
      if (Net.isHost) {
        UI.feed(`${this.remoteName || 'Соперник'} отключился — ждём, пока вернётся`);
        UI.lobby(`Код комнаты: <b>${Net.code}</b> — ${escapeHtml(this.remoteName || 'соперник')} отключился, ждём…`);
      } else {
        UI.feed('Связь с хостом пропала — переподключаюсь');
        UI.lobby('Связь пропала — переподключаюсь…');
        Net.retry();
      }
      return;
    }
    if (Net.isHost) {
      UI.feed(`${this.remoteName || 'Соперник'} отключился`);
      if (this.remote) { this.remote.dispose(); this.remote = null; }
      Soldiers.clearTeam(this.enemyTeam());
      this.phase = 'solo';
      App.player.frozen = false;
      this.alive = true; this.eliminated = false;
      UI.hideEnd();
      UI.setRespawn(0);
      UI.lobby(`Код комнаты: <b>${Net.code}</b> — ждём соперника…`);
      UI.hud();
    }
  },

  onMessage(from, m) {
    switch (m.t) {
      case 'hello': // гость представился (видит только хост)
        if (m.rid && m.rid === Resume.peerRid && this.phase !== 'solo') { // тот же гость вернулся — матч продолжается (v1.54)
          this.remoteBack(m);
          Net.send(this.backMsg());
          Resume.meet(!!m.fresh);
          if (m.out && this.phase === 'play') this.endMatch(this.myTeam); // выбыл, пока был без связи
          break;
        }
        Resume.peerRid = m.rid || '';
        this.remoteName = m.name;
        if (this.remote) this.remote.dispose();
        this.remote = new Avatar(App.scene, m.name, this.enemyTeam(), m.hat, m.face, m.suit, m.sk); // m.sk — скины гостя (v1.59); m.hat / m.face — что у гостя на голове и на лице (у старых версий нет — каска); гостю — команда, которую не выбрал хост
        UI.lobby(`Код комнаты: <b>${Net.code}</b> — против тебя: <b>${escapeHtml(m.name)}</b>`);
        Net.send(this.startMsg()); // free — тестовый режим хоста, гостю тоже; map — карта хоста; cash — стартовые монетки
        this.startMatch();
        break;
      case 'start': // хост начал матч (видит только гость)
        this.free = !!m.free; // тестовый режим решает хост (у старых версий поля нет — обычная игра)
        this.startCash = Math.max(0, m.cash | 0); // стартовые монетки тоже (у старых версий поля нет — 0)
        this.goal = m.goal === 'points' ? 'points' : 'beds'; // режим тоже решает хост (v1.60)
        if (!this.remote) { this.remoteName = m.hostName; this.remote = new Avatar(App.scene, m.hostName, this.enemyTeam(), m.hostHat, m.hostFace, m.hostSuit, m.hostSkins); }
        UI.lobby(`Комната <b>${Net.code}</b> — против тебя: <b>${escapeHtml(this.remoteName)}</b>`);
        this.startMatch();
        break;
      case 'back': // хост ответил вернувшемуся гостю (v1.54)
        this.remoteBack(m);
        if (m.phase === 'end' && this.phase !== 'end') this.endMatch(m.winner);
        Resume.meet(!!m.fresh);
        break;
      case 'sync': // соперник прислал свой мир (я вернулся после перезагрузки) — resume.js
        Resume.onSync(m);
        break;
      case 'pos':
        if (this.remote) { this.remote.setState(m); Cig.onNet(this.remote, m.cg); }
        break;
      case 'car': // где вездеход соперника (v0.81)
        Car.onNet(m, this.enemyTeam());
        break;
      case 'carHit': // соперник попал ракетой/дроном прямо в мою машину (v0.86) — сгорает, я в ней — тоже
        if (m.team === this.myTeam) Car.destroyMine(m.kd || (Car.cur ? Car.cur.kind : 'jeep'), true);
        break;
      case 'carShot': // соперник (или его рядовой) попал пулей в мой вертолёт (v1.56)
        if (m.team === this.myTeam) Car.shot(m.kd || 'heli', true, typeof m.d === 'number' ? m.d : 1); // d — доля пули (рядовой — HELI.aiDmg)
        break;
      case 'carWreck': // машина соперника сгорела — остов вот здесь (v0.86)
        Car.onWreck(m, this.enemyTeam());
        break;
      case 'gun': // соперник выстрелил: трассер из его ствола и звук (w — какой ствол, у старых версий нет — пистолет)
        if (this.remote) {
          const from = this.remote.muzzlePos();
          const end = new THREE.Vector3(m.e[0], m.e[1], m.e[2]);
          Mobs.tracer(from, end);
          this.remote.fire();
          Sound.play((GUNS[m.w] || GUN).sound, { x: from.x - 0.5, y: from.y - 0.5, z: from.z - 0.5 });
          Sound.bullet(from, end); // пролетела у головы — свист
        }
        break;
      case 'swing':
        if (this.remote) { this.remote.swing(); Sound.play('swing', { x: this.remote.target.x - 0.5, y: this.remote.target.y, z: this.remote.target.z - 0.5 }); }
        break;
      case 'block':
        if (m.b === 0) {
          const old = App.world.get(m.x, m.y, m.z);
          this.spawnDebris(m.x, m.y, m.z, old); Sound.block('break', old, m);
          App.world.set(m.x, m.y, m.z, B.AIR);
          if (old === B.CHEST) this.chestBroken(this.chestTeam(m.x, m.y, m.z), false);
        } else {
          App.world.set(m.x, m.y, m.z, m.b); Sound.block('place', m.b, m);
          if (m.b === B.CHEST) this.chestPlaced(this.enemyTeam(), m.x, m.y, m.z); // поставить сундук мог только соперник — он и хозяин
        }
        if (this.breaking && this.breaking.x === m.x && this.breaking.y === m.y && this.breaking.z === m.z) this.breaking = null;
        break;
      case 'bed':
        this.destroyBed(m.team, false);
        break;
      case 'bedTake': // соперник сломал свою кровать и унёс
        this.removeBedBlocks(m.team);
        UI.feed(`${this.remoteName} забрал свою кровать! Убьёшь его, пока она не стоит, — он выбывает`);
        UI.hud();
        break;
      case 'bedPut': // соперник поставил кровать на новое место
        this.putBedBlocks(m.team, m.c);
        Sound.block('place', App.world.get(...m.c[0]), { x: m.c[0][0], y: m.c[0][1], z: m.c[0][2] });
        UI.feed(`${this.remoteName} поставил кровать на новое место`);
        UI.hud();
        break;
      case 'rpg': // соперник выстрелил из РПГ — рисуем его ракету (столкновения считает он сам)
        this.spawnRocket(m.id, new THREE.Vector3(...m.p), new THREE.Vector3(...m.d).normalize(), new THREE.Vector3(...m.m), false);
        Sound.play('rocket', { x: m.m[0] - 0.5, y: m.m[1] - 0.5, z: m.m[2] - 0.5 });
        break;
      case 'fpv': // где его FPV-дрон (рисуем и слышим)
        Drone.onNet(m);
        break;
      case 'mn': // соперник поставил мину (p, tm) или снял (x) — v1.35
        Mines.onNet(m);
        break;
      case 'smk': // соперник бросил дымовую гранату (p, v) или она задымила (pop) — v0.84
        Smoke.onNet(m);
        break;
      case 'fpvHit': // соперник попал пулей в мой дрон (или шахед — у него SHAHED.hp попаданий)
        if (!Shahed.shotDown(m.id)) Drone.shotDown(m.id);
        break;
      case 'shd': // где его шахед (рисуем и слышим, v1.16)
        Shahed.onNet(m);
        break;
      case 'boom': { // его ракета (или дрон, или мина — v1.35) взорвалась: убираем её, рисуем взрыв, сносим те же блоки
        Drone.remove(m.id);
        Mines.remove(m.id);
        Smoke.remove(m.id); // осколочная граната (v1.58)
        Shahed.removeOther(m.id);
        const r = (this.rockets || []).find((q) => q.id === m.id);
        if (r) { App.scene.remove(r.m); this.rockets = this.rockets.filter((q) => q !== r); }
        this.boomFx(new THREE.Vector3(...m.p), m.c || [], !!m.big);
        break;
      }
      case 'hit':
        this.takeHit(m);
        break;
      case 'dead':
        this.remoteAlive = false;
        if (this.remote) this.remote.setVisible(false);
        if (m.loot && m.loot.coin) this.give('coin', m.loot.coin);
        UI.feed(m.byEnemy
          ? `${this.remoteName} ${m.how === 'убит' ? 'сражён' : 'сброшен в пустоту'} тобой!` + (m.loot && m.loot.coin ? ` +${m.loot.coin} 🪙` : '')
          : `${this.remoteName}: ${m.how}`);
        if (m.byEnemy && !m.final) Radio.say('kill'); // база хвалит по рации
        if (m.final) { UI.feed(`${this.remoteName} выбывает!`); if (Net.isHost) this.endMatch(this.myTeam); }
        UI.hud();
        break;
      case 'respawn':
        this.remoteAlive = true;
        if (this.remote) this.remote.setVisible(true);
        break;
      case 'gens':
        m.c.forEach((c, i) => { if (this.gens[i]) this.gens[i].count = c; });
        break;
      case 'pick': { // гость подобрал ресурсы (видит только хост)
        const g = this.gens[m.g];
        if (!g || g.count <= 0) return;
        const n = Math.min(g.count, m.room !== undefined ? m.room : g.count); // гостю — сколько у него влезет
        if (n <= 0) return;
        Net.send({ t: 'got', res: g.res, n });
        g.count -= n; this.gensChanged = true; this.gensSendT = 0;
        break;
      }
      case 'got':
        this.give(m.res, m.n);
        Sound.play('coin');
        break;
      case 'pts': // захват точек (v1.60): хост прислал, чьи точки, и монетки
        Points.onNet(m);
        break;
      case 'win':
        this.endMatch(m.team);
        break;
      case 'loot': // мы сломали сундук (или склад, w: 'depot') соперника — его хозяин прислал содержимое
        for (const it of m.items) if (ITEMS[it.id]) this.give(it.id, it.n);
        Sound.play('coin');
        UI.feed(m.w === 'depot' ? (m.items.length ? 'Ты разграбил склад соперника!' : 'Склад соперника был пуст') : 'Ты вытряхнул сундук соперника!');
        UI.hud();
        break;
      case 'dep': { // соперник унёс (up: 0) или поставил свой склад (v1.55)
        const dp = this.depots[m.team];
        if (!dp || m.team === this.myTeam) break;
        if (!m.up) { dp.hide(); UI.feed(`${this.remoteName} унёс свой склад`); }
        else dp.place({ x: m.p[0], y: m.p[1], z: m.p[2] }, m.r);
        break;
      }
      case 'depBreak': { // соперник разбил мой склад: вещи — ему, склад пустым — к ангару
        if (m.team !== this.myTeam) break;
        const dp = this.depots[this.myTeam];
        if (UI.chestCells === this.depot) UI.closeChest();
        const all = Inv.list(this.depot), bed = all.some((it) => it.id === 'bed');
        this.depot.splice(0, this.depot.length, ...Inv.make(DEPOT.size)); // на месте — на него ссылаются (оператор БПЛА)
        Net.send({ t: 'loot', w: 'depot', items: all.filter((it) => it.id !== 'bed' && it.id !== 'depot') });
        if (bed) { this.destroyBed(this.myTeam, false); Net.send({ t: 'bed', team: this.myTeam }); } // кровать лежала на складе — сломана
        if (dp) { dp.hide(); this.depotHome(); }
        UI.feed('Соперник разбил твой склад и забрал всё! Склад снова у ангара');
        Sound.play('deny');
        UI.hud();
        break;
      }
      // ----- боевики -----
      case 'mobs': // где они (шлёт хост)
        if (!Net.isHost) Mobs.applyState(m.s);
        break;
      case 'shot': { // боевик выстрелил (шлёт хост)
        Mobs.shotFx(m.i, m.e);
        const mob = Mobs.list[m.i];
        if (m.hit && m.sid !== undefined && m.sid !== null) { if (mob) Soldiers.hitByMob(m.sid, m.dmg, mob.view.root.position); }
        else if (m.hit && m.tgt === this.myTeam && mob) this.mobShotMe(m.dmg, mob.view.root.position);
        break;
      }
      case 'mhit': // гость ударил боевика (видит только хост)
        if (Net.isHost) Mobs.damage(m.i, m.dmg, this.enemyTeam(), m.f ? new THREE.Vector3(...m.f) : this.remote ? this.remote.root.position : null);
        break;
      case 'mdead': { // боевик убит (шлёт хост)
        const mob = Mobs.list[m.i];
        if (mob) { mob.alive = false; mob.view.setAlive(false); }
        this.mobKilled(m.by, m.coin);
        break;
      }
      // ----- рядовые (soldiers.js) -----
      case 'sol': // где рядовые соперника
        Soldiers.applyState(m.s);
        break;
      case 'sshot': // его рядовой выстрелил (может, в меня или в моего рядового)
        Soldiers.remoteShot(m);
        break;
      case 'shit': // соперник попал в моего рядового
        Soldiers.damage(m.id, m.dmg, m.f ? new THREE.Vector3(...m.f) : null, this.enemyTeam());
        break;
      case 'sdead': // его рядовой погиб
        Soldiers.remoteDead(m);
        break;
    }
  },
};

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
