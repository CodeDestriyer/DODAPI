// ============================================================
// Мины (v1.35, просьба владельца: «на мине подрывается машинка и умирает боец, наступая»). Числа — MINE в config.js.
//   Mines.place(hit)       — поставить мину из руки на верх блока под прицелом (ПКМ, зовёт game.js)
//   Mines.update(dt)       — взвод, падение (сломали блок под ней), какая машина наехала
//   Mines.ban(map, team)   — клетки своих мин — рядовым туда нельзя (soldiers.js, поиск пути)
//   Mines.shot(mn)         — попал пулей (Game.shoot): MINE.shots попаданий — обезврежена
//   Mines.rayHit(o, d, m)  — на какую мину смотрю (снять — держать ЛКМ, game.js)
//   Mines.chain(at, R)     — взрыв рядом подрывает мины (зовёт Game.rocketBoom)
//   Mines.onNet(m)         — сообщение 'mn': поставил { id, p, tm } или снял { id, x: 1 }
// Мины знают оба игрока. Срабатывает под машиной (вся ширина — v1.48) и под человеком (v1.51). Проверяет хозяин того,
// кто наступил/наехал: я — себя, своих рядовых, свои машины, ботов (хост). Он же взрывает: Game.rocketBoom шлёт сопернику обычный 'boom' с номером мины
// (у соперника мина пропадает в обработчике 'boom'). Номера — из той же серии, что у ракет и дронов.
// ============================================================
const Mines = {
  list: [],       // { id, team, x, y, z, armAt, m (модель), dig (0..1 — сколько сняли) }
  pending: [],    // подорванные взрывом рядом: { id, t } — взорвутся через t секунд (цепочкой, не все разом)
  defusing: null, // какую мину сейчас снимаю
  checkT: 0,

  // ---------- модель: оливковый «блин», утопленный в землю, сверху тёмный взрыватель ----------
  // Свои и чужие выглядят одинаково (v1.36, владелец: «убери флажок») — где свои, помни сам
  model() {
    const g = new THREE.Group(), lam = (c) => new THREE.MeshLambertMaterial({ color: c });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.09, 12), lam(0x4a4f2e));
    body.position.y = 0.015; g.add(body);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 8), lam(0x24261f));
    cap.position.y = 0.075; g.add(cap);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.012, 12), lam(0x3a3e24));
    rim.position.y = 0.062; g.add(rim);
    g.rotation.y = Math.random() * Math.PI;
    return g;
  },

  add(id, team, x, y, z, armIn) {
    if (this.list.some((q) => q.id === id)) return;
    const m = this.model();
    m.position.set(x, y - 0.03, z); // чуть утоплена
    App.scene.add(m);
    this.list.push({ id, team, x, y, z, armAt: Game.time + armIn, m, dig: 0 });
  },

  remove(id) {
    const i = this.list.findIndex((q) => q.id === id);
    if (i < 0) return null;
    const mn = this.list[i];
    App.scene.remove(mn.m);
    this.list.splice(i, 1);
    if (this.defusing === mn) this.defusing = null;
    return mn;
  },

  // ---------- поставить из руки (ПКМ). hit — блок под прицелом (World.raycast). true — поставили ----------
  place(hit) {
    const G = Game, s = G.inv[G.slot];
    if (!s || s.id !== 'mine' || !hit || hit.ny !== 1) return false; // только на верх блока
    const W = App.world, t = W.get(hit.x, hit.y, hit.z);
    if (!W.block(hit.x, hit.y, hit.z) || W.get(hit.x, hit.y + 1, hit.z) !== B.AIR) { Sound.play('deny'); return false; }
    const x = hit.x + 0.5, z = hit.z + 0.5, y = hit.y + blockHeight(t);
    if (this.list.some((q) => Math.hypot(q.x - x, q.z - z) < 0.6 && Math.abs(q.y - y) < 0.5)) { Sound.play('deny'); return false; } // тут уже есть
    if (--s.n <= 0) G.inv[G.slot] = null;
    const id = (G.myTeam + 1) * 100000 + (G.rocketSeq = (G.rocketSeq || 0) + 1);
    this.add(id, G.myTeam, x, y, z, MINE.arm);
    App.player.hand.swing();
    Sound.play('mine', { x: x - 0.5, y: y - 0.5, z: z - 0.5 });
    const r = (v) => Math.round(v * 100) / 100;
    Net.send({ t: 'mn', id, tm: G.myTeam, p: [r(x), r(y), r(z)] });
    UI.hud();
    return true;
  },

  // ---------- на какую мину смотрю: луч против коробки вокруг мины → { mn, dist } или null ----------
  rayHit(o, d, maxDist) {
    let best = null;
    for (const mn of this.list) {
      const lo = [mn.x - 0.24, mn.y - 0.05, mn.z - 0.24], hi = [mn.x + 0.24, mn.y + 0.14, mn.z + 0.24];
      const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z];
      let t0 = 0, t1 = maxDist;
      for (let k = 0; k < 3 && t0 <= t1; k++) {
        if (Math.abs(D[k]) < 1e-9) { if (O[k] < lo[k] || O[k] > hi[k]) t0 = Infinity; continue; }
        let a = (lo[k] - O[k]) / D[k], b = (hi[k] - O[k]) / D[k];
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      }
      if (t0 <= t1 && (!best || t0 < best.dist)) best = { mn, dist: t0 };
    }
    return best;
  },

  // ---------- снимаю мину (держу ЛКМ, зовёт game.js каждый кадр). Сняли — в руки (не влезло — пропала) ----------
  defuse(mn, dt) {
    if (this.defusing !== mn) { if (this.defusing) this.defusing.dig = 0; this.defusing = mn; mn.dig = 0; mn.tick = 0; }
    mn.dig += dt / MINE.defuse;
    mn.m.position.y = mn.y - 0.03 + 0.12 * mn.dig;  // вытаскиваю из земли
    mn.m.rotation.z = Math.sin(Game.time * 30) * 0.03 * mn.dig;
    if ((mn.tick -= dt) <= 0) { mn.tick = 0.35; App.player.hand.swing(); Sound.play('click', { x: mn.x - 0.5, y: mn.y - 0.5, z: mn.z - 0.5 }); }
    if (mn.dig < 1) return;
    this.remove(mn.id);
    Net.send({ t: 'mn', id: mn.id, x: 1 });
    Sound.play('mine');
    Game.give('mine', 1);
    UI.hud();
  },
  stopDefuse() {
    const mn = this.defusing;
    if (!mn) return;
    mn.dig = 0; mn.m.position.y = mn.y - 0.03; mn.m.rotation.z = 0;
    this.defusing = null;
  },

  // ---------- каждый кадр ----------
  update(dt) {
    if (!this.list.length && !this.pending.length) return;
    // подорванные взрывом рядом — с маленькой задержкой, цепочкой
    // (сначала вынимаем подошедшие: взрыв сам добавляет в pending соседей — их нельзя потерять)
    const due = [];
    this.pending = this.pending.filter((q) => (q.t -= dt) > 0 || (due.push(q), false));
    for (const q of due) {
      const mn = this.list.find((m) => m.id === q.id);
      if (mn) this.explode(mn, null);
    }
    // сломали блок под миной — падает на следующий твёрдый (раз в 0.25 с, мин немного)
    if ((this.checkT -= dt) <= 0) {
      this.checkT = 0.25;
      const W = App.world;
      for (const mn of this.list) {
        const bx = Math.floor(mn.x), bz = Math.floor(mn.z);
        let by = Math.ceil(mn.y) - 1;
        if (W.block(bx, by, bz)) continue;
        while (by > 0 && !W.block(bx, by, bz)) by--;
        mn.y = by + blockHeight(W.get(bx, by, bz));
        mn.m.position.y = mn.y - 0.03;
      }
    }
    if (!Game.fighting()) return;
    // кто наступил или наехал — проверяю только своё (чужое проверяет соперник)
    for (const mn of this.list.slice()) {
      if (Game.time < mn.armAt || mn.dig > 0) continue; // ещё не взвелась / её как раз снимают
      const v = this.victim(mn);
      if (v) this.explode(mn, v);
    }
  },

  // какая из моих машин наехала на мину mn → { car: вид } или null. Пешком не срабатывает (v1.37).
  // Под всей шириной машины, от колёс до колёс (v1.48: между колёс ровно блок — прямо на мину проезжали мимо)
  // v1.51 (владелец: «и под человеком»): снова и пешком — я, мои рядовые, боты (их считает хост) погибают сразу
  victim(mn) {
    const near = (p) => (p.x - mn.x) ** 2 + (p.z - mn.z) ** 2 < MINE.step * MINE.step && p.y - mn.y > -0.3 && p.y - mn.y < 0.5;
    if (Game.alive && !Car.inCar() && !Drone.piloting() && near(App.player.pos)) return { me: true };
    for (const s of Soldiers.list) if (s.mine && s.alive && !s.ride && near(s.body.pos)) return { sol: s };
    if (Net.isHost) for (let i = 0; i < Mobs.list.length; i++) { const m = Mobs.list[i]; if (m.alive && near(m)) return { mob: i }; }
    for (const c of Car.mine()) {
      if (Car.spec(c).air) continue; // вертолёт (v1.56) колёсами по минам не катается
      if (Math.abs(c.speed) < MINE.carSpeed || Math.abs(c.pos.y - mn.y) > 0.7) continue;
      const dx = mn.x - c.pos.x, dz = mn.z - c.pos.z, co = Math.cos(c.yaw), si = Math.sin(c.yaw);
      const lx = dx * co - dz * si, lz = dx * si + dz * co, ax = Car.spec(c).axle;
      if (Math.abs(lx) < Car.wid(c) / 2 + MINE.edge && Math.abs(lz) < ax + MINE.wheelLen) return { car: c.kind };
    }
    return null;
  },

  // попал пулей (зовёт Game.shoot): MINE.shots попаданий — мина сломана, не взрывается, пропадает у обоих
  shot(mn) {
    mn.hits = (mn.hits || 0) + 1;
    const at = new THREE.Vector3(mn.x, mn.y + 0.05, mn.z), bx = Math.floor(mn.x), by = Math.ceil(mn.y) - 1, bz = Math.floor(mn.z);
    const t = App.world.get(bx, by, bz);
    if (t) Game.spawnDebris(bx, by, bz, t, 2);
    Sound.play('clink', { x: mn.x - 0.5, y: mn.y - 0.5, z: mn.z - 0.5 });
    UI.hitMarker(false);
    if (mn.hits < MINE.shots) { mn.m.rotation.z = (Math.random() - 0.5) * 0.5; return; } // сдвинулась от удара
    this.remove(mn.id);
    Net.send({ t: 'mn', id: mn.id, x: 1 });
    Game.puff(at, 0.35, 0x8a8a86, 0.6, 2);
    Sound.play('mine', { x: mn.x - 0.5, y: mn.y - 0.5, z: mn.z - 0.5 });
  },

  // ---------- взрыв (только у того, кто подорвал). v — кто наступил/наехал (погибает сразу) или null (подорвали взрывом) ----------
  explode(mn, v) {
    this.remove(mn.id);
    const at = new THREE.Vector3(mn.x, mn.y + 0.2, mn.z), G = Game;
    const byEnemy = mn.team !== G.myTeam, how = 'подорвался на мине';
    if (v && v.me) {
      G.hp = 0; UI.flashDamage(); Sound.play('hurt'); UI.hud();
      G.die(byEnemy, how);
    } else if (v && v.sol) Soldiers.kill(v.sol, mn.team, how);
    else if (v && v.mob !== undefined) G.attackMob(v.mob, 999);
    else if (v && v.car) Car.destroyMine(v.car, byEnemy); // экипаж (и я, если внутри) погибает, машина — в остов
    // воронка: блок под миной (кровать, сундук, генератор и неразрушимое не трогаем — как у РПГ)
    const cells = [], bx = Math.floor(mn.x), by = Math.ceil(mn.y) - 1, bz = Math.floor(mn.z), t = App.world.get(bx, by, bz);
    if (t && BLOCKS[t] && BLOCKS[t].time && bedTeam(t) < 0 && t !== B.CHEST && t !== B.GOLD_PAD) cells.push([bx, by, bz]);
    G.rocketBoom(mn.id, at, null, new THREE.Vector3(0, -1, 0), null, how, MINE.mul, false,
      { radius: MINE.radius, cells, selfMul: 1, quiet: true });
  },

  // взрыв в точке at радиусом R (зовёт Game.rocketBoom у того, чей взрыв) — мины рядом рвутся следом
  chain(at, R) {
    const r = Math.min(R, MINE.chain);
    for (const mn of this.list) {
      if (this.pending.some((q) => q.id === mn.id)) continue;
      const d = Math.hypot(mn.x - at.x, mn.y - at.y, mn.z - at.z);
      if (d < r) this.pending.push({ id: mn.id, t: 0.08 + d * 0.05 + Math.random() * 0.05 });
    }
  },

  // рядовым команды team нельзя в клетки своих мин (v1.51 — снова опасны пешком): ban — Map «клетка → до когда»
  ban(ban, team) {
    for (const mn of this.list) {
      if (mn.team !== team) continue; // чужие они не видят
      ban.set(Soldiers.key(Math.floor(mn.x), Math.round(mn.y), Math.floor(mn.z)), Infinity);
    }
  },

  // ---------- сеть ----------
  onNet(m) {
    if (m.x) { this.remove(m.id); return; } // соперник снял мину
    if (m.p) this.add(m.id, m.tm, m.p[0], m.p[1], m.p[2], MINE.arm);
  },

  clear() {
    for (const mn of this.list) App.scene.remove(mn.m);
    this.list = []; this.pending = []; this.defusing = null;
  },
};
