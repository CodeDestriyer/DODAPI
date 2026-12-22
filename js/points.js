// ============================================================
// points.js — РЕЖИМ «ЗАХВАТ ТОЧЕК» (v1.60, просьба владельца: «точки как в Героях и генералах … чем больше точек,
// тем больше денег, но отдельным режимом»; ответы владельца: победа — взять их ангар, с другом и офлайн, обе карты)
//
// 7 точек цепочкой от красного ангара к синему: [ангар] — [подход] — [3 точки посередине поперёк] — [подход] — [ангар].
// Ступень (tier) точки: 0 — красный ангар, 1 — красный подход, 2 — середина, 3 — синий подход, 4 — синий ангар.
// Правила:
//  • захват со временем: в круге только твои — полоска ползёт к тебе (бойцов больше — быстрее, POINTS.time / maxMul);
//  • есть живой враг в круге — точка спорная, полоска стоит;
//  • брать можно только точку на соседней ступени с твоей (иначе обход по флангу сразу к ангару);
//  • ангар закрыт, пока у соперника не ВСЕ остальные 5 точек (v1.61); свой ангар можно отбить всегда;
//  • своя точка без врагов сама «дотягивается» до полной;
//  • раз в POINTS.every с — монетки команде за каждую её точку (POINTS.coin × сколько точек);
//  • взял их ангар — победа. Кроватей в этом режиме нет, возрождаешься всегда (game.js, canRespawn).
// Считает хост (и офлайн — ты сам себе хост), гостю раз в POINTS.send с шлёт 'pts'.
// Где точки — MAP.points (map.js), числа — POINTS (config.js).
// ============================================================

const Points = {
  list: [],          // { x, y, z, r, tier, name, owner (−1/0/1), v (−1 синие … +1 красные), st (0 тихо, 1 берут красные, 2 синие, 3 спор), vis }
  scene: null,
  payT: 0, sendT: 0,
  open: [false, false], // открыт ли команде чужой ангар (для сообщения)
  shownHere: -2,     // для полоски: в какой точке стою (перерисовка только при смене)

  init(scene) { this.scene = scene; },
  on() { return Game.goal === 'points'; },
  tier(i) { return [0, 1, 2, 2, 2, 3, 4][i]; },

  // Новый раунд: точки с карты, свои ангар и подход — у своих, середина ничья
  setup() {
    for (const p of this.list) if (p.vis) this.scene.remove(p.vis.root);
    this.list = [];
    this.open = [false, false];
    this.payT = POINTS.every; this.sendT = 0; this.shownHere = -2;
    $('pts').hidden = !this.on();
    $('ptsBar').hidden = true;
    if (!this.on()) return;
    MAP.points.forEach((q, i) => {
      const t = this.tier(i), owner = t < 2 ? 0 : t > 2 ? 1 : -1;
      const p = { ...q, tier: t, owner, v: owner === 0 ? 1 : owner === 1 ? -1 : 0, st: 0, prevOwner: owner, prevSt: 0 };
      p.vis = this.makeVis(p);
      this.list.push(p);
    });
    this.hud(true);
  },

  // ---------- Кто где ----------
  // Сколько живых бойцов каждой команды в круге точки: игроки, рядовые, боты офлайна
  count(p) {
    const n = [0, 0];
    const add = (team, x, y, z) => {
      if (team !== 0 && team !== 1) return;
      if (Math.hypot(x - p.x, z - p.z) > p.r || y < p.y - 4 || y > p.y + POINTS.high) return;
      n[team]++;
    };
    const P = App.player.pos;
    if (Game.alive) add(Game.myTeam, P.x, P.y, P.z);
    const R = Game.remote;
    if (R && Game.remoteAlive && R.visible) { const b = R.bodyPos(); add(Game.enemyTeam(), b.x, b.y, b.z); }
    for (const s of Soldiers.list) if (s.alive) add(s.team, s.body.pos.x, s.body.pos.y, s.body.pos.z);
    if (Game.single()) for (const m of Mobs.list) if (m.alive) add(Game.enemyTeam(), m.x, m.y, m.z);
    return n;
  },
  // Чей это ангар: 0 / 1, у обычной точки −1
  home(p) { return p.tier === 0 ? 0 : p.tier === 4 ? 1 : -1; },
  // Сколько обычных точек (не ангаров) у команды
  held(team) { return this.list.filter((p) => this.home(p) < 0 && p.owner === team).length; },
  // Закрыт ли ангар соперника для команды: открывается, когда у неё все обычные точки (v1.61)
  locked(team) { return this.held(team) < this.list.length - 2; },
  // Может ли команда брать эту точку: у неё есть точка на соседней ступени; чужой ангар — только когда открыт, свой — всегда
  canCap(team, p) {
    if (p.owner === team) return false;
    const h = this.home(p);
    if (h >= 0) return h === team || !this.locked(team);
    return this.list.some((q) => q.owner === team && Math.abs(q.tier - p.tier) === 1);
  },
  // Внутри круга ли точка мира (для ботов)
  inside(p, x, y, z) { return Math.hypot(x - p.x, z - p.z) <= p.r - 1 && y >= p.y - 4 && y <= p.y + POINTS.high; },

  // ---------- Хост: захват, доход, победа ----------
  think(dt) {
    if (!this.on() || !Net.isHost || Game.phase !== 'play') return;
    const full = (t) => (t === 0 ? 1 : -1); // куда тянет полоску команда
    for (const p of this.list) {
      const n = this.count(p);
      p.st = 0;
      if (n[0] && n[1]) { p.st = 3; continue; }                         // спор: полоска стоит
      const t = n[0] ? 0 : n[1] ? 1 : -1;
      let to = null, k = 1;
      if (t >= 0 && (p.owner === t || this.canCap(t, p))) {             // свои дотягивают, чужие берут
        to = full(t); k = Math.min(POINTS.maxMul, 1 + (n[t] - 1) * POINTS.perMan);
        if (p.owner !== t || Math.abs(p.v - to) > 0.001) p.st = t + 1;
      } else { // никого (или враг, которому брать нельзя) — своя дотягивается сама; ничейный ангар возвращается к хозяину
        const own = p.owner >= 0 ? p.owner : this.home(p);
        if (own >= 0) { to = full(own); k = POINTS.regen; }
      }
      if (to === null) continue;
      const step = dt / POINTS.time * k;
      p.v = to > p.v ? Math.min(to, p.v + step) : Math.max(to, p.v - step);
      if (p.v >= 1) p.owner = 0;
      else if (p.v <= -1) p.owner = 1;
      else if ((p.owner === 0 && p.v <= 0) || (p.owner === 1 && p.v >= 0)) p.owner = -1; // выбили — ничья
    }
    // доход: монетки за каждую точку
    if ((this.payT -= dt) <= 0) {
      this.payT = POINTS.every;
      const pay = [0, 1].map((t) => (Game.free ? 0 : this.income(t)));
      this.getPaid(pay[Game.myTeam]);
      if (Net.peers.size) Net.send({ t: 'pts', ...this.state(), pay });
    }
    // победа: взял их ангар
    if (this.list[6].owner === 0) Game.endMatch(0);
    else if (this.list[0].owner === 1) Game.endMatch(1);
    if ((this.sendT -= dt) <= 0 && Net.peers.size) { this.sendT = POINTS.send; Net.send({ t: 'pts', ...this.state() }); }
  },
  // Доход команды за один раз
  income(team) { return POINTS.coin * this.list.filter((p) => p.owner === team).length; },
  // Пришли монетки: в кошелёк, и подпись дохода сверху мигает
  getPaid(n) {
    if (!n) return;
    Game.cash += n; UI.hud();
    const el = $('pts').lastChild;
    if (el && el.animate) el.animate([{ transform: 'scale(1.6)' }, { transform: 'scale(1)' }], 500);
  },
  state() { return { o: this.list.map((p) => p.owner), v: this.list.map((p) => Math.round(p.v * 100) / 100), s: this.list.map((p) => p.st) }; },
  // Гость: что прислал хост
  onNet(m) {
    if (!this.on() || !this.list.length) return;
    this.list.forEach((p, i) => { p.owner = m.o[i]; p.v = m.v[i]; p.st = m.s[i]; });
    if (m.pay) this.getPaid(m.pay[Game.myTeam]);
  },
  // «Вернуться в бой» хоста: точки как были
  save() { return this.on() ? this.state() : null; },
  load(s) { if (s) this.onNet(s); },

  // ---------- Каждый кадр у обоих: флаги, полоска, сообщения ----------
  update(dt) {
    if (!this.on()) return;
    for (const p of this.list) {
      this.updateVis(p, dt);
      if (p.owner !== p.prevOwner) { this.event(p, p.prevOwner, p.owner); p.prevOwner = p.owner; }
      if (p.st !== p.prevSt) {
        const enemy = 2 - Game.myTeam;                                      // st врага: 1 — красные берут, 2 — синие
        if (p.owner === Game.myTeam && p.st === enemy) UI.feed(`⚠ Нас выбивают: ${this.name(p)}`);
        p.prevSt = p.st;
      }
    }
    // ангар открылся: у кого-то все обычные точки
    for (const t of [0, 1]) {
      const open = !this.locked(t);
      if (open && !this.open[t]) UI.center(t === Game.myTeam ? 'ИХ АНГАР ОТКРЫТ' : 'НАШ АНГАР ОТКРЫТ — ОТБЕЙ ТОЧКУ', 2.5);
      this.open[t] = open;
    }
    this.hud();
  },
  // Название точки со своей стороны: «наш ангар», «их подход», середина — по карте
  name(p) {
    if (p.tier === 2) return p.name;
    const ours = (p.tier < 2) === (Game.myTeam === 0);
    return (ours ? 'наш ' : 'их ') + (p.tier === 0 || p.tier === 4 ? 'ангар' : 'подход');
  },
  event(p, from, to) {
    const me = Game.myTeam;
    if (to === me) { UI.feed(`Точка взята: ${this.name(p)}`); Sound.play('coin'); }
    else if (to === -1 && from === me) UI.feed(`Точка потеряна: ${this.name(p)}`);
    else if (to === 1 - me) UI.feed(`Враг взял точку: ${this.name(p)}`);
    if (to === 1 - me && (p.tier === 0 || p.tier === 4)) UI.center('НАШ АНГАР ВЗЯТ', 2.5);
  },

  // ---------- Флагшток: шест, флаг ползёт вверх, круг на земле ----------
  makeVis(p) {
    const root = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, POINTS.pole, 6), new THREE.MeshLambertMaterial({ color: 0x9aa0a6 }));
    pole.position.y = POINTS.pole / 2;
    const flag = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 0.04), new THREE.MeshLambertMaterial({ color: 0xe8e8e8 }));
    root.add(pole, flag);
    // круг на земле — граница точки
    const pts = [];
    for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * p.r, 0, Math.sin(a) * p.r)); }
    const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xe8e8e8, transparent: true, opacity: 0.7 }));
    ring.position.set(p.x, p.y + 0.06, p.z);
    this.scene.add(root, ring);
    return { root, pole, flag, ring, baseT: 0, base: p.y };
  },
  // где стоит шест: на самом верху столбца (крыша дома / ангара / земля), пересчёт раз в 2 с (крышу могут разбить)
  poleBase(p) {
    const W = App.world, x = Math.floor(p.x), z = Math.floor(p.z);
    for (let y = WORLD.Y - 2; y > 1; y--) { const t = W.get(x, y, z); if (t !== B.AIR && t !== B.LEAVES && W.solid(x, y, z)) return y + 1; }
    return p.y;
  },
  updateVis(p, dt) {
    const v = p.vis;
    if ((v.baseT -= dt) <= 0) { v.baseT = 2; v.base = this.poleBase(p); v.root.position.set(p.x, v.base, p.z); }
    const col = p.v > 0.001 ? TEAMS[0].color : p.v < -0.001 ? TEAMS[1].color : 0xe8e8e8;
    v.flag.material.color.setHex(col);
    v.ring.material.color.setHex(p.owner >= 0 ? TEAMS[p.owner].color : 0xe8e8e8);
    v.flag.position.set(0.72, 1.2 + (POINTS.pole - 1.9) * Math.abs(p.v), 0);
    v.flag.rotation.y = Math.sin(Game.time * 1.7 + p.x) * 0.25; // полощется
    if (p.st === 3) v.flag.position.x = 0.72 + Math.sin(Game.time * 20) * 0.05; // спор — флаг дрожит
  },

  // ---------- Интерфейс: ряд флажков сверху (от своего ангара к их), полоска захвата, пока стоишь в точке ----------
  hud(force) {
    if (!this.on()) return;
    const me = Game.myTeam, order = me === 0 ? this.list : this.list.slice().reverse();
    const css = (o) => (o >= 0 ? TEAMS[o].css : '#cfcfcf');
    const P = App.player.pos;
    const here = Game.alive ? this.list.findIndex((p) => Math.hypot(P.x - p.x, P.z - p.z) <= p.r && P.y >= p.y - 4 && P.y <= p.y + POINTS.high) : -1;
    const row = $('pts');
    if (force || row.children.length !== order.length + 1) {
      row.innerHTML = order.map(() => '<i></i>').join('') + '<b></b>';
    }
    order.forEach((p, k) => {
      const el = row.children[k], i = this.list.indexOf(p);
      el.style.background = css(p.owner);
      el.className = (p.tier === 0 || p.tier === 4 ? 'base' : '') + (p.st === 3 ? ' fight' : p.st ? ' cap' : '') + (i === here ? ' here' : '')
        + (this.home(p) === 1 - me && this.locked(me) ? ' lock' : '');
    });
    const inc = Game.free ? '' : `+${this.income(me)} / ${POINTS.every} с`; // доход монеток
    if (row.lastChild.textContent !== inc) row.lastChild.textContent = inc;
    if (here !== this.shownHere) {
      this.shownHere = here;
      if (here >= 0 && this.home(this.list[here]) === 1 - me && this.locked(me)) UI.feed(`Их ангар закрыт: взято точек ${this.held(me)} из ${this.list.length - 2}`);
    }
    const bar = $('ptsBar');
    bar.hidden = here < 0;
    if (here >= 0) {
      const p = this.list[here], w = Math.abs(p.v) * 100;
      bar.firstChild.style.width = w.toFixed(1) + '%';
      bar.firstChild.style.background = p.v > 0 ? TEAMS[0].css : p.v < 0 ? TEAMS[1].css : '#cfcfcf';
      bar.classList.toggle('fight', p.st === 3);
    }
  },

  // На миникарте и большой карте: кружок цвета хозяина, ангары — квадратом; u — размер значка в блоках
  drawMap(ctx, u) {
    if (!this.on()) return;
    // линия между точками по цепочке: ангар — подход — каждая из середины — подход — ангар
    ctx.lineWidth = 0.5 * u; ctx.setLineDash([1.5 * u, 1.5 * u]);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    const L = this.list;
    if (L.length === 7) {
      ctx.beginPath();
      ctx.moveTo(L[0].x, L[0].z); ctx.lineTo(L[1].x, L[1].z);
      for (const i of [2, 3, 4]) { ctx.moveTo(L[1].x, L[1].z); ctx.lineTo(L[i].x, L[i].z); ctx.lineTo(L[5].x, L[5].z); }
      ctx.moveTo(L[5].x, L[5].z); ctx.lineTo(L[6].x, L[6].z);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const p of L) {
      const r = (p.tier === 0 || p.tier === 4 ? 3 : 2.6) * u;
      ctx.beginPath();
      if (p.tier === 0 || p.tier === 4) ctx.rect(p.x - r, p.z - r, r * 2, r * 2); else ctx.arc(p.x, p.z, r, 0, Math.PI * 2);
      ctx.fillStyle = p.owner >= 0 ? TEAMS[p.owner].css : '#cfcfcf';
      ctx.globalAlpha = p.st === 3 && Math.sin(Game.time * 10) > 0 ? 0.45 : 1; // спор — мигает
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 0.5 * u; ctx.strokeStyle = p.st ? '#ffffff' : '#000000';
      ctx.stroke();
    }
  },

  // ---------- Офлайн: куда идти атакующим ботам (команда team) ----------
  // Сначала своя точка, которую сейчас берёт враг; иначе ближайшая, которую можно взять
  goalFor(team, x, z) {
    if (!this.on()) return null;
    let best = null, bd = Infinity;
    const pick = (f) => { for (const p of this.list) if (f(p)) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } };
    pick((p) => p.owner === team && p.st && p.st !== team + 1);
    if (!best) pick((p) => this.canCap(team, p) || (p.owner !== team && p.st === 3 && this.home(p) < 0));
    return best;
  },
};
