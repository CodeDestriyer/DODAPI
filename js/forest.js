// ============================================================
// forest.js — ЛЕС ВОКРУГ КАРТЫ (v0.68, решение владельца)
// Вместо чёрной стены по краю — непроходимый лес: мы на опушке.
// Это НЕ блоки мира, а просто картинка (как облака): деревья, кусты и
// подстилка стоят за краем поля. Не пускает дальше невидимая «чаща»
// (блок B.THICKET в крайнем ряду мира, его ставит fence() в map.js).
// Все числа — FOREST в config.js. Лес одинаковый у всех (своё зерно).
// dead = true — мёртвый лес для «Окопов» (v0.77): голые стволы с сучьями, сухой подлесок, бурая подстилка.
// ============================================================

const Forest = {
  group: null,
  groups: {},       // 'live' / 'dead' — собранные леса (каждый строится один раз)
  mats: {},

  // Текстура одной плитки атласа, повторяющаяся по большой коробке (1 блок = 1 плитка, как у мира)
  tileTexture(name) {
    const c = document.createElement('canvas');
    c.width = c.height = TILE;
    c.getContext('2d').drawImage(App.atlas.canvas, TILE_INDEX[name] * TILE, 0, TILE, TILE, 0, 0, TILE, TILE);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  },

  materials(dead) {
    const kind = dead ? 'dead' : 'live';
    if (this.mats[kind]) return this.mats[kind];
    const m = (tile) => new THREE.MeshBasicMaterial({ map: this.tileTexture(tile), vertexColors: true });
    return (this.mats[kind] = dead
      ? { leaves: m('dead_grass_side'), bark: m('deadlog_side'), floor: m('dead_grass_top') }
      : { leaves: m('leaves'), bark: m('log_side'), floor: m('grass_top') });
  },

  // top — высота травы на карте (поверхность — top + 1); dead — мёртвый лес
  build(scene, top, dead = false) {
    const kind = (dead ? 'dead' : 'live') + WORLD.X + 'x' + WORLD.Z; // у «Окопов» карта длиннее (тыл) — свой лес
    // карту строят заново на каждый матч — лес пересобирать незачем, он всегда один и тот же
    if (this.group && this.group !== this.groups[kind]) scene.remove(this.group);
    if (this.groups[kind]) {
      this.group = this.groups[kind];
      if (this.group.parent !== scene) scene.add(this.group);
      return;
    }
    const F = FOREST, rnd = mulberry32(MAP_SEED + 77);
    const G = top + 1;                                   // уровень земли за краем
    const X0 = 1, X1 = WORLD.X - 1, Z0 = 1, Z1 = WORLD.Z - 1; // поле, по которому ходят: x 1..46, z 1..94 (ряд 0 и последний — чаща)
    const D = F.depth;
    // насколько клетка (x, z) «вглубь леса» от края поля (0 — крайний ряд чащи)
    const depthOf = (x, z) => Math.max(X0 - x, x - X1 + 1, Z0 - z, z - Z1 + 1, 0) - 1;
    // четыре стороны — отдельными сетками (видеокарта не рисует то, что за спиной)
    const sides = [[], [], [], []].map(() => ({ leaves: this.buf(), bark: this.buf() }));
    const sideOf = (x, z) => {
      const dx = Math.max(X0 - x, x - X1 + 1), dz = Math.max(Z0 - z, z - Z1 + 1);
      if (dz >= dx) return z < Z0 ? 0 : 1;
      return x < X0 ? 2 : 3;
    };
    // темнее вглубь леса и у земли — под кронами сумрак
    const dark = (d) => 1 - F.darkDeep * Math.min(1, Math.max(0, d) / F.darkLen);

    // --- Кусты: сплошной подлесок в крайнем ряду (это и есть «не пройти») и местами поглубже ---
    for (let x = -D; x < WORLD.X + D; x++)
      for (let z = -D; z < WORLD.Z + D; z++) {
        const d = depthOf(x, z);
        if (d < 0) continue;
        const s = sides[sideOf(x, z)];
        if (d === 0 || (d < 6 && rnd() < F.bushChance)) {
          const hh = d === 0 ? F.bushEdge : F.bushH, h = hh[0] + rnd() * (hh[1] - hh[0]);
          const j = 0.12; // чуть вылезают за клетку и разной высоты — не ровная стенка
          this.box(s.leaves, x - rnd() * j, G, z - rnd() * j, x + 1 + rnd() * j, G + h, z + 1 + rnd() * j,
            dark(d) * (0.78 + rnd() * 0.15), dead ? F.tint.deadBush : F.tint.bush, true);
        }
      }

    // --- Деревья: у края часто, вглубь реже и крупнее ---
    for (let x = -D; x < WORLD.X + D; x++)
      for (let z = -D; z < WORLD.Z + D; z++) {
        const d = depthOf(x, z);
        if (d < 1) continue; // в крайнем ряду только кусты: ствол не должен торчать на поле
        const chance = d < 3 ? F.treeEdge : d < 14 ? F.treeNear : F.treeFar;
        if (rnd() > chance) continue;
        const s = sides[sideOf(x, z)];
        const cx = x + 0.2 + rnd() * 0.6, cz = z + 0.2 + rnd() * 0.6;
        const big = d > 10 && rnd() < 0.5;
        const k = dark(d);
        // сколько от ствола до поля: нижние ветки не должны нависать там, где голова игрока (иначе камера в листве)
        const room = Math.max(X0 - cx, cx - X1, Z0 - cz, cz - Z1) - 0.05;
        const crown = d < 5 ? G + F.edgeCrown : 0; // у опушки кроны повыше — видно стволы и сумрак за ними
        // v0.85: за ангарами у торцов карты (x 13..35) кроны не нависают над полем совсем — иначе листва торчит сквозь крышу ангара
        this.low = (cz < Z0 || cz > Z1) && Math.abs(cx - WORLD.X / 2) < 17 ? Infinity : F.lowBranch;
        if (dead) this.bare(s, cx, G, cz, big, k, rnd, room);
        else if (rnd() < F.spruceShare) this.spruce(s, cx, G, cz, big, k, rnd, room, crown);
        else this.oak(s, cx, G, cz, big, k, rnd, room, crown);
      }

    // --- Подстилка: тёмная трава за краем до самого горизонта (рамкой вокруг поля) ---
    const floor = this.buf(), far = D + F.floorExtra;
    const quad = (x0, z0, x1, z1) => this.plane(floor, x0, G, z0, x1, z1, dead ? F.floorDead : F.floorLight);
    quad(-far, -far, WORLD.X + far, 0);
    quad(-far, WORLD.Z, WORLD.X + far, WORLD.Z + far);
    quad(-far, 0, 0, WORLD.Z);
    quad(WORLD.X, 0, WORLD.X + far, WORLD.Z);

    const mats = this.materials(dead);
    this.group = this.groups[kind] = new THREE.Group();
    for (const s of sides) {
      this.group.add(this.mesh(s.leaves, mats.leaves));
      this.group.add(this.mesh(s.bark, mats.bark));
    }
    this.group.add(this.mesh(floor, mats.floor));
    scene.add(this.group);
  },

  // Ель: ствол и ярусы-«ступеньки» хвои, книзу шире
  // room — сколько можно раскинуть ветки в сторону поля, пока они ниже FOREST.lowBranch над землёй
  // crown — ниже этой высоты хвои/листвы нет (0 — как получится)
  spruce(s, x, G, z, big, k, rnd, room, crown) {
    const F = FOREST;
    const h = big ? 13 + rnd() * 6 : (crown ? 11 : 8) + rnd() * 5;
    const r = big ? 0.6 : 0.4;
    this.box(s.bark, x - r, G, z - r, x + r, G + h, z + r, k * 0.85, null, false);
    const tiers = big ? 5 : 4, base = Math.max(G + (big ? 3 : 2), crown), step = (G + h + 1 - base) / tiers;
    for (let i = 0; i < tiers; i++) {
      let w = (big ? 3.6 : 2.6) * (1 - i / (tiers + 0.5)) + 0.5;
      const y0 = base + i * step;
      if (y0 < G + this.low) w = Math.min(w, room);
      this.box(s.leaves, x - w, y0, z - w, x + w, y0 + step * 0.92, z + w, k * (0.85 + rnd() * 0.1), F.tint.spruce, true);
    }
  },

  // Лиственное: ствол и крона из двух-трёх коробок
  oak(s, x, G, z, big, k, rnd, room, crown) {
    const F = FOREST;
    let h = big ? 9 + rnd() * 5 : 5 + rnd() * 4;
    const r = big ? 0.7 : 0.45;
    this.box(s.bark, x - r, G, z - r, x + r, G + h, z + r, k * 0.85, null, false);
    const ch = big ? 4.5 : 3;
    if (crown) h = Math.max(h, crown - G + 0.6 + ch * 0.6 + rnd() * 2);
    const y0 = G + h - ch * 0.6;
    let w = big ? 4 + rnd() * 1.5 : 2.4 + rnd() * 1.2;
    if (y0 - 0.6 < G + this.low) w = Math.min(w, room);
    const tint = F.tint.oak.map((c) => c * (0.85 + rnd() * 0.25));
    this.box(s.leaves, x - w, y0, z - w * 0.8, x + w, y0 + ch, z + w * 0.8, k * (0.9 + rnd() * 0.1), tint, true);
    this.box(s.leaves, x - w * 0.7, y0 - 0.6, z - w, x + w * 0.7, y0 + ch + 1.2, z + w, k * (0.88 + rnd() * 0.1), tint, true);
    if (big) this.box(s.leaves, x - w * 0.5, y0 + ch, z - w * 0.5, x + w * 0.5, y0 + ch + 1.8, z + w * 0.5, k, tint, true);
  },

  // Мёртвое дерево: голый ствол (кое-где обломан) и сухие сучья — горизонтальные палки с вертикальными отростками.
  // Сучья ниже FOREST.lowBranch не тянутся к полю дальше room (как ветки живого леса)
  bare(s, x, G, z, big, k, rnd, room) {
    const F = FOREST;
    const h = big ? 10 + rnd() * 7 : 4 + rnd() * 7;
    const r = big ? 0.55 : 0.32;
    this.box(s.bark, x - r, G, z - r, x + r, G + h, z + r, k * 0.8, null, false);
    const n = (big ? 5 : 3) + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const y = G + h * (0.4 + rnd() * 0.55), t = big ? 0.22 : 0.15;
      let len = (big ? 2 : 1.2) + rnd() * (big ? 2.5 : 1.6);
      const dir = Math.floor(rnd() * 4), sx = [1, -1, 0, 0][dir], sz = [0, 0, 1, -1][dir];
      if (y < G + this.low) len = Math.min(len, room);
      if (len < 0.4) continue;
      const x1 = x + sx * len, z1 = z + sz * len;
      this.box(s.bark, Math.min(x, x1) - t, y, Math.min(z, z1) - t, Math.max(x, x1) + t, y + t * 2, Math.max(z, z1) + t, k * 0.75, null, true);
      if (rnd() < 0.7) { const up = 0.6 + rnd() * 1.4; this.box(s.bark, x1 - t * 0.8, y, z1 - t * 0.8, x1 + t * 0.8, y + up, z1 + t * 0.8, k * 0.75, null, true); }
    }
  },

  // ---------- геометрия ----------
  buf() { return { pos: [], uv: [], col: [], ind: [] }; },

  // Коробка с текстурой «1 блок = 1 плитка» (UV по мировым координатам) и светом граней как у мира
  box(b, x0, y0, z0, x1, y1, z1, k, tint, bottom) {
    const lo = [x0, y0, z0], hi = [x1, y1, z1];
    const tr = tint ? tint[0] : 1, tg = tint ? tint[1] : 1, tb = tint ? tint[2] : 1;
    for (const f of FACES) {
      if (f.n[1] === -1 && !bottom) continue; // низ ствола в земле — не рисуем
      const axis = f.n[0] ? 0 : f.n[1] ? 1 : 2;
      const ua = axis === 0 ? 2 : 0, va = axis === 1 ? 2 : 1;
      // у кроны низ — тень под деревом
      const light = f.light * k;
      const base = b.pos.length / 3;
      for (let q = 0; q < 4; q++) {
        const c = f.c[q];
        const p = [0, 1, 2].map((a) => (c[a] ? hi[a] : lo[a]));
        b.pos.push(p[0], p[1], p[2]);
        b.uv.push(p[ua], p[va]);
        b.col.push(light * tr, light * tg, light * tb);
      }
      b.ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  },

  plane(b, x0, y, z0, x1, z1, k) {
    const base = b.pos.length / 3;
    for (const [x, z] of [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]) { b.pos.push(x, y, z); b.uv.push(x, z); b.col.push(k[0], k[1], k[2]); }
    b.ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
  },

  mesh(b, mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    g.setIndex(b.ind);
    g.computeBoundingSphere();
    return new THREE.Mesh(g, mat);
  },
};
