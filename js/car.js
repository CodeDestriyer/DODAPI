// ============================================================
// car.js — МАШИНЫ: ВЕЗДЕХОД и ПИКАП
//
// Два вида (Car.KIND, числа — CARS и CAR в config.js), у игрока может быть по одной каждого (v1.11, решение владельца:
// «должно быть два — и пикап, и вездеход»):
//  • Вездеход (v0.81, просьба владельца: «квадратный внедорожник без крыши»): водитель + 2 задних места,
//    на переднем пассажирском — сундук (CARS.jeep.slots ячеек).
//  • Пикап (v1.09): кабина с крышей на двоих (водитель + пассажир), сзади открытый кузов — он и есть хранилище,
//    каждая занятая ячейка видна в кузове ящиком (Car.cargo). Сопернику ящики видно: строка в сообщении 'car' (поле k).
//
// Как это устроено:
//  • Покупка в лавке (Game.buy → Car.buy(вид)): машина появляется на свободном месте у твоей базы.
//  • ПКМ по своей машине или F рядом — сесть (Car.enter), F — выйти (Car.exit). Чужой машиной пользоваться нельзя.
//    Car.my — мои машины по виду, Car.cur — в какой сижу (null — пешком).
//  • Пока сидишь: App.player.driving = true — тело не ходит само, его ставит машина на место
//    (Car.seat), мышь смотрит по сторонам, а при повороте машины взгляд поворачивается вместе с ней.
//  • Физика простая, «аркадная»: скорость вдоль носа, руль поворачивает тем сильнее, чем быстрее едешь
//    (как у настоящей машины: на месте не развернёшься). Заезжает на ступеньку до CAR.step (тропинка,
//    полублок), целый блок — стена: врезался — отскок. Под колёсами пусто — падает.
//  • Столкновения — точками по кузову (сетка ~0.45 блока на двух высотах, у пикапа ещё ряд у крыши кабины).
//    Считаются только НОВЫЕ касания: если кто-то поставил блок прямо в машину, она сможет выехать.
//  • Сеть: 'car' — где моя машина (kd — вид). Соперник только рисует. В 'pos' поле car: 1 — за рулём, 2 — пассажир.
//  • v0.86: твёрдая (сквозь не пройти, можно залезть), прямое попадание РПГ/дрона — горит вместе с экипажем и вещами.
//  • v0.91: сидя, ПКМ по другому месту — пересесть (Car.switchSeat).
//  • v0.93: рядовые «за мной» садятся на свободные места (KIND.crew; soldiers.js: seats/board/seatIn), не хватило — пешком.
//  • v1.56: третий вид — ВЕРТОЛЁТ Ми-8 (kind 'heli', у вида air: true; числа — CARS.heli и HELI). Без дверей: проёмы с обеих
//    сторон и открытый зад. 8 мест: ты за штурвалом, второй пилот и 6 на лавках — 7 для рядовых. Вместо езды — fly():
//    мышь — курс (нос догоняет взгляд), W — туда, куда смотришь (вниз — снижается), S — назад, A/D — вбок, Пробел/C — вверх/вниз.
//    Без пилота (вышел, пересел, погиб) — сам медленно садится; бойцы в воздухе не выпрыгивают (Soldiers.seats, Car.aloft).
//    Столкновения — точками по корпусу, хвосту и кругу винта (heliHits): задел — упёрся, быстрее HELI.crash — разбился.
//    Пули: HELI.hp попаданий (shot; чужой — сообщение 'carShot'), боты и рядовые стреляют по нему, как по дрону (airborne →
//    Drone.aiSpot). РПГ/FPV/шахед — сразу (как машина). Сбитый падает и горит (wreck.fall). Сеть — обычное 'car' + r, pt, rl, a, vl, hp.
//  • v1.64: МОТОЦИКЛ с коляской (kind 'moto'): быстрее и дешевле машин, место в коляске одно, хранилища нет.
//    Свои ширина, высота, скорость, разгон и радиус колеса — в CARS.moto; у кого их нет — общие из CAR.
// ============================================================

const HELI_BLADE = 14; // рад/с — как быстро на вид крутится несущий винт на полных оборотах (быстрее — мельтешит)

const Car = {
  my: {},              // мои машины: вид → { kind, m, pos, yaw, speed, steer, vy, sendT, spin, engine, cells, cargoK }
  cur: null,           // машина, в которой я сижу
  driving: false,      // я сижу за рулём
  passenger: false,    // я сижу НЕ за рулём: машина не едет, зато можно стрелять
  seatId: null,        // на каком месте сижу: ключ из SEATS той машины
  // Виды машин. Места: [x, z в осях машины, на сколько выше земли ноги]. Коробки — в осях машины [x0, y0, z0, x1, y1, z1]:
  // SEAT_BOX — места для луча «ПКМ по месту — пересесть», CHEST_BOX — хранилище для луча «ПКМ — открыть».
  // CAB — кабина с крышей (z от и до; null — крыши нет). crew — куда садятся рядовые. fire — где горит остов.
  // Числа (имя, цена, длина, база, крыша) добавляются из CARS в config.js — см. конец файла.
  KIND: {
    jeep: {
      SEATS: { drive: [-0.45, 0.35, 0], rearL: [-0.45, 1.4, 0.13], rearR: [0.45, 1.4, 0.13] }, // сзади лавка — выше подушек на 0.13
      SEAT_BOX: { drive: [-0.78, 0.55, 0.0, -0.12, 1.38, 0.7], rearL: [-0.85, 0.55, 1.15, -0.02, 1.32, 1.74], rearR: [0.02, 0.55, 1.15, 0.85, 1.32, 1.74] },
      CHEST_BOX: [0.15, 0.74, 0.04, 0.75, 1.22, 0.56], // сундук на переднем пассажирском
      CAB: null,
      crew: ['rearL', 'rearR'],
      chest: 'Сундук в вездеходе',
      fire: [[0, -1.2], [-0.45, 0.3], [0.45, 0.3], [0, 1.3]],
    },
    pickup: {
      SEATS: { drive: [-0.45, -0.15, 0], front: [0.45, -0.15, 0] },
      SEAT_BOX: { drive: [-0.78, 0.55, -0.45, -0.12, 1.38, 0.28], front: [0.12, 0.55, -0.45, 0.78, 1.38, 0.28] },
      CHEST_BOX: [-0.95, 0.55, 0.42, 0.95, 1.4, 2.2], // весь кузов
      CAB: { z0: -1.05, z1: 0.4 },
      crew: ['front'],
      chest: 'Кузов пикапа',
      fire: [[0, -1.6], [-0.45, -0.15], [0.45, -0.15], [0, 1.3]],
    },
    // Ми-8 (v1.56): нос — к −z, начало координат — на земле посреди кабины+салона. 4-е число у места — куда лицом (к носу + столько):
    // на лавках сидят лицом в проход. HIT — коробки для луча (пули, ракеты): корпус, капот двигателей, хвостовая балка, киль
    heli: {
      SEATS: {
        drive: [-0.5, -2.35, 0.5], co: [0.5, -2.35, 0.5],
        l1: [-0.82, 0.1, 0.45, -Math.PI / 2], l2: [-0.82, 1.05, 0.45, -Math.PI / 2], l3: [-0.82, 2.0, 0.45, -Math.PI / 2],
        r1: [0.82, 0.1, 0.45, Math.PI / 2], r2: [0.82, 1.05, 0.45, Math.PI / 2], r3: [0.82, 2.0, 0.45, Math.PI / 2],
      },
      SEAT_BOX: {
        drive: [-0.95, 0.75, -2.85, -0.05, 2.3, -1.85], co: [0.05, 0.75, -2.85, 0.95, 2.3, -1.85],
        l1: [-1.1, 0.75, -0.35, -0.4, 2.2, 0.55], l2: [-1.1, 0.75, 0.6, -0.4, 2.2, 1.5], l3: [-1.1, 0.75, 1.55, -0.4, 2.2, 2.45],
        r1: [0.4, 0.75, -0.35, 1.1, 2.2, 0.55], r2: [0.4, 0.75, 0.6, 1.1, 2.2, 1.5], r3: [0.4, 0.75, 1.55, 1.1, 2.2, 2.45],
      },
      CHEST_BOX: null,
      CAB: null,
      HIT: [[-1.2, 0.5, -3.55, 1.2, 2.95, 3.2], [-0.85, 2.9, -2.1, 0.85, 3.85, 1.5], [-0.4, 2.15, 3.2, 0.4, 2.9, 9.45], [-0.1, 2.6, 8.9, 0.1, 3.9, 9.5]],
      crew: ['co', 'l1', 'r1', 'l2', 'r2', 'l3', 'r3'],
      fire: [[0, -2.4], [0, 0.4], [0, 2.0], [-0.7, 1.2], [0.7, 1.2]],
      gear: [[0, -2.7], [-1.5, 0.9], [1.5, 0.9]], // колёса: носовое и два основных
    },
    // Мотоцикл с коляской (v1.64): водитель слева, коляска справа. Новые виды — только в конец: номера мест в 'sol' идут по порядку
    moto: {
      SEATS: { drive: [-0.5, 0.26, 0.27], side: [0.41, 0.38, -0.03] }, // седло на 1.02, сиденье коляски на 0.72
      SEAT_BOX: { drive: [-0.84, 0.72, 0.0, -0.17, 1.7, 0.72], side: [0.04, 0.48, -0.36, 0.79, 1.5, 0.84] },
      CHEST_BOX: null,
      CAB: null,
      crew: ['side'],
      fire: [[-0.5, -0.1], [-0.5, 0.35], [0.41, 0.25]],
    },
  },
  others: new Map(),   // машины соперника: 'команда:вид' → { team, kind, m, pos, yaw, tp, tyaw, steer, speed, drv, seen, engine, kinds }
  wrecks: [],          // сгоревшие остовы (v0.86): { kind, m, pos, yaw, t, fireT, smokeT, crackT } — стоят до конца матча
  told: false,         // подсказку про управление показали

  spec(c) { return this.KIND[typeof c === 'string' ? c : c.kind]; },
  wid(c) { return this.spec(c).width || CAR.width; }, // ширина: у машин общая CAR.width, у вертолёта и мотоцикла своя
  top(S) { return S.air ? S.roof : S.top || 1.25; },  // высота бортов вида S
  mine() { return Object.values(this.my).filter(Boolean); }, // список моих машин
  // Все места всех видов по порядку — номер места в сообщении 'sol' (рядовой в машине): 'вид:место'
  seatList() {
    if (!this.seatL) this.seatL = Object.entries(this.KIND).flatMap(([k, K]) => Object.keys(K.SEATS).map((s) => k + ':' + s));
    return this.seatL;
  },

  // ---------- Модель ----------
  buildModel(team, kind) { return kind === 'heli' ? this.buildHeli(team) : kind === 'moto' ? this.buildMoto(team) : kind === 'pickup' ? this.buildPickup(team) : this.buildJeep(team); },

  // ---------- Модель вездехода: квадратный открытый внедорожник. Нос — к −z, начало координат — на земле посередине ----------
  buildJeep(team) {
    const g = new THREE.Group();
    const mats = new Map();
    const mat = (c) => { if (!mats.has(c)) mats.set(c, new THREE.MeshLambertMaterial({ color: c })); return mats.get(c); };
    const box = (w, h, d, c, x, y, z, parent = g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); parent.add(m); return m;
    };
    const L = this.KIND.jeep.length, W = CAR.width, hw = W / 2, hl = L / 2;
    const BODY = 0x56602f, DARK = 0x464f26, BLACK = 0x1c1c1a, METAL = 0x8a8a82, SEAT = 0x3a3024, TEAM = TEAMS[team].color;

    // рама и днище
    box(1.5, 0.2, L - 0.4, BLACK, 0, 0.42, 0);
    box(W - 0.1, 0.08, L - 0.1, DARK, 0, 0.54, 0);                // пол
    // капот: сплошной ящик спереди
    box(W, 0.62, 1.2, BODY, 0, 0.89, -hl + 0.6);
    box(W - 0.3, 0.03, 1.0, DARK, 0, 1.215, -hl + 0.62);           // выштамповка на капоте
    // решётка радиатора с прорезями, фары, бампер
    box(W - 0.5, 0.42, 0.04, BLACK, 0, 0.88, -hl - 0.01);
    for (let i = -3; i <= 3; i++) box(0.05, 0.36, 0.05, DARK, i * 0.17, 0.88, -hl - 0.02);
    for (const s of [-1, 1]) {
      box(0.24, 0.24, 0.06, 0x2a2a26, s * (hw - 0.2), 0.9, -hl - 0.02);
      box(0.17, 0.17, 0.04, 0xf2e6b0, s * (hw - 0.2), 0.9, -hl - 0.05); // стекло фары
    }
    box(W + 0.1, 0.16, 0.16, BLACK, 0, 0.5, -hl - 0.1);              // передний бампер
    box(W + 0.1, 0.16, 0.16, BLACK, 0, 0.5, hl + 0.08);              // задний бампер
    // борта салона (крыши нет), задний борт, щиток приборов
    const cabL = L - 1.2, cabZ = -hl + 1.2 + cabL / 2;
    for (const s of [-1, 1]) {
      box(0.08, 0.62, cabL, BODY, s * (hw - 0.04), 0.89, cabZ);
      box(0.1, 0.05, cabL + 0.02, DARK, s * (hw - 0.04), 1.215, cabZ); // кант по верху борта
      box(0.012, 0.5, 0.02, DARK, s * (hw + 0.002), 0.88, -0.75);     // щели дверей
      box(0.012, 0.5, 0.02, DARK, s * (hw + 0.002), 0.88, 0.45);
      box(0.012, 0.16, 0.5, TEAM, s * (hw + 0.004), 0.95, -0.15);     // полоса цвета команды на двери
      box(0.04, 0.04, 0.12, BLACK, s * (hw + 0.02), 1.0, 0.25);       // ручка двери
    }
    box(W, 0.62, 0.08, BODY, 0, 0.89, hl - 0.04);                    // задний борт
    box(W - 0.2, 0.3, 0.1, DARK, 0, 1.05, -hl + 1.25);               // щиток приборов
    // крылья над колёсами (шире кузова)
    for (const s of [-1, 1]) for (const z of [-1.15, 1.15]) box(0.22, 0.06, 1.05, DARK, s * (hw + 0.06), 0.97, z);
    // лобовое стекло в раме
    const wz = -hl + 1.22;
    for (const s of [-1, 1]) box(0.045, 0.74, 0.045, BLACK, s * (hw - 0.05), 1.58, wz);
    box(W - 0.06, 0.045, 0.045, BLACK, 0, 1.95, wz);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(W - 0.14, 0.72, 0.015),
      new THREE.MeshBasicMaterial({ color: 0xa8c8d8, transparent: true, opacity: 0.12, depthWrite: false }));
    glass.position.set(0, 1.58, wz); glass.userData.glass = true; g.add(glass);
    // сиденья: водитель слева (x < 0), пассажир справа, сзади лавка
    for (const s of [-1, 1]) {
      box(0.6, 0.15, 0.55, SEAT, s * 0.45, 0.67, 0.3);               // подушка (верх — 0.75)
      box(0.6, 0.6, 0.12, SEAT, s * 0.45, 1.05, 0.62);               // спинка
    }
    box(W - 0.3, 0.3, 0.45, SEAT, 0, 0.73, 1.4);                     // задняя лавка (верх — 0.88)
    box(W - 0.3, 0.42, 0.1, SEAT, 0, 1.08, 1.67);                    // её спинка у заднего борта
    // сундук на переднем пассажирском сиденье (v0.89): дерево, оковка, замок к правой двери, ремень к спинке
    const ch = new THREE.Group();
    ch.position.set(0.45, 0.75, 0.3);
    g.add(ch);
    box(0.56, 0.32, 0.46, 0x7a5230, 0, 0.16, 0, ch);                 // ящик
    box(0.58, 0.12, 0.48, 0x5e3d22, 0, 0.38, 0, ch);                 // крышка
    for (const x of [-0.2, 0.2]) box(0.05, 0.445, 0.49, 0x3a3a36, x, 0.222, 0, ch); // железные полосы
    box(0.03, 0.13, 0.1, 0xc8a040, 0.3, 0.3, 0, ch);                 // замок
    box(0.6, 0.035, 0.06, BLACK, 0, 0.26, 0.255, ch);                // ремень (держит на сиденье)
    g.userData.chest = ch;
    // руль перед водителем: колонка + обод из 4 перекладин
    const wheelG = new THREE.Group();
    wheelG.position.set(-0.45, 1.15, -0.12);
    wheelG.rotation.x = 1.0; // ось руля смотрит на водителя (вверх-назад), как продолжение колонки
    g.add(wheelG);
    const R = 0.18; // обод — восьмиугольник из 8 перекладин (квадратный при повороте выглядел как прямой)
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + Math.PI / 8;
      box(2 * R * Math.sin(Math.PI / 8) + 0.04, 0.04, 0.045, BLACK, Math.cos(a) * R, 0, Math.sin(a) * R, wheelG).rotation.y = -(a + Math.PI / 2);
    }
    box(0.04, 0.035, R * 2, BLACK, 0, 0, 0, wheelG);                  // спица сверху вниз
    box(0.08, 0.045, 0.05, 0xc8b070, 0, 0.002, -R, wheelG);           // светлая метка на ободе сверху — видно, куда повёрнут
    box(0.05, 0.05, 0.5, BLACK, -0.45, 1.06, -0.3).rotation.x = -0.6; // рулевая колонка к щитку
    g.userData.steering = wheelG;
    // запаска на заднем борту
    box(0.72, 0.72, 0.22, BLACK, 0.3, 1.0, hl + 0.14);
    box(0.36, 0.36, 0.24, METAL, 0.3, 1.0, hl + 0.14);
    // колёса: «восьмиугольные» (два бруска, один повёрнут на 45°), передние поворачиваются
    g.userData.wheels = [];
    g.userData.front = [];
    for (const s of [-1, 1]) for (const z of [-CARS.jeep.axle, CARS.jeep.axle]) {
      const piv = new THREE.Group();
      piv.position.set(s * (hw - 0.12), 0.42, z);
      g.add(piv);
      const spin = new THREE.Group();
      piv.add(spin);
      box(0.3, 0.84, 0.84, BLACK, 0, 0, 0, spin).userData.tire = true;  // шина (сгорит)
      const t2 = box(0.3, 0.84, 0.84, BLACK, 0, 0, 0, spin); t2.rotation.x = Math.PI / 4; t2.userData.tire = true;
      box(0.32, 0.36, 0.36, METAL, 0, 0, 0, spin);                   // диск
      box(0.33, 0.1, 0.1, 0x55554e, 0, 0, 0, spin);                  // ступица
      g.userData.wheels.push(spin);
      if (z < 0) g.userData.front.push(piv);
    }
    // тень под машиной
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.3, L + 0.3),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; sh.userData.shadow = true; g.add(sh);
    return g;
  },

  // ---------- Модель: пикап (v1.09). Нос — к −z, начало координат — на земле посередине ----------
  // Капот (z −2.2…−1.05), кабина с крышей (−1.05…0.4), открытый кузов (0.4…2.2) — в нём ящики (userData.cargo)
  buildPickup(team) {
    const g = new THREE.Group();
    const box = (w, h, d, c, x, y, z, parent = g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mat(c));
      m.position.set(x, y, z); parent.add(m); return m;
    };
    const S = this.KIND.pickup, L = S.length, W = CAR.width, hw = W / 2, hl = L / 2, RF = S.roof;
    const BODY = 0x56602f, DARK = 0x464f26, BLACK = 0x1c1c1a, METAL = 0x8a8a82, SEAT = 0x3a3024, TEAM = TEAMS[team].color;
    const cz0 = S.CAB.z0, cz1 = S.CAB.z1, cabL = cz1 - cz0, cabZ = (cz0 + cz1) / 2;
    const bedL = hl - cz1, bedZ = (cz1 + hl) / 2;
    const glassMat = new THREE.MeshBasicMaterial({ color: 0xa8c8d8, transparent: true, opacity: 0.12, depthWrite: false });
    const glass = (w, h, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.015), glassMat);
      m.position.set(x, y, z); m.userData.glass = true; g.add(m); return m;
    };

    // рама и пол (на всю длину)
    box(1.5, 0.2, L - 0.4, BLACK, 0, 0.42, 0);
    box(W - 0.1, 0.08, L - 0.1, DARK, 0, 0.54, 0);
    // капот: сплошной ящик спереди
    const hoodL = cz0 + hl;
    box(W, 0.62, hoodL, BODY, 0, 0.89, -hl + hoodL / 2);
    box(W - 0.3, 0.03, hoodL - 0.2, DARK, 0, 1.215, -hl + hoodL / 2 + 0.02);  // выштамповка на капоте
    // решётка радиатора с прорезями, фары, бампера
    box(W - 0.5, 0.42, 0.04, BLACK, 0, 0.88, -hl - 0.01);
    for (let i = -3; i <= 3; i++) box(0.05, 0.36, 0.05, DARK, i * 0.17, 0.88, -hl - 0.02);
    for (const s of [-1, 1]) {
      box(0.24, 0.24, 0.06, 0x2a2a26, s * (hw - 0.2), 0.9, -hl - 0.02);
      box(0.17, 0.17, 0.04, 0xf2e6b0, s * (hw - 0.2), 0.9, -hl - 0.05); // стекло фары
    }
    box(W + 0.1, 0.16, 0.16, BLACK, 0, 0.5, -hl - 0.1);              // передний бампер
    box(W + 0.1, 0.16, 0.16, BLACK, 0, 0.5, hl + 0.08);              // задний бампер

    // ----- кабина: двери, стойки, крыша, задняя стенка с окном -----
    for (const s of [-1, 1]) {
      const x = s * (hw - 0.04);
      box(0.08, 0.62, cabL, BODY, x, 0.89, cabZ);                     // дверь (до пояса)
      box(0.1, 0.05, cabL + 0.02, DARK, x, 1.215, cabZ);              // кант по верху двери
      box(0.012, 0.5, 0.02, DARK, s * (hw + 0.002), 0.88, cz0 + 0.08); // щели двери
      box(0.012, 0.5, 0.02, DARK, s * (hw + 0.002), 0.88, cz1 - 0.06);
      box(0.012, 0.16, 0.6, TEAM, s * (hw + 0.004), 0.95, cabZ);      // полоса цвета команды на двери
      box(0.04, 0.04, 0.12, BLACK, s * (hw + 0.02), 1.0, cz1 - 0.2);  // ручка двери
      box(0.06, RF - 1.26, 0.07, BODY, x, (RF + 1.22) / 2, cz1 - 0.03); // задняя стойка кабины (до крыши, не грань в грань)
      box(0.06, 0.08, 0.06, BLACK, s * (hw + 0.07), 1.3, cz0 + 0.1);  // зеркало: кронштейн…
      box(0.04, 0.16, 0.2, BLACK, s * (hw + 0.16), 1.36, cz0 + 0.1);  // …и само зеркало
    }
    // лобовое стекло в раме (стойки до крыши)
    const wz = cz0 + 0.02;
    for (const s of [-1, 1]) box(0.05, RF - 1.24, 0.05, BLACK, s * (hw - 0.05), (RF + 1.2) / 2, wz);
    glass(W - 0.14, RF - 1.3, 0, (RF + 1.22) / 2, wz);
    // крыша
    box(W, 0.07, cabL + 0.04, BODY, 0, RF - 0.035, cabZ);
    box(W - 0.4, 0.02, cabL - 0.3, DARK, 0, RF + 0.005, cabZ);       // выштамповка на крыше
    // задняя стенка кабины: внизу сплошная, сверху окно в раме
    // (между бортами, а не грань в грань с ними — иначе рябит)
    box(W - 0.17, 0.62, 0.08, BODY, 0, 0.89, cz1);
    box(W - 0.17, 0.06, 0.08, BLACK, 0, 1.24, cz1);
    for (const s of [-1, 1]) box(0.2, RF - 1.29, 0.08, BODY, s * (hw - 0.19), (RF + 1.25) / 2, cz1);
    glass(W - 0.56, RF - 1.32, 0, (RF + 1.27) / 2, cz1);
    box(W - 0.2, 0.3, 0.1, DARK, 0, 1.05, cz0 + 0.13);               // щиток приборов
    // сиденья: водитель слева (x < 0), пассажир справа; подголовники
    for (const s of [-1, 1]) {
      box(0.6, 0.15, 0.55, SEAT, s * 0.45, 0.67, -0.15);             // подушка (верх — 0.75)
      box(0.6, 0.6, 0.12, SEAT, s * 0.45, 1.05, 0.2);                // спинка
      box(0.32, 0.2, 0.1, SEAT, s * 0.45, 1.5, 0.22);                // подголовник
    }
    // руль перед водителем: колонка + обод из 8 перекладин
    const wheelG = new THREE.Group();
    wheelG.position.set(-0.45, 1.15, -0.57);
    wheelG.rotation.x = 1.0; // ось руля смотрит на водителя (вверх-назад), как продолжение колонки
    g.add(wheelG);
    const R = 0.18;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + Math.PI / 8;
      box(2 * R * Math.sin(Math.PI / 8) + 0.04, 0.04, 0.045, BLACK, Math.cos(a) * R, 0, Math.sin(a) * R, wheelG).rotation.y = -(a + Math.PI / 2);
    }
    box(0.04, 0.035, R * 2, BLACK, 0, 0, 0, wheelG);                  // спица сверху вниз
    box(0.08, 0.045, 0.05, 0xc8b070, 0, 0.002, -R, wheelG);           // светлая метка на ободе сверху — видно, куда повёрнут
    box(0.05, 0.05, 0.5, BLACK, -0.45, 1.06, -0.75).rotation.x = -0.6; // рулевая колонка к щитку
    g.userData.steering = wheelG;

    // ----- кузов: борта, задний борт с фонарями, рёбра на полу -----
    for (const s of [-1, 1]) {
      const x = s * (hw - 0.04);
      box(0.08, 0.62, bedL, BODY, x, 0.89, bedZ);                     // борт
      box(0.13, 0.05, bedL - 0.02, DARK, x, 1.218, bedZ + 0.02);      // кант по верху борта
      box(0.012, 0.12, bedL - 0.5, TEAM, s * (hw + 0.004), 1.05, bedZ); // полоса цвета команды
      box(0.1, 0.18, 0.04, 0xa01818, s * (hw - 0.12), 1.02, hl + 0.005); // задний фонарь
    }
    box(W, 0.62, 0.08, BODY, 0, 0.89, hl - 0.04);                     // задний борт
    box(W - 0.1, 0.05, 0.1, DARK, 0, 1.215, hl - 0.04);
    box(0.3, 0.06, 0.02, BLACK, 0, 1.08, hl + 0.005);                 // ручка заднего борта
    for (let i = -2; i <= 2; i++) box(0.05, 0.025, bedL - 0.1, BLACK, i * 0.33, 0.59, bedZ); // рёбра на полу кузова
    // крылья над колёсами (шире кузова)
    for (const s of [-1, 1]) for (const z of [-1.4, 1.4]) box(0.22, 0.06, 1.05, DARK, s * (hw + 0.06), 0.97, z);
    // ящики в кузове — пересобираются, когда меняется содержимое (Car.cargo)
    const cargo = new THREE.Group();
    g.add(cargo);
    g.userData.cargo = cargo;

    // колёса: «восьмиугольные» (два бруска, один повёрнут на 45°), передние поворачиваются
    g.userData.wheels = [];
    g.userData.front = [];
    for (const s of [-1, 1]) for (const z of [-CARS.pickup.axle, CARS.pickup.axle]) {
      const piv = new THREE.Group();
      piv.position.set(s * (hw - 0.12), 0.42, z);
      g.add(piv);
      const spin = new THREE.Group();
      piv.add(spin);
      box(0.3, 0.84, 0.84, BLACK, 0, 0, 0, spin).userData.tire = true;  // шина (сгорит)
      const t2 = box(0.3, 0.84, 0.84, BLACK, 0, 0, 0, spin); t2.rotation.x = Math.PI / 4; t2.userData.tire = true;
      box(0.32, 0.36, 0.36, METAL, 0, 0, 0, spin);                   // диск
      box(0.33, 0.1, 0.1, 0x55554e, 0, 0, 0, spin);                  // ступица
      g.userData.wheels.push(spin);
      if (z < 0) g.userData.front.push(piv);
    }
    // тень под машиной
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.3, L + 0.3),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; sh.userData.shadow = true; g.add(sh);
    return g;
  },

  // ---------- Модель: мотоцикл с коляской (v1.64). Нос — к −z. Мотоцикл слева (x = MX), коляска справа (x = SX) ----------
  // Багажника нет. Вилка с рулём, фарой и передним колесом — одна группа (userData.front), поворачивается целиком
  buildMoto(team) {
    const g = new THREE.Group();
    const box = (w, h, d, c, x, y, z, parent = g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mat(c));
      m.position.set(x, y, z); parent.add(m); return m;
    };
    const S = this.KIND.moto, K = S.scale, L = S.length / K, W = S.width / K, R = S.wheelR / K, AX = S.axle / K, MX = -0.42, SX = 0.34;
    const BODY = 0x56602f, DARK = 0x464f26, BLACK = 0x1c1c1a, METAL = 0x8a8a82, SEAT = 0x3a3024, TEAM = TEAMS[team].color;
    g.userData.wheels = [];
    // колесо-восьмиугольник: 4 бруска через 45°
    const wheel = (x, y, z, parent) => {
      const spin = new THREE.Group();
      spin.position.set(x, y, z); parent.add(spin);
      for (let k = 0; k < 4; k++) {
        const t = box(0.13 + k * 0.002, R * 0.828, R * 2, BLACK, 0, 0, 0, spin); // толщина чуть разная — чтобы не рябило
        t.rotation.x = (k * Math.PI) / 4; t.userData.tire = true;
      }
      box(0.15, 0.3, 0.3, METAL, 0, 0, 0, spin);
      box(0.17, 0.09, 0.09, 0x55554e, 0, 0, 0, spin);
      g.userData.wheels.push(spin);
    };

    // ----- мотоцикл: рама, мотор, бак, седло, глушитель -----
    box(0.1, 0.1, 1.15, BLACK, MX, 0.36, 0.1);                        // рама снизу
    box(0.08, 0.08, 0.75, BLACK, MX, 0.7, 0.35);                      // рама под седлом
    box(0.26, 0.3, 0.42, 0x55554e, MX, 0.5, -0.02);                   // мотор
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) box(0.16, 0.03, 0.24, METAL, MX + s * 0.18, 0.46 + i * 0.07, -0.02); // цилиндры с рёбрами
    box(0.28, 0.24, 0.52, BODY, MX, 0.82, -0.2);                      // бак
    box(0.29, 0.07, 0.3, TEAM, MX, 0.84, -0.2);                       // полоса цвета команды на баке
    box(0.08, 0.03, 0.08, METAL, MX, 0.95, -0.28);                    // пробка бака
    box(0.32, 0.1, 0.42, SEAT, MX, 0.8, 0.3);                         // седло (верх — 0.85)
    box(0.2, 0.05, 0.62, BODY, MX, 0.74, 0.86);                       // заднее крыло
    box(0.1, 0.08, 0.04, 0xa01818, MX, 0.7, 1.18);                    // задний фонарь
    for (const s of [-1, 1]) box(0.03, 0.05, 0.6, BLACK, MX + s * 0.11, R, 0.6); // маятник заднего колеса
    box(0.07, 0.07, 0.95, METAL, MX - 0.17, 0.3, 0.55);               // глушитель
    for (const s of [-1, 1]) box(0.14, 0.04, 0.1, BLACK, MX + s * 0.2, 0.32, -0.28); // подножки
    wheel(MX, R, AX, g);

    // ----- вилка: поворачивается вместе с рулём -----
    const fork = new THREE.Group();
    fork.position.set(MX, 0, -0.55);
    g.add(fork);
    const fz = -AX + 0.55; // переднее колесо в осях вилки
    for (const s of [-1, 1]) box(0.04, 0.8, 0.05, METAL, s * 0.1, 0.68, fz / 2, fork).rotation.x = 0.38; // перья
    box(0.18, 0.04, 0.55, BODY, 0, R * 2 + 0.05, fz, fork);           // переднее крыло
    box(0.24, 0.05, 0.1, BLACK, 0, 1.0, 0.02, fork);                  // траверса
    box(0.66, 0.04, 0.04, METAL, 0, 1.06, 0.06, fork);                // руль
    for (const s of [-1, 1]) box(0.14, 0.055, 0.055, BLACK, s * 0.29, 1.06, 0.07, fork); // ручки
    box(0.2, 0.2, 0.14, BLACK, 0, 0.92, -0.1, fork);                  // фара
    box(0.15, 0.15, 0.02, 0xf2e6b0, 0, 0.92, -0.18, fork);
    wheel(0, R, fz, fork);
    g.userData.front = [fork];

    // ----- коляска: открытая «лодочка», нос сужается ступеньками -----
    const T = 0.8, B0 = 0.28, CW = 0.62; // верх борта, низ, ширина
    box(CW, 0.05, 1.3, DARK, SX, B0, 0.02);                           // пол
    for (const s of [-1, 1]) {
      box(0.05, T - B0, 1.3, BODY, SX + s * (CW / 2 - 0.025), (T + B0) / 2, 0.02); // борта
      box(0.07, 0.04, 0.96, DARK, SX + s * (CW / 2 - 0.025), T, 0.2); // кант
    }
    box(CW, T - B0, 0.05, BODY, SX, (T + B0) / 2, 0.68);              // задняя стенка — сразу за сиденьем, багажника нет
    box(CW - 0.02, 0.05, 0.36, BODY, SX, T - 0.02, -0.46);            // крышка над ногами
    box(CW - 0.1, 0.4, 0.2, BODY, SX, 0.53, -0.73);                   // нос
    box(CW - 0.24, 0.26, 0.16, BODY, SX, 0.5, -0.9);
    box(0.012, 0.1, 0.6, TEAM, SX + CW / 2 + 0.004, 0.68, -0.1);      // полоса цвета команды
    box(CW - 0.12, 0.2, 0.42, SEAT, SX, 0.5, 0.36);                   // сиденье (верх — 0.6)
    box(CW - 0.12, 0.42, 0.08, SEAT, SX, 0.76, 0.6);                  // спинка
    for (const z of [-0.35, 0.45]) box(0.4, 0.05, 0.05, BLACK, -0.18, 0.4, z); // тяги к мотоциклу
    box(0.2, 0.05, 0.6, DARK, 0.7, R * 2 + 0.05, 0.25);               // крыло колеса коляски
    box(0.05, 0.3, 0.05, DARK, 0.63, 0.6, 0.25);
    wheel(0.72, R, 0.25, g);
    g.scale.setScalar(K); // все размеры выше — до увеличения

    const sh = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.1, L + 0.1),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; sh.userData.shadow = true; g.add(sh);
    return g;
  },

  // ---------- Модель: вертолёт Ми-8 (v1.56). Нос — к −z, начало координат — на земле посреди кабины+салона ----------
  // Кабина пилотов (z −3.2…−1.7) с остеклением, салон (−1.7…3.2) с проёмами без дверей по бокам и открытым задом,
  // сверху капот двигателей и несущий винт (userData.rotor — крутится, disc — размытый круг на оборотах), сзади хвостовая балка
  // с килем и рулевым винтом (userData.tail). Всё из коробок, как машины.
  buildHeli(team) {
    const g = new THREE.Group();
    const box = (w, h, d, c, x, y, z, parent = g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mat(c));
      m.position.set(x, y, z); parent.add(m); return m;
    };
    const glassMat = new THREE.MeshBasicMaterial({ color: 0xa8c8d8, transparent: true, opacity: 0.14, depthWrite: false });
    const glass = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat);
      m.position.set(x, y, z); m.userData.glass = true; g.add(m); return m;
    };
    const S = this.KIND.heli, W = S.width - 0.1, hw = W / 2, L0 = -S.length / 2, L1 = S.length / 2, T = HELI.tail;
    const BODY = 0x5b6537, DARK = 0x464f2a, BELLY = 0x76806a, BLACK = 0x1c1c1a, METAL = 0x6e716a, INSIDE = 0x6a705c,
      SEAT = 0x3a3024, BENCH = 0x4c4a32, WIN = 0x24343e, TANK = 0x66703e, TEAM = TEAMS[team].color;
    const Y0 = 0.55, FL = 0.75, RF = S.roof - 0.05; // низ фюзеляжа, пол, крыша
    const CZ = -1.7;                                // перегородка между кабиной пилотов и салоном
    const D0 = -1.45, D1 = -0.35, DT = 2.35;        // проём без двери: от и до по z, верх

    // днище, пол, крыша (на всю длину)
    box(W, FL - Y0, L1 - L0, BELLY, 0, (Y0 + FL) / 2, 0);
    box(W - 0.16, 0.02, L1 - L0 - 0.1, DARK, 0, FL + 0.01, 0);
    box(W, 0.08, L1 - L0, BODY, 0, RF - 0.04, 0);
    box(W + 0.06, 0.12, 0.12, DARK, 0, RF - 0.06, L0);                 // козырёк над остеклением

    // ----- салон: стены с проёмами, иллюминаторы, полоса цвета команды, подвесные баки -----
    for (const s of [-1, 1]) {
      const x = s * (hw - 0.04);
      box(0.08, RF - FL, D0 - CZ, BODY, x, (FL + RF) / 2, (CZ + D0) / 2);   // перед проёмом
      box(0.08, RF - DT, D1 - D0, BODY, x, (DT + RF) / 2, (D0 + D1) / 2);   // над проёмом
      box(0.08, RF - FL, L1 - D1, BODY, x, (FL + RF) / 2, (D1 + L1) / 2);   // за проёмом до хвоста
      box(0.1, 0.06, D1 - D0, DARK, x, FL + 0.03, (D0 + D1) / 2);           // порог
      box(0.1, 0.06, D1 - D0 + 0.1, DARK, x, DT + 0.03, (D0 + D1) / 2);     // верх проёма — направляющая (двери нет)
      box(0.02, RF - FL - 0.12, L1 - D1 - 0.1, INSIDE, s * (hw - 0.09), (FL + RF) / 2, (D1 + L1) / 2); // обшивка изнутри
      for (const z of [0.2, 1.05, 1.9, 2.75]) {
        box(0.012, 0.36, 0.36, WIN, s * (hw + 0.002), 1.85, z);          // иллюминатор снаружи…
        box(0.012, 0.36, 0.36, WIN, s * (hw - 0.102), 1.85, z);          // …и изнутри
      }
      box(0.012, 0.1, L1 - D1 - 0.3, TEAM, s * (hw + 0.004), 1.45, (D1 + L1) / 2); // полоса цвета команды
      box(0.42, 0.5, 1.8, TANK, s * (hw + 0.23), 1.05, 1.2);            // подвесной бак
      box(0.3, 0.38, 0.08, DARK, s * (hw + 0.23), 1.05, 0.27);          // его торцы
      box(0.3, 0.38, 0.08, DARK, s * (hw + 0.23), 1.05, 2.13);
    }
    // открытый зад: рама по краю
    box(W, 0.12, 0.1, DARK, 0, RF - 0.06, L1 - 0.05);
    for (const s of [-1, 1]) box(0.12, RF - FL, 0.1, DARK, s * (hw - 0.06), (FL + RF) / 2, L1 - 0.05);
    // перегородка к кабине пилотов с проходом посередине
    for (const s of [-1, 1]) box(hw - 0.35, RF - FL, 0.06, INSIDE, s * (0.35 + (hw - 0.35) / 2), (FL + RF) / 2, CZ);
    box(0.7, RF - 2.2, 0.06, INSIDE, 0, (2.2 + RF) / 2, CZ);
    // лавки вдоль бортов (лицом в проход)
    for (const s of [-1, 1]) {
      box(0.48, 0.1, 3.1, BENCH, s * 0.82, 1.15, 1.35);                  // сиденье (верх — 1.2)
      box(0.04, 0.6, 3.1, BENCH, s * (hw - 0.13), 1.6, 1.35);            // брезентовая спинка
      for (const z of [0.0, 1.4, 2.8]) box(0.04, 0.4, 0.04, METAL, s * 0.62, 0.95, z); // ножки
    }

    // ----- кабина пилотов: низ бортов, нос, остекление, приборы, кресла -----
    for (const s of [-1, 1]) {
      const x = s * (hw - 0.04);
      box(0.08, 1.25 - Y0, CZ - L0, BODY, x, (Y0 + 1.25) / 2, (L0 + CZ) / 2);  // низ борта
      for (const z of [L0, -2.45, CZ]) box(0.05, RF - 1.25, 0.05, BLACK, s * (hw - 0.03), (1.25 + RF) / 2, z); // стойки
      box(0.07, 0.05, CZ - L0, BLACK, s * (hw - 0.035), 1.27, (L0 + CZ) / 2);   // нижний край окон
      glass(0.015, RF - 1.3, CZ - L0 - 0.08, s * (hw - 0.03), (1.25 + RF) / 2, (L0 + CZ) / 2); // боковое стекло
    }
    box(W - 0.3, 0.75, 0.35, BODY, 0, 0.93, L0 - 0.17);                   // нос («подбородок»)
    box(W - 0.4, 0.05, 0.35, DARK, 0, 1.33, L0 - 0.17);
    glass(W - 0.4, 0.015, 0.33, 0, 1.36, L0 - 0.17);                      // нижнее остекление носа
    box(0.04, RF - 1.25, 0.04, BLACK, 0, (1.25 + RF) / 2, L0 - 0.02);     // средняя стойка лобового
    box(W - 0.06, 0.04, 0.05, BLACK, 0, 2.6, L0 - 0.02);                  // поперечина лобового — выше глаз пилота (глаза на 2.12)
    glass(W - 0.1, RF - 1.3, 0.015, 0, (1.3 + RF) / 2, L0 - 0.01);         // лобовое стекло
    box(W - 0.4, 0.32, 0.25, 0x2a2c26, 0, 1.36, L0 + 0.2);                // приборная доска
    box(W - 0.4, 0.04, 0.36, BLACK, 0, 1.54, L0 + 0.22);                  // козырёк над приборами
    for (const x of [-0.6, -0.3, 0.3, 0.6]) box(0.12, 0.1, 0.012, 0x8ab070, x, 1.4, L0 + 0.07); // зеленоватые циферблаты
    box(W - 0.2, 0.02, CZ - L0, DARK, 0, FL + 0.01, (L0 + CZ) / 2);        // пол кабины
    for (const s of [-1, 1]) {
      box(0.3, 0.44, 0.3, BLACK, s * 0.5, 0.97, -2.35);                   // основание кресла
      box(0.5, 0.12, 0.5, SEAT, s * 0.5, 1.19, -2.35);                    // подушка (верх — 1.25)
      box(0.5, 0.68, 0.1, SEAT, s * 0.5, 1.58, -2.05);                    // спинка
      box(0.05, 0.45, 0.05, BLACK, s * 0.5, 1.0, -2.78).rotation.x = -0.2; // ручка управления
    }

    // ----- капот двигателей, редуктор, несущий винт -----
    box(1.7, 0.62, 3.6, BODY, 0, RF + 0.31, -0.3);
    box(1.72, 0.03, 3.62, DARK, 0, RF + 0.42, -0.3);                      // шов капота
    for (const s of [-1, 1]) {
      box(0.5, 0.42, 0.06, BLACK, s * 0.43, RF + 0.32, -2.12);            // воздухозаборники
      box(0.28, 0.28, 0.55, 0x2a2a26, s * 0.92, RF + 0.3, 0.95).rotation.y = s * 0.25; // выхлопные трубы
    }
    box(1.0, 0.3, 1.2, DARK, 0, RF + 0.77, 0);                            // редуктор
    box(0.2, 0.3, 0.2, BLACK, 0, HELI.rotorY - 0.12, 0);                  // вал винта
    const rotor = new THREE.Group();
    rotor.position.set(0, HELI.rotorY + 0.02, 0);
    g.add(rotor);
    box(0.55, 0.16, 0.55, METAL, 0, 0, 0, rotor);                         // втулка
    const R = HELI.rotorR;
    for (let k = 0; k < 5; k++) {
      const piv = new THREE.Group();
      piv.rotation.y = (k * Math.PI * 2) / 5;
      rotor.add(piv);
      box(0.3, 0.05, R - 0.25, 0x2a2c26, 0, 0.02, -(0.25 + (R - 0.25) / 2), piv); // лопасть
    }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 40),
      new THREE.MeshBasicMaterial({ color: 0x24261f, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    disc.rotation.x = -Math.PI / 2; disc.position.set(0, HELI.rotorY + 0.04, 0); disc.userData.glass = true; // остов — винт встал, круга нет
    g.add(disc);

    // ----- хвостовая балка, киль, стабилизатор, рулевой винт -----
    box(0.8, 0.7, 2.3, BODY, 0, 2.5, L1 + 1.15);
    box(0.6, 0.52, 2.3, BODY, 0, 2.56, L1 + 3.45);
    box(0.62, 0.54, 0.4, TEAM, 0, 2.56, L1 + 3.0);                        // полоса цвета команды на балке
    box(0.44, 0.4, T - 4.6, BODY, 0, 2.6, L1 + 4.6 + (T - 4.6) / 2);
    box(0.1, 1.3, 0.6, BODY, 0, 3.25, L1 + T - 0.3);                      // киль
    box(1.7, 0.05, 0.45, BODY, 0, 2.45, L1 + T - 1.1);                    // стабилизатор
    const tail = new THREE.Group();
    tail.position.set(-0.12, 3.45, L1 + T - 0.25);
    g.add(tail);
    box(0.08, 0.16, 0.16, METAL, 0, 0, 0, tail);
    for (let k = 0; k < 3; k++) {
      const piv = new THREE.Group();
      piv.rotation.x = (k * Math.PI * 2) / 3;
      tail.add(piv);
      box(0.03, 1.1, 0.16, 0x2a2c26, -0.03, 0.6, 0, piv);
    }

    // ----- шасси: носовые колёса и два основных на подкосах -----
    for (const s of [-1, 1]) box(0.14, 0.4, 0.4, BLACK, s * 0.13, 0.2, -2.7).userData.tire = true;
    box(0.08, 0.4, 0.08, METAL, 0, 0.5, -2.7);
    for (const s of [-1, 1]) {
      box(0.22, 0.56, 0.56, BLACK, s * 1.5, 0.28, 0.9).userData.tire = true;
      const t2 = box(0.22, 0.56, 0.56, BLACK, s * 1.5, 0.28, 0.9); t2.rotation.x = Math.PI / 4; t2.userData.tire = true;
      box(0.24, 0.2, 0.2, METAL, s * 1.5, 0.28, 0.9);                     // диск
      box(0.43, 0.08, 0.08, METAL, s * 1.32, 0.58, 0.9).rotation.z = -s * 0.62; // подкос к фюзеляжу
      box(0.08, 0.35, 0.08, METAL, s * 1.5, 0.68, 0.9);                   // стойка к баку
    }
    g.userData.rotor = rotor;
    g.userData.tail = tail;
    g.userData.disc = disc;
    return g;
  },

  // Общие материалы по цвету (на все машины и ящики — их много, а цветов мало). Остов получает свои (makeWreck)
  mat(c) {
    if (!this.mats) this.mats = new Map();
    if (!this.mats.has(c)) this.mats.set(c, new THREE.MeshLambertMaterial({ color: c }));
    return this.mats.get(c);
  },

  // ============================================================
  // КУЗОВ (v1.09): что лежит в хранилище — то и видно ящиками
  // ============================================================
  // Какой ящик для предмета: буква. Патроны — цифра 1–4: столько цинков (по заполненности ячейки)
  crateKind(s) {
    const id = s.id, it = ITEMS[id] || {};
    if (id === 'ammo') return String(Math.max(1, Math.min(4, Math.ceil((s.n / it.stack) * 4))));
    if (it.gun) return 'g';
    if (id === 'fpv' || id === 'smoke' || id === 'frag') return 'x';
    if (id === 'medkit') return 'm';
    if (id === 'coin') return 'c';
    if (id === 'wood') return 'w';
    if (id === 'hard') return 'h';
    return 'o';
  },
  // Строка ящиков: по букве на каждую занятую ячейку, по порядку (пустые пропускаем — кузов заполняется снизу)
  cargoKey(cells) { let k = ''; for (const s of cells) if (s) k += this.crateKind(s); return k; },

  // Пересобрать ящики в кузове машины c, если строка поменялась
  cargo(c, key) {
    const grp = c.m.userData.cargo;
    if (!grp || c.cargoK === key) return;
    c.cargoK = key;
    for (const o of [...grp.children]) { grp.remove(o); o.traverse((m) => m.geometry && m.geometry.dispose()); }
    const n = Math.min(key.length, this.KIND.pickup.slots), per = CARGO.across * CARGO.along; // ящиков в ярусе
    const P = this.KIND.pickup, x0 = -(CAR.width - 0.2) / 2, w = (CAR.width - 0.2) / CARGO.across;       // клетки на полу кузова
    const z0 = P.CAB.z1 + 0.06, l = (P.length / 2 - 0.08 - z0) / CARGO.along;
    for (let k = 0; k < n; k++) {
      const cr = new THREE.Group();
      // ярусы по 3 поперёк × 2 вдоль, снизу вверх (v1.12: в кузове 14 ячеек — 6 + 6 + 2)
      const layer = Math.floor(k / per), j = k % per;
      cr.position.set(x0 + w * ((j % CARGO.across) + 0.5), 0.6 + 0.33 * CARGO.tall * layer, z0 + l * (Math.floor(j / CARGO.across) + 0.5));
      cr.scale.y = CARGO.tall; // повыше — чтобы из-за бортов было видно
      cr.rotation.y = (((k * 37) % 7) - 3) * 0.025; // чуть вразнобой — не по линейке
      this.crate(cr, key[k]);
      grp.add(cr);
    }
  },

  // Один ящик (основание — y = 0, центр по x/z). Влезает в клетку ~0.56 × 0.8, высота ≤ 0.33
  crate(g, kind) {
    const box = (w, h, d, c, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mat(c));
      m.position.set(x, y, z); g.add(m); return m;
    };
    const OLIVE = 0x4f5a2c, OLIVE_D = 0x3d4622, BLACK = 0x1c1c1a, STEEL = 0x8a8a82, YELLOW = 0xd8b030;
    if (kind >= '1' && kind <= '4') {    // патроны: цинки 2 × 2 с ручкой и жёлтой полосой
      const cnt = +kind;
      for (let i = 0; i < cnt; i++) {
        const x = (i % 2 ? 1 : -1) * 0.13, z = (i < 2 ? -1 : 1) * 0.2;
        box(0.24, 0.27, 0.38, OLIVE, x, 0.135, z);
        box(0.25, 0.04, 0.39, OLIVE_D, x, 0.26, z);           // крышка
        box(0.03, 0.03, 0.16, BLACK, x, 0.295, z);            // ручка
        box(0.245, 0.035, 0.385, YELLOW, x, 0.17, z);         // полоса «боеприпасы»
      }
    } else if (kind === 'g') {           // стволы: длинный оружейный ящик с замками и табличкой
      box(0.5, 0.24, 0.76, 0x3d4a26, 0, 0.12, 0);
      box(0.51, 0.05, 0.77, 0x323d1f, 0, 0.215, 0);            // крышка
      for (const z of [-0.22, 0.22]) box(0.06, 0.08, 0.04, STEEL, 0.26, 0.17, z); // замки
      for (const z of [-0.39, 0.39]) box(0.18, 0.04, 0.02, BLACK, 0, 0.16, z);    // ручки-верёвки на торцах
      box(0.22, 0.005, 0.3, 0xc8c090, 0, 0.243, 0);            // трафаретная табличка
    } else if (kind === 'x') {           // дрон / дым: тёмный ящик с жёлто-чёрной полосой
      box(0.48, 0.3, 0.62, 0x2f3324, 0, 0.15, 0);
      box(0.49, 0.07, 0.63, YELLOW, 0, 0.2, 0);
      for (const z of [-0.2, 0, 0.2]) box(0.495, 0.072, 0.06, BLACK, 0, 0.2, z);
      box(0.49, 0.03, 0.63, 0x262a1d, 0, 0.3, 0);              // крышка
    } else if (kind === 'm') {           // аптечки: белая коробка с красным крестом
      box(0.42, 0.22, 0.5, 0xe6e6de, 0, 0.11, 0);
      box(0.08, 0.005, 0.3, 0xc81e1e, 0, 0.222, 0);
      box(0.24, 0.005, 0.08, 0xc81e1e, 0, 0.222, 0);
    } else if (kind === 'c') {           // монетки: железная шкатулка с золотой полосой
      box(0.4, 0.24, 0.4, 0x3a3a36, 0, 0.12, 0);
      box(0.41, 0.05, 0.41, 0xd0a020, 0, 0.17, 0);
      box(0.06, 0.07, 0.02, 0xd0a020, 0, 0.12, 0.205);         // замочек
    } else if (kind === 'w') {           // дерево: пачка досок
      for (let i = 0; i < 3; i++) box(0.5, 0.09, 0.78, i % 2 ? 0x8a6538 : 0xa07a48, 0, 0.045 + i * 0.095, (i - 1) * 0.02);
      for (const z of [-0.25, 0.25]) box(0.52, 0.29, 0.03, BLACK, 0, 0.145, z); // обвязка
    } else if (kind === 'h') {           // крепкий камень: два кирпичных блока
      for (const z of [-0.2, 0.2]) {
        box(0.48, 0.3, 0.38, 0x8c8c88, 0, 0.15, z);
        box(0.485, 0.02, 0.385, 0x5e5e5a, 0, 0.15, z);         // шов
      }
    } else {                             // остальное: деревянный ящик с тёмными рейками
      box(0.5, 0.3, 0.6, 0x7a5230, 0, 0.15, 0);
      for (const x of [-0.2, 0.2]) box(0.06, 0.305, 0.605, 0x5e3d22, x, 0.15, 0);
      box(0.505, 0.04, 0.605, 0x5e3d22, 0, 0.29, 0);
    }
  },

  // ---------- Геометрия: куда смотрит нос, точки на кузове ----------
  fwd(yaw) { return { x: -Math.sin(yaw), z: -Math.cos(yaw) }; },
  // точка (lx, lz) в осях машины → мир
  toWorld(x, z, yaw, lx, lz) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: x + lx * c + lz * s, z: z - lx * s + lz * c };
  },

  // Твёрдый ли мир в точке (с учётом невысоких блоков и ступенек). Проволока не мешает.
  solidAt(px, py, pz) {
    const W = App.world, x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz);
    if (!W.block(x, y, z)) return false;
    for (const b of blockBoxes(W.get(x, y, z)))
      if (px >= x + b[0] && px <= x + b[3] && py >= y + b[1] && py <= y + b[4] && pz >= z + b[2] && pz <= z + b[5]) return true;
    return false;
  },

  // Верх опоры под точкой (px, pz), не выше top. null — опоры нет (пропасть)
  supportAt(px, pz, top) {
    const W = App.world, x = Math.floor(px), z = Math.floor(pz);
    for (let y = Math.floor(top); y > top - 8; y--) {
      if (!W.block(x, y, z)) continue;
      let best = null;
      for (const b of blockBoxes(W.get(x, y, z))) {
        if (px < x + b[0] || px > x + b[3] || pz < z + b[2] || pz > z + b[5]) continue;
        const t = y + b[4];
        if (t <= top + 0.001 && (best === null || t > best)) best = t;
      }
      if (best !== null) return best;
    }
    return null;
  },

  // Земля под машиной вида S: самая высокая опора под 4 колёсами и серединой (не выше y + CAR.step)
  groundAt(x, y, z, yaw, S) {
    const hw = (S.width || CAR.width) / 2 - 0.15, hl = S.length / 2 - 0.3;
    let g = null;
    for (const [lx, lz] of [[-hw, -hl], [hw, -hl], [-hw, hl], [hw, hl], [0, 0]]) {
      const p = this.toWorld(x, z, yaw, lx, lz);
      const t = this.supportAt(p.x, p.z, y + CAR.step);
      if (t !== null && (g === null || t > g)) g = t;
    }
    return g;
  },

  // Какие точки кузова упёрлись в блоки: массив true/false (по номеру точки — одинаковый при любом положении)
  bodyHits(x, y, z, yaw, S) {
    if (!S.samples) { // сетка точек в осях машины, один раз на вид
      S.samples = [];
      const nx = 5, nz = 9, hw = (S.width || CAR.width) / 2 - 0.02, hl = S.length / 2 - 0.02;
      for (const h of [CAR.step + 0.05, 1.25])
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++)
          S.samples.push([-hw + (2 * hw * i) / (nx - 1), h, -hl + (2 * hl * j) / (nz - 1)]);
      // кабина с крышей (пикап): ещё ряд у крыши — под низкий навес не заехать
      if (S.CAB) for (let i = 0; i < nx; i++) for (const lz of [S.CAB.z0 + 0.02, (S.CAB.z0 + S.CAB.z1) / 2, S.CAB.z1 - 0.02])
        S.samples.push([-hw + (2 * hw * i) / (nx - 1), S.roof - 0.05, lz]);
    }
    return S.samples.map(([lx, h, lz]) => { const p = this.toWorld(x, z, yaw, lx, lz); return this.solidAt(p.x, y + h, p.z); });
  },

  // ---------- Покупка: найти свободное место у базы ----------
  spawnSpot(S) {
    const sp = MAP.spawns[Game.myTeam], P = App.player;
    const shop = MAP.shops[Game.myTeam];
    for (let r = 4; r <= 18; r += 1.5)
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = sp.x + Math.cos(a) * r, z = sp.z + Math.sin(a) * r;
        if (x < 3 || x > WORLD.X - 3 || z < 3 || z > WORLD.Z - 3) continue;
        if (Math.hypot(P.pos.x - x, P.pos.z - z) < 3 || (shop && Math.hypot(shop.x - x, shop.z - z) < 3.5)) continue;
        // не на свою другую машину (v1.11: их может быть две)
        if (this.mine().some((c) => Math.hypot(c.pos.x - x, c.pos.z - z) < (this.spec(c).length + S.length) / 2 + 0.6)) continue;
        const yaw = sp.yaw; // носом туда же, куда смотрит возрождение (к центру карты)
        const g = this.groundAt(x, sp.y + 0.5, z, yaw, S);
        if (g === null || Math.abs(g - sp.y) > 1.5) continue;
        if (this.bodyHits(x, g, z, yaw, S).some((b) => b)) continue;
        // впереди должно быть куда ехать (иначе встанет носом в холмик — так и было в первой проверке)
        const f = this.fwd(yaw);
        if ([1.5, 3, 4.5].some((d) => {
          const gx = x + f.x * d, gz = z + f.z * d, gg = this.groundAt(gx, g, gz, yaw, S);
          return gg === null || Math.abs(gg - g) > 0.6 || this.bodyHits(gx, gg, gz, yaw, S).some((b) => b);
        })) continue;
        // ровное место: под каждым колесом опора не ниже 0.6
        const hw = (S.width || CAR.width) / 2 - 0.15, hl = S.length / 2 - 0.3;
        if ([[-hw, -hl], [hw, -hl], [-hw, hl], [hw, hl]].some(([lx, lz]) => {
          const p = this.toWorld(x, z, yaw, lx, lz), t = this.supportAt(p.x, p.z, g);
          return t === null || g - t > 0.6;
        })) continue;
        return { x, y: g, z, yaw };
      }
    return null;
  },

  buy(kind) {
    const S = this.spec(kind), s = S.air ? this.heliSpot(S) : this.spawnSpot(S);
    if (!s) return false;
    const c = this.make(kind, s.x, s.y, s.z, s.yaw);
    this.send(c, true);
    return true;
  },

  // Новая своя машина вида kind в точке (x, y, z): модель в сцену, в Car.my. У вертолёта ещё: скорость vel, винт rotor (0..1),
  // наклон корпуса nose/bank (только вид; не tp — у машин соперника tp — «куда ехать»), air — в воздухе, hp — сколько пуль ещё выдержит, shade — тень на земле
  make(kind, x, y, z, yaw) {
    const S = this.spec(kind), m = this.buildModel(Game.myTeam, kind);
    App.scene.add(m);
    const c = { kind, m, pos: new THREE.Vector3(x, y, z), yaw, speed: 0, steer: 0, vy: 0, sendT: 0, spin: 0, engine: null, cells: Inv.make(S.slots), cargoK: '' };
    if (S.air) Object.assign(c, { vel: new THREE.Vector3(), rotor: 0, blade: 0, nose: 0, bank: 0, air: false, hp: HELI.hp, smokeT: 0, shade: this.shadow() });
    this.my[kind] = c;
    this.place(c);
    return c;
  },

  // Вернуть свою машину на место (возвращение в бой после перезагрузки, resume.js). Вертолёт в воздухе — сам сядет
  restore(kind, p, yaw, cells) {
    if (!this.spec(kind)) return;
    const c = this.make(kind, p[0], p[1], p[2], yaw);
    (cells || []).forEach((it, i) => { if (i < c.cells.length) c.cells[i] = it; });
    if (c.vel) { const g = this.heliGround(c.pos.x, c.pos.y + 0.05, c.pos.z, c.yaw); c.air = g === null || g < c.pos.y - 0.05; c.rotor = c.air ? 1 : 0; }
  },

  // ---------- Сесть / выйти ----------
  near(c) {
    const p = App.player.pos;
    return c && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < CAR.enterDist + this.spec(c).length / 2 - 0.8 && Math.abs(c.pos.y - p.y) < 2;
  },
  // Ближайшая своя машина, к которой можно сесть (F)
  nearest() {
    const p = App.player.pos;
    let best = null, bd = Infinity;
    for (const c of this.mine()) {
      if (!this.near(c)) continue;
      const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  },

  inCar() { return !!this.cur; },

  // Ближайшее к игроку место машины c: подошёл слева спереди — за руль, и т.д.
  pickSeat(c, pos) {
    let best = 'drive', bd = Infinity;
    for (const [k, [lx, lz]] of Object.entries(this.spec(c).SEATS)) {
      const w = this.toWorld(c.pos.x, c.pos.z, c.yaw, lx, lz), d = Math.hypot(w.x - pos.x, w.z - pos.z);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  },

  // F: сидишь — выйти, рядом со своей — сесть (на то место, к которому ближе)
  toggle() {
    if (this.inCar()) { this.exit(); return; }
    const c = this.nearest();
    if (c) this.enter(c);
  },

  enter(c, which) {
    const P = App.player;
    if (!c || this.inCar() || !Game.alive) return;
    which = which || this.pickSeat(c, P.pos);
    this.cur = c;
    this.seatId = which;
    this.driving = which === 'drive';
    this.passenger = !this.driving;
    P.driving = true; // тело само не ходит (player.js) — на любом сиденье
    P.aiming = false; P.sneaking = false; P.sprinting = false;
    P.vel.set(0, 0, 0);
    Game.breaking = null;
    Game.stopHeal();
    if (!c.engine) c.engine = this.spec(c).air ? Sound.heli() : Sound.engine();
    Sound.play('door');
    if (this.spec(c).air) { this.seat(true); return; } // вертолёт (v1.56): подсказок на экране нет (решение владельца v1.06)
    if (this.driving && !this.told) { this.told = true; UI.feed('W/S — газ и тормоз, A/D — руль, Пробел — ручник, F — выйти'); }
    if (this.passenger && !this.toldPass) { this.toldPass = true; UI.feed('Пассажиром можно стрелять. ПКМ по другому месту — пересесть. F — выйти'); }
    this.seat(true);
  },

  // Пересесть на другое место, не выходя (v0.91): ПКМ по нему изнутри
  switchSeat(which) {
    const c = this.cur;
    if (!c || which === this.seatId || !this.spec(c).SEATS[which]) return;
    const P = App.player;
    Soldiers.swapSeat(which, this.seatId); // там сидит рядовой — меняемся местами (v0.93)
    this.seatId = which;
    this.driving = which === 'drive';
    this.passenger = !this.driving;
    P.aiming = false;
    Game.breaking = null;
    Game.stopHeal();
    Sound.play('click');
    if (this.driving && !this.told && !this.spec(c).air) { this.told = true; UI.feed('W/S — газ и тормоз, A/D — руль, Пробел — ручник, F — выйти'); }
    this.seat(true);
  },

  // Выйти: встаём у своей двери (слева — водитель и левое заднее, справа — правые места), занято — с другой стороны, сзади, спереди, сверху
  exit(silent) {
    const c = this.cur;
    if (!c) return;
    const S = this.spec(c);
    const [sx, sz] = S.SEATS[this.seatId] || S.SEATS.drive;
    this.driving = this.passenger = false;
    this.seatId = null;
    this.cur = null;
    const P = App.player;
    P.driving = false;
    if (c.engine && !S.air) c.engine.set(30, 0); // у вертолёта винт ещё крутится — звук ведёт fly()
    if (silent) return;
    const hw = this.wid(c) / 2 + 0.45, hl = S.length / 2 + 0.45;
    const side = Math.sign(sx);
    for (const [lx, lz] of [[side * hw, sz], [side * hw, 0], [-side * hw, sz], [-side * hw, 0], [0, hl], [0, -hl]]) {
      const p = this.toWorld(c.pos.x, c.pos.z, c.yaw, lx, lz);
      for (const dy of [0, 1, -1]) {
        const y = c.pos.y + dy;
        if (!P.collides(p.x, y, p.z) && !P.collides(p.x, y + 0.5, p.z)) { P.pos.set(p.x, y + 0.01, p.z); P.vel.set(0, 0, 0); Sound.play('door'); return; }
      }
    }
    P.pos.set(c.pos.x, c.pos.y + (S.roof || 1.85) + 0.05, c.pos.z); // всё занято — вылезаем наверх
    P.vel.set(0, 0, 0);
  },

  // Посадить тело на своё место и поставить камеру в глаза (раньше, чем мир нарисуется — без дрожи).
  // full — ещё и поворот камеры заново (при посадке); иначе поворот уже поставил player.js (с отдачей и т.п.)
  seat(full, dyaw = 0) {
    const c = this.cur, P = App.player, S = this.spec(c);
    const [lx, lz, dy] = S.SEATS[this.seatId] || S.SEATS.drive;
    P.pos.copy(this.seatWorld(c, lx, dy, lz)); // ноги «на земле»: бёдра как раз на подушке (0.75), глаза — на PLAYER.eye
    P.vel.set(0, 0, 0);
    P.onGround = true;
    if (Drone.piloting()) return; // пассажир запустил дрон — камерой управляет дрон
    App.camera.position.copy(this.seatWorld(c, lx, dy + PLAYER.eye, lz));
    if (full) App.camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
    else App.camera.rotation.y += dyaw;
    if (S.air) App.camera.rotation.z += (c.bank || 0) * 0.7; // в вертолёте горизонт кренится вместе с ним
  },

  // Точка места в мире: (lx, lz) в осях машины, dy — над её низом. У вертолёта корпус наклоняется (nose, bank) — точка вместе с ним
  seatWorld(c, lx, dy, lz) {
    if (!c.nose && !c.bank) { const w = this.toWorld(c.pos.x, c.pos.z, c.yaw, lx, lz); return new THREE.Vector3(w.x, c.pos.y + dy, w.z); }
    return new THREE.Vector3(lx, dy, lz).applyEuler(new THREE.Euler(c.nose, c.yaw, c.bank, 'YXZ')).add(c.pos);
  },

  // Всё убрать (новый раунд)
  clear() {
    this.exit(true);
    for (const c of this.mine()) { this.closeChestOf(c); App.scene.remove(c.m); if (c.engine) c.engine.stop(); if (c.shade) App.scene.remove(c.shade); }
    this.my = {};
    for (const t of [...this.others.keys()]) this.remove(t);
    for (const w of this.wrecks) App.scene.remove(w.m);
    this.wrecks = [];
  },

  // ---------- Каждый кадр ----------
  update(dt) {
    for (const c of this.mine()) { this.drive(c, dt); if (this.my[c.kind] === c) this.ram(c); }
    this.updateOthers(dt);
    this.updateWrecks(dt);
  },

  drive(c, dt) {
    const G = Game, P = App.player, S = this.spec(c);
    if (S.air) { this.fly(c, dt); return; } // вертолёт (v1.56) — своя физика
    if (this.cur === c && (!G.alive || G.phase === 'end')) this.exit(true);
    const inside = this.cur === c, drv = inside && this.driving;
    const ctl = drv && Input.locked && G.fighting() && !G.panelOpen();
    // ----- педали и руль -----
    let gas = 0, turn = 0;
    if (ctl) {
      if (Input.down('KeyW')) gas += 1;
      if (Input.down('KeyS')) gas -= 1;
      if (Input.down('KeyA')) turn += 1;
      if (Input.down('KeyD')) turn -= 1;
    }
    const toward = (v, to, rate) => (v < to ? Math.min(to, v + rate * dt) : Math.max(to, v - rate * dt));
    const top = S.maxSpeed || CAR.maxSpeed, acc = S.accel || CAR.accel;
    if (gas > 0) c.speed = c.speed < 0 ? toward(c.speed, 0, CAR.brake) : toward(c.speed, top, acc * (1 - 0.6 * c.speed / top));
    else if (gas < 0) c.speed = c.speed > 0 ? toward(c.speed, 0, CAR.brake) : toward(c.speed, -CAR.maxBack, CAR.accel);
    else c.speed = toward(c.speed, 0, CAR.roll);
    if (ctl && Input.down('Space')) c.speed = toward(c.speed, 0, CAR.handbrake);
    c.steer = toward(c.steer, turn * CAR.steer, turn && Math.sign(turn) === Math.sign(c.steer || turn) ? CAR.steerRate : CAR.steerBack);

    // ----- двигаемся мелкими шагами -----
    const yaw0 = c.yaw;
    const dist = Math.abs(c.speed * dt), steps = Math.max(1, Math.ceil(dist / 0.2)), sdt = dt / steps;
    let crashed = false;
    for (let i = 0; i < steps; i++) {
      // поворот: на скорости руль действует слабее (иначе на 40 км/ч разворот на пятачке)
      const dyaw = (c.speed * Math.tan(c.steer / (1 + Math.abs(c.speed) / 18))) / S.wheelBase * sdt;
      const f = this.fwd(c.yaw + dyaw);
      const nx = c.pos.x + f.x * c.speed * sdt, nz = c.pos.z + f.z * c.speed * sdt, nyaw = c.yaw + dyaw;
      if (Math.abs(c.speed) > 1e-4) {
        const g = this.groundAt(nx, c.pos.y, nz, nyaw, S);
        const baseY = g !== null && g > c.pos.y ? g : c.pos.y;
        const before = this.bodyHits(c.pos.x, c.pos.y, c.pos.z, c.yaw, S);
        const after = this.bodyHits(nx, baseY, nz, nyaw, S);
        if (after.some((h, k) => h && !before[k])) { crashed = true; break; } // новое касание — упёрлись
        c.pos.x = nx; c.pos.z = nz; c.yaw = nyaw;
      }
      // ----- по вертикали: заезжаем на невысокое, падаем, если под колёсами пусто -----
      const g = this.groundAt(c.pos.x, c.pos.y, c.pos.z, c.yaw, S);
      if (g !== null && g >= c.pos.y - 0.001) { c.pos.y = g; c.vy = 0; }
      else {
        c.vy = Math.max(-40, c.vy - CAR.gravity * sdt);
        c.pos.y += c.vy * sdt;
        if (g !== null && c.pos.y < g) { c.pos.y = g; c.vy = 0; }
      }
    }
    if (crashed) {
      if (Math.abs(c.speed) > 4) { Sound.play('crash', drv ? undefined : { x: c.pos.x - 0.5, y: c.pos.y, z: c.pos.z - 0.5 }); if (drv) P.shake = Math.min(0.06, Math.abs(c.speed) * 0.004); }
      c.speed = -c.speed * CAR.bump;
    }
    if (c.pos.y < VOID_Y) { // упала за мир (на всякий случай)
      if (inside) this.exit(true);
      this.closeChestOf(c);
      App.scene.remove(c.m); if (c.engine) c.engine.stop(); if (c.shade) App.scene.remove(c.shade);
      delete this.my[c.kind];
      UI.feed(S.name + ' потерян');
      return;
    }

    // ----- вид, звук, сеть -----
    c.spin -= c.speed * dt / (S.wheelR || 0.42);
    this.place(c);
    Soldiers.seatIn(Game.myTeam, c); // рядовые в машине — на свои места (v0.93)
    if (c.engine) c.engine.set((32 + 7 * Math.abs(c.speed) + (gas ? 6 : 0)) * (S.rev || 1), drv ? 0.09 + 0.05 * Math.abs(gas) : 0);
    if (inside) {
      P.yaw += c.yaw - yaw0; // взгляд поворачивается вместе с машиной
      this.seat(false, c.yaw - yaw0);
    }
    if ((c.sendT -= dt) <= 0) this.send(c, Math.abs(c.speed) > 0.05);
  },

  // Расставить части модели по состоянию машины
  place(c) {
    c.m.position.copy(c.pos);
    const u = c.m.userData;
    if (u.rotor) { // вертолёт: наклон корпуса, винты, размытый круг на оборотах, тень на земле
      c.m.rotation.set(c.nose || 0, c.yaw, c.bank || 0, 'YXZ');
      u.rotor.rotation.y = c.blade || 0;
      u.tail.rotation.x = (c.blade || 0) * 2.6;
      u.disc.material.opacity = Math.max(0, (c.rotor || 0) - 0.4) * 0.3;
      if (c.shade) {
        const gy = Drone.groundTop(c.pos.x, c.pos.z), h = c.pos.y - gy;
        c.shade.position.set(c.pos.x, gy + 0.03, c.pos.z);
        c.shade.material.opacity = 0.32 * Math.max(0, 1 - h / 40);
        c.shade.visible = h > -0.5;
      }
      return;
    }
    c.m.rotation.y = c.yaw;
    u.wheels.forEach((w) => (w.rotation.x = c.spin || 0));
    u.front.forEach((p) => (p.rotation.y = c.steer || 0));
    if (u.steering) u.steering.rotation.y = (c.steer || 0) * 3; // руль крутится вокруг своей оси: налево (A) — против часовой
    if (u.cargo) this.cargo(c, c.cells ? this.cargoKey(c.cells) : c.kinds || ''); // ящики в кузове пикапа: свои — по ячейкам, чужие — по сети
  },

  send(c, moving) {
    c.sendT = moving || c.rotor > 0.05 ? 1 / CAR.sendRate : 1; // стоит — раз в секунду (чтобы новый игрок тоже увидел)
    if (!Net.peers || !Net.peers.size) return;
    const r = (v) => Math.round(v * 100) / 100;
    const m = { t: 'car', kd: c.kind, p: [r(c.pos.x), r(c.pos.y), r(c.pos.z)], y: r(c.yaw), s: r(c.steer), v: r(c.speed),
      d: this.cur === c && this.driving ? 1 : 0, k: c.cargoK || '' };
    // вертолёт (v1.56): r — обороты винта, pt/rl — наклон корпуса, a — в воздухе, vl — скорость (боты целятся с упреждением), hp — цел ли
    if (c.vel) Object.assign(m, { r: r(c.rotor), pt: r(c.nose), rl: r(c.bank), a: c.air ? 1 : 0, vl: [r(c.vel.x), r(c.vel.y), r(c.vel.z)], hp: c.hp });
    Net.send(m);
  },

  // Луч из глаз попал в машину c? → расстояние или null. b — только в эту коробку (в осях машины)
  rayHit(origin, dir, maxDist, c, b = null) {
    if (!c) return null;
    const S = this.spec(c);
    // переводим луч в оси машины
    const s = Math.sin(-c.yaw), co = Math.cos(-c.yaw);
    const ox = origin.x - c.pos.x, oz = origin.z - c.pos.z;
    const o = new THREE.Vector3(ox * co + oz * s, origin.y - c.pos.y, -ox * s + oz * co);
    const d = new THREE.Vector3(dir.x * co + dir.z * s, dir.y, -dir.x * s + dir.z * co);
    const hw = this.wid(c) / 2, hl = S.length / 2;
    // без коробки — вся машина: низ на всю длину (+ кабина до крыши у пикапа; у вертолёта — свои коробки HIT)
    const boxes = b ? [b] : S.HIT || [[-hw, 0.1, -hl, hw, this.top(S) + 0.05, hl]];
    if (!b && S.CAB) boxes.push([-hw, 1.2, S.CAB.z0, hw, S.roof, S.CAB.z1]);
    const ray = new THREE.Ray(o, d);
    let best = null;
    for (const q of boxes) {
      const hit = ray.intersectBox(new THREE.Box3(new THREE.Vector3(q[0], q[1], q[2]), new THREE.Vector3(q[3], q[4], q[5])), new THREE.Vector3());
      if (hit) { const dist = hit.distanceTo(o); if (best === null || dist < best) best = dist; }
    }
    return best !== null && best <= maxDist ? best : null;
  },

  // ---------- ПКМ по машине (из Game.interact): хранилище — открыть, остальное — сесть. true — клик потрачен ----------
  // blockDist — до какого блока смотрим (машина за стеной не считается)
  click(eye, dir, blockDist) {
    const reach = PLAYER.reach, c = this.cur;
    if (c) {
      // сидим: что ближе по лучу — хранилище или другое место (на нём ПКМ — пересесть, v0.91)
      const S = this.spec(c);
      let best = null, bd = Math.min(blockDist, reach);
      const cd = S.CHEST_BOX ? this.rayHit(eye, dir, reach, c, S.CHEST_BOX) : null; // у вертолёта хранилища нет
      if (cd !== null && cd < bd) { best = 'chest'; bd = cd; }
      for (const [k, b] of Object.entries(S.SEAT_BOX)) {
        if (k === this.seatId) continue;
        const d = this.rayHit(eye, dir, reach, c, b);
        if (d !== null && d < bd) { best = k; bd = d; }
      }
      if (best === 'chest') { if (!this.driving) this.openChest(c); return true; } // за рулём не открыть
      if (best) { this.switchSeat(best); return true; }
      return false;
    }
    // пешком: ближайшая по лучу своя машина — по хранилищу открыть, по остальному сесть
    let mine = null, md = blockDist, chest = false;
    for (const m of this.mine()) {
      const d = this.rayHit(eye, dir, reach, m);
      if (d === null || d >= md) continue;
      mine = m; md = d; chest = !!this.spec(m).CHEST_BOX && this.rayHit(eye, dir, reach, m, this.spec(m).CHEST_BOX) !== null;
    }
    if (mine) { if (chest) this.openChest(mine); else this.enter(mine); return true; }
    for (const o of this.others.values()) {
      const od = this.rayHit(eye, dir, reach, o);
      if (od === null || od >= blockDist) continue;
      const cd = this.spec(o).CHEST_BOX ? this.rayHit(eye, dir, reach, o, this.spec(o).CHEST_BOX) : null;
      UI.feed(cd !== null ? 'Это чужое' : this.spec(o).air ? 'Это чужой вертолёт' : 'Это чужая машина'); Sound.play('deny'); return true;
    }
    return false;
  },

  // Хранилище машины: то же окно, что у армейского сундука, только ячейки — машины
  openChest(c) {
    if (!c || !Game.alive) return;
    UI.openChest(c.cells, this.spec(c).chest);
  },

  // Машины больше нет — окно её хранилища закрыть (стопка с мышки вернётся в инвентарь)
  closeChestOf(c) {
    if (c && Game.chestOpen && UI.chestCells === c.cells) UI.closeChest();
  },

  // ---------- Машины соперника (только рисуем) ----------
  onNet(m, team) {
    const kind = this.KIND[m.kd] ? m.kd : 'jeep', key = team + ':' + kind;
    let o = this.others.get(key);
    if (!o) {
      o = { team, kind, m: this.buildModel(team, kind), pos: new THREE.Vector3(...m.p), yaw: m.y, tp: new THREE.Vector3(), tyaw: 0, steer: 0, speed: 0, spin: 0, drv: 0, seen: 0, engine: null, kinds: '' };
      App.scene.add(o.m);
      this.others.set(key, o);
    }
    o.tp.set(...m.p); o.tyaw = m.y; o.steer = m.s || 0; o.speed = m.v || 0; o.drv = m.d;
    o.kinds = typeof m.k === 'string' ? m.k.slice(0, this.spec(o).slots) : ''; // ящики в его кузове
    o.seen = performance.now();
    if (this.spec(o).air) { // вертолёт (v1.56): винт, наклон, в воздухе ли, скорость, повреждения
      if (!o.vel) Object.assign(o, { vel: new THREE.Vector3(), rotor: 0, blade: 0, nose: 0, bank: 0, tnose: 0, tbank: 0, air: false, hp: HELI.hp, smokeT: 0, shade: this.shadow() });
      o.rotor = m.r || 0; o.tnose = m.pt || 0; o.tbank = m.rl || 0; o.air = !!m.a; o.hp = m.hp === undefined ? HELI.hp : m.hp;
      if (Array.isArray(m.vl)) o.vel.set(m.vl[0], m.vl[1], m.vl[2]);
      if (o.rotor > 0.02 && !o.engine) o.engine = Sound.heli();
      return;
    }
    if (o.drv && !o.engine) o.engine = Sound.engine();
  },

  remove(key) {
    const o = this.others.get(key);
    if (!o) return;
    App.scene.remove(o.m);
    if (o.engine) o.engine.stop();
    if (o.shade) App.scene.remove(o.shade);
    this.others.delete(key);
  },

  // Есть ли у команды team машина на карте / какая из её машин ближе к точке p → { team, kind } или null
  hasCar(team) { for (const o of this.others.values()) if (o.team === team) return true; return false; },
  enemyCar(team, p) {
    let best = null, bd = Infinity;
    for (const o of this.others.values()) {
      if (o.team !== team) continue;
      const d = p ? o.pos.distanceTo(p) : 0;
      if (d < bd) { bd = d; best = { team, kind: o.kind }; }
    }
    return best;
  },

  updateOthers(dt) {
    const now = performance.now();
    for (const [key, o] of this.others) {
      if (now - o.seen > 5000) { this.remove(key); continue; } // хозяин пропал
      const k = Math.min(1, dt * 12);
      o.pos.lerp(o.tp, k);
      let dy = o.tyaw - o.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      o.yaw += dy * k;
      o.spin -= o.speed * dt / (this.spec(o).wheelR || 0.42);
      if (o.vel) { // вертолёт: наклон плавно, винт крутится по оборотам, подбит — дымит
        o.nose += (o.tnose - o.nose) * k; o.bank += (o.tbank - o.bank) * k;
        o.blade += o.rotor * HELI_BLADE * dt;
        this.place(o);
        Soldiers.seatIn(o.team, o);
        this.damageSmoke(o, dt);
        if (o.engine) o.engine.set(o.rotor, 0.9 * Sound.far({ x: o.pos.x - 0.5, y: o.pos.y + 2, z: o.pos.z - 0.5 }, HELI.hear));
        continue;
      }
      this.place(o);
      Soldiers.seatIn(o.team, o); // его рядовые в машине (v0.93)
      if (o.engine) o.engine.set((32 + 7 * Math.abs(o.speed)) * (this.spec(o).rev || 1), o.drv ? 0.4 * Sound.far({ x: o.pos.x - 0.5, y: o.pos.y - 0.5, z: o.pos.z - 0.5 }, 40) : 0);
    }
  },

  // ---------- Машина твёрдая (v0.86): сквозь неё не пройти, на неё можно залезть ----------
  // Все машины на карте как препятствия: { pos, yaw, len, top, cab, cz0, cz1 }
  // top — высота бортов (у остова ниже — он на дисках), cab — верх кабины пикапа (null — кабины нет), cz0..cz1 — где кабина
  solids() {
    const list = [];
    const add = (c, wreck) => {
      const S = this.spec(c), low = wreck ? 0.25 : 0;
      list.push({ pos: c.pos, yaw: c.yaw, len: S.length, w: S.width || CAR.width, top: this.top(S) - low, cab: S.CAB ? S.roof - low : null, cz0: S.CAB && S.CAB.z0, cz1: S.CAB && S.CAB.z1 });
    };
    for (const c of this.mine()) add(c);
    for (const o of this.others.values()) add(o);
    for (const w of this.wrecks) add(w, true);
    return list;
  },

  // Тело игрока (ноги px,py,pz, полуширина hw, рост H) в машине? В осях машины — прямоугольник, раздутый на hw.
  // Возвращает столкновение в формате LocalPlayer.collides (верх/низ; ближние грани так, что шаг откатывается) или null
  bodyHit(px, py, pz, hw, H) {
    let res = null;
    for (const c of this.solids()) {
      const dx = px - c.pos.x, dz = pz - c.pos.z, co = Math.cos(c.yaw), si = Math.sin(c.yaw);
      const lx = dx * co - dz * si, lz = dx * si + dz * co;
      if (Math.abs(lx) >= c.w / 2 + hw || Math.abs(lz) >= c.len / 2 + hw) continue;
      const bottom = c.pos.y + 0.1, top = c.pos.y + this.topAt(c, lz, hw);
      if (py >= top || py + H <= bottom) continue;
      if (!res) res = { top, bottom, x0: px + hw, x1: px - hw, z0: pz + hw, z1: pz - hw };
      else { res.top = Math.max(res.top, top); res.bottom = Math.min(res.bottom, bottom); }
    }
    return res;
  },

  // Высота машины над точкой lz (в осях машины, тело полушириной hw): над кабиной пикапа — крыша, иначе — борта
  topAt(c, lz, hw) { return c.cab && lz > c.cz0 - hw && lz < c.cz1 + hw ? c.cab : c.top; },

  // Машина наехала на тебя (или ты в ней застрял) — выталкиваем вбок по кратчайшему пути
  pushOut(p, hw) {
    for (const c of this.solids()) {
      const dx = p.x - c.pos.x, dz = p.z - c.pos.z, co = Math.cos(c.yaw), si = Math.sin(c.yaw);
      let lx = dx * co - dz * si, lz = dx * si + dz * co;
      const top = c.pos.y + this.topAt(c, lz, hw);
      if (p.y >= top - 0.35 || p.y + PLAYER.height <= c.pos.y + 0.1) continue; // стоишь на ней — не толкаем
      const ex = c.w / 2 + hw - Math.abs(lx), ez = c.len / 2 + hw - Math.abs(lz);
      if (ex <= 0 || ez <= 0) continue;
      if (ex < ez) lx += Math.sign(lx || 1) * (ex + 0.01); else lz += Math.sign(lz || 1) * (ez + 0.01);
      const w = this.toWorld(c.pos.x, c.pos.z, c.yaw, lx, lz);
      p.x = w.x; p.z = w.z;
    }
  },

  // ============================================================
  // ПОДБИТАЯ МАШИНА (v0.86, решение владельца): прямое попадание РПГ или FPV-дрона — экипаж погибает,
  // машина загорается и остаётся стоять чёрным горящим остовом до конца матча. Взрыв рядом (не прямо) машину не трогает.
  // Попадание считает тот, чья ракета/дрон: своя машина — сгорает сразу, чужая — шлём 'carHit' (team, kd) хозяину,
  // он сжигает её у себя и шлёт 'carWreck' (где остов, kd) — так остов стоит у обоих в одном месте.
  // ============================================================

  // Во что из машин попадает луч (ракета, дрон): мои, соперника, остовы (team −1 — просто препятствие).
  // → { team, kind, dist } ближайшей или null
  rayHitAny(origin, dir, maxDist) {
    let best = null;
    const test = (c, team) => {
      const d = this.rayHit(origin, dir, maxDist, c);
      if (d !== null && (!best || d < best.dist)) best = { team, kind: c.kind, dist: d };
    };
    for (const c of this.mine()) if (c !== this.cur) test(c, Game.myTeam); // из машины (пассажир) — своя не мешает своей ракете
    for (const o of this.others.values()) test(o, o.team);
    for (const w of this.wrecks) test(w, -1);
    return best;
  },

  // Ракета/дрон попали прямо в машину вида kind команды team (зовёт тот, чья ракета)
  directHit(team, kind) {
    if (team < 0) return;                      // в остов — просто взрыв
    kind = this.KIND[kind] ? kind : 'jeep';
    if (team === Game.myTeam) { this.destroyMine(kind, false); return; }
    Net.send({ t: 'carHit', team, kd: kind });  // чужая — сожжёт хозяин
    UI.feed(this.spec(kind).name + ' соперника подбит!');
  },

  // Моя машина вида kind подбита: кто в ней — погибает, машина — в остов. byEnemy — подбил соперник
  destroyMine(kind, byEnemy, how) {
    const c = this.my[kind];
    if (!c) return;
    const S = this.spec(c), inside = this.cur === c;
    if (inside) this.exit(true);
    this.closeChestOf(c);
    const lost = Inv.list(c.cells).length; // вещи в хранилище сгорают вместе с машиной (решение владельца)
    Soldiers.carBurned(byEnemy ? Game.enemyTeam() : -1, kind); // рядовые в машине сгорают тоже (v0.93)
    delete this.my[kind];
    if (c.engine) c.engine.stop();
    if (c.shade) App.scene.remove(c.shade);
    this.makeWreck(c.m, c.pos, c.yaw, kind);
    if (S.air) this.wrecks[this.wrecks.length - 1].fallFrom = c.pos.y; // мой: взрыв об землю считаю я (updateWrecks)
    const r = (v) => Math.round(v * 100) / 100;
    Net.send({ t: 'carWreck', kd: kind, p: [r(c.pos.x), r(c.pos.y), r(c.pos.z)], y: r(c.yaw) });
    const nm = S.name.toLowerCase();
    UI.feed(S.air ? (byEnemy ? `Твой ${S.name} сбит!` : `${S.name} разбился.`)
      : (byEnemy ? `Твой ${nm} подбили — он горит!` : `${S.name} сгорел.`) + (lost ? ' Вещи в нём сгорели вместе с ним.' : ''));
    if (inside && Game.alive && Game.fighting()) { Game.hp = 0; Game.die(byEnemy, how || (S.air ? 'погиб в вертолёте' : 'сгорел в машине')); }
    if (S.air) this.heliBoom(c.pos); // после смерти экипажа — причина у них своя
  },

  // Соперник сообщил: его машина сгорела вот здесь
  onWreck(m, team) {
    const kind = this.KIND[m.kd] ? m.kd : 'jeep', key = team + ':' + kind;
    let o = this.others.get(key);
    if (o) { this.others.delete(key); if (o.engine) o.engine.stop(); if (o.shade) App.scene.remove(o.shade); }
    else { o = { kind, m: this.buildModel(team, kind) }; App.scene.add(o.m); if (o.m.userData.cargo) this.cargo(o, typeof m.k === 'string' ? m.k : ''); }
    this.makeWreck(o.m, new THREE.Vector3(...m.p), m.y, kind);
  },

  // Сжечь машины ближе R к точке at (и car — в которую попали прямо): шахед, взрыв вертолёта
  burnNear(at, R, car) {
    const burn = new Map();
    if (car) burn.set(car.team + ':' + car.kind, car);
    for (const c of this.mine()) if (c.pos.distanceTo(at) < R) burn.set(Game.myTeam + ':' + c.kind, { team: Game.myTeam, kind: c.kind });
    for (const o of this.others.values()) if (o.pos.distanceTo(at) < R) burn.set(o.team + ':' + o.kind, { team: o.team, kind: o.kind });
    for (const b of burn.values()) this.directHit(b.team, b.kind);
  },

  // Взрыв моего вертолёта (v1.63) — урон всем вокруг, машины рядом горят. Считает хозяин, сопернику — обычный 'boom' (big)
  heliBoom(pos) {
    const G = Game, at = pos.clone(); at.y += 1.5;
    for (let i = 0; i < 4 && this.solidAt(at.x, at.y, at.z); i++) at.y += 1; // упал в завал — центр взрыва над блоками, иначе они закроют всех
    const id = (G.myTeam + 1) * 100000 + (G.rocketSeq = (G.rocketSeq || 0) + 1);
    this.burnNear(pos, HELI.boomCar);
    G.rocketBoom(id, at, null, new THREE.Vector3(0, -1, 0), null, 'погиб при взрыве вертолёта', HELI.boomMul, false,
      { radius: HELI.boomR, cells: [], big: true, cover: true, selfMul: 1, quiet: true });
  },

  // Наезд (v1.63): моя машина или вертолёт на ходу бьёт всех, кто под корпусом. Считает хозяин машины. Числа — RAM
  ram(c) {
    const G = Game, S = this.spec(c), f = this.fwd(c.yaw);
    const v = c.vel ? c.vel.clone() : new THREE.Vector3(f.x * c.speed, 0, f.z * c.speed), sp = v.length();
    if (sp < RAM.min || !G.fighting()) return;
    const kill = !!S.air || sp >= RAM.kill;
    const dmg = kill ? 999 : Math.round(RAM.dmgMin + (RAM.dmgMax - RAM.dmgMin) * (sp - RAM.min) / (RAM.kill - RAM.min));
    const co = Math.cos(c.yaw), si = Math.sin(c.yaw), hw = this.wid(c) / 2 + 0.3, hl = S.length / 2 + 0.3;
    const ax = (v.x * co - v.z * si) * RAM.ahead, az = (v.x * si + v.z * co) * RAM.ahead; // запас по ходу, в осях машины
    const under = (p) => {
      const dx = p.x - c.pos.x, dz = p.z - c.pos.z, lx = dx * co - dz * si, lz = dx * si + dz * co;
      return lx > -hw + Math.min(0, ax) && lx < hw + Math.max(0, ax) && lz > -hl + Math.min(0, az) && lz < hl + Math.max(0, az)
        && p.y < c.pos.y + this.topAt({ cab: S.CAB ? S.roof : null, cz0: S.CAB && S.CAB.z0, cz1: S.CAB && S.CAB.z1, top: this.top(S) }, lz, 0.3) - 0.3 // стоит на крыше — не сбит
        && p.y + PLAYER.height > c.pos.y + 0.1;
    };
    const hits = c.ramAt || (c.ramAt = new Map());
    const hit = (key, p) => {
      if (!under(p) || G.time - (hits.has(key) ? hits.get(key) : -99) < RAM.again) return false;
      hits.set(key, G.time);
      Sound.play('hit', { x: p.x - 0.5, y: p.y + 0.5, z: p.z - 0.5 });
      if (this.cur === c) App.player.shake = Math.max(App.player.shake || 0, 0.03);
      return true;
    };
    const R = G.remote;
    if (R && G.remoteAlive && R.visible && !R.sit && hit('P', R.root.position)) {
      const k = RAM.knock / sp;
      Net.send({ t: 'hit', dmg, kx: v.x * k, ky: 5, kz: v.z * k, crit: false, gun: true });
      R.hurt();
    }
    Mobs.list.forEach((m, i) => { if (m.view.alive && hit('M' + i, m.view.root.position)) G.attackMob(i, dmg); });
    for (const s of Soldiers.list) if (s.alive && !s.ride && hit('S' + s.id, s.view.root.position)) Soldiers.hit(s.id, dmg, c.pos, G.myTeam);
  },

  // Перекрасить модель в обгоревшую: всё чёрное с бурыми подпалинами, стекло лопнуло, шины сгорели (машина осела)
  makeWreck(model, pos, yaw, kind) {
    const mats = new Map();
    const SOOT = [0x141210, 0x1c1916, 0x24201c, 0x2c2723], RUST = [0x3e2416, 0x4a2c1a, 0x33261e];
    model.traverse((o) => {
      if (!o.isMesh) return;
      if (o.userData.shadow) return;
      if (o.userData.glass || o.userData.tire) { o.visible = false; return; }
      const col = Math.random() < 0.22 ? RUST[(Math.random() * RUST.length) | 0] : SOOT[(Math.random() * SOOT.length) | 0];
      if (!mats.has(col)) mats.set(col, new THREE.MeshLambertMaterial({ color: col }));
      o.material = mats.get(col);
    });
    const lift = 0.24; // без шин — на дисках, ниже
    model.position.set(pos.x, pos.y - lift, pos.z);
    model.rotation.set((Math.random() - 0.5) * 0.06, yaw, (Math.random() - 0.5) * 0.08); // чуть перекосило
    if (model.userData.steering) model.userData.steering.rotation.y = 0;
    const w = { kind, m: model, pos: pos.clone(), yaw, t: 0, fireT: 0, smokeT: 0, crackT: 0 };
    if (this.spec(kind).air) { w.fall = true; w.vy = 0; w.lift = lift; } // сбитый вертолёт падает, крутясь (updateWrecks)
    this.wrecks.push(w);
  },

  // Огонь и дым над остовами. Первые CAR.burnTime секунд горит, потом тлеет (только дымит) — и так до конца матча
  updateWrecks(dt) {
    const cam = App.camera.position, rnd = () => Math.random() - 0.5;
    for (const w of this.wrecks) {
      w.t += dt;
      if (w.fall) { // вертолёт (v1.56): падает до земли, крутясь, у земли — второй взрыв
        w.vy = Math.max(-40, w.vy - CAR.gravity * dt);
        const g = this.heliGround(w.pos.x, w.pos.y + 0.05, w.pos.z, w.yaw), ny = w.pos.y + w.vy * dt;
        w.yaw += dt * 2.2;
        if ((g !== null && ny <= g) || ny < 0) {
          w.pos.y = g !== null ? g : 0; w.fall = false;
          Sound.play('crash', { x: w.pos.x - 0.5, y: w.pos.y + 1.2, z: w.pos.z - 0.5 });
          if (w.fallFrom - w.pos.y > HELI.boomFall) this.heliBoom(w.pos); // у чужого fallFrom нет — его взрыв придёт 'boom'
        } else w.pos.y = ny;
        w.m.position.set(w.pos.x, w.pos.y - w.lift, w.pos.z);
        w.m.rotation.y = w.yaw;
      }
      if (cam.distanceTo(w.pos) > 90) continue; // далеко — не тратим силы на частицы
      const burning = w.t < CAR.burnTime, F = this.spec(w).fire;
      // где горит: под капотом, на сиденьях, сзади (в осях машины; y — над землёй)
      const spot = (y) => {
        const e = F[(Math.random() * F.length) | 0];
        const p = this.toWorld(w.pos.x, w.pos.z, w.yaw, e[0] + rnd() * 0.6, e[1] + rnd() * 0.6);
        return new THREE.Vector3(p.x, w.pos.y + y, p.z);
      };
      if (burning) {
        const rate = w.t < 4 ? CAR.fireRate * 1.6 : CAR.fireRate; // сначала полыхает сильнее
        w.fireT += dt * rate;
        while (w.fireT >= 1) {
          w.fireT -= 1;
          const hot = Math.random();
          Game.puff(spot(0.75 + Math.random() * 0.3), 0.3 + Math.random() * 0.35, hot < 0.3 ? 0xffe070 : hot < 0.7 ? 0xff9a28 : 0xe0501a,
            0.35 + Math.random() * 0.35, -0.7, new THREE.Vector3(rnd() * 0.6, 1.6 + Math.random() * 1.4, rnd() * 0.6));
        }
        if ((w.crackT -= dt) <= 0) { w.crackT = 0.12 + Math.random() * 0.3; Sound.play('fire', { x: w.pos.x - 0.5, y: w.pos.y, z: w.pos.z - 0.5 }); }
      }
      w.smokeT += dt * (burning ? CAR.smokeRate : CAR.smokeRate * 0.35);
      while (w.smokeT >= 1) {
        w.smokeT -= 1;
        Game.puff(spot(1.4 + Math.random() * 0.4), 0.5 + Math.random() * 0.4, burning ? 0x1e1c1a : 0x3a3836,
          2.5 + Math.random() * 1.5, 2.2, new THREE.Vector3(rnd() * 0.5 + 0.3, 1.1 + Math.random() * 0.6, rnd() * 0.5));
      }
    }
  },

  // ============================================================
  // ВЕРТОЛЁТ Ми-8 (v1.56): место у базы, полёт, столкновения, пули, тень
  // ============================================================

  // Тень под вертолётом на земле — по ней видно высоту, когда садишься
  shadow() {
    const m = new THREE.Mesh(new THREE.CircleGeometry(3.6, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    App.scene.add(m);
    return m;
  },

  // Место у базы под открытым небом: ровно под колёсами, корпус и винт ни во что не упираются, и есть куда взлететь
  // (в ангаре винт влезает, а подняться уже некуда — туда не ставим). Ищем кольцами всё дальше от возрождения
  heliSpot(S) {
    const sp = MAP.spawns[Game.myTeam], P = App.player, yaw = sp.yaw, R = HELI.rotorR + 1;
    for (let r = 10; r <= 70; r += 2)
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const x = sp.x + Math.cos(a) * r, z = sp.z + Math.sin(a) * r;
        if (x < R || x > WORLD.X - R || z < R || z > WORLD.Z - R) continue;
        if (Math.hypot(P.pos.x - x, P.pos.z - z) < 5) continue;
        if (this.mine().some((c) => Math.hypot(c.pos.x - x, c.pos.z - z) < R + this.spec(c).length / 2)) continue;
        const g = this.heliGround(x, sp.y + 3, z, yaw);
        if (g === null || Math.abs(g - sp.y) > 2) continue;
        if (S.gear.some(([lx, lz]) => { const p = this.toWorld(x, z, yaw, lx, lz), t = this.supportAt(p.x, p.z, g + 0.01); return t === null || g - t > 0.6; })) continue;
        if ([0, 3, 7].some((up) => this.heliHits(x, g + 0.02 + up, z, yaw).some((h) => h))) continue;
        return { x, y: g, z, yaw };
      }
    return null;
  },

  // Точки корпуса для столкновений с блоками (в осях вертолёта, один раз): корпус, колёса, капот, хвост с килем, круг винта
  heliSamples() {
    const S = this.KIND.heli;
    if (S.samples) return S.samples;
    const L = [], hw = S.width / 2 - 0.05, hl = S.length / 2 - 0.05;
    for (const y of [0.6, 1.7, 2.85]) for (let i = 0; i < 5; i++) for (let j = 0; j < 9; j++)
      L.push([-hw + (2 * hw * i) / 4, y, -hl + (2 * hl * j) / 8]);
    for (const [x, z] of S.gear) L.push([x, 0.15, z]);
    for (const x of [-0.8, 0, 0.8]) for (const z of [-2, -0.3, 1.4]) L.push([x, 3.5, z]);
    for (let k = 0; k < 8; k++) L.push([0, 2.5, S.length / 2 + 0.4 + (k * (HELI.tail - 0.6)) / 7]);
    L.push([0, 3.8, S.length / 2 + HELI.tail - 0.3]);
    for (const [r, n] of [[HELI.rotorR - 0.1, 16], [HELI.rotorR * 0.52, 8]])
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; L.push([Math.cos(a) * r, HELI.rotorY + 0.02, Math.sin(a) * r]); }
    return (S.samples = L);
  },
  // Какие точки упёрлись в блоки, если вертолёт стоит в (x, y, z) с поворотом yaw
  heliHits(x, y, z, yaw) {
    return this.heliSamples().map(([lx, h, lz]) => { const p = this.toWorld(x, z, yaw, lx, lz); return this.solidAt(p.x, y + h, p.z); });
  },
  // Земля под колёсами: самая высокая опора не выше top (null — под колёсами пусто на 8 блоков вниз)
  heliGround(x, top, z, yaw) {
    let g = null;
    for (const [lx, lz] of this.KIND.heli.gear) {
      const p = this.toWorld(x, z, yaw, lx, lz), t = this.supportAt(p.x, p.z, top);
      if (t !== null && (g === null || t > g)) g = t;
    }
    return g;
  },

  // Каждый кадр: свой вертолёт летит
  fly(c, dt) {
    const G = Game, P = App.player, S = this.spec(c), H = HELI;
    if (this.cur === c && (!G.alive || G.phase === 'end')) this.exit(true);
    const inside = this.cur === c, drv = inside && this.driving;
    const ctl = drv && Input.locked && G.fighting() && !G.panelOpen();
    // винт: пилот на месте — раскручивается; в воздухе крутится всегда (садится сам); на земле без пилота — встаёт
    c.rotor = drv || c.air ? Math.min(1, c.rotor + dt / H.spinUp) : Math.max(0, c.rotor - dt / H.spinDown);
    const lift = c.rotor >= H.liftAt;
    // ----- чего хочет пилот: скорость want и куда нос -----
    const f = this.fwd(c.yaw), rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw); // нос и правый борт
    let wx = 0, wy = 0, wz = 0, turnTo = null;
    if (ctl && lift) {
      const fw = (Input.down('KeyW') ? 1 : 0) - (Input.down('KeyS') ? 1 : 0);
      const sd = (Input.down('KeyD') ? 1 : 0) - (Input.down('KeyA') ? 1 : 0);
      const up = (Input.down('Space') ? 1 : 0) - (Input.down('KeyC') ? 1 : 0);
      const sp = fw > 0 ? H.maxSpeed * Math.cos(P.pitch) : H.back;          // смотришь вниз/вверх — часть скорости в высоту
      wx = f.x * fw * sp + rx * sd * H.side;
      wz = f.z * fw * sp + rz * sd * H.side;
      wy = up * H.climb + (fw > 0 ? Math.sin(P.pitch) * H.maxSpeed * H.pitchClimb : 0);
      wy = Math.max(-H.dive, Math.min(H.climb * 1.3, wy));
      if (!c.air && wy <= 0 && (fw || sd)) wy = H.climb * 0.6;              // стоит на земле, а хочет лететь — сперва оторваться
      turnTo = P.yaw;
    } else if (c.air) wy = lift ? -H.autoDescend : 0;                        // без пилота — плавно вниз
    // ----- скорость догоняет желаемую (инерция). Нет подъёмной силы в воздухе — падает -----
    const k = 1 - Math.exp(-H.resp * dt);
    c.vel.x += (wx - c.vel.x) * k;
    c.vel.z += (wz - c.vel.z) * k;
    if (c.air && !lift) c.vel.y = Math.max(-40, c.vel.y - CAR.gravity * dt);
    else c.vel.y += (wy - c.vel.y) * Math.min(1, k * 1.6);
    if (!c.air && c.vel.y <= 0) { c.vel.set(0, 0, 0); }                    // стоит — не ползёт по земле
    if (c.pos.y + H.rotorY > WORLD.Y - 1 && c.vel.y > 0) c.vel.y = 0;      // потолок мира
    // ----- поворот носа за взглядом (не крутится, если винт упрётся) -----
    const yaw0 = c.yaw;
    let before = this.heliHits(c.pos.x, c.pos.y, c.pos.z, c.yaw);
    if (turnTo !== null) {
      let d = turnTo - c.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      const ny = c.yaw + Math.max(-H.turn * dt, Math.min(H.turn * dt, d));
      const after = this.heliHits(c.pos.x, c.pos.y, c.pos.z, ny);
      if (!after.some((h, i) => h && !before[i])) { c.yaw = ny; before = after; }
    }
    // ----- двигаемся мелкими шагами: сначала по горизонтали, потом по высоте -----
    const len = c.vel.length() * dt, steps = Math.max(1, Math.ceil(len / 0.3)), sdt = dt / steps;
    let crash = false, bumped = false;
    const fresh = (a, b) => a.some((h, i) => h && !b[i]); // новое касание (поставили блок прямо в вертолёт — выберется)
    for (let i = 0; i < steps && !crash; i++) {
      const hx = c.vel.x * sdt, hz = c.vel.z * sdt;
      if (hx || hz) {
        const after = this.heliHits(c.pos.x + hx, c.pos.y, c.pos.z + hz, c.yaw);
        if (fresh(after, before)) {
          if (Math.hypot(c.vel.x, c.vel.z) > H.crash) crash = true;
          c.vel.x *= -H.bump; c.vel.z *= -H.bump; bumped = true;
        } else { c.pos.x += hx; c.pos.z += hz; before = after; }
      }
      const dy = c.vel.y * sdt, g = this.heliGround(c.pos.x, c.pos.y + 0.05, c.pos.z, c.yaw);
      if (dy <= 0 && g !== null && c.pos.y + dy <= g) {                      // колёса коснулись земли
        if (c.air && c.vel.y < -H.crash) crash = true;
        if (c.air && !crash) Sound.play('door', { x: c.pos.x - 0.5, y: c.pos.y, z: c.pos.z - 0.5 });
        c.pos.y = g; c.vel.y = 0; c.air = false;
      } else if (dy) {
        const after = this.heliHits(c.pos.x, c.pos.y + dy, c.pos.z, c.yaw);
        if (fresh(after, before)) { if (Math.abs(c.vel.y) > H.crash) crash = true; c.vel.y = 0; bumped = true; }
        else { c.pos.y += dy; before = after; c.air = true; }
      } else if (g === null || g < c.pos.y - 0.02) c.air = true;             // под ним сломали землю — повис/опускается
    }
    if (crash) { Sound.play('crash', { x: c.pos.x - 0.5, y: c.pos.y + 1, z: c.pos.z - 0.5 }); this.destroyMine(c.kind, false, 'разбился на вертолёте'); return; }
    if (bumped) { Sound.play('crash', drv ? undefined : { x: c.pos.x - 0.5, y: c.pos.y + 1, z: c.pos.z - 0.5 }); if (drv) P.shake = 0.04; }
    // ----- вид: нос клюёт вперёд на скорости, корпус кренится вбок и в поворот -----
    const vf = c.vel.x * f.x + c.vel.z * f.z, vs = c.vel.x * rx + c.vel.z * rz;
    let dyaw = c.yaw - yaw0; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    const tk = Math.min(1, dt * 3);
    c.nose += (-(vf / H.maxSpeed) * 0.16 - c.nose) * tk;
    c.bank += (-(vs / H.side) * 0.12 + (dyaw / Math.max(dt, 1e-3)) * 0.06 - c.bank) * tk;
    if (!c.air) { c.nose *= 1 - tk; c.bank *= 1 - tk; }
    c.speed = Math.hypot(c.vel.x, c.vel.z);
    c.blade += c.rotor * HELI_BLADE * dt;
    this.place(c);
    Soldiers.seatIn(Game.myTeam, c);
    this.damageSmoke(c, dt);
    if (c.engine) c.engine.set(c.rotor, inside ? 0.32 : 0.9 * Sound.far({ x: c.pos.x - 0.5, y: c.pos.y + 2, z: c.pos.z - 0.5 }, H.hear));
    if (!c.engine && c.rotor > 0.02) c.engine = Sound.heli();
    if (c.engine && c.rotor <= 0 && !inside) { c.engine.stop(); c.engine = null; }
    if (inside) this.seat(false, 0); // взгляд не крутим: нос сам догоняет взгляд
    if ((c.sendT -= dt) <= 0) this.send(c, c.air || c.rotor > 0.05);
  },

  // Подбитый пулями (меньше половины запаса) — из-под капота тянется дым
  damageSmoke(c, dt) {
    if (c.hp > HELI.hp / 2) return;
    c.smokeT += dt * (c.hp < HELI.hp / 4 ? 10 : 5);
    while (c.smokeT >= 1) {
      c.smokeT -= 1;
      const p = this.seatWorld(c, (Math.random() - 0.5) * 0.8, 3.6, 0.6 + Math.random());
      Game.puff(p, 0.4 + Math.random() * 0.3, c.hp < HELI.hp / 4 ? 0x1e1c1a : 0x4a4844, 1.6 + Math.random(), 1.8,
        new THREE.Vector3((Math.random() - 0.5) * 0.6, 1.2, (Math.random() - 0.5) * 0.6));
    }
  },

  // Сидит ли тот, кто стоит в pos, в летящем вертолёте команды team? Тогда пуля, попавшая в него, бьёт в вертолёт
  // (корпус не пробивают): Game.mobShotMe / soldierShotMe и Soldiers.damage отдают её в Car.shot с весом HELI.aiDmg
  sheltered(team, pos) {
    const near = (c) => c.air && c.vel && Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z) < 4 && pos.y - c.pos.y > -0.5 && pos.y - c.pos.y < 3;
    if (team === Game.myTeam) return this.mine().some(near);
    for (const o of this.others.values()) if (o.team === team && near(o)) return true;
    return false;
  },

  // Мой вертолёт в воздухе? (рядовые в нём не выпрыгивают, пока не сядет)
  aloft(kind) { const c = this.my[kind]; return !!c && !!c.air; },

  // Пуля попала в мой вертолёт вида kind (byEnemy — стрелял соперник/бот). Кончился запас — сбит
  shot(kind, byEnemy, dmg = 1) {
    const c = this.my[kind];
    if (!c || !c.vel) return;
    c.hp = Math.round((c.hp - Math.max(0, Math.min(1, dmg))) * 100) / 100; // dmg — доля пули игрока (боты и рядовые — HELI.aiDmg)
    Sound.impact(B.METAL, { x: c.pos.x - 0.5, y: c.pos.y + 1.5, z: c.pos.z - 0.5 });
    if (c.hp <= HELI.hp / 2 && c.hp + Math.max(0, Math.min(1, dmg)) > HELI.hp / 2) UI.feed(`${this.spec(c).name} подбит — дымит`);
    if (c.hp <= 0) this.destroyMine(kind, byEnemy, 'сбит в вертолёте');
    else c.sendT = 0;
  },

  // Луч пули упёрся в вертолёт (чужой или мой, если я не в нём — огонь по своим разрешён)? → { team, kind, dist } или null
  shotRay(origin, dir, maxDist) {
    let best = null;
    const test = (c, team) => {
      if (!this.spec(c).air) return;
      const d = this.rayHit(origin, dir, maxDist, c);
      if (d !== null && (!best || d < best.dist)) best = { team, kind: c.kind, dist: d };
    };
    for (const c of this.mine()) if (c !== this.cur) test(c, Game.myTeam);
    for (const o of this.others.values()) test(o, o.team);
    return best;
  },

  // Вертолёты в воздухе — для ботов и рядовых: стреляют по ним, как по дронам (Drone.airborne → aiSpot/aiShoot)
  airborne(list) {
    const add = (c, team, mine) => {
      if (!c.air || !c.vel) return;
      list.push({ id: 'H' + team, team, pos: new THREE.Vector3(c.pos.x, c.pos.y + 1.7, c.pos.z), vel: c.vel, mine, r: HELI.hitR, range: HELI.aiRange, every: HELI.aiEvery, heli: c.kind });
    };
    for (const c of this.mine()) add(c, Game.myTeam, true);
    for (const o of this.others.values()) add(o, o.team, false);
  },
  // Бот или рядовой попал в вертолёт t (из airborne): мой — считаю сам, чужой — сообщаю хозяину
  aiHit(t) {
    if (t.mine) this.shot(t.heli, true, HELI.aiDmg);
    else Net.send({ t: 'carShot', team: t.team, kd: t.heli, d: HELI.aiDmg });
  },
};
// Числа видов (имя, цена, длина, база, крыша) — из CARS в config.js
for (const k in Car.KIND) Object.assign(Car.KIND[k], CARS[k]);
