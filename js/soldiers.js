// ============================================================
// soldiers.js — РЯДОВЫЕ С АВТОМАТОМ (покупаются в лавке, v0.52)
//
// Кто что решает:
//  • Своими рядовыми управляет ХОЗЯИН (тот, кто купил): ищет им путь, двигает,
//    стреляет и считает их здоровье. 10 раз в секунду шлёт сопернику, где они ('sol').
//  • Соперник только рисует чужих рядовых. Ударил/подстрелил чужого рядового —
//    шлёт хозяину 'shit'. Выстрел рядового — 'sshot' (трассер, звук и, если попал в
//    соперника или его рядового, — сколько урона). Погиб — 'sdead'. Ломает блоки — обычный 'block'.
//
// Чтобы НЕ ЗАСТРЕВАЛ (решение владельца — без телепорта, только честный обход):
//  • путь ищется по блокам (A*, как навигатор): обходит стены, запрыгивает на 1 блок,
//    спрыгивает до 5 блоков, не срезает углы, понимает ступеньки, кровати и подоконники;
//  • путь пересчитывается раз в секунду (мир всё время ломают и строят);
//  • упёрся — прыгает; не помогло за 2 с — запоминает «тут не пройти» и ищет другой путь;
//  • цель недостижима (ты на башне без лестницы) — идёт в самую близкую точку, куда можно дойти.
// Числа — SOLDIER в config.js.
//
// МЕДИК (v0.80) — тот же рядовой (s.medic = true): стреляет, слушает приказы, но ещё и лечит.
// Кого — pickPatient: ПЕРВЫМ командира (тебя), потом самого тяжёлого своего рядового/медика поблизости, потом себя.
// Идёт к раненому (бегом), встаёт рядом и перевязывает (treat): +MEDIC.heal раз в MEDIC.every с. Перевязывает с бинтом в руках —
// АК убран за спину (v0.89): MEDIC.swap с убрать/достать, всё это время не стреляет. Себя лечит, только когда тихо. Числа — MEDIC в config.js.
//
// ОПЕРАТОР БПЛА (v1.05, просьба владельца) — тот же рядовой с АК (s.uav = true), но сам запускает FPV-дроны.
// Нет дрона в руках — идёт к ближайшему своему сундуку, где есть дрон (армейский или в вездеходе), и берёт один (uavPlan).
// Есть дрон и где-то недалеко враг (UAV.wake) — выходит под открытое небо (sky) и запускает: Drone.botLaunch.
// Пока дрон летит (s.uavD) — стоит с пультом, не стреляет, смотрит в сторону дрона. Дрон кончился — UAV.swap с берёт АК.
// Дальше дрон летит сам (drone.js, botFly). Оператора убили — дрон без связи падает. Числа — UAV в config.js.
//
// ВЕЗДЕХОД (v0.93, просьба владельца): ты сел в свою машину — рядовые с приказом «за мной» занимают свободные задние
// места (за руль и на сундук не садятся). Кому места не хватило — идут пешком, как раньше. Ты вышел, приказ сменился
// или машина пропала — высаживаются. Машину подбили (прямое попадание РПГ/дрона) — сидевшие сгорают вместе с ней.
// s.seat — какое место за ним (идёт к двери), s.ride — на каком сидит. Сидя стреляет и лечит (медик — только тех, кто рядом).
//
// ОГНЕВЫЕ ГРУППЫ И ОТДЕЛЕНИЯ (v0.97, решение владельца): группа — 4 бойца, командир — СЕРЖАНТ (лычки на каске и рукавах),
// отделение — 2–3 группы. Купленный боец сам встаёт в неполную группу (enlist). s.ft — номер группы (отделение·10 + группа),
// s.sq/s.ftn — отделение и группа (на табличке «★1-2»), s.sgt — сержант. Приказ по ПКМ — всей его группе.
// Путь к цели прокладывает только сержант (сержанты одного отделения расходятся веером — avoidMap), остальные держат
// строй клином за ним (slot, SQUAD_SLOTS): так и быстрее (длинных путей вчетверо меньше), и похоже на настоящую группу.
// Сержант погиб — командует следующий по старшинству (promote). Стреляет каждый сам — как раньше.
// ============================================================

const ORDER_NAMES = { follow: 'за мной', stay: 'стоит', bed: '⚔ кровать', clear: '⚔ зачистка' };
// Третий приказ: атака на вражескую кровать; когда она уже сломана — зачистка (добить оставшихся ботов и чужих рядовых).
// v1.15: и с другом тоже — там зачищают его рядовых
const thirdOrder = () => (!Game.bedStanding(Game.enemyTeam()) ? 'clear' : 'bed');

const Soldiers = {
  list: [],         // все рядовые на карте: свои (mine) и соперника
  seq: 0,
  joinSeq: 0,       // порядок вступления в группы (старшинство: кто раньше пришёл, тот после сержанта и командует)
  sendT: 0,
  sentAny: false,   // слали ли непустой список (чтобы один раз послать пустой — «все погибли»)
  ordering: null,   // кому сейчас отдаём приказ (открыто окно приказов)

  init(scene) { this.scene = scene; this.clear(); },

  // Убрать всех (новый матч)
  clear() {
    for (const s of this.list) s.view.dispose();
    this.list = [];
    this.ordering = null;
    this.closeOrders();
  },
  // Убрать рядовых одной команды (соперник отключился)
  clearTeam(team) {
    for (const s of this.list) if (s.team === team) s.view.dispose();
    this.list = this.list.filter((s) => s.team !== team);
  },

  byId(id) { return this.list.find((s) => s.id === id); },
  mine() { return this.list.filter((s) => s.mine && s.alive); },

  // Создать рядового (вид + мозги). mine — наш (управляем мы)
  // role: '' — рядовой, 'medic' — медик, 'uav' — оператор БПЛА (v1.05)
  make(id, team, mine, x, y, z, role = '') {
    const medic = role === 'medic', uav = role === 'uav';
    const view = new MobView(this.scene, true, team, role);
    view.snap(x, y, z, 0);
    view.setHp(SOLDIER.hp);
    const s = {
      id, team, mine, medic, uav, view, alive: true, hp: SOLDIER.hp, removeT: 0,
      uavHas: false, uavD: null, uavGo: null, uavKey: null, // оператор: дрон в руках / дрон в воздухе / куда идёт (к сундуку, под небо)
      patient: null, patientKey: null, healT: 0, healing: false, drawT: 0, // медик: кого лечит, сколько ещё брать АК
      mode: 'follow', stay: null, hunt: null, huntT: 0, digPath: false, skip: new Map(),
      seat: null, ride: null, // вездеход (v0.93): какое место за ним / на каком сидит
      ft: 0, sq: 0, ftn: 0, sgt: false, joined: ++this.joinSeq, fwd: null, line: false, slotAt: null, slotT: 0, // огневая группа (v0.97)
      body: {
        world: App.world, pos: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), onGround: false, sneaking: false,
        collides: LocalPlayer.prototype.collides, groundBelow: LocalPlayer.prototype.groundBelow, moveAxis: LocalPlayer.prototype.moveAxis,
      },
      yaw: 0, pitch: 0,
      path: [], pathT: Math.random() * 0.5, moving: false, ban: new Map(), bestD: Infinity, stuckT: 0, jumpCd: 0, airT: 0,
      tgt: null, cur: null, aimY: 0.6, hitBy: null, hitT: 0, react: 0, fireT: 0, burstLeft: 0, burstT: 0, scanT: Math.random() * 0.15,
      dig: null,
    };
    if (mine) { // над своими — табличка с приказом
      this.enlist(s);
      s.tag = this.makeTag();
      this.setTag(s.tag, this.tagText(s));
      view.root.add(s.tag);
    }
    this.list.push(s);
    return s;
  },

  // Табличка над головой своего рядового: «за мной» / «стоит» / «⚔ кровать»
  makeTag() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.scale.set(1.0, 0.25, 1);
    sp.position.y = 2.4;
    sp.userData.canvas = c;
    return sp;
  },
  setTag(sp, text) {
    sp.userData.text = text;
    const c = sp.userData.canvas, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.font = 'bold 36px sans-serif';
    const w = Math.min(250, ctx.measureText(text).width + 28);
    ctx.fillStyle = 'rgba(15, 18, 24, 0.7)';
    ctx.fillRect((256 - w) / 2, 8, w, 48);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = TEAMS[Game.myTeam].css;
    ctx.fillText(text, 128, 33);
    sp.material.map.needsUpdate = true;
  },

  // ============================================================
  // ОГНЕВЫЕ ГРУППЫ (v0.97)
  // ============================================================
  // Встать в строй: в неполную группу с наименьшим номером; все полные — новая группа в отделение, где меньше
  // SQUAD.teams групп (или новое отделение). В группе нет сержанта — он и будет сержантом.
  enlist(s) {
    const mates = this.list.filter((o) => o !== s && o.mine && o.alive && o.team === s.team);
    const size = new Map();
    for (const o of mates) size.set(o.ft, (size.get(o.ft) || 0) + 1);
    let ft = 0;
    for (const [f, n] of size) if (n < SQUAD.fireTeam && (!ft || f < ft)) ft = f;
    if (!ft) {
      const teamsIn = new Map(); // отделение → сколько в нём групп
      for (const f of size.keys()) { const q = Math.floor(f / 10); teamsIn.set(q, (teamsIn.get(q) || 0) + 1); }
      let sq = 0;
      for (const [q, n] of teamsIn) if (n < SQUAD.teams && (!sq || q < sq)) sq = q;
      if (!sq) { sq = 1; while (teamsIn.has(sq)) sq++; }
      let n = 1;
      while (size.has(sq * 10 + n)) n++;
      ft = sq * 10 + n;
    }
    s.ft = ft; s.sq = Math.floor(ft / 10); s.ftn = ft % 10;
    const sgt = mates.find((o) => o.ft === ft && o.sgt);
    if (!sgt) this.makeSergeant(s, true);
    else if (sgt.medic && !s.medic) { this.makeSergeant(sgt, false); this.makeSergeant(s, true); } // медик командует, только пока некому
  },
  makeSergeant(s, on) {
    s.sgt = on;
    s.view.setSergeant(on);
    if (s.tag) this.setTag(s.tag, this.tagText(s));
    this.sendT = 0;
  },
  // Живые бойцы огневой группы (свои), по старшинству
  fireTeam(s) {
    return this.list.filter((o) => o.mine && o.alive && o.team === s.team && o.ft === s.ft).sort((a, b) => a.joined - b.joined);
  },
  // Сержант группы бойца (сам сержант и боец без сержанта — null)
  leaderOf(s) {
    if (s.sgt || !s.ft) return null;
    return this.list.find((o) => o.sgt && o.alive && o.mine && o.team === s.team && o.ft === s.ft) || null;
  },
  // Сержант погиб — группой командует следующий по старшинству (медик — только если больше некому)
  promote(dead) {
    const team = this.fireTeam(dead);
    const next = team.find((o) => !o.medic) || team[0];
    if (!next) return;
    this.makeSergeant(next, true);
    UI.feed(`Группа ${dead.sq}-${dead.ftn}: сержант погиб — командование принял ${next.medic ? 'медик' : 'рядовой'}`);
  },
  // Место бойца в строю: клином за сержантом (SQUAD_SLOTS) — по направлению, куда сержант идёт.
  // Место в стене или за стеной (сержанта оттуда не видно) — ближе к сержанту, в крайнем случае прямо за ним (колонной).
  // Пересчёт не чаще раза в 0.3 с. Возвращает точку (ноги), y — клетка пола.
  slot(s, L, dt) {
    if ((s.slotT -= dt) > 0 && s.slotAt) return s.slotAt;
    s.slotT = 0.3;
    // где сержант будет через полсекунды (он идёт — место «уезжает»; иначе строй всегда отстаёт на шаг)
    const lp = L.body.pos.clone().addScaledVector(new THREE.Vector3(L.body.vel.x, 0, L.body.vel.z), 0.5), lc = this.cellOf(L.body.pos);
    const f = L.fwd || { x: 0, z: L.team === 0 ? 1 : -1 }, r = { x: -f.z, z: f.x };
    const mates = this.fireTeam(L).filter((o) => o !== L), i = Math.max(0, mates.indexOf(s));
    const [of, or] = SQUAD_SLOTS[i % SQUAD_SLOTS.length];
    const eye = new THREE.Vector3(lp.x, lp.y + 1.5, lp.z), ctx = { ban: new Map(), dig: false, team: s.team };
    const ok = (x, y, z) => {
      if (this.stand(x, y, z, ctx) !== 0) return false;
      const to = new THREE.Vector3(x + 0.5, y + 1.5, z + 0.5), d = eye.distanceTo(to);
      if (d < 0.01) return true;
      const wall = App.world.raycast(eye, to.sub(eye).normalize(), d);
      return !wall || wall.dist > d - 0.3;
    };
    // от своего места — шагами ближе к сержанту (k = 1, 0.6, 0.3)
    for (const k of [1, 0.6, 0.3]) {
      const px = lp.x + (f.x * of + r.x * or) * SQUAD.slot * k, pz = lp.z + (f.z * of + r.z * or) * SQUAD.slot * k;
      const cx = Math.floor(px), cz = Math.floor(pz);
      for (const dy of [0, 1, -1]) for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]])
        if (ok(cx + dx, lc.y + dy, cz + dz)) return (s.slotAt = new THREE.Vector3(cx + dx + 0.5, lc.y + dy, cz + dz + 0.5));
    }
    return (s.slotAt = new THREE.Vector3(lp.x, lc.y, lp.z));
  },

  // ---------- Покупка: рядовой появляется у склада (v1.27; at — где, по умолчанию рядом с тобой) ----------
  buy(role = '', at = null) {
    const P = App.player, spot = this.freeSpot(at ? new THREE.Vector3(at.x, at.y, at.z) : P.pos), medic = role === 'medic';
    const s = this.make(Game.myTeam * 100000 + (++this.seq), Game.myTeam, true, spot.x, spot.y, spot.z, role);
    s.yaw = P.yaw; s.view.snap(spot.x, spot.y, spot.z, P.yaw);
    const g = `${s.sq}-${s.ftn}`;
    UI.feed((medic ? 'Медик прибыл! Лечит тебя первым.' : role === 'uav' ? 'Оператор БПЛА прибыл! Положи FPV-дроны в сундук — запустит сам.' : s.sgt ? `Сержант прибыл — командир группы ${g}.` : 'Рядовой прибыл!') +
      (s.sgt ? ' ПКМ по бойцу — приказ группе' : ` В группе ${g}. ПКМ по бойцу — приказ группе`));
    this.sendT = 0;
  },

  // Свободное место рядом (сзади и по бокам от игрока), куда можно поставить человечка
  freeSpot(pos) {
    const fx = Math.floor(pos.x), fz = Math.floor(pos.z), fy = Math.floor(pos.y + 0.1);
    const ctx = { ban: new Map(), dig: false, team: Game.myTeam };
    const tries = [[0, 1], [1, 0], [-1, 0], [1, 1], [-1, 1], [0, -1], [1, -1], [-1, -1], [0, 2], [2, 0], [-2, 0], [0, -2]];
    for (const [dx, dz] of tries)
      for (const dy of [0, 1, -1])
        if (this.stand(fx + dx, fy + dy, fz + dz, ctx) === 0 && !this.occupies(fx + dx, fy + dy, fz + dz)) return { x: fx + dx + 0.5, y: this.floorY(fx + dx, fy + dy, fz + dz), z: fz + dz + 0.5 };
    return { x: pos.x, y: pos.y, z: pos.z };
  },
  // Высота пола в клетке (на кровати/подоконнике — выше, на тропинке — чуть ниже)
  floorY(x, y, z) {
    const W = App.world, t = W.get(x, y, z);
    if (this.low(t)) return y + blockHeight(t);
    const below = W.get(x, y - 1, z);
    return below ? y - 1 + (simpleBlock(below) ? blockHeight(below) : 1) : y;
  },

  // ============================================================
  // ПОИСК ПУТИ (A*) по клеткам. Узел — клетка, где стоят ноги.
  // ============================================================
  // Невысокий блок (кровать, подоконник): на него просто наступают, он не мешает телу
  low(t) { return t !== B.AIR && blockHeight(t) <= 0.6 && simpleBlock(t); },
  // Цена «пройти сквозь» блок: 0 — воздух, Infinity — нельзя, иначе — сломать его (только в атаке на кровать)
  blockCost(t, ctx) {
    if (t === B.AIR) return 0;
    if (t === B.WIRE) return WIRE.pathCost; // сквозь проволоку пройти можно, но больно и долго — лучше обойти
    if (!ctx.dig) return Infinity;
    const def = BLOCKS[t];
    if (!def || !def.time || t === B.CHEST || t === B.GOLD_PAD) return Infinity; // сундук и генератор не трогаем
    if (bedTeam(t) === ctx.team) return Infinity;                                // свою кровать — тем более
    return 2 + def.time * SOLDIER.digMul * 1.5;
  },
  // Можно ли стоять в клетке (x,y,z)? 0 — да, число — да, если сломать блоки, Infinity — нет
  stand(x, y, z, ctx) {
    if (x < 0 || z < 0 || x >= WORLD.X || z >= WORLD.Z || y < 1 || y >= WORLD.Y - 2) return Infinity;
    if (ctx.ban.has(this.key(x, y, z))) return Infinity;
    if (ctx.ok && !ctx.ok(x, y, z)) return Infinity; // свой запрет (террористы: не выходить из застройки)
    const W = App.world, t0 = W.get(x, y, z);
    if (this.low(t0)) return W.get(x, y + 1, z) === B.AIR && W.get(x, y + 2, z) === B.AIR ? 0 : Infinity; // стоим на кровати — голова выше
    if (!W.block(x, y - 1, z)) return Infinity; // не на чем стоять (на проволоке не стоят)
    return this.blockCost(t0, ctx) + this.blockCost(W.get(x, y + 1, z), ctx);
  },
  // Свободно ли тело в клетке (ноги и голова), без поломки
  pass(x, y, z) {
    const W = App.world, t = W.get(x, y, z);
    return (t === B.AIR || this.low(t)) && W.get(x, y + 1, z) === B.AIR;
  },
  key(x, y, z) { return x + WORLD.X * (z + WORLD.Z * y); },
  unkey(k) { const x = k % WORLD.X, t = (k - x) / WORLD.X, z = t % WORLD.Z; return { x, y: (t - z) / WORLD.Z, z }; },

  // Рабочие массивы поиска пути (v0.96): по одному на весь мир и «поколение» вместо очистки. Раньше были Map/Set
  // и пары [f, клетка] в куче — 20 мс на путь через карту; алгоритм тот же, путь тот же, только в разы быстрее
  pfArrays() {
    const n = WORLD.X * WORLD.Y * WORLD.Z;
    if (!this._pf || this._pf.n !== n) this._pf = {
      n, gen: 0, g: new Float64Array(n), par: new Int32Array(n), seen: new Uint32Array(n), done: new Uint32Array(n),
      hf: new Float64Array(4096), hk: new Int32Array(4096),              // куча: оценка f и клетка
      av: new Float32Array(n), avGen: new Uint32Array(n), avStamp: 0,     // штрафы боевой группы (avoidMap)
    };
    return this._pf;
  },
  // Таблицы по типу блока: низкий ли (на него наступают), мешает ли ходить
  tables() {
    if (this._tab) return this._tab;
    const low = new Uint8Array(256), solid = new Uint8Array(256);
    for (let t = 1; t < 256; t++) { solid[t] = passBlock(t) ? 0 : 1; if (BLOCKS[t]) low[t] = this.low(t) ? 1 : 0; }
    return (this._tab = { low, solid });
  },

  // Ищем путь от клетки from до клетки, где goal(x,y,z) === true. h(x,y,z) — оценка расстояния до цели.
  // Не нашли за ctx.limit шагов — путь до самой близкой к цели клетки (лучше, чем стоять).
  // ctx: ban — Map «клетка → запрещено», dig — можно ломать, team, limit, ok — свой запрет, avoid — штрафы (Map или из avoidMap)
  findPath(from, goal, h, ctx) {
    const X = WORLD.X, Z = WORLD.Z, Y = WORLD.Y, XZ = X * Z, D = App.world.data, W = App.world;
    const pf = this.pfArrays(), G = pf.g, PAR = pf.par, SEEN = pf.seen, DONE = pf.done;
    const gen = ++pf.gen;
    const { low, solid } = this.tables();
    const cost = new Float64Array(256); // цена «пройти сквозь» каждый тип блока (blockCost зависит только от ctx)
    for (let t = 0; t < 256; t++) cost[t] = this.blockCost(t, ctx);
    const ban = ctx.ban, nb = ban.size > 0, ok = ctx.ok;
    const avMap = ctx.avoid instanceof Map ? ctx.avoid : null, avT = ctx.avoid && !avMap ? ctx.avoid : null;
    const avA = pf.av, avG = pf.avGen;
    // то же, что stand(): 0 — можно стоять, число — если сломать, Infinity — нельзя
    const stand = (x, y, z) => {
      if (x < 0 || z < 0 || x >= X || z >= Z || y < 1 || y >= Y - 2) return Infinity;
      const k = x + X * z + XZ * y;
      if (nb && ban.has(k)) return Infinity;
      if (ok && !ok(x, y, z)) return Infinity;
      const t0 = D[k];
      if (low[t0]) return D[k + XZ] === 0 && D[k + 2 * XZ] === 0 ? 0 : Infinity;
      if (!solid[D[k - XZ]]) return Infinity;
      return cost[t0] + cost[D[k + XZ]];
    };
    // то же, что pass(): тело свободно в клетке без поломки
    const pass = (x, y, z) => {
      if (x < 0 || z < 0 || x >= X || z >= Z || y < 0 || y >= Y - 1) return this.pass(x, y, z);
      const k = x + X * z + XZ * y, t = D[k];
      return (t === 0 || low[t] === 1) && D[k + XZ] === 0;
    };
    // двоичная куча (те же сравнения, что раньше — порядок обхода и путь не изменились)
    let hf = pf.hf, hk = pf.hk, hn = 0;
    const push = (f, k) => {
      if (hn === hf.length) {
        const nf = new Float64Array(hn * 2), nk = new Int32Array(hn * 2);
        nf.set(hf); nk.set(hk); pf.hf = hf = nf; pf.hk = hk = nk;
      }
      let i = hn++;
      hf[i] = f; hk[i] = k;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (hf[p] <= hf[i]) break;
        const tf = hf[p]; hf[p] = hf[i]; hf[i] = tf; const tk = hk[p]; hk[p] = hk[i]; hk[i] = tk;
        i = p;
      }
    };
    const pop = () => {
      const top = hk[0];
      hn--;
      if (hn > 0) {
        hf[0] = hf[hn]; hk[0] = hk[hn];
        let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1;
          let m = i;
          if (l < hn && hf[l] < hf[m]) m = l;
          if (r < hn && hf[r] < hf[m]) m = r;
          if (m === i) break;
          const tf = hf[m]; hf[m] = hf[i]; hf[i] = tf; const tk = hk[m]; hk[m] = hk[i]; hk[i] = tk;
          i = m;
        }
      }
      return top;
    };
    const sk = from.x + X * from.z + XZ * from.y;
    G[sk] = 0; SEEN[sk] = gen; PAR[sk] = -1;
    push(h(from.x, from.y, from.z), sk);
    let best = sk, bestH = h(from.x, from.y, from.z), found = -1, n = 0;
    const visit = (k0, g0, x, y, z, c) => {
      const k = x + X * z + XZ * y;
      const ng = g0 + c + (avT ? (avG[k] === avT.stamp ? avA[k] : 0) : avMap ? avMap.get(k) || 0 : 0);
      if (DONE[k] === gen || (SEEN[k] === gen && ng >= G[k])) return;
      G[k] = ng; SEEN[k] = gen; PAR[k] = k0;
      push(ng + h(x, y, z), k);
    };
    while (hn && n < ctx.limit) {
      const k0 = pop();
      if (DONE[k0] === gen) continue;
      DONE[k0] = gen; n++;
      const x = k0 % X, t = (k0 - x) / X, z = t % Z, y = (t - z) / Z, g0 = G[k0];
      if (goal(x, y, z)) { found = k0; break; }
      const hh = h(x, y, z);
      if (hh < bestH) { bestH = hh; best = k0; }
      for (let i = 0; i < 8; i++) {
        const dx = SOLDIER_DX[i], dz = SOLDIER_DZ[i], nx = x + dx, nz = z + dz;
        if (dx && dz) { // по диагонали — только по ровному и не срезая углы
          if (stand(nx, y, nz) === 0 && pass(x + dx, y, z) && pass(x, y, z + dz)) visit(k0, g0, nx, y, nz, 1.42);
          continue;
        }
        const c = stand(nx, y, nz);
        if (c < Infinity) visit(k0, g0, nx, y, nz, 1 + c);
        if (c === 0) continue;
        // (v0.94) впереди можно пройти, только сломав блок, — всё равно смотрим и прыжок наверх: раньше в режиме «ломать»
        // поиск никогда не запрыгивал на ступеньку и из траншеи вылезал только подкопом (тоннель под землёй до самой кровати)
        // вверх на блок (прыжок или ступенька): над головой должно быть место
        const t1 = W.get(nx, y, nz), stair = BLOCKS[t1] && BLOCKS[t1].stair;
        const head = stair ? 0 : k0 + 2 * XZ < D.length ? cost[D[k0 + 2 * XZ]] : 0;
        if (head < Infinity) {
          const c2 = stand(nx, y + 1, nz);
          if (c2 < Infinity) visit(k0, g0, nx, y + 1, nz, (stair ? 1.1 : 1.6) + c2 + head);
        }
        // вниз: шагаем в пустоту и падаем до пола (не глубже 5 блоков)
        if (pass(nx, y, nz)) {
          for (let d = 1; d <= 5; d++) {
            if (stand(nx, y - d, nz) === 0) { visit(k0, g0, nx, y - d, nz, 1 + d * 0.4); break; }
            if (W.block(nx, y - d, nz)) break;
          }
        }
      }
    }
    // собираем путь от цели (или ближайшей к ней клетки) назад к старту
    let k = found >= 0 ? found : best;
    const path = [];
    while (k !== sk && k >= 0) { path.push(this.unkey(k)); k = PAR[k]; }
    path.reverse();
    return { path, found: found >= 0, n };
  },

  // В какой клетке стоят ноги. +0.55: на половинке ступеньки (ноги на высоте y+0.5) считаем, что уже стоим
  // над ступенькой — иначе поиск пути начинался бы «изнутри» ступеньки и не видел дороги вверх
  cellOf(pos) { return { x: Math.floor(pos.x), y: Math.floor(pos.y + 0.55), z: Math.floor(pos.z) }; },

  // ---------- Боевая группа (v0.65) ----------
  // Товарищи по атаке: сержанты других групп его отделения с тем же приказом (в зачистке — и с той же целью).
  // Бойцы группы держат строй за своим сержантом (slot) — им веер не нужен (v0.97)
  squad(s) {
    if (!s.sgt) return [];
    return this.list.filter((o) => o !== s && o.mine && o.alive && o.sgt && o.team === s.team && o.sq === s.sq && o.mode === s.mode && (s.mode !== 'clear' || o.hunt === s.hunt));
  },
  // Штрафы для поиска пути: клетки на путях товарищей и там, где они стоят (рядом — меньше).
  // Поиск выбирает дорожку в стороне — группа идёт веером, а не толпой и не гуськом
  // (v0.96: в общем массиве с «поколением» вместо Map — с 25 товарищами Map строилась дольше самого поиска)
  avoidMap(s) {
    const pf = this.pfArrays(), A = pf.av, G = pf.avGen, stamp = ++pf.avStamp, R = SQUAD.laneR, n = pf.n;
    const done = pf.avDone || (pf.avDone = new Uint32Array(n));
    const mark = (c) => {
      const c0 = this.key(c.x, c.y, c.z);
      if (c0 >= 0 && c0 < n) { if (done[c0] === stamp) return; done[c0] = stamp; } // эту клетку уже отмечали (пути товарищей часто совпадают)
      for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
        const d = Math.max(Math.abs(dx), Math.abs(dz)), pen = SQUAD.lane * (1 - d / (R + 1));
        const k = this.key(c.x + dx, c.y, c.z + dz);
        if (k < 0 || k >= n) continue;
        if (G[k] !== stamp) { G[k] = stamp; A[k] = 0; }
        if (pen > A[k]) A[k] = pen;
      }
    };
    for (const o of this.squad(s)) {
      mark(this.cellOf(o.body.pos));
      for (const c of o.path) mark(c);
    }
    return { stamp };
  },
  // Сколько идти до цели по прямой (кто в группе впереди)
  goalDist(s) {
    const pos = s.body.pos;
    if (s.mode === 'clear') { const m = this.huntAt(s.hunt); return m ? Math.hypot(m.x - pos.x, m.z - pos.z) : 0; }
    const cells = MAP.beds[1 - s.team];
    return cells ? Math.hypot(cells[0][0] + 0.5 - pos.x, cells[0][2] + 0.5 - pos.z) : 0;
  },

  // Клетки, где стоят машины (v0.93): машина твёрдая, а поиск пути о ней не знает — без этого боец
  // упирался в борт, вместо того чтобы обойти к нужной двери. Свои «тут не пройти» добавит plan
  carBan(s) {
    const ban = new Map(), p = s.body.pos, m = 0.25; // m — запас: полтела бойца
    for (const c of Car.solids()) {
      if (Math.hypot(c.pos.x - p.x, c.pos.z - p.z) > 40) continue;
      const R = Math.ceil(c.len / 2 + 1), cx = Math.floor(c.pos.x), cz = Math.floor(c.pos.z), cy = Math.floor(c.pos.y + 0.55);
      const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
      for (let x = cx - R; x <= cx + R; x++) for (let z = cz - R; z <= cz + R; z++) {
        const dx = x + 0.5 - c.pos.x, dz = z + 0.5 - c.pos.z;
        if (Math.abs(dx * co - dz * si) > CAR.width / 2 + m || Math.abs(dx * si + dz * co) > c.len / 2 + m) continue;
        for (const y of [cy - 1, cy, cy + 1]) ban.set(this.key(x, y, z), Infinity);
      }
    }
    return ban;
  },

  // Пересчитать путь к цели по приказу
  plan(s, goalPos) {
    const from = this.cellOf(s.body.pos);
    // медик идёт к раненому — как «за мной», только вплотную; к двери вездехода — тоже вплотную
    // в строю за сержантом (v0.97) — к своему месту, коротким путём и без поломки
    const mode = this.goingToHeal(s) ? 'heal' : s.uavGo ? 'uav' : s.seat && !s.ride ? 'board' : s.line ? 'line' : s.mode;
    const far = mode === 'bed' || mode === 'clear';
    const ctx = { ban: this.carBan(s), dig: mode === 'bed', team: s.team, limit: far ? 9000 : mode === 'line' ? 1500 : 5000, avoid: far ? this.avoidMap(s) : null };
    let goal, h;
    if (mode === 'clear') {
      // зачистка: дойти до места в 5 клетках от террориста, на его этаже (±1), ОТКУДА ЕГО ВИДНО — и там стрелять
      const m = this.huntAt(s.hunt);
      if (!m) { s.path = []; return false; } // цель только что погибла — новую выберет pickHunt
      const gx = Math.floor(m.x), gy = Math.floor(m.y + 0.1), gz = Math.floor(m.z);
      const chest = new THREE.Vector3(m.x, m.y + 1.2, m.z), seen = new Map();
      goal = (x, y, z) => {
        if (Math.max(Math.abs(x - gx), Math.abs(z - gz)) > 5 || Math.abs(y - gy) > 1) return false;
        const k = this.key(x, y, z);
        if (!seen.has(k)) {
          const eye = new THREE.Vector3(x + 0.5, y + 1.5, z + 0.5), d = eye.distanceTo(chest);
          const wall = App.world.raycast(eye, chest.clone().sub(eye).normalize(), d);
          seen.set(k, !wall || wall.dist > d - 0.9); // как в pickTarget: у самого боевика подоконник не мешает
        }
        return seen.get(k);
      };
      h = (x, y, z) => Math.hypot(x - gx, z - gz) + Math.abs(y - gy) * 2;
    } else if (mode === 'uav') {
      // оператор БПЛА: к сундуку (в пределах r от него, на его уровне ±1) или в ближайшую клетку под открытым небом
      const u = s.uavGo;
      if (u.kind === 'sky') {
        goal = (x, y, z) => this.sky(x, y, z);
        h = () => 0;
        ctx.limit = 3000;
      } else {
        const gy = Math.floor(u.p.y + 0.1);
        goal = (x, y, z) => Math.hypot(x + 0.5 - u.p.x, z + 0.5 - u.p.z) <= u.r && Math.abs(y - gy) <= 1;
        h = (x, y, z) => Math.max(0, Math.hypot(x + 0.5 - u.p.x, z + 0.5 - u.p.z) - u.r) + Math.abs(y - gy) * 0.7;
      }
    } else if (mode === 'bed') {
      const cells = MAP.beds[1 - s.team];
      goal = (x, y, z) => cells.some(([bx, by, bz]) => Math.max(Math.abs(x - bx), Math.abs(z - bz)) <= 1 && y >= by - 1 && y <= by + 1);
      const [bx, by, bz] = cells[0];
      h = (x, y, z) => Math.hypot(x - bx, z - bz) + Math.abs(y - by) * 0.7;
    } else {
      const gx = Math.floor(goalPos.x), gy = Math.floor(goalPos.y + 0.1), gz = Math.floor(goalPos.z);
      const r = mode === 'stay' ? 0 : mode === 'heal' || mode === 'board' || mode === 'line' ? 1 : 2; // у двери — последние шаги напрямую (brain)
      goal = (x, y, z) => Math.max(Math.abs(x - gx), Math.abs(z - gz)) <= r && y === gy; // рядом и на твоём уровне
      h = (x, y, z) => Math.hypot(x - gx, z - gz) + Math.abs(y - gy) * 0.7;
    }
    Mines.ban(ctx.ban, s.team); // свои мины обходят (v1.51)
    // чистим старые «тут не пройти»
    for (const [k, until] of s.ban) if (until < Game.time) s.ban.delete(k);
    for (const [k, until] of s.ban) ctx.ban.set(k, until);
    let res = this.findPath(from, goal, h, ctx);
    s.digPath = ctx.dig;
    if (mode === 'clear' && !res.found) { // пройти нельзя (заложили вход) — тогда с поломкой стен
      const res2 = this.findPath(from, goal, h, { ...ctx, dig: true, avoid: null }); // без штрафов: иначе прорубал бы «свою» дорожку сквозь стены
      if (res2.found) { res = res2; s.digPath = true; }
      else { // и так не добраться (крыша домика без лестницы) — этого пока пропускаем, берём следующего
        s.skip.set(s.hunt, Game.time + 20);
        s.huntT = 0;
        s.path = [];
        return false;
      }
    }
    // счётчик «застрял» сбрасываем, только если следующая точка пути другая: путь пересчитывается раз в 1–2 с,
    // и раньше каждый пересчёт обнулял его — «2 с без толку → обойти» почти никогда не срабатывало
    const was = s.path[0], now = res.path[0];
    if (!was || !now || was.x !== now.x || was.y !== now.y || was.z !== now.z) { s.bestD = Infinity; s.stuckT = 0; }
    s.path = res.path;
    return res.found;
  },

  // ============================================================
  // МОЗГИ (только у хозяина), каждый кадр
  // ============================================================
  think(dt) {
    if (!this.list.some((s) => s.mine && s.alive)) { this.spotted.clear(); this.broadcast(dt); return; }
    const targets = this.targets();
    this.spot(dt, targets);
    // где ты стоишь (пока ты в прыжке — берём, где стоял: иначе цель скакала бы вверх-вниз)
    const P = App.player;
    if (Game.alive && (P.onGround || !this.ownerAt)) this.ownerAt = P.pos.clone();
    this.seats(); // ты в вездеходе — кому какое место
    let budget = 2; // путей за кадр (на всех) — чтобы не тормозило, если рядовых много
    for (const s of this.list) {
      if (!s.mine || !s.alive) continue;
      budget -= this.brain(s, dt, targets, budget > 0) ? 1 : 0;
    }
    this.broadcast(dt);
  },

  // ============================================================
  // РАЗВЕДКА (v1.42, просьба владельца): враги, которых видят твои бойцы, — красные точки на миникарте и большой карте.
  // Раз в SPOT.every: по каждому врагу (соперник, его рядовые, боты) — видит ли его хоть один твой боец: ближе SPOT.range,
  // луч от глаз не упёрся в стену, не сквозь дым (как в pickTarget). По кому твой боец уже стреляет — видят без луча.
  // Пропал из виду — точка остаётся там, где его видели последний раз, и бледнеет SPOT.keep секунд. Погиб — точка сразу пропадает.
  // Сеть не нужна: каждый видит то, что видят его бойцы. Ты сам в разведку не входишь — только бойцы.
  // ============================================================
  spotted: new Map(), // ключ цели (как в targets()) → { x, z, t } — где и когда видели
  spotT: 0,
  spot(dt, targets) {
    if ((this.spotT -= dt) > 0) return;
    this.spotT = SPOT.every;
    const mine = this.list.filter((s) => s.mine && s.alive), R2 = SPOT.range * SPOT.range, alive = new Set();
    let rays = SPOT.rays; // лучей за раз на всех — чтобы в большом бою не тормозило
    for (const t of targets) {
      if (t.kind === 'me' || t.mine || t.team === Game.myTeam) continue;
      alive.add(t.key);
      let seen = mine.some((s) => s.cur && s.cur.key === t.key);
      const aim = new THREE.Vector3(t.pos.x, t.pos.y + t.h * 0.8, t.pos.z);
      for (const s of mine) {
        if (seen || rays <= 0) break;
        const p = s.body.pos, dx = aim.x - p.x, dz = aim.z - p.z;
        if (dx * dx + dz * dz > R2) continue;
        const eye = new THREE.Vector3(p.x, p.y + 1.5, p.z), d = eye.distanceTo(aim);
        rays--;
        const wall = App.world.raycast(eye, aim.clone().sub(eye).normalize(), d);
        if (wall && wall.dist < d - (t.kind === 'M' ? 0.9 : 0.3)) continue; // бот в окне высовывается — как в pickTarget
        if (Smoke.blocks(eye, aim)) continue;
        seen = true;
      }
      if (seen) this.spotted.set(t.key, { x: t.pos.x, z: t.pos.z, t: Game.time });
    }
    for (const [k, v] of this.spotted) if (!alive.has(k) || Game.time - v.t > SPOT.keep) this.spotted.delete(k);
  },

  // Все, в кого может попасть пуля: я, соперник, боевики, рядовые. pos — ноги, h — рост
  targets() {
    const t = [];
    if (Game.alive) t.push({ kind: 'me', team: Game.myTeam, pos: App.player.bodyPos(), h: 1.8, key: 'me' });
    const R = Game.remote;
    if (R && Game.remoteAlive && R.visible) t.push({ kind: 'P', team: Game.enemyTeam(), pos: R.bodyPos(), h: R.sneak ? 1.6 : 1.85, key: 'P' });
    Mobs.list.forEach((m, i) => { if (m.view.alive && m.view.root.visible) t.push({ kind: 'M', i, team: -1, pos: m.view.root.position, h: 1.9, key: 'M' + i }); });
    for (const s of this.list) if (s.alive) t.push({ kind: 'S', id: s.id, mine: s.mine, team: s.team, pos: s.view.root.position, h: 1.9, key: 'S' + s.id });
    return t;
  },

  // Один рядовой: куда идти, в кого стрелять, двигаем. Возвращает true, если считал путь
  brain(s, dt, targets, canPlan) {
    const P = App.player, pos = s.body.pos;
    let planned = false;
    s.pathT -= dt; s.jumpCd -= dt;
    s.airT = s.body.onGround ? 0 : s.airT + dt;
    const riding = !!s.ride; // сидит в вездеходе: не ходит, место ставит машина (seatIn)

    // ----- куда идти по приказу -----
    let goal = null, want = false;
    const enemy = 1 - s.team;
    if (riding) { s.path = []; s.dig = null; }
    else if (s.mode === 'bed' && !Game.bedStanding(enemy)) this.bedGone(s);
    // в строю огневой группы (v0.97): тот же приказ, что у сержанта, — идёт за ним клином, а путь к цели ищет сержант
    const L = this.leaderOf(s);
    if (L && s.mode === 'clear' && L.mode !== 'clear') this.setMode(s, L.mode); // у сержанта зачистка кончилась — и у группы
    // «стоять» — без строя, кроме приказа с карты сержанту: тогда группа идёт за ним и встаёт клином вокруг (squadGo, v1.34)
    s.line = !riding && !!L && L.mode === s.mode && (s.mode !== 'stay' || s.squadGo) && !L.ride && !s.seat;
    if (riding) { /* едет */ }
    else if (s.line) {
      goal = this.slot(s, L, dt);
      if (s.mode === 'clear') s.hunt = L.hunt; // бьёт ту же цель, что сержант
      const d = Math.hypot(goal.x - pos.x, goal.z - pos.z), dy = Math.abs(goal.y - this.cellOf(pos).y);
      want = d > (s.moving ? SQUAD.slotStop : SQUAD.slotStart) || dy >= 1;
    }
    else if (s.mode === 'follow') {
      if (Game.alive && this.ownerAt) {
        goal = this.ownerAt;
        const d = Math.hypot(goal.x - pos.x, goal.z - pos.z), dy = Math.abs(this.cellOf(goal).y - this.cellOf(pos).y);
        // догоняем, когда отстал или ты на другом уровне; останавливаемся рядом
        want = d > (s.moving ? SOLDIER.followNear : SOLDIER.followFar) || dy >= 1;
      }
    } else if (s.mode === 'stay') {
      if (s.queue && s.queue.length && Math.hypot(s.stay.x - pos.x, s.stay.z - pos.z) < 1.2 && Math.abs(s.stay.y - pos.y) <= 1) this.nextPoint(s);
      if (this.bedAtGoal(s)) return this.brain(s, dt, targets, canPlan); // пришли, а рядом вражеская кровать — на неё
      goal = s.stay;
      want = Math.hypot(s.stay.x - pos.x, s.stay.z - pos.z) > 0.6 || Math.abs(s.stay.y - pos.y) > 1;
    } else if (s.mode === 'clear') {
      if (this.pickHunt(s, dt)) {
        const m = this.huntAt(s.hunt);
        goal = new THREE.Vector3(m.x, m.y, m.z);
        // свою цель видно и она близко — стоим и стреляем, дальше не лезем
        want = !s.dig && !(s.cur && s.cur.key === s.hunt && Math.hypot(m.x - pos.x, m.z - pos.z) < 8);
      }
    } else if (s.mode === 'bed') {
      want = !s.dig;
      // дошёл до кровати — ломает её
      const cells = MAP.beds[enemy], me = this.cellOf(pos);
      if (!s.dig && cells.some(([bx, by, bz]) => Math.max(Math.abs(me.x - bx), Math.abs(me.z - bz)) <= 1 && me.y >= by - 1 && me.y <= by + 1)) {
        const [bx, by, bz] = cells[0];
        s.dig = { x: bx, y: by, z: bz, f: 0, tick: 0 };
        want = false;
      }
    }
    // ----- за ним место в вездеходе: идём к двери, дошли и машина почти стоит — садимся -----
    if (!riding && s.seat) {
      const c = Car.cur && Car.cur.kind === s.carKind ? Car.cur : null, d = c && this.door(c, s.seat, s.body);
      if (!d) s.seat = null; // к двери не подойти (машина у стены) — пешком
      else {
        goal = d; want = true;
        if (Math.hypot(d.x - pos.x, d.z - pos.z) < 1.6 && Math.abs(d.y - pos.y) < 1.2 && Math.abs(c.speed) < 1.5) { this.board(s); want = false; }
      }
    }
    // ----- медик: раненый важнее приказа (первым — командир) -----
    if (s.medic) {
      const p = this.pickPatient(s), key = p ? p.key : null;
      if (key !== s.patientKey) { // сменился раненый — путь заново
        s.patientKey = key; s.healT = 0; s.path = []; s.pathT = 0;
        if (p && p.kind === 'me' && !p.near && Game.time - (this.medFeedT || -99) > 6) { this.medFeedT = Game.time; UI.feed('Медик: «Командир ранен — иду!»'); }
      }
      s.patient = p;
      if (this.goingToHeal(s)) {
        s.dig = null; // бросает долбить стену/кровать
        goal = p.pos;
        want = !p.near;
      }
    }
    // ----- оператор БПЛА: дрон в воздухе — стоит; нет дрона — к сундуку; есть — под открытое небо и запуск -----
    if (s.uav) {
      if (s.uavD) { goal = null; want = false; s.dig = null; s.path = []; }
      else {
        const u = riding ? null : this.uavPlan(s);
        const key = u ? u.kind + (u.kind === 'chest' ? u.at : '') : null;
        if (key !== s.uavKey) { s.uavKey = key; s.path = []; s.pathT = 0; }
        s.uavGo = u;
        if (u) { s.dig = null; goal = u.p; want = true; }
        if (s.uavD) { goal = null; want = false; s.path = []; } // только что запустил
      }
    }
    s.moving = want;

    // ----- путь -----
    if (want && canPlan && (s.airT < 1) && (s.pathT <= 0 || !s.path.length || (goal && s.goalAt && s.goalAt.distanceTo(goal) > 2.5))) {
      const found = this.plan(s, goal);
      s.goalAt = goal ? goal.clone() : null;
      s.pathT = s.line ? 0.7 : s.mode === 'bed' ? 2 : s.mode === 'clear' ? 1.5 : 1;
      if (!found && !s.path.length) s.pathT = 2; // туда не дойти, и ближе уже некуда — стоим и реже пересчитываем
      planned = true;
    }
    if (!want) s.path = [];

    // ----- идём по пути -----
    let dir = null;
    if (s.dig) this.digStep(s, dt);
    else if (s.path.length) {
      const w = s.path[0];
      const block = s.digPath ? this.blockerOn(s, w) : null;
      if (block) s.dig = { x: block[0], y: block[1], z: block[2], f: 0, tick: 0 };
      else {
        const dx = w.x + 0.5 - pos.x, dz = w.z + 0.5 - pos.z, d = Math.hypot(dx, dz);
        const cy = this.cellOf(pos).y;
        if (d < 0.32 && Math.abs(cy - w.y) <= 1) { s.path.shift(); s.bestD = Infinity; s.stuckT = 0; }
        else {
          dir = { x: dx / d, z: dz / d };
          if (s.sgt) { // куда идёт сержант (сглажено — строй не дёргается на каждом повороте пути)
            const f = s.fwd || { x: dir.x, z: dir.z }, k = Math.min(1, dt * 1.5);
            const fx = f.x + (dir.x - f.x) * k, fz = f.z + (dir.z - f.z) * k, fl = Math.hypot(fx, fz) || 1;
            s.fwd = { x: fx / fl, z: fz / fl };
          }
          // клетка выше — прыгаем (на ступеньку физика поднимет сама, но и прыжок не мешает).
          // И когда пол там выше ног больше чем на шаг: со ступеньки (ноги на половинке) на подоконник — целый блок
          if ((w.y > cy || this.floorY(w.x, w.y, w.z) - pos.y > 0.55) && d < 1.5 && s.body.onGround && s.jumpCd <= 0) { s.jump = true; s.jumpCd = 0.35; }
          // застрял? (не приближаемся к точке пути)
          if (d < s.bestD - 0.05) { s.bestD = d; s.stuckT = 0; }
          else s.stuckT += dt;
          if (s.stuckT > 0.7 && s.body.onGround && s.jumpCd <= 0) { s.jump = true; s.jumpCd = 0.6; }
          if (s.stuckT > SOLDIER.stuckTime) { // не пройти — запоминаем клетку на 8 с и ищем другой путь
            s.ban.set(this.key(w.x, w.y, w.z), Game.time + 8);
            s.path = []; s.pathT = 0; s.stuckT = 0;
          }
        }
      }    } else if (want && s.seat && goal) { // путь кончился у двери вездехода — последние шаги прямо к ней
      const dx = goal.x - pos.x, dz = goal.z - pos.z, d = Math.hypot(dx, dz);
      if (d > 0.2) dir = { x: dx / d, z: dz / d };
    }

    // ----- бой (медик, перевязывая другого, не стреляет) -----
    const bandage = this.goingToHeal(s) && s.patient.near;
    if (bandage) { s.cur = null; s.tgt = null; s.burstLeft = 0; s.droneAt = null; }
    else this.fight(s, dt, targets);
    if (s.medic) this.treat(s, dt);
    if (s.tag) { const tx = this.tagText(s); if (tx !== s.tag.userData.text) this.setTag(s.tag, tx); }

    // ----- движение (та же физика, что у игрока) -----
    let speed = SOLDIER.walk;
    if (s.mode === 'follow' && !s.line && goal && pos.distanceTo(goal) > 8) speed = SOLDIER.run; // сильно отстал — бегом
    if (s.line && goal) { // отстал от своего места в строю — прибавляет шаг, сильно отстал — бегом
      const d = Math.hypot(goal.x - pos.x, goal.z - pos.z);
      if (d > 5) speed = SOLDIER.run; else if (d > 2.5) speed = Math.min(SOLDIER.run, SOLDIER.walk * 1.25);
    }
    if (this.goingToHeal(s) && goal && pos.distanceTo(goal) > 4) speed = SOLDIER.run;  // медик к раненому — бегом
    if (s.uavGo && goal && pos.distanceTo(goal) > 6) speed = SOLDIER.run;             // оператор за дроном — бегом
    if (s.mapGo && s.mode === 'stay' && goal && pos.distanceTo(goal) > 8) speed = SOLDIER.run; // приказ с карты — к точке бегом
    if (s.burstLeft > 0) speed *= 0.6;                                               // стреляя, идёт медленнее
    const attack = s.mode === 'clear' || s.mode === 'bed';
    if (attack && dir && s.sgt && !this.goingToHeal(s)) { // сержант ждёт отставших бойцов своей группы (v0.97)
      const lag = this.fireTeam(s).some((o) => o !== s && !o.ride && !this.goingToHeal(o) && o.body.pos.distanceTo(pos) > SQUAD.wait);
      if (lag) speed *= SQUAD.leadSlow;
    }
    if (attack && dir && !s.line && !this.goingToHeal(s)) { // боевая группа: дистанция в колонне и не отрываться от своих
      const team = this.squad(s);
      const ahead = team.some((o) => {
        const p = o.view.root.position, ox = p.x - pos.x, oz = p.z - pos.z, od = Math.hypot(ox, oz);
        return od < SQUAD.gap && od > 0.001 && Math.abs(p.y - pos.y) < 1.5 && (ox * dir.x + oz * dir.z) / od > 0.6;
      });
      if (ahead) speed *= SQUAD.gapSlow;
      else if (team.length && this.goalDist(s) < Math.min(...team.map((o) => this.goalDist(o))) - SQUAD.lead) speed *= SQUAD.leadSlow;
    }
    // не толпиться: расходятся друг от друга и от хозяина (в атаке — шире)
    const sep = attack ? SQUAD.sep : 0.8;
    let sx = 0, sz = 0;
    for (const o of this.list) {
      if (o === s || !o.alive) continue;
      const ox = pos.x - o.view.root.position.x, oz = pos.z - o.view.root.position.z, od = Math.hypot(ox, oz);
      if (od < sep && od > 0.001 && Math.abs(pos.y - o.view.root.position.y) < 1.5) { sx += ox / od * (sep - od); sz += oz / od * (sep - od); }
    }
    if (Game.alive) {
      const ox = pos.x - P.pos.x, oz = pos.z - P.pos.z, od = Math.hypot(ox, oz);
      if (od < 1 && od > 0.001 && Math.abs(pos.y - P.pos.y) < 1.5) { sx += ox / od * (1 - od); sz += oz / od * (1 - od); }
    }
    const wx = (dir ? dir.x * speed : 0) + sx * 4, wz = (dir ? dir.z * speed : 0) + sz * 4;
    if (!s.ride) this.physics(s, dt, wx, wz); // в машине тело не падает и не толкается — его везут

    // ----- куда смотрит -----
    if (bandage) { // перевязывает: лицом к раненому, автомат опущен
      s.yaw = Math.atan2(-(s.patient.pos.x - pos.x), -(s.patient.pos.z - pos.z));
      s.pitch = -0.7;
    } else if (s.uavD) { // ведёт дрон: лицом туда, где дрон (смотрит в очки, пульт в руках)
      const d = s.uavD.pos;
      if (Math.hypot(d.x - pos.x, d.z - pos.z) > 1) s.yaw = Math.atan2(-(d.x - pos.x), -(d.z - pos.z));
      s.pitch = 0;
    } else if (s.droneAt) { // стреляет по дрону
      const d = s.droneAt;
      s.yaw = Math.atan2(-(d.x - pos.x), -(d.z - pos.z));
      s.pitch = Math.atan2(d.y - (pos.y + 1.5), Math.hypot(d.x - pos.x, d.z - pos.z));
    } else if (s.cur) {
      const c = s.cur;
      s.yaw = Math.atan2(-(c.pos.x - pos.x), -(c.pos.z - pos.z));
      s.pitch = Math.atan2(c.pos.y + 1.1 - (pos.y + 1.5), Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z));
    } else {
      s.pitch = 0;
      if (s.dig) s.yaw = Math.atan2(-(s.dig.x + 0.5 - pos.x), -(s.dig.z + 0.5 - pos.z));
      else if (dir) s.yaw = Math.atan2(-dir.x, -dir.z);
      else if (s.ride && Car.my[s.carKind]) s.yaw = Car.my[s.carKind].yaw; // едет — смотрит вперёд
    }
    s.view.root.position.copy(pos);
    s.view.setTarget(pos.x, pos.y, pos.z, s.yaw);
    s.view.aimPitch = s.pitch;
    return planned;
  },

  // ============================================================
  // МЕДИК (v0.80)
  // ============================================================
  // Идёт ли медик лечить кого-то другого (не себя)
  goingToHeal(s) { return !!(s.medic && s.patient && s.patient.kind !== 'self'); },

  // Кого лечить: { kind: 'me' | 'S' | 'self', key, pos, near, s? } или null.
  // Первым — командир (ты), потом свой раненый рядовой/медик (самый тяжёлый поближе), потом сам.
  // По приказу «стоять» с места не уходит — только те, кто уже рядом.
  pickPatient(s) {
    const pos = s.body.pos, P = App.player, stay = s.mode === 'stay' || !!s.ride; // в машине — тоже только тех, кто рядом
    const near = (p) => Math.hypot(p.x - pos.x, p.z - pos.z) <= MEDIC.reach && Math.abs(p.y - pos.y) < 1.5;
    const ok = (p) => (stay ? near(p) : pos.distanceTo(p) <= MEDIC.seek);
    if (Game.alive && Game.fighting() && Game.hp < PLAYER.maxHp) {
      const at = this.ownerAt || P.pos; // ты в прыжке — идём туда, где стоял
      if (ok(P.pos)) return { kind: 'me', key: 'me', pos: at, near: near(P.pos) };
    }
    let best = null, bestS = Infinity;
    for (const o of this.list) {
      if (o === s || !o.mine || !o.alive || o.hp >= SOLDIER.hp) continue;
      const p = o.body.pos;
      if (!ok(p)) continue;
      const sc = pos.distanceTo(p) + 12 * o.hp / SOLDIER.hp; // тяжёлый раненый важнее близкого
      if (sc < bestS) { bestS = sc; best = o; }
    }
    if (best) return { kind: 'S', key: 'S' + best.id, s: best, pos: best.body.pos, near: near(best.body.pos) };
    if (s.hp < SOLDIER.hp) return { kind: 'self', key: 'self', s, pos, near: true };
    return null;
  },

  // Перевязка: раз в MEDIC.every с — +MEDIC.heal раненому. Себя — только когда тихо (никого не видит, по нему не стреляли)
  treat(s, dt) {
    const p = s.patient, was = s.healing;
    s.healing = !!p && p.near && (p.kind !== 'self' || (!s.cur && !s.droneAt && s.hitT <= 0 && !s.moving));
    if (s.healing !== was) { // убрал АК и достал бинт / убрал бинт и берёт АК
      s.view.setBandage(s.healing);
      this.sendT = 0;
      if (s.healing) s.healT = -MEDIC.swap; // первая перевязка — после того, как достал бинт
      else s.drawT = MEDIC.swap;
    }
    if (!s.healing) return;
    const pos = s.body.pos;
    if (!was && p.kind === 'me') Sound.play('medkit');
    if ((s.healT += dt) < MEDIC.every) return;
    s.healT = 0;
    if (p.kind === 'me') {
      Game.hp = Math.min(PLAYER.maxHp, Game.hp + MEDIC.heal);
      UI.hud();
      this.healFx(App.player.pos);
      if (Game.hp >= PLAYER.maxHp) { Sound.play('healed'); UI.feed('Медик: «Готово, командир! Как новенький»'); }
    } else {
      const o = p.s;
      o.hp = Math.min(SOLDIER.hp, o.hp + MEDIC.heal);
      o.view.setHp(o.hp);
      this.sendT = 0;
      this.healFx(o.body.pos);
      if (o.hp >= SOLDIER.hp) Sound.play('healed', { x: pos.x - 0.5, y: pos.y + 0.5, z: pos.z - 0.5 });
    }
  },

  // Зелёные крестики над тем, кого лечат (видно только хозяину)
  healFx(at) {
    if (!this.crossTex) {
      const c = document.createElement('canvas'); c.width = c.height = 16;
      const g = c.getContext('2d');
      g.fillStyle = '#1c4a1c'; g.fillRect(5, 1, 6, 14); g.fillRect(1, 5, 14, 6);
      g.fillStyle = '#6ae05a'; g.fillRect(6, 2, 4, 12); g.fillRect(2, 6, 12, 4);
      this.crossTex = new THREE.CanvasTexture(c);
      this.crossTex.magFilter = THREE.NearestFilter;
      this.crossTex.colorSpace = THREE.SRGBColorSpace;
    }
    this.fx = this.fx || [];
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.crossTex, transparent: true, depthWrite: false }));
      sp.scale.set(0.22, 0.22, 1);
      sp.position.set(at.x + (Math.random() - 0.5) * 0.8, at.y + 0.9 + Math.random() * 0.6, at.z + (Math.random() - 0.5) * 0.8);
      this.scene.add(sp);
      this.fx.push({ sp, t: 0, life: 0.9 + Math.random() * 0.3 });
    }
  },

  // ============================================================
  // ОПЕРАТОР БПЛА (v1.05)
  // ============================================================
  // Над клеткой (x, y, z) открытое небо — до верха мира ничего нет (иначе дрон врежется в крышу при взлёте)
  sky(x, y, z) {
    const W = App.world;
    for (let yy = y + 2; yy < WORLD.Y; yy++) if (W.get(x, yy, z) !== B.AIR) return false;
    return true;
  },

  // Свои сундуки, где есть дрон: армейский (Game.chest), склад на базе (v1.27) и в машинах. Ближайший → { kind, at, p, r, cells } или null.
  // По приказу «стоять» с места не уходит — только сундук рядом
  uavChest(s) {
    const pos = s.body.pos, stay = s.mode === 'stay';
    const list = [], c = MAP.chests[s.team];
    if (c && s.team === Game.myTeam && Inv.count(Game.chest, 'fpv'))
      list.push({ kind: 'chest', at: 'box', p: new THREE.Vector3(c.x + 0.5, c.y, c.z + 0.5), r: UAV.reach, cells: Game.chest });
    const dp = MAP.shops[s.team]; // склад на базе: туда приходят купленные дроны
    if (dp && s.team === Game.myTeam && Game.depot && Inv.count(Game.depot, 'fpv'))
      list.push({ kind: 'chest', at: 'depot', p: new THREE.Vector3(dp.x, dp.y, dp.z), r: 0.9 + UAV.reach, cells: Game.depot });
    for (const car of Car.mine()) // хранилища моих машин (вездеход, пикап)
      if (Inv.count(car.cells, 'fpv') && Math.abs(car.speed) < 1) // едущую машину не догоняет
        list.push({ kind: 'chest', at: 'car', p: car.pos.clone(), r: Math.max(CAR.width, Car.spec(car).length) / 2 + UAV.reach, cells: car.cells });
    let best = null, bd = Infinity;
    for (const o of list) {
      const d = Math.hypot(o.p.x - pos.x, o.p.z - pos.z);
      if (d > (stay ? o.r + 0.6 : UAV.seek) || d >= bd) continue;
      bd = d; best = o;
    }
    return best;
  },

  // Есть ли враг ближе UAV.wake по горизонтали (запускать дрон, когда до врага не долететь, — тратить впустую)
  uavEnemyNear(s) {
    const pos = s.body.pos, R = Game.remote, near = (p) => Math.hypot(p.x - pos.x, p.z - pos.z) < UAV.wake;
    if (R && Game.remoteAlive && R.visible && near(R.root.position)) return true;
    if (Mobs.list.some((m) => m.view.alive && m.view.root.visible && near(m.view.root.position))) return true;
    return this.list.some((o) => o.alive && o.team !== s.team && near(o.view.root.position));
  },

  // Что делать оператору (не в полёте): null — ничего особого (слушает приказ),
  // { kind: 'chest', p, r } — идёт к сундуку, { kind: 'sky', p } — идёт под открытое небо. Дошёл — берёт дрон / запускает
  uavPlan(s) {
    const pos = s.body.pos, me = this.cellOf(pos);
    if (!s.uavHas) {
      const c = this.uavChest(s);
      if (!c) return null;
      if (Math.hypot(c.p.x - pos.x, c.p.z - pos.z) <= c.r + 0.6 && Math.abs(c.p.y - pos.y) < 2) {
        if (Inv.take(c.cells, 'fpv', 1)) {
          s.uavHas = true;
          UI.feed(`Оператор БПЛА взял дрон ${c.at === 'car' ? 'из машины' : c.at === 'depot' ? 'со склада' : 'из сундука'}`);
          Sound.play('click', { x: pos.x - 0.5, y: pos.y + 0.5, z: pos.z - 0.5 });
          if (Game.chestOpen && UI.chestCells === c.cells) UI.renderInv(); // ты как раз смотришь в этот сундук
        }
        return null;
      }
      return c;
    }
    if (!Game.fighting() || !this.uavEnemyNear(s)) return null; // воевать не с кем — дрон держит при себе
    if (this.sky(me.x, me.y, me.z) && s.body.onGround) {
      s.uavHas = false;
      s.uavD = Drone.botLaunch(s);
      s.view.setPilot(true);
      s.burstLeft = 0;
      this.sendT = 0;
      UI.feed('Оператор БПЛА: «Дрон в воздухе, ищу цель!»');
      return null;
    }
    if (s.mode === 'stay') return null; // по приказу «стоять» не уходит — ждёт, пока над ним небо (стоит под крышей)
    // ближайшее место под открытым небом (точка — где начал искать: чтобы путь не пересчитывался каждый кадр)
    if (!s.uavGo || s.uavGo.kind !== 'sky') return { kind: 'sky', p: pos.clone() };
    return s.uavGo;
  },

  // Дрон оператора кончился (взорвался, упал, пропал): убирает пульт, берёт АК
  uavDone(s) {
    s.uavD = null;
    s.drawT = UAV.swap;
    s.view.setPilot(false);
    this.sendT = 0;
  },

  // Табличка над своим: приказ, у медика — с крестиком, а когда лечит — «лечит»
  tagText(s) {
    const g = s.ft ? `${s.sgt ? '★' : ''}${s.sq}-${s.ftn} ` : ''; // группа: «★1-2» — сержант группы 2 отделения 1
    if (s.ride) return g + (s.healing ? '✚ лечит' : s.medic ? '✚ в машине' : 'в машине');
    if (s.uav) return g + (s.uavD ? '✈ в полёте' : s.uavGo && s.uavGo.kind === 'chest' ? '✈ за дроном' : (s.uavHas ? '✈+' : '✈ ') + ORDER_NAMES[s.mode]);
    if (!s.medic) return g + ORDER_NAMES[s.mode];
    return g + (s.healing ? '✚ лечит' : '✚ ' + ORDER_NAMES[s.mode]);
  },

  // Зачистка: кого идём брать. s.hunt — ключ цели, как в targets(): 'M3' — бот (номер в Mobs.list), 'S12' — чужой рядовой
  // (v1.15: с другом зачищают его рядовых). Ближайшего, и сначала — на нижних этажах (разница по высоте «стоит» вчетверо дороже).
  // Цель держит, пока жива; раз в 3 с смотрит, нет ли заметно ближе. Живых не осталось — возвращается к тебе. true — цель есть.
  pickHunt(s, dt) {
    const pos = s.body.pos, cur = this.huntAt(s.hunt);
    if (cur && (s.huntT -= dt) > 0) return true;
    s.huntT = 3;
    const score = (m) => Math.hypot(m.x - pos.x, m.z - pos.z) + Math.abs(m.y - pos.y) * 4;
    let best = null, bestS = Infinity, left = 0;
    for (const { key, at } of this.huntList(s.team)) {
      left++;
      if ((s.skip.get(key) || 0) > Game.time) continue; // до него не дойти — пока пропускаем
      const sc = score(at);
      if (sc < bestS) { bestS = sc; best = key; }
    }
    if (best === null) {
      this.setMode(s, 'follow');
      this.say(left ? 'Рядовой: «До остальных не добраться — возвращаюсь к вам!»' : 'Рядовой: «Чисто! Возвращаюсь к вам!»');
      return false;
    }
    // старая цель жива и почти так же близко — не дёргаемся
    if (cur && best !== s.hunt && !(s.skip.get(s.hunt) > Game.time) && bestS > 0.7 * score(cur)) best = s.hunt;
    if (best !== s.hunt) { s.hunt = best; s.path = []; s.pathT = 0; }
    return true;
  },
  // Где цель зачистки (x, y, z — ноги) или null, если погибла / пропала
  huntAt(key) {
    if (typeof key !== 'string') return null;
    if (key[0] === 'M') { const m = Mobs.list[+key.slice(1)]; return m && m.alive ? m : null; }
    const o = this.byId(+key.slice(1));
    return o && o.alive ? o.view.root.position : null;
  },
  // Все, кого зачищать бойцу команды team: живые боты (офлайн) и чужие рядовые (с другом)
  huntList(team) {
    const out = [];
    Mobs.list.forEach((m, i) => { if (m.alive) out.push({ key: 'M' + i, at: m }); });
    for (const o of this.list) if (o.alive && o.team !== team) out.push({ key: 'S' + o.id, at: o.view.root.position });
    return out;
  },
  // Вражеской кровати больше нет (сломал он, товарищ или ты): есть кого добивать — зачистка, иначе — к тебе (v1.15)
  bedGone(s) {
    if (this.huntList(s.team).length) {
      this.setMode(s, 'clear');
      this.say('Рядовые: «Кровать готова — зачищаем оставшихся!»');
    } else {
      this.setMode(s, 'follow');
      this.say('Рядовой: «Вражеской кровати нет — возвращаюсь к вам!»');
    }
  },
  // Сообщение в ленту не чаще раза в 2 с: иначе десяток бойцов, сменивших приказ разом, завалит ленту одним и тем же
  say(text) {
    if (this.sayText === text && Game.time - this.sayT < 2) return;
    this.sayText = text; this.sayT = Game.time;
    UI.feed(text);
  },

  // Физика тела — как у игрока (те же столкновения и перешагивание ступенек)
  physics(s, dt, wx, wz) {
    const b = s.body, v = b.vel;
    // колючая проволока (v0.64): вязнет и раз в WIRE.every теряет здоровье
    if (App.world.touches(b.pos.x, b.pos.y, b.pos.z, PLAYER.width / 2, PLAYER.height, B.WIRE)) {
      wx *= WIRE.slow; wz *= WIRE.slow;
      if (s.jump) { s.jump = false; if (b.onGround) { v.y = PLAYER.jump * WIRE.jump; b.onGround = false; } }
      s.wireT = (s.wireT || 0) + dt;
      if (s.wireT >= WIRE.every) { s.wireT = 0; this.damage(s.id, WIRE.dmg, null, -1); if (!s.alive) return; }
    } else s.wireT = 0;
    const k = Math.min(1, (b.onGround ? 14 : 6) * dt);
    v.x += (wx - v.x) * k;
    v.z += (wz - v.z) * k;
    if (s.jump && b.onGround) { v.y = PLAYER.jump; b.onGround = false; }
    s.jump = false;
    v.y = Math.max(v.y - PLAYER.gravity * dt, -50);
    // застрял внутри блока (поставили блок прямо в него) — выталкиваем вверх
    if (b.collides(b.pos.x, b.pos.y, b.pos.z)) { b.pos.y = Math.floor(b.pos.y) + 1; v.y = 0; }
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) * dt / 0.35));
    const sdt = dt / steps;
    for (let i = 0; i < steps; i++) {
      const was = b.onGround;
      b.onGround = false;
      b.moveAxis('y', v.y * sdt);
      if (!b.onGround && was && v.y <= 0 && b.groundBelow(b.pos.x, b.pos.y, b.pos.z)) b.onGround = true;
      b.moveAxis('x', v.x * sdt);
      b.moveAxis('z', v.z * sdt);
    }
    if (b.pos.y < VOID_Y) this.kill(s, -1, 'упал в пустоту');
  },

  // Атака на кровать: какой блок на пути к точке w надо сломать (или null)
  blockerOn(s, w) {
    const W = App.world, me = this.cellOf(s.body.pos);
    const cells = [[w.x, w.y, w.z], [w.x, w.y + 1, w.z]];
    if (w.y > me.y) cells.push([me.x, me.y + 2, me.z]); // запрыгнуть — нужно место над головой
    const ctx = { dig: true, team: s.team };
    for (const c of cells) {
      const t = W.get(...c);
      if (t === B.AIR || (this.low(t) && c[1] === w.y)) continue;
      if (this.blockCost(t, ctx) < Infinity) return c;
    }
    return null;
  },

  // Ломает блок (стоит и долбит). Дольше, чем игрок рукой (SOLDIER.digMul)
  digStep(s, dt) {
    const d = s.dig, W = App.world, t = W.get(d.x, d.y, d.z);
    if (t === B.AIR) { s.dig = null; return; }
    const def = BLOCKS[t];
    if (!def || !def.time || bedTeam(t) === s.team) { s.dig = null; return; }
    d.f += dt / (def.time * SOLDIER.digMul);
    if ((d.tick -= dt) <= 0) {
      d.tick = 0.25;
      Game.spawnDebris(d.x, d.y, d.z, t, 2);
      Sound.block('dig', t, d);
    }
    if (d.f < 1) return;
    s.dig = null;
    const bt = bedTeam(t);
    if (bt >= 0) { // вражеская кровать!
      Game.destroyBed(bt, false);
      Net.send({ t: 'bed', team: bt });
      UI.feed('Твой рядовой сломал вражескую кровать!');
      this.bedGone(s); // дальше — зачистка оставшихся (v1.15; раньше просто шёл к тебе)
      return;
    }
    Game.spawnDebris(d.x, d.y, d.z, t);
    Sound.block('break', t, d);
    W.set(d.x, d.y, d.z, B.AIR);
    Net.send({ t: 'block', x: d.x, y: d.y, z: d.z, b: 0 });
    if (Game.breaking && Game.breaking.x === d.x && Game.breaking.y === d.y && Game.breaking.z === d.z) Game.breaking = null;
  },

  // ============================================================
  // БОЙ
  // ============================================================
  // Ближайший враг, которого видно (соперник, его рядовые, боевики)
  // Боевик в окне высовывается с автоматом (mobs.js, lean) — последние 0.9 блока до него подоконник не закрывает,
  // и целимся то в грудь, то в голову (из-под окна грудь закрыта стеной) — иначе он тебя видит, а ты его нет.
  // Кто в рядового только что стрелял (hitBy) — тот цель в первую очередь.
  // (v0.96) Кандидатов сначала сортируем по «важности», потом проверяем лучом по порядку — первый видимый и есть ответ.
  // Раньше луч пускался по каждому, кто важнее уже найденного: в большой перестрелке это сотни лучей на бойца.
  pickTarget(s, targets) {
    const pos = s.body.pos, eye = new THREE.Vector3(pos.x, pos.y + 1.5, pos.z), R = SOLDIER.range, cand = [];
    for (const t of targets) {
      if (t.kind === 'me' || t.team === s.team) continue; // свои — не цель (но под пулю попасть могут)
      const dx = t.pos.x - eye.x, dz = t.pos.z - eye.z;
      if (dx * dx + dz * dz >= R * R) continue;
      // кто стрелял в него — первым; дальше держит свою цель и добивает раненых, а не раскидывает огонь по всем
      let mul = t.key === s.hitBy && s.hitT > 0 ? 0.3 : 1;
      if (t.key === s.tgt) mul *= 0.6;
      if (s.mode === 'clear' && t.key === s.hunt) mul *= 0.5; // зачистка: сначала того, кого идём брать
      if (t.kind === 'M' && Mobs.list[t.i]) mul *= 0.5 + 0.5 * Math.max(0, Mobs.list[t.i].hp) / MOB.hp;
      // боевика — в грудь, а если грудь закрыта подоконником — в голову (та же важность, но после груди)
      const ks = t.kind === 'M' ? MOB_AIMS : SOLDIER_AIMS;
      let score = -1;
      for (let j = 0; j < ks.length; j++) {
        const dy = t.pos.y + t.h * ks[j] - eye.y, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d >= R) break;
        if (score < 0) score = d * mul;
        cand.push({ t, k: ks[j], d, score, j });
      }
    }
    if (!cand.length) return null;
    cand.sort((a, b) => a.score - b.score || a.j - b.j);
    for (const c of cand) {
      const t = c.t, aim = new THREE.Vector3(t.pos.x, t.pos.y + t.h * c.k, t.pos.z);
      // боевик в окне высовывается — последние 0.9 блока до него подоконник не закрывает
      const wall = App.world.raycast(eye, aim.clone().sub(eye).normalize(), c.d);
      if (wall && wall.dist < c.d - (t.kind === 'M' ? 0.9 : 0.3)) continue;
      if (Smoke.blocks(eye, aim)) continue; // сквозь дым не видно (v0.84)
      s.aimY = c.k;
      return t;
    }
    return null;
  },

  fight(s, dt, targets) {
    s.hitT -= dt;
    if (s.medic && (s.healing || (s.drawT -= dt) > 0)) { s.burstLeft = 0; s.droneAt = null; return; } // медик: в руках бинт / ещё берёт АК
    if (s.uav && (s.uavD || (s.drawT -= dt) > 0)) { s.cur = null; s.tgt = null; s.burstLeft = 0; s.droneAt = null; return; } // оператор: в руках пульт / ещё берёт АК
    if (this.antiDrone(s, dt)) return; // чужой дрон в воздухе — сначала его
    if ((s.scanT -= dt) <= 0) { s.scanT = 0.15; s.cur = this.pickTarget(s, targets); }
    else if (s.cur) s.cur = targets.find((t) => t.key === s.cur.key) || null; // свежая позиция той же цели
    const c = s.cur;
    if (!c) { s.tgt = null; s.burstLeft = 0; return; }
    // в него стреляли — по стрелявшему отвечает сразу
    if (s.tgt !== c.key) { s.tgt = c.key; s.react = c.key === s.hitBy && s.hitT > 0 ? 0.05 : SOLDIER.reaction; }
    if ((s.react -= dt) > 0) return;
    if (s.burstLeft > 0) {
      if ((s.burstT -= dt) <= 0) {
        s.burstT = SOLDIER.burstDelay; s.burstLeft--;
        if (!this.friendInWay(s, c)) this.fire(s, c, targets); // свой встал на линию огня — эту пулю придержит
      }
    } else if ((s.fireT -= dt) <= 0) {
      // не начинает очередь, если хозяин или свой рядовой прямо на линии огня (но шальная пуля всё равно может задеть)
      if (this.friendInWay(s, c)) { s.fireT = 0.3; return; }
      s.fireT = SOLDIER.fireEvery * (0.8 + Math.random() * 0.4);
      s.burstLeft = SOLDIER.burst - 1; s.burstT = SOLDIER.burstDelay;
      this.fire(s, c, targets);
    }
  },

  // Чужой дрон рядом (v0.78): бросает всё и стреляет по нему одиночными (числа — FPV.ai* в config.js).
  // true — этот кадр занят дроном. Попал — дрон взрывается (Drone.aiShoot → хозяину дрона 'fpvHit')
  antiDrone(s, dt) {
    const pos = s.body.pos, eye = new THREE.Vector3(pos.x, pos.y + 1.5, pos.z);
    const t = Drone.aiSpot(eye, s.team, false);
    s.droneAt = t ? t.pos : null;
    if (!t) { s.drone = null; return false; }
    if (s.drone !== t.id) { s.drone = t.id; s.droneReact = FPV.aiReaction; s.droneAim = 0; s.droneFireT = 0; }
    s.cur = null; s.tgt = null; s.burstLeft = 0;
    s.droneAim += dt;
    if ((s.droneReact -= dt) > 0) return true;
    if ((s.droneFireT -= dt) <= 0) {
      // свой на линии огня — придержит
      if (this.friendInWay(s, { pos: new THREE.Vector3(t.pos.x, t.pos.y - 1.1, t.pos.z) })) { s.droneFireT = 0.2; return true; }
      s.droneFireT = FPV.aiFireEvery * (0.8 + Math.random() * 0.4);
      const r = Drone.aiShoot(eye, t, s.droneAim, false);
      const e = [r.end.x, r.end.y, r.end.z].map((v) => Math.round(v * 100) / 100);
      this.shotFx(s, e);
      if (r.wall) Game.spawnDebris(r.wall.x, r.wall.y, r.wall.z, App.world.get(r.wall.x, r.wall.y, r.wall.z), 2, r.wall);
      Net.send({ t: 'sshot', id: s.id, e, dmg: 0 }); // без tg — соперник только рисует выстрел
    }
    return true;
  },

  // Стоит ли хозяин или свой рядовой между рядовым и целью (ближе 0.7 блока к линии огня)?
  friendInWay(s, c) {
    const a = new THREE.Vector3(s.body.pos.x, s.body.pos.y + 1.5, s.body.pos.z);
    const b = new THREE.Vector3(c.pos.x, c.pos.y + 1.1, c.pos.z), ab = b.clone().sub(a), len = ab.length();
    ab.divideScalar(len);
    const inWay = (f) => [0.4, 1.0, 1.5].some((y) => {
      const p = new THREE.Vector3(f.x, f.y + y, f.z), tt = p.clone().sub(a).dot(ab);
      return tt > 0 && tt < len && a.clone().addScaledVector(ab, tt).distanceTo(p) < 0.7;
    });
    if (Game.alive && inWay(App.player.pos)) return true;
    return this.list.some((o) => o !== s && o.alive && o.team === s.team && inWay(o.view.root.position));
  },

  // Пуля в коробку тела (ноги pos, рост h): расстояние или null
  rayBody(origin, dir, pos, h, maxD) {
    const hw = 0.4;
    const box = new THREE.Box3(new THREE.Vector3(pos.x - hw, pos.y, pos.z - hw), new THREE.Vector3(pos.x + hw, pos.y + h, pos.z + hw));
    const hit = new THREE.Ray(origin, dir).intersectBox(box, new THREE.Vector3());
    if (!hit) return null;
    const d = hit.distanceTo(origin);
    return d <= maxD ? d : null;
  },

  // Выстрел: настоящая пуля с разбросом — попадает в первое, что на пути (в своих тоже: огонь по своим разрешён)
  fire(s, c, targets) {
    const pos = s.body.pos;
    const eye = new THREE.Vector3(pos.x, pos.y + 1.5, pos.z);
    const aim = new THREE.Vector3(c.pos.x, c.pos.y + c.h * (s.aimY - 0.02), c.pos.z);
    const dT = eye.distanceTo(aim); // до цели
    const dir = aim.sub(eye).normalize();
    // разброс: случайная точка в конусе (на ходу — шире)
    const moving = Math.hypot(s.body.vel.x, s.body.vel.z) > 0.5;
    const sp = SOLDIER.spread + (moving ? SOLDIER.spreadMove : 0), ang = Math.random() * Math.PI * 2, r = sp * Math.sqrt(Math.random());
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    dir.addScaledVector(right, Math.cos(ang) * r).addScaledVector(up, Math.sin(ang) * r).normalize();
    const start = eye.clone().addScaledVector(dir, 0.45); // из-за своей коробки, чтобы не попасть в себя
    const maxD = SOLDIER.range + 8;
    const wall = App.world.raycast(start, dir, maxD);
    let dist = wall ? wall.dist : maxD, hit = null;
    // боевик высунулся из окна — подоконник/косяк у самого боевика пулю не держит (как и его взгляд, см. pickTarget)
    const leanThrough = c.kind === 'M' && wall && wall.dist > dT - 0.9;
    if (leanThrough) dist = Math.min(maxD, dT + 0.6);
    for (const t of targets) {
      if (t.kind === 'S' && t.id === s.id) continue;
      const d = this.rayBody(start, dir, t.pos, t.h, dist);
      if (d !== null && d < dist) { dist = d; hit = t; }
    }
    const end = start.clone().addScaledVector(dir, dist);
    const e = [end.x, end.y, end.z].map((v) => Math.round(v * 100) / 100);
    this.shotFx(s, e);
    // в голову (верхние 0.4 роста) — ×headMul (в «Зачистке» ×2, в онлайне ×1)
    const head = hit && hit.kind !== 'me' && end.y > hit.pos.y + hit.h - 0.4;
    const dmg = SOLDIER.dmg * (head ? SOLDIER.headMul : 1);
    let tg;
    if (hit) {
      if (hit.kind === 'me') Game.soldierShotMe(dmg, pos, s.team);
      else if (hit.kind === 'P') { tg = 'P'; Game.remote.hurt(); }
      else if (hit.kind === 'M') Game.mobDamage(hit.i, dmg, s.team, pos);
      else if (hit.kind === 'S') {
        if (hit.mine) this.damage(hit.id, dmg, pos, s.team);
        else { tg = 'S' + hit.id; const o = this.byId(hit.id); if (o) o.view.hurt(); }
      }
    } else if (wall && !leanThrough) Game.spawnDebris(wall.x, wall.y, wall.z, App.world.get(wall.x, wall.y, wall.z), 2, wall);
    Net.send({ t: 'sshot', id: s.id, e, tg, dmg });
  },

  // Вспышка, трассер и звук (у обоих игроков)
  shotFx(s, e) {
    if (!s || !s.alive) return;
    s.view.flash();
    const from = s.view.muzzlePos();
    const end = new THREE.Vector3(e[0], e[1], e[2]);
    Mobs.tracer(from, end);
    Sound.play('ak', { x: from.x - 0.5, y: from.y - 0.5, z: from.z - 0.5 });
    Sound.bullet(from, end); // пролетела у головы — свист
  },

  // ============================================================
  // УРОН И СМЕРТЬ
  // ============================================================
  // Кто-то попал в рядового. Считает только хозяин: чужого — шлём хозяину 'shit'.
  // byTeam — чья команда стреляла/била (свои тоже могут — огонь по своим), from — откуда (повернётся туда)
  hit(id, dmg, from, byTeam) {
    const s = this.byId(id);
    if (!s || !s.alive) return;
    if (s.mine) { this.damage(id, dmg, from, byTeam); return; }
    s.view.hurt();
    Net.send({ t: 'shit', id, dmg, f: from ? [from.x, from.y, from.z].map((v) => Math.round(v * 100) / 100) : null });
  },

  // Урон своему рядовому (вызывает хозяин)
  damage(id, dmg, from, byTeam) {
    const s = this.byId(id);
    if (!s || !s.mine || !s.alive) return;
    s.hp -= dmg;
    s.view.hurt();
    s.view.setHp(Math.max(0, s.hp));
    // в него стреляют, а он никого не видит — оборачивается туда
    if (from && !s.cur) s.yaw = Math.atan2(-(from.x - s.body.pos.x), -(from.z - s.body.pos.z));
    this.sendT = 0;
    if (s.hp <= 0) this.kill(s, byTeam, byTeam === s.team ? 'убит своими' : 'убит');
  },

  // Рядовой погиб — насовсем (решение владельца). Врагу за него награда
  kill(s, byTeam, how) {
    if (!s.alive) return;
    s.alive = false; s.removeT = 3; s.dig = null;
    s.seat = s.ride = null; s.view.sit = false;
    if (s.uavD) { const b = s.uavD; s.uavD = null; Drone.botLost(b, 'Оператор БПЛА погиб — его дрон падает'); } // дрон без связи падает
    s.uavHas = false; // дрон в руках пропал вместе с ним
    if (s.sgt) { s.sgt = false; this.promote(s); } // группой командует следующий
    s.view.setAlive(false);
    if (s.tag) s.tag.visible = false;
    const coin = byTeam === 1 - s.team ? SOLDIER.reward : 0;
    Net.send({ t: 'sdead', id: s.id, by: byTeam, coin });
    UI.feed(`Твой ${s.medic ? 'медик' : s.uav ? 'оператор БПЛА' : 'рядовой'} погиб (${how})`);
    if (this.ordering === s) this.closeOrders();
  },

  // Соперник сообщил: его рядовой погиб
  remoteDead(m) {
    const s = this.byId(m.id);
    if (s) { s.alive = false; s.removeT = 3; s.ride = null; s.view.sit = false; s.view.setAlive(false); }
    const who = s && s.medic ? 'Медик' : s && s.uav ? 'Оператор БПЛА' : 'Рядовой';
    if (m.by === Game.myTeam && m.coin) { Game.give('coin', m.coin); Sound.play('coin'); UI.feed(Game.free ? `${who} соперника убит` : `${who} соперника убит +${m.coin} 🪙`); UI.hud(); }
    else UI.feed(`${who} соперника погиб`);
  },

  // Боевик подстрелил рядового (хост решил, попал ли)
  hitByMob(id, dmg, from) {
    const s = this.byId(id);
    if (!s || !s.mine) return;
    const i = Mobs.list.indexOf(from);
    if (i >= 0) { s.hitBy = 'M' + i; s.hitT = 4; s.scanT = 0; } // 4 с отвечает в первую очередь ему
    this.damage(id, dmg, from, -1);
  },

  // ============================================================
  // СЕТЬ
  // ============================================================
  // Хозяин рассылает своих: [id, x, y, z, yaw, наклон, здоровье, медик: 0 — нет, 1 — с АК, 2 — бинтует,
  //   место в вездеходе: 0 — идёт пешком, иначе номер в Car.seatList() + 1 ('вид:место', v1.11), 1 — сержант (v0.97),
  //   оператор БПЛА (v1.05): 0 — нет, 1 — с АК, 2 — ведёт дрон (пульт в руках)]
  broadcast(dt) {
    if (!Net.peers.size || (this.sendT -= dt) > 0) return;
    this.sendT = 1 / MOB_SEND_RATE;
    const mine = this.mine();
    if (!mine.length && !this.sentAny) return;
    this.sentAny = mine.length > 0;
    const r = (v) => Math.round(v * 100) / 100;
    Net.send({ t: 'sol', s: mine.map((s) => [s.id, r(s.body.pos.x), r(s.body.pos.y), r(s.body.pos.z), r(s.yaw), r(s.pitch), s.hp, s.medic ? (s.healing ? 2 : 1) : 0, s.ride ? Car.seatList().indexOf(s.carKind + ':' + s.ride) + 1 : 0, s.sgt ? 1 : 0, s.uav ? (s.uavD ? 2 : 1) : 0]) });
  },

  // Пришёл список рядовых соперника
  applyState(arr) {
    const team = Game.enemyTeam(), seen = new Set();
    for (const [id, x, y, z, yaw, pitch, hp, medic, seat, sgt, uav] of arr) {
      seen.add(id);
      let s = this.byId(id);
      if (!s) s = this.make(id, team, false, x, y, z, medic ? 'medic' : uav ? 'uav' : '');
      if (!s.alive) continue;
      s.view.setTarget(x, y, z, yaw);
      s.view.aimPitch = pitch;
      s.hp = hp; s.view.setHp(hp);
      if (s.medic) s.view.setBandage(medic === 2);
      if (s.uav) s.view.setPilot(uav === 2);
      s.view.setSergeant(!!sgt); // лычки сержанта видит и соперник
      // сидит в машине соперника: место ставит Car.updateOthers → seatIn (без отставания от машины)
      const sk = seat ? (Car.seatList()[seat - 1] || '').split(':') : []; // 'вид:место' (v1.11)
      s.carKind = sk[0] || null; s.ride = sk[1] || null;
      s.view.sit = !!s.ride;
      if (s.ride && !Car.others.has(team + ':' + s.carKind)) s.view.seatYaw = yaw; // машины не видно — хоть сидит лицом туда же
    }
    // кого нет в списке — убрали (новый матч)
    for (const s of this.list) if (!s.mine && s.alive && !seen.has(s.id)) { s.alive = false; s.removeT = 0; s.view.setAlive(false); }
  },

  // Соперник: его рядовой выстрелил
  remoteShot(m) {
    const s = this.byId(m.id);
    this.shotFx(s, m.e);
    if (!m.tg) return;
    const from = s ? s.view.root.position : null;
    if (m.tg === 'P') Game.soldierShotMe(m.dmg, from || App.player.pos, Game.enemyTeam());
    else if (m.tg[0] === 'S') this.damage(Number(m.tg.slice(1)), m.dmg, from, Game.enemyTeam());
  },

  // ============================================================
  // У ОБОИХ: анимация, попадания лучом, занятые клетки
  // ============================================================
  update(dt) {
    for (const s of this.list) s.view.update(dt);
    if (this.fx && this.fx.length) { // крестики лечения: всплывают и тают
      for (const f of this.fx) {
        f.t += dt;
        f.sp.position.y += dt * 0.8;
        f.sp.material.opacity = Math.max(0, 1 - f.t / f.life);
      }
      for (const f of this.fx) if (f.t >= f.life) { this.scene.remove(f.sp); f.sp.material.dispose(); }
      this.fx = this.fx.filter((f) => f.t < f.life);
    }
    // погибших убираем, когда доиграла анимация падения
    const gone = this.list.filter((s) => !s.alive && (s.removeT -= dt) <= 0);
    if (gone.length) {
      for (const s of gone) s.view.dispose();
      this.list = this.list.filter((s) => !gone.includes(s));
    }
  },

  // На какого рядового смотрим? {s, dist} или null
  rayHit(origin, dir, maxDist) {
    let best = null;
    for (const s of this.list) {
      const d = s.view.rayHit(origin, dir, maxDist);
      if (d !== null && (!best || d < best.dist)) best = { s, dist: d };
    }
    return best;
  },

  occupies(x, y, z) { return this.list.some((s) => s.view.occupies(x, y, z)); },

  // ============================================================
  // ВЕЗДЕХОД (v0.93): рядовые «за мной» садятся к тебе на свободные места
  // ============================================================
  // Раздать места: ты сидишь в своей машине — её свободные места для бойцов (Car.KIND.crew, не твоё) получают ближайшие рядовые «за мной»:
  // в вездеходе — два задних, в пикапе — пассажирское (в кузове ящики, не люди). За руль не садятся.
  // Ты вышел / умер / машины нет / приказ другой — высаживаются. s.carKind — в какой машине его место.
  seats() {
    const c = Car.cur, on = !!c && Game.alive;
    const mine = this.mine();
    const free = on ? Car.spec(c).crew.filter((k) => k !== Car.seatId) : [];
    for (const s of mine) {
      if (s.mode === 'follow' && s.seat && on && s.carKind === c.kind && free.includes(s.seat) && !s.uavD) continue;
      if (s.ride) this.unboard(s);
      s.seat = null;
    }
    for (const k of free) {
      if (mine.some((s) => s.seat === k)) continue;
      let best = null, bd = Infinity;
      for (const s of mine) {
        if (s.seat || s.mode !== 'follow' || s.uavD) continue; // оператор, пока ведёт дрон, не садится
        const d = s.body.pos.distanceTo(c.pos);
        if (d < bd) { bd = d; best = s; }
      }
      if (best) { best.seat = k; best.carKind = c.kind; best.path = []; best.pathT = 0; }
    }
  },

  // Куда встать, чтобы сесть на место key (или где вылезти): у двери своей стороны, занято — у другой, сзади.
  // body — чьё тело проверяем (столкновения как у игрока). null — подойти некуда
  door(c, key, body) {
    const S = Car.spec(c), [sx, sz] = S.SEATS[key], side = Math.sign(sx) || 1;
    const hw = CAR.width / 2 + 0.5, hl = S.length / 2 + 0.5;
    for (const [lx, lz] of [[side * hw, sz], [side * hw, 0], [-side * hw, sz], [0, hl]]) {
      const p = Car.toWorld(c.pos.x, c.pos.z, c.yaw, lx, lz);
      for (const dy of [0, 1, -1]) {
        const y = c.pos.y + dy;
        if (!body.collides(p.x, y, p.z) && !body.collides(p.x, y + 0.5, p.z)) return new THREE.Vector3(p.x, y + 0.01, p.z);
      }
    }
    return null;
  },

  // Сесть на своё место
  board(s) {
    s.ride = s.seat;
    s.path = []; s.dig = null; s.body.vel.set(0, 0, 0);
    s.view.sit = true;
    const p = s.body.pos;
    Sound.play('door', { x: p.x - 0.5, y: p.y, z: p.z - 0.5 });
    this.seatIn(s.team, Car.my[s.carKind]);
    this.sendT = 0;
  },

  // Вылезти из машины у своей двери (машины уже нет — просто перестаёт сидеть и падает, где был)
  unboard(s) {
    const key = s.ride, c = Car.my[s.carKind]; // машина ещё стоит (ты вышел) — вылезает у своей двери
    s.ride = null; s.view.sit = false;
    s.path = []; s.pathT = 0; s.body.vel.set(0, 0, 0);
    if (!c || !key) return;
    const d = this.door(c, key, s.body) || new THREE.Vector3(c.pos.x, c.pos.y + (Car.spec(c).roof || 1.85) + 0.05, c.pos.z); // всё занято — наверх
    s.body.pos.copy(d);
    s.view.snap(d.x, d.y, d.z, s.yaw);
    Sound.play('door', { x: d.x - 0.5, y: d.y, z: d.z - 0.5 });
    this.sendT = 0;
  },

  // Машина команды team сдвинулась — посадить сидящих в ней на их места (зовёт car.js после движения машины,
  // чтобы бойцы не отставали от неё ни на кадр). Работает и для машины соперника (его рядовых только рисуем)
  seatIn(team, c) {
    if (!c) return;
    for (const s of this.list) {
      if (s.team !== team || !s.alive || !s.ride || s.carKind !== c.kind) continue;
      const place = Car.spec(c).SEATS[s.ride];
      if (!place) continue;
      const [lx, lz, dy] = place;
      const w = Car.toWorld(c.pos.x, c.pos.z, c.yaw, lx, lz), y = c.pos.y + dy;
      s.body.pos.set(w.x, y, w.z);
      s.body.onGround = true;
      const v = s.view;
      v.target.set(w.x, y, w.z); v.root.position.copy(v.target); v.lastPos.copy(v.target);
      v.sit = true; v.seatYaw = c.yaw;
    }
  },

  // Ты пересел по ПКМ (Car.switchSeat) с места from на место to, а там сидит (или идёт туда) рядовой — меняетесь:
  // ему твоё прежнее место, если на нём сидят бойцы; с руля — вылезает (за руль бойцы не садятся)
  swapSeat(to, from) {
    const c = Car.cur;
    if (!c) return;
    for (const s of this.mine()) {
      if (s.seat !== to || s.carKind !== c.kind) continue;
      if (Car.spec(c).crew.includes(from)) {
        s.seat = from;
        if (s.ride) { s.ride = from; this.seatIn(s.team, c); this.sendT = 0; }
      } else { if (s.ride) this.unboard(s); s.seat = null; }
    }
  },

  // Мою машину подбили (прямое попадание): кто сидел — сгорел вместе с ней. byTeam — чья ракета/дрон (−1 — своя)
  carBurned(byTeam, kind) {
    for (const s of this.mine()) if (s.ride && s.carKind === kind) this.kill(s, byTeam, 'сгорел в машине');
  },

  // ============================================================
  // ПРИКАЗЫ (ПКМ по своему рядовому)
  // ============================================================
  setMode(s, mode) {
    if (mode !== 'follow') { if (s.ride) this.unboard(s); s.seat = null; } // другой приказ — вылезает из машины
    s.mode = mode; s.path = []; s.pathT = 0; s.dig = null; s.digPath = mode === 'bed'; s.hunt = null; s.huntT = 0; s.skip.clear();
    if (mode === 'stay') s.stay = s.body.pos.clone();
    s.mapGo = false;   // приказ с карты (tacmap.js) — ставит moveTo уже после setMode
    s.squadGo = false; // по приказу с карты идёт в строю за своим сержантом (v1.34)
    s.queue = [];      // следующие точки маршрута с карты (Shift+ПКМ, v1.39): дошёл до s.stay — берёт следующую
    if (s.tag) this.setTag(s.tag, this.tagText(s));
  },

  openOrders(s) {
    if (!s || !s.mine || !s.alive) return;
    this.ordering = s;
    Game.ordersOpen = true;
    $('ordersAll').textContent = this.mine().length;
    $('ordersGroup').textContent = this.fireTeam(s).length;
    $('ordersTitle').textContent = `Приказ огневой группе ${s.sq}-${s.ftn}`;
    $('ordersNow').textContent = ORDER_NAMES[s.mode];
    // третий приказ зависит от режима: кровать или зачистка
    const clear = thirdOrder() === 'clear';
    $('ordAtk1').textContent = clear ? '3 · Зачистка' : '3 · В атаку на кровать';
    $('ordAtk2').textContent = clear ? '6 · Зачистка' : '6 · В атаку';
    $('ordAtk1').dataset.o = $('ordAtk2').dataset.o = thirdOrder();
    $('orders').hidden = false;
    document.exitPointerLock();
  },
  closeOrders() {
    if (!Game.ordersOpen) return;
    Game.ordersOpen = false;
    this.ordering = null;
    $('orders').hidden = true;
    App.lock();
  },

  // Приказ: mode — follow / stay / bed / clear (когда вражеская кровать не стоит), all — всем своим рядовым (иначе тому, по кому кликнули)
  order(mode, all) {
    const list = all ? this.mine() : this.ordering && this.ordering.alive ? this.fireTeam(this.ordering) : []; // приказ — всей его группе (v0.97)
    if (mode === 'bed' && !Game.bedStanding(Game.enemyTeam())) {
      Sound.play('deny');
      UI.feed('Вражеская кровать сейчас не стоит — атаковать нечего');
      this.closeOrders();
      return;
    }
    if (mode === 'clear' && !this.huntList(Game.myTeam).length) {
      Sound.play('deny');
      UI.feed('Врагов не осталось — зачищать некого');
      this.closeOrders();
      return;
    }
    for (const s of list) this.setMode(s, mode);
    if (list.length) {
      const who = all ? `Бойцы (${list.length})` : `Группа ${list[0].sq}-${list[0].ftn}`;
      UI.feed(`${who}: «${{ follow: 'Есть, за вами!', stay: 'Есть стоять здесь!', bed: 'Есть, в атаку на кровать!', clear: 'Есть, зачищаем этажи!' }[mode]}»`);
    }
    this.closeOrders();
  },

  // Приказ с большой карты (v1.30, tacmap.js): бойцы list идут к точке (x, z) и стоят там.
  // Сержант в списке (v1.34) — приказ всей его огневой группе: он идёт к точке, остальные — в строю за ним
  // и встают клином вокруг. Боец, выбранный сам по себе (без своего сержанта), — идёт один и выходит из строя.
  // Каждому, кто идёт сам (сержант или одиночка), — своя клетка рядом, на одном уровне с точкой. false — встать там негде.
  // add (v1.39, Shift+ПКМ) — не вместо прежнего приказа, а в очередь: сначала дойдёт до прежних точек, потом сюда
  moveTo(list, x, z, add = false) {
    const ctx = { ban: new Map(), dig: false, team: Game.myTeam };
    const leaders = list.filter((s) => s.sgt);
    const solo = list.filter((s) => !s.sgt && !leaders.includes(this.leaderOf(s)));
    const units = leaders.concat(solo);
    const gx = Math.floor(x), gz = Math.floor(z);
    // уровень точки — самая нижняя клетка столбца, где можно стоять (в доме — первый этаж, не крыша)
    let gy = -1;
    for (let y = 1; y < WORLD.Y - 2 && gy < 0; y++) if (this.stand(gx, y, gz, ctx) === 0) gy = y;
    if (gy < 0) return false;
    // клетки вокруг по спирали: на уровне точки ±2, ближе к ней — раньше. Шаг TACMAP.spread, а если идут группы — шире,
    // чтобы их клинья не налезали друг на друга
    const step = leaders.length ? TACMAP.groupSpread : TACMAP.spread, cells = [], taken = new Set();
    for (let r = 0; r <= 8 && cells.length < units.length; r++)
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const cx = gx + i * step, cz = gz + j * step;
        for (const dy of [0, 1, -1, 2, -2]) {
          const cy = gy + dy;
          if (taken.has(this.key(cx, cy, cz)) || this.stand(cx, cy, cz, ctx) !== 0) continue;
          taken.add(this.key(cx, cy, cz));
          cells.push({ x: cx, y: cy, z: cz, d: Math.hypot(i, j) });
          break;
        }
      }
    if (!cells.length) cells.push({ x: gx, y: gy, z: gz, d: 0 });
    cells.sort((a, b) => a.d - b.d);
    let men = 0, queued = 0;
    units.forEach((s, n) => {
      const c = cells[n] || cells[n % cells.length]; // мест меньше, чем бойцов, — встанут теснее
      const at = new THREE.Vector3(c.x + 0.5, this.floorY(c.x, c.y, c.z), c.z + 0.5);
      if (add && s.mode === 'stay' && s.mapGo) { s.queue.push(at); queued++; } // уже идёт по карте — точку в конец маршрута
      else { this.setMode(s, 'stay'); s.stay = at; s.mapGo = true; }
      men++;
      if (s.sgt) men += this.syncTeam(s, solo);
    });
    const who = leaders.length === 1 && !solo.length ? `Группа ${leaders[0].sq}-${leaders[0].ftn}` : men > 1 ? `Бойцы (${men})` : 'Боец';
    if (men) UI.feed(`${who}: «${queued ? 'Есть, потом туда!' : 'Есть, выдвигаемся!'}»`);
    return true;
  },
  // Группа сержанта — за ним в строю. Точки им те же, что у него: погибнет сержант — новый доведёт группу по маршруту.
  // except — бойцы, получившие свой приказ отдельно (их не трогаем). Возвращает, сколько бойцов пошло за ним
  syncTeam(L, except = []) {
    let n = 0;
    for (const m of this.fireTeam(L)) {
      if (m === L || except.includes(m)) continue;
      if (!(m.mode === 'stay' && m.squadGo)) { this.setMode(m, 'stay'); m.squadGo = true; }
      m.stay = L.stay.clone(); m.queue = L.queue.map((q) => q.clone());
      n++;
    }
    return n;
  },
  // Пришёл по приказу с карты в последнюю точку, а вражеская кровать стоит ближе TACMAP.bedNear от неё (v1.40, просьба владельца:
  // «пришли, а там в 10 метрах кровать — пробиваются и ломают») — приказ «в атаку на кровать» (сквозь стены, digPath), у сержанта — всей группе.
  // В строю за сержантом (squadGo) решает сержант; без сержанта (погиб, а нового нет) — сам. true — приказ сменился
  bedAtGoal(s) {
    if (!(s.mapGo || s.squadGo) || (s.queue && s.queue.length) || this.leaderOf(s)) return false;
    const pos = s.body.pos, enemy = 1 - s.team;
    if (Math.hypot(s.stay.x - pos.x, s.stay.z - pos.z) > 2.5 || !Game.bedStanding(enemy)) return false;
    const near = MAP.beds[enemy].some(([bx, by, bz]) => Math.hypot(bx + 0.5 - s.stay.x, bz + 0.5 - s.stay.z) <= TACMAP.bedNear && Math.abs(by - s.stay.y) <= 8);
    if (!near) return false;
    const team = s.sgt ? this.fireTeam(s).filter((m) => m === s || m.squadGo) : [s];
    for (const m of team) this.setMode(m, 'bed');
    this.say(s.sgt ? `Группа ${s.sq}-${s.ftn}: «Кровать рядом — пробиваемся!»` : 'Рядовой: «Кровать рядом — пробиваюсь!»');
    return true;
  },
  // Дошёл до точки маршрута — следующая (у сержанта — и группе)
  nextPoint(s) {
    s.stay = s.queue.shift();
    s.path = []; s.pathT = 0;
    if (s.sgt) for (const m of this.fireTeam(s)) if (m !== s && m.squadGo) { m.stay = s.stay.clone(); m.queue = s.queue.map((q) => q.clone()); }
  },
};

// 8 направлений: сначала прямые (по ним можно прыгать и спрыгивать), потом диагонали
const SOLDIER_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const MOB_AIMS = [0.6, 0.82], SOLDIER_AIMS = [0.6]; // куда целится рядовой: доля роста цели (боевику — ещё и в голову)
const SOLDIER_DX = SOLDIER_DIRS.map((d) => d[0]), SOLDIER_DZ = SOLDIER_DIRS.map((d) => d[1]); // то же по отдельности — для скорости
