// ============================================================
// game.js — ПРАВИЛА ИГРЫ
// Кровати, смерть и возрождение, удары, ресурсы, магазин,
// генераторы, победа + обмен сообщениями по сети.
//
// Кто что решает:
//  • каждый игрок сам двигает себя, сам ставит/ломает блоки и сам
//    считает своё здоровье (а сопернику сообщает, что случилось);
//  • хост (создатель комнаты) считает генераторы, ведёт боевиков (mobs.js) и объявляет победу.
// ============================================================

const Game = {
  phase: 'solo',      // 'solo' — один в комнате (тренировка), 'countdown', 'play', 'end'
  myTeam: 0,
  myName: 'Игрок',
  hp: PLAYER.maxHp,
  inv: null,
  slot: 0,
  alive: true,
  eliminated: false,
  respawnT: 0,
  beds: [true, true],
  gens: [],
  remote: null,        // Avatar соперника
  remoteName: '',
  remoteAlive: true,
  countdownT: 0,
  winner: -1,
  breaking: null,      // {x,y,z,t} — какой блок сейчас ломаем
  hitCd: 0,
  lastHitAt: -999,     // когда нас последний раз ранили (лечение начинается через 5 с)
  lastPvpAt: -999,     // когда нас последний раз ударил соперник (для засчитывания убийства от падения)
  regenT: 0,
  sendT: 0,
  gensSendT: 0, gensChanged: false,
  pickT: [],
  shopOpen: false,
  chestOpen: false,
  chest: null,        // что лежит в своём сундуке (хранится только у себя, смерть не трогает)
  traders: [],
  time: 0,

  // ---------- Запуск ----------
  init(name, team) {
    this.myName = name;
    this.myTeam = team;
    App.player.hand.setTeam(team);
    this.traders = MAP.shops.map((s, i) => new Trader(App.scene, s, i));
    Mobs.init(App.scene);
    this.makeGenVisuals();
    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
      new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6 }));
    App.scene.add(this.highlight);
    // «призрак» — полупрозрачный блок там, куда встанет новый блок
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(1.002, 1.002, 1.002),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: GHOST_OPACITY[0], depthWrite: false }));
    this.ghost.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 })));
    this.ghost.visible = false;
    this.ghostType = -1;
    App.scene.add(this.ghost);
    // трещины на блоке, который ломаем (картинка меняется по мере поломки)
    this.crackTex = crackTextures();
    this.crack = new THREE.Mesh(new THREE.BoxGeometry(1.006, 1.006, 1.006),
      new THREE.MeshBasicMaterial({ map: this.crackTex[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.crack.visible = false;
    App.scene.add(this.crack);
    this.particles = []; // кусочки сломанных блоков
    this.placeCd = 0;
    this.breakCd = 0;   // пауза после сломанного блока
    this.fill = null;   // {key, t} — какой призрак сейчас «проявляем» и сколько секунд держим кнопку
    this.resetRound();
    this.phase = 'solo'; // пока ждём соперника — можно собрать монетки и потренироваться
    UI.hud();
  },

  newInventory() { return { sword: -1, wool: 0, planks: 0, hard: 0, apple: 0, coin: 0, pick: 0, axe: 0, shears: 0 }; }, // пустые руки

  resetRound() {
    buildMap(App.world);
    this.beds = [true, true];
    this.gens = MAP.gens.map((g) => ({ ...g, ...GEN_TYPES[g.type], count: 0, t: 0 }));
    this.pickT = this.gens.map(() => 0);
    this.inv = this.newInventory();
    this.chest = this.newInventory();
    this.hp = PLAYER.maxHp;
    this.alive = true; this.eliminated = false; this.remoteAlive = true;
    this.winner = -1;
    this.breaking = null;
    Mobs.reset();
    App.player.spawnAt(MAP.spawns[this.myTeam]);
    if (this.remote) { this.remote.setVisible(true); this.remote.lastPos.set(0, 0, 0); }
  },

  // Хост и гость вызывают это одновременно по сообщению 'start'
  startMatch() {
    this.resetRound();
    this.phase = 'countdown';
    this.countdownT = COUNTDOWN;
    App.player.frozen = true;
    UI.closeShop();
    UI.closeChest();
    UI.hideEnd();
    UI.lobby('');
    UI.hud();
  },

  endMatch(winner) {
    if (this.phase === 'end') return;
    this.phase = 'end';
    this.winner = winner;
    App.player.frozen = true;
    if (Net.isHost) Net.send({ t: 'win', team: winner });
    UI.showEnd(winner === this.myTeam, winner);
  },

  enemyTeam() { return 1 - this.myTeam; },

  // ---------- Каждый кадр ----------
  update(dt) {
    this.time += dt;
    const P = App.player;
    this.hitCd = Math.max(0, this.hitCd - dt);

    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdownT);
      this.countdownT -= dt;
      if (Math.ceil(this.countdownT) !== before && this.countdownT > 0) UI.center(String(Math.ceil(this.countdownT)), 0.9);
      if (this.countdownT <= 0) { this.phase = 'play'; P.frozen = false; UI.center('В БОЙ!', 1.2); }
    }

    // смерть и возрождение
    if (!this.alive && !this.eliminated && this.phase === 'play') {
      this.respawnT -= dt;
      UI.setRespawn(Math.ceil(this.respawnT));
      if (this.respawnT <= 0) {
        if (this.beds[this.myTeam]) this.respawn();
        else { // кровать сломали, пока мы ждали возрождения — выбываем
          this.eliminated = true;
          UI.setRespawn(0);
          UI.center('ТЫ ВЫБЫЛ', 3);
          Net.send({ t: 'dead', final: true, byEnemy: false, loot: null, how: 'не смог возродиться — кровати нет' });
          if (Net.isHost) this.endMatch(this.enemyTeam());
        }
      }
    }

    // падение в пустоту
    if (this.alive && P.pos.y < VOID_Y) {
      if (this.phase === 'play') this.die(this.time - this.lastPvpAt < 10, 'упал в пустоту');
      else P.spawnAt(MAP.spawns[this.myTeam]);
    }

    // медленное лечение
    if (this.alive && this.hp < PLAYER.maxHp && this.time - this.lastHitAt > 5) {
      this.regenT += dt;
      if (this.regenT >= PLAYER.regenEvery) { this.regenT = 0; this.hp++; UI.hud(); }
    }

    this.interact(dt);
    if (Net.isHost && this.phase !== 'end' && this.phase !== 'countdown') { this.runGenerators(dt); Mobs.think(dt, this.mobTargets()); }
    Mobs.update(dt);
    this.pickup();
    this.updateGenVisuals(dt);
    this.updateParticles(dt);

    // сеть: шлём свою позицию
    this.sendT -= dt;
    if (this.sendT <= 0 && Net.peers.size) {
      this.sendT = 1 / NET_SEND_RATE;
      const r = (v) => Math.round(v * 100) / 100;
      Net.send({ t: 'pos', p: [r(P.pos.x), r(P.pos.y), r(P.pos.z)], yaw: r(P.yaw), pitch: r(P.pitch), sneak: P.sneaking, held: itemCode(this.heldItem()) });
    }
    if (Net.isHost && this.gensChanged && (this.gensSendT -= dt) <= 0) {
      this.gensSendT = 0.25; this.gensChanged = false;
      Net.send({ t: 'gens', c: this.gens.map((g) => g.count) });
    }
    Net.checkTimeouts();
    if (this.remote) this.remote.update(dt);
    const eye = App.player.eyePos();
    this.traders.forEach((tr, i) => {
      tr.friendly = i === this.myTeam;
      // не загораживает ли торговца стена (тогда его облачко с репликой не показываем)
      const to = new THREE.Vector3(tr.pos.x, tr.pos.y + 1.7, tr.pos.z).sub(eye), d = to.length();
      const wall = d < 16 && App.world.raycast(eye, to.normalize(), d);
      tr.seen = !wall || wall.dist >= d - 0.6;
      tr.update(dt, App.player.pos);
    });
  },

  // ---------- Удары, стройка, поломка ----------
  canAct() { return this.alive && this.phase !== 'countdown' && this.phase !== 'end' && Input.locked && !this.panelOpen(); },
  panelOpen() { return this.shopOpen || this.chestOpen; },

  interact(dt) {
    const P = App.player, W = App.world;
    this.highlight.visible = false;
    this.ghost.visible = false;
    this.crack.visible = false;
    this.placeCd = Math.max(0, this.placeCd - dt);
    const held = this.heldItem();
    P.hand.show(held);
    P.hand.setVisible(this.alive);
    if (!this.canAct()) { this.breaking = null; UI.setBreak(0); return; }

    const eye = P.eyePos(), dir = P.lookDir();
    const hit = W.raycast(eye, dir, PLAYER.reach);
    let enemyDist = this.remote && this.remoteAlive && this.remote.visible ? this.remote.rayHit(eye, dir, PLAYER.hitReach) : null;
    if (enemyDist !== null && hit && hit.dist < enemyDist) enemyDist = null; // блок ближе — бьём блок
    // боевик в прицеле (если он ближе блока и соперника)
    let mob = Mobs.rayHit(eye, dir, PLAYER.hitReach);
    if (mob && hit && hit.dist < mob.dist) mob = null;
    if (mob && enemyDist !== null) { if (mob.dist < enemyDist) enemyDist = null; else mob = null; }
    const fight = enemyDist !== null || mob !== null; // в прицеле тот, кого можно ударить
    // на какого торговца смотрим (если он ближе блока)
    let trader = -1, traderDist = Infinity;
    this.traders.forEach((tr, i) => {
      const d = tr.rayHit(eye, dir, PLAYER.reach);
      if (d !== null && d < traderDist && (!hit || d < hit.dist)) { trader = i; traderDist = d; }
    });

    // Куда встанет блок: ровно к грани блока под прицелом. Если так нельзя (прицел смотрит в пустоту
    // или в эту клетку мешаешь ты сам) — помощник ищет клетку для моста: под ногами по взгляду или у края.
    let place = null, assist = false;
    if (held && held.kind === 'block' && !fight && trader < 0) {
      // смотришь почти себе под ноги — режим моста: клетка впереди на уровне под ногами
      if (dir.y < BRIDGE_LOOK) { place = this.findBridgeAhead(dir); assist = !!place; }
      if (!place && hit) {
        const c = { x: hit.x + hit.nx, y: hit.y + hit.ny, z: hit.z + hit.nz };
        if (this.canPlaceAt(c.x, c.y, c.z)) { place = c; assist = false; }
      }
      if (!place) { place = this.findBridgeAhead(dir) || this.findBridgeCell(eye, dir); assist = !!place; }
    }
    // Призрак показывает клетку всегда. Блок НИЖЕ уровня ног (мост, блок под собой) проявляется,
    // если держать ПКМ VOID_PLACE_TIME секунд, — против супербыстрых мостов. Всё остальное — сразу.
    const slow = place && place.y < Math.floor(P.pos.y + 0.01);
    if (place) this.showGhost(place, held.type);
    if (hit && !assist) { this.highlight.visible = true; this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5); }

    // ЛКМ (и ПКМ) по торговцу или сундуку — открыть их
    if ((Input.mouseLeftPressed || Input.mouseRightPressed) && !fight && this.useStation(trader, hit)) return;

    // Кнопка «ставить»: с блоком в руке — ЛКМ (и ПКМ тоже). Соперник в прицеле — ЛКМ бьёт его (тогда place = null).
    const isBlock = held && held.kind === 'block';
    const useHeld = Input.mouseRight || (isBlock && Input.mouseLeft);
    const usePressed = Input.mouseRightPressed || (isBlock && Input.mouseLeftPressed);
    if (slow) {
      const key = place.x + ',' + place.y + ',' + place.z;
      if (useHeld) {
        if (!this.fill || this.fill.key !== key) this.fill = { key, t: 0 };
        this.fill.t += dt;
        const f = Math.min(1, this.fill.t / VOID_PLACE_TIME);
        this.ghost.material.opacity = GHOST_OPACITY[0] + (GHOST_OPACITY[1] - GHOST_OPACITY[0]) * f;
        UI.setBreak(f);
        if (f >= 1) { this.placeAt(place.x, place.y, place.z, HOTBAR[this.slot]); this.fill = null; }
        this.breaking = null;
        return; // кнопка занята стройкой — не бьём и не ломаем
      } else this.fill = null;
    } else {
      this.fill = null;
      // обычный блок — сразу по нажатию (зажал — ставит дальше сам)
      if (place && (usePressed || (useHeld && this.placeCd <= 0)))
        if (this.placeAt(place.x, place.y, place.z, HOTBAR[this.slot])) { this.placeCd = PLACE_REPEAT; P.hand.swing(); }
    }

    // ЛКМ — удар (с блоком в руке — только если в прицеле соперник или боевик)
    if (Input.mouseLeftPressed && (!isBlock || fight)) {
      P.hand.swing();
      Net.send({ t: 'swing' });
      if (enemyDist !== null && this.hitCd <= 0) this.attack(dir);
      else if (mob && this.hitCd <= 0) this.attackMob(mob.i);
      else if (!this.breaking) Sound.play('swing');
    }

    // зажатая ЛКМ — ломаем блок (с блоком в руке не ломаем — ЛКМ ставит; возьми меч/кулак/инструмент)
    this.breakCd -= dt;
    if (Input.mouseLeft && !isBlock && !fight && hit && this.canBreak(hit.x, hit.y, hit.z, Input.mouseLeftPressed)) {
      const b = this.breaking;
      if (!b || b.x !== hit.x || b.y !== hit.y || b.z !== hit.z) this.breaking = { x: hit.x, y: hit.y, z: hit.z, f: 0, tick: 0 };
      const type = W.get(hit.x, hit.y, hit.z), def = BLOCKS[type];
      if (this.breakCd <= 0) {
        // время: подходящий инструмент — быстрее, в воздухе — в AIR_BREAK_SLOW раз медленнее
        let need = def.time;
        if (held && held.kind === 'tool' && def.tool === held.tool) need /= TOOLS[held.tool].speed;
        if (!P.onGround) need *= AIR_BREAK_SLOW;
        this.breaking.f += dt / need;
        // каждые 0.2 с — стук, взмах и пара крошек
        if ((this.breaking.tick -= dt) <= 0) {
          this.breaking.tick = 0.2;
          P.hand.swing();
          Sound.block('dig', type, hit);
          this.spawnDebris(hit.x, hit.y, hit.z, type, 2, hit);
        }
      }
      UI.setBreak(this.breaking.f);
      this.showCrack(hit.x, hit.y, hit.z, this.breaking.f);
      if (this.breaking.f >= 1) {
        this.breakBlock(hit.x, hit.y, hit.z);
        this.breaking = null; UI.setBreak(0); this.crack.visible = false;
        this.breakCd = BREAK_DELAY;
      }
    } else { this.breaking = null; UI.setBreak(0); }

    // ПКМ — съесть яблоко
    if (Input.mouseRightPressed && HOTBAR[this.slot] === 'apple') this.eatApple();
  },

  // Есть ли у клетки сосед-блок (ставить можно только «прилепив» к другому блоку)
  touchesBlock(x, y, z) {
    const W = App.world;
    return W.solid(x + 1, y, z) || W.solid(x - 1, y, z) || W.solid(x, y + 1, z) ||
           W.solid(x, y - 1, z) || W.solid(x, y, z + 1) || W.solid(x, y, z - 1);
  },

  // Мост вперёд: если смотрим вниз, ищем пустую клетку на уровне под ногами
  // по направлению взгляда (или прямо под собой, если смотрим строго вниз)
  findBridgeAhead(dir) {
    if (dir.y > -0.35) return null;
    const p = App.player.pos, y = Math.floor(p.y + 0.01) - 1;
    const len = Math.hypot(dir.x, dir.z);
    const hx = len > 0.05 ? dir.x / len : 0, hz = len > 0.05 ? dir.z / len : 0;
    for (let k = 0; k <= 2.5; k += 0.1) {
      const x = Math.floor(p.x + hx * k), z = Math.floor(p.z + hz * k);
      if (this.canPlaceAt(x, y, z) && this.touchesBlock(x, y, z)) return { x, y, z };
    }
    return null;
  },

  // Ищем клетку для моста: идём по лучу взгляда и берём пустую клетку, у которой есть сосед-блок.
  // Сначала — клетки ниже уровня ног (это и есть мост / блок под собой), иначе любую подходящую.
  findBridgeCell(eye, dir) {
    const footY = Math.floor(App.player.pos.y + 0.01);
    let first = null, seen = '';
    for (let t = 0.3; t <= PLAYER.reach; t += 0.05) {
      const x = Math.floor(eye.x + dir.x * t), y = Math.floor(eye.y + dir.y * t), z = Math.floor(eye.z + dir.z * t);
      const key = x + ',' + y + ',' + z;
      if (key === seen) continue;
      seen = key;
      if (!this.canPlaceAt(x, y, z) || !this.touchesBlock(x, y, z)) continue;
      if (y < footY) return { x, y, z };
      if (!first) first = { x, y, z };
    }
    return first;
  },

  showGhost(c, type) {
    if (this.ghostType !== type) {
      this.ghostType = type;
      this.ghost.material.map = ItemMeshes.tileMaterial(BLOCKS[type].tiles[1]).map;
      this.ghost.material.needsUpdate = true;
    }
    this.ghost.position.set(c.x + 0.5, c.y + 0.5, c.z + 0.5);
    this.ghost.material.opacity = GHOST_OPACITY[0];
    this.ghost.visible = true;
  },

  // Клик по торговцу (магазин) или сундуку (хранилище). true — клик «потрачен» на них
  useStation(trader, hit) {
    if (trader >= 0) {
      if (trader === this.myTeam) UI.openShop(true);
      else this.traders[trader].react('enemy');
      return true;
    }
    if (hit && App.world.get(hit.x, hit.y, hit.z) === B.CHEST) {
      const own = MAP.chests[this.myTeam];
      if (own.x === hit.x && own.y === hit.y && own.z === hit.z) UI.openChest();
      else Sound.play('deny');
      return true;
    }
    return false;
  },

  heldItem() {
    const item = HOTBAR[this.slot];
    if (item === 'sword') return this.inv.sword >= 0 ? { kind: 'sword', tier: this.inv.sword } : null;
    if (this.inv[item] <= 0) return null;
    if (TOOLS[item]) return { kind: 'tool', tool: item };
    if (item === 'apple') return { kind: 'apple' };
    return { kind: 'block', type: this.blockOf(item) };
  },

  blockOf(item) {
    return item === 'wool' ? TEAMS[this.myTeam].wool : item === 'planks' ? B.PLANKS : B.HARD;
  },

  canBreak(x, y, z, tell) {
    const team = bedTeam(App.world.get(x, y, z));
    if (team >= 0) {
      if (team === this.myTeam) { if (tell) Sound.play('deny'); return false; }
      return true;
    }
    return App.world.isPlaced(x, y, z); // ломать можно только то, что поставили игроки
  },

  breakBlock(x, y, z) {
    const team = bedTeam(App.world.get(x, y, z));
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
    for (const [x, y, z] of MAP.beds[team]) { this.spawnDebris(x, y, z, App.world.get(x, y, z)); App.world.set(x, y, z, B.AIR); }
    if (this.traders[team]) this.traders[team].react('bed');
    Sound.play('bed');
    if (team === this.myTeam) UI.center('ТВОЯ КРОВАТЬ РАЗРУШЕНА!', 2.5);
    else UI.feed(byMe ? 'Ты сломал вражескую кровать!' : `Кровать команды «${TEAMS[team].name}» разрушена`);
    UI.hud();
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
    for (const s of MAP.shops) if (Math.floor(s.x) === x && Math.floor(s.z) === z && y >= s.y && y < s.y + 2) return false; // в торговца нельзя
    // нельзя закрывать генераторы
    for (const g of this.gens) if (g.x === x && g.z === z && (y === g.y || y === g.y + 1)) return false;
    return true;
  },

  // Поставить блок из ячейки item ('wool' / 'planks' / 'hard'). true — поставили
  placeAt(x, y, z, item) {
    if (!(this.inv[item] > 0) || !this.canPlaceAt(x, y, z)) return false;
    const type = this.blockOf(item);
    App.world.set(x, y, z, type, true);
    this.inv[item]--;
    App.player.hand.swing();
    Sound.block('place', type, { x, y, z });
    Net.send({ t: 'block', x, y, z, b: type });
    UI.hud();
    return true;
  },

  // старый способ: поставить к грани блока, в который попал луч
  placeBlock(hit, item) { return this.placeAt(hit.x + hit.nx, hit.y + hit.ny, hit.z + hit.nz, item); },

  eatApple() {
    if (this.inv.apple <= 0 || this.hp >= PLAYER.maxHp) return;
    this.inv.apple--;
    this.hp = Math.min(PLAYER.maxHp, this.hp + APPLE_HEAL);
    App.player.hand.swing();
    Sound.play('eat');
    UI.hud();
  },

  // Сила нашего удара: меч или кулак, в падении — критический (×1.5)
  hitDamage() {
    const P = App.player;
    const dmg = this.inv.sword >= 0 ? SWORDS[this.inv.sword].dmg : PLAYER.fistDmg;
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

  // Ударили боевика. Его здоровье считает хост: гость шлёт ему 'mhit'
  attackMob(i) {
    const { dmg } = this.hitDamage();
    this.hitCd = PLAYER.hitCooldown;
    Sound.play('hit');
    if (Net.isHost) Mobs.damage(i, dmg, this.myTeam, App.player.pos);
    else { Net.send({ t: 'mhit', i, dmg }); Mobs.list[i].view.hurt(); }
  },

  // Кого боевики могут увидеть и подстрелить (вызывает хост)
  mobTargets() {
    const t = [];
    if (this.alive) t.push({ team: this.myTeam, pos: App.player.pos, eye: App.player.sneaking ? PLAYER.eyeSneak : PLAYER.eye });
    if (this.remote && this.remoteAlive && this.remote.visible)
      t.push({ team: this.enemyTeam(), pos: this.remote.root.position, eye: this.remote.sneak ? PLAYER.eyeSneak : PLAYER.eye });
    return t;
  },

  // В нас попал боевик. from — где он стоит (толкнёт от него)
  mobShotMe(dmg, from) {
    if (!this.alive || (this.phase !== 'play' && this.phase !== 'solo')) return;
    this.hp -= dmg;
    this.lastHitAt = this.time;
    const P = App.player, v = P.vel;
    const away = new THREE.Vector3(P.pos.x - from.x, 0, P.pos.z - from.z).normalize().multiplyScalar(MOB.knockback);
    v.x += away.x; v.z += away.z;
    UI.flashDamage();
    Sound.play('hurt');
    UI.hud();
    if (this.hp > 0) return;
    if (this.phase === 'play') this.die(false, 'убит боевиком');
    else { this.hp = PLAYER.maxHp; P.spawnAt(MAP.spawns[this.myTeam]); UI.center('ТЕБЯ ПОДСТРЕЛИЛИ', 1.5); UI.hud(); } // тренировка — просто домой
  },

  // Боевик убит (team — кто убил). Награда — монетки
  mobKilled(team, coin) {
    if (team === this.myTeam) { this.inv.coin += coin; Sound.play('coin'); UI.feed(`Боевик убит +${coin} 🪙`); UI.hud(); }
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
    const loot = { coin: this.inv.coin };
    const final = !this.beds[this.myTeam];
    const tools = { pick: this.inv.pick, axe: this.inv.axe, shears: this.inv.shears };
    this.inv = Object.assign(this.newInventory(), tools); // инструменты остаются навсегда
    this.hp = PLAYER.maxHp;
    this.breaking = null;
    UI.closeShop();
    UI.closeChest();
    Net.send({ t: 'dead', final, byEnemy, loot: byEnemy ? loot : null, how });
    // камера — над своей базой
    const s = MAP.spawns[this.myTeam];
    App.player.spawnAt({ x: s.x, y: s.y + 8, z: s.z, yaw: s.yaw });
    App.player.pitch = -0.6;
    App.player.frozen = true;
    if (final) {
      this.eliminated = true;
      UI.center('ТЫ ВЫБЫЛ', 3);
      UI.feed(`Ты ${how}. Кровати нет — ты выбываешь.`);
      if (Net.isHost) this.endMatch(this.enemyTeam());
    } else {
      this.respawnT = PLAYER.respawnTime;
      UI.feed(`Ты ${how}.` + (byEnemy && loot.coin ? ' Твои монетки забрал соперник.' : ''));
    }
    UI.hud();
  },

  respawn() {
    this.alive = true;
    this.hp = PLAYER.maxHp;
    App.player.spawnAt(MAP.spawns[this.myTeam]);
    App.player.frozen = false;
    UI.setRespawn(0);
    Net.send({ t: 'respawn' });
    UI.hud();
  },

  // ---------- Генераторы ----------
  runGenerators(dt) {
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
      if (Net.isHost) {
        this.inv[g.res] += g.count;
        g.count = 0; this.gensChanged = true;
        Sound.play('coin');
        UI.hud();
      } else if (this.time - this.pickT[i] > 0.5) {
        this.pickT[i] = this.time;
        Net.send({ t: 'pick', g: i });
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

  // ---------- Магазин ----------
  nearShop() {
    const s = MAP.shops[this.myTeam], p = App.player.pos;
    return Math.hypot(p.x - s.x, p.z - s.z) < SHOP_RADIUS && Math.abs(p.y - s.y) < 2;
  },
  nearChest() {
    const s = MAP.chests[this.myTeam], p = App.player.pos;
    return Math.hypot(p.x - (s.x + 0.5), p.z - (s.z + 0.5)) < SHOP_RADIUS && Math.abs(p.y - s.y) < 2;
  },

  // ---------- Сундук: переложить всё одного вида туда или обратно ----------
  chestMove(id, toChest) {
    const from = toChest ? this.inv : this.chest, to = toChest ? this.chest : this.inv;
    if (!from[id]) return;
    to[id] += from[id];
    from[id] = 0;
    UI.renderChest();
    UI.hud();
  },
  chestMoveAll(toChest) { for (const it of CHEST_ITEMS) this.chestMove(it.id, toChest); },

  buy(i) {
    const item = SHOP[i];
    if (!item || !this.alive) return;
    const tr = this.traders[this.myTeam];
    const no = (msg, line) => { UI.shopMsg(msg); tr.react(line); UI.shopResult(i, false); Sound.play('deny'); };
    if (item.sword !== undefined && this.inv.sword >= item.sword) return no('У тебя уже меч не хуже', 'sword');
    if (item.tool && this.inv[item.tool]) return no('Это у тебя уже есть', 'have');
    for (const r in item.cost) if (this.inv[r] < item.cost[r]) return no(`Не хватает ${item.cost[r] - this.inv[r]} монеток`, 'poor');
    for (const r in item.cost) this.inv[r] -= item.cost[r];
    if (item.give) for (const r in item.give) this.inv[r] += item.give[r];
    if (item.sword !== undefined) { this.inv.sword = item.sword; this.slot = 0; }
    if (item.tool) this.inv[item.tool] = 1;
    UI.shopMsg('Куплено: ' + item.name + (item.count ? ' ×' + item.count : ''));
    tr.react('buy');
    Sound.play('coin');
    UI.hud();
    UI.shopResult(i, true);
  },

  // ---------- Сообщения по сети ----------
  onPeerJoin(id) {
    // к хосту подключился гость — ждём от него 'hello'
  },

  onPeerLeave(id) {
    if (Net.isHost) {
      UI.feed(`${this.remoteName || 'Соперник'} отключился`);
      if (this.remote) { this.remote.dispose(); this.remote = null; }
      this.phase = 'solo';
      App.player.frozen = false;
      this.alive = true; this.eliminated = false;
      UI.hideEnd();
      UI.setRespawn(0);
      UI.lobby(`Код комнаты: <b>${Net.code}</b> — ждём соперника…`);
      UI.hud();
    } else {
      UI.fatal('Хост вышел из игры или связь пропала.');
    }
  },

  onMessage(from, m) {
    switch (m.t) {
      case 'hello': // гость представился (видит только хост)
        this.remoteName = m.name;
        if (this.remote) this.remote.dispose();
        this.remote = new Avatar(App.scene, m.name, 1);
        UI.lobby(`Код комнаты: <b>${Net.code}</b> — против тебя: <b>${escapeHtml(m.name)}</b>`);
        Net.send({ t: 'start', hostName: this.myName });
        this.startMatch();
        break;
      case 'start': // хост начал матч (видит только гость)
        if (!this.remote) { this.remoteName = m.hostName; this.remote = new Avatar(App.scene, m.hostName, 0); }
        UI.lobby(`Комната <b>${Net.code}</b> — против тебя: <b>${escapeHtml(this.remoteName)}</b>`);
        this.startMatch();
        break;
      case 'pos':
        if (this.remote) this.remote.setState(m);
        break;
      case 'swing':
        if (this.remote) { this.remote.swing(); Sound.play('swing', { x: this.remote.target.x - 0.5, y: this.remote.target.y, z: this.remote.target.z - 0.5 }); }
        break;
      case 'block':
        if (m.b === 0) {
          const old = App.world.get(m.x, m.y, m.z);
          this.spawnDebris(m.x, m.y, m.z, old); Sound.block('break', old, m);
          App.world.set(m.x, m.y, m.z, B.AIR);
        } else { App.world.set(m.x, m.y, m.z, m.b, true); Sound.block('place', m.b, m); }
        if (this.breaking && this.breaking.x === m.x && this.breaking.y === m.y && this.breaking.z === m.z) this.breaking = null;
        break;
      case 'bed':
        this.destroyBed(m.team, false);
        break;
      case 'hit':
        this.takeHit(m);
        break;
      case 'dead':
        this.remoteAlive = false;
        if (this.remote) this.remote.setVisible(false);
        if (m.loot && m.loot.coin) this.inv.coin += m.loot.coin;
        UI.feed(m.byEnemy
          ? `${this.remoteName} ${m.how === 'убит' ? 'сражён' : 'сброшен в пустоту'} тобой!` + (m.loot && m.loot.coin ? ` +${m.loot.coin} 🪙` : '')
          : `${this.remoteName}: ${m.how}`);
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
        Net.send({ t: 'got', res: g.res, n: g.count });
        g.count = 0; this.gensChanged = true; this.gensSendT = 0;
        break;
      }
      case 'got':
        this.inv[m.res] += m.n;
        Sound.play('coin');
        UI.hud();
        break;
      case 'win':
        this.endMatch(m.team);
        break;
      // ----- боевики -----
      case 'mobs': // где они (шлёт хост)
        if (!Net.isHost) Mobs.applyState(m.s);
        break;
      case 'shot': { // боевик выстрелил (шлёт хост)
        Mobs.shotFx(m.i, m.e);
        const mob = Mobs.list[m.i];
        if (m.hit && m.tgt === this.myTeam && mob) this.mobShotMe(m.dmg, mob.view.root.position);
        break;
      }
      case 'mhit': // гость ударил боевика (видит только хост)
        if (Net.isHost) Mobs.damage(m.i, m.dmg, this.enemyTeam(), this.remote ? this.remote.root.position : null);
        break;
      case 'mdead': { // боевик убит (шлёт хост)
        const mob = Mobs.list[m.i];
        if (mob) { mob.alive = false; mob.view.setAlive(false); }
        this.mobKilled(m.by, m.coin);
        break;
      }
    }
  },
};

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
