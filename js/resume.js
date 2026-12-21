// ============================================================
// resume.js — ВОЗВРАЩЕНИЕ В БОЙ С ДРУГОМ (v1.54, просьба владельца: «когда хост или кто-то выходит — чтобы мог заново зайти»)
//
// Два случая:
//  • связь пропала, вкладка открыта (свернул игру, моргнул интернет) — у обоих всё в памяти. Гость сам стучится
//    к хосту (Net.retry), хост ждёт. Вернулись — каждый отдаёт, что накопил без соперника (Net.flush).
//  • вкладку закрыли / перезагрузили — память пропала. Своё (вещи, монетки, склад, сундук, бойцы, машины, где стоял,
//    изменения мира) каждый раз в 3 с сохраняет в браузере (snapshot → localStorage). В меню — «Вернуться в бой»:
//    карта строится заново, своё ставится на место (apply). Тот, кто остался, присылает свой мир, кровати, сундуки
//    и мины (sendSync → onSync) — он главнее, потому что видел всё, пока тебя не было.
// Хост узнаёт вернувшегося гостя по номеру rid (случайный, у каждого свой на комнату), а не по нику.
// Не возвращается: дроны и шахеды в полёте, дым, ракеты; генераторы у вернувшегося хоста — с нуля.
// ============================================================

const Resume = {
  KEY: 'nk_resume',
  rid: '',        // мой номер в этой комнате
  peerRid: '',    // хост: номер гостя (вернётся с тем же — это он)
  fresh: false,   // я вернулся после перезагрузки и ещё не получил мир от соперника
  saveT: 0,

  // Новая комната — новый номер
  newRid() { this.rid = Math.random().toString(36).slice(2, 10); this.peerRid = ''; this.fresh = false; },

  // ---------- Сохранить своё ----------
  active() { return App.started && Game.mode === 'beds' && !!Net.mode && (Game.phase === 'play' || Game.phase === 'countdown'); },
  tick(dt) { if ((this.saveT -= dt) <= 0) { this.saveT = 3; this.save(); } },
  save() {
    if (!this.active()) return;
    try {
      const s = JSON.stringify(this.snapshot());
      localStorage.setItem(this.KEY, s);   // закрыл вкладку — вернётся из меню
      sessionStorage.setItem(this.KEY, s); // перезагрузил вкладку — эта главнее (проверка в двух вкладках одного браузера)
    } catch (e) { /* место в браузере кончилось — без возвращения */ }
  },
  clear() { localStorage.removeItem(this.KEY); sessionStorage.removeItem(this.KEY); },
  // Есть ли бой, в который можно вернуться (та же версия игры — иначе карта может быть другой)
  load() {
    for (const st of [sessionStorage, localStorage]) {
      try {
        const s = JSON.parse(st.getItem(this.KEY));
        if (s && s.v === VERSION && Date.now() - s.at < RESUME_TTL * 60000) return s;
      } catch (e) { /* испорчено — пропускаем */ }
    }
    return null;
  },

  snapshot() {
    const G = Game, P = App.player, r = (v) => Math.round(v * 100) / 100;
    return {
      v: VERSION, at: Date.now(), code: Net.code, host: Net.isHost, net: Net.mode, rid: this.rid, peerRid: this.peerRid,
      name: G.myName, team: G.myTeam, map: G.map, goal: G.goal, pts: Net.isHost ? Points.save() : null, free: G.free, cash0: G.startCash, remoteName: G.remoteName,
      hp: G.hp, alive: G.alive, out: G.eliminated, inv: G.inv, slot: G.slot, ammo: G.ammo, cash: G.cash,
      chest: G.chest, depot: G.depot, beds: G.beds, chestAlive: G.chestAlive, mapBeds: MAP.beds, mapChests: MAP.chests,
      p: [r(P.pos.x), r(P.pos.y), r(P.pos.z)], yaw: r(P.yaw), pitch: r(P.pitch),
      rocketSeq: G.rocketSeq || 0, solSeq: Soldiers.seq,
      sol: Soldiers.mine().map((s) => [s.id, s.medic ? 'medic' : s.uav ? 'uav' : '', r(s.body.pos.x), r(s.body.pos.y), r(s.body.pos.z), s.hp]),
      cars: Car.mine().map((c) => ({ kd: c.kind, p: [r(c.pos.x), r(c.pos.y), r(c.pos.z)], y: r(c.yaw), cells: c.cells })),
      mines: this.mineList(),
      dep: this.depotState(G.myTeam),
      w: App.world.diff(),
    };
  },
  mineList() { return Mines.list.map((mn) => [mn.id, mn.team, mn.x, mn.y, mn.z]); },
  // Склад переносной (v1.55): [стоит ли, x, y, z, поворот]
  depotState(team) { const dp = Game.depots[team]; return dp ? [dp.up ? 1 : 0, dp.pos.x, dp.pos.y, dp.pos.z, dp.rot] : null; },
  applyDepot(team, st) {
    const dp = Game.depots[team];
    if (!dp || !st) return;
    if (st[0]) dp.place({ x: st[1], y: st[2], z: st[3] }, st[4]); else dp.hide();
  },

  // ---------- Вернуться: карта уже построена (startGame), ставим своё на место ----------
  apply(s) {
    const G = Game, P = App.player;
    this.rid = s.rid; this.peerRid = s.peerRid || ''; this.fresh = true;
    G.remoteName = s.remoteName || '';
    G.rocketSeq = s.rocketSeq || 0; Soldiers.seq = s.solSeq || 0; // номера ракет/мин/бойцов — дальше, не с нуля
    this.applyWorld(s.w);
    G.beds = s.beds; MAP.beds = s.mapBeds; MAP.chests = s.mapChests; G.chestAlive = s.chestAlive;
    G.inv = s.inv; G.slot = s.slot; G.ammo = s.ammo; G.cash = s.cash; G.chest = s.chest; G.depot = s.depot;
    G.hp = s.hp; G.alive = s.alive; G.eliminated = s.out;
    G.phase = 'play'; G.countdownT = 0; G.huntStart = G.time;
    P.pos.set(s.p[0], s.p[1], s.p[2]); P.yaw = s.yaw; P.pitch = s.pitch; P.frozen = false;
    if (P.vel) P.vel.set(0, 0, 0);
    if (!G.alive) { // вышел мёртвым: камера над базой, дальше как обычно — возрождение или «выбыл»
      const sp = MAP.spawns[G.myTeam];
      P.spawnAt({ x: sp.x, y: sp.y + 8, z: sp.z, yaw: sp.yaw });
      P.pitch = -0.6; P.frozen = true;
      if (!G.eliminated) G.respawnT = 1;
    }
    for (const [id, role, x, y, z, hp] of s.sol) {
      const so = Soldiers.make(id, G.myTeam, true, x, y, z, role);
      so.hp = hp; so.view.setHp(hp);
    }
    for (const c of s.cars) Car.restore(c.kd, c.p, c.y, c.cells);
    this.applyMines(s.mines);
    this.applyDepot(G.myTeam, s.dep); // где стоял мой склад (или он был в руках)
    Points.load(s.pts); // хост: чьи были точки (v1.58)
    UI.feed('Ты вернулся в бой');
    UI.hud();
  },
  applyWorld(w) {
    const W = App.world;
    for (let i = 0; i < w.length; i += 2) W.setIdx(w[i], w[i + 1]);
  },
  applyMines(list) {
    Mines.clear();
    for (const [id, tm, x, y, z] of list) Mines.add(id, tm, x, y, z, 0);
  },

  // ---------- Встретились снова (peerFresh — соперник вернулся после перезагрузки) ----------
  meet(peerFresh) {
    if (peerFresh && !this.fresh) { Net.queue = []; this.sendSync(); } // у него ничего нет — отдаём весь мир (очередь там уже есть)
    else if (!this.fresh) Net.flush();                                   // у обоих всё в памяти — только то, что накопилось
    else if (peerFresh) { this.fresh = false; Net.flush(); }             // оба перезагрузились — у каждого своё сохранённое
    // я после перезагрузки, он нет — жду его мир (onSync)
  },

  // Отдать сопернику свой мир кусками (одно сообщение не больше ~50 КБ)
  sendSync() {
    const G = Game, w = App.world.diff(), N = 6000;
    for (let i = 0; i < w.length; i += N) Net.send({ t: 'sync', w: w.slice(i, i + N) });
    Net.send({ t: 'sync', w: [], end: 1, beds: G.beds, mapBeds: MAP.beds, chests: MAP.chests, chestAlive: G.chestAlive, mines: this.mineList(), dep: this.depotState(G.myTeam) });
  },

  onSync(m) {
    this.applyWorld(m.w);
    if (!m.end) return;
    const G = Game, my = G.myTeam;
    G.beds = m.beds; MAP.beds = m.mapBeds; MAP.chests = m.chests; G.chestAlive = m.chestAlive;
    if (!G.chestAlive[my]) G.chest = Inv.make(CHEST_SIZE); // мой сундук сломали, пока меня не было
    this.applyMines(m.mines);
    this.applyDepot(G.enemyTeam(), m.dep); // где его склад
    // что я сам успел сделать после возвращения, пока не было связи, — поверх его мира (и ему — из очереди)
    for (const q of Net.queue) {
      if (q.t === 'block') App.world.set(q.x, q.y, q.z, q.b);
      else if (q.t === 'bedPut') G.putBedBlocks(q.team, q.c);
      else if (q.t === 'bedTake') G.removeBedBlocks(q.team);
    }
    this.fresh = false;
    Net.flush();
    UI.hud();
  },
};

// закрывают вкладку — сохранить напоследок
addEventListener('pagehide', () => Resume.save());
