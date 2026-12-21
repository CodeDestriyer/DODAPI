// ============================================================
// Дымовая граната (v0.84, просьба владельца). Числа — SMOKE в config.js.
//   Smoke.throw()        — бросить гранату из руки (ЛКМ, вызывает game.js)
//   Smoke.blocks(a, b)   — закрывает ли дым взгляд из точки a в точку b (боты: mobs.js, soldiers.js, drone.js)
//   Smoke.onNet(m)       — сообщение 'smk' от соперника: бросок { id, p, v, k } или облако { id, pop }
//   Smoke.remove(id)     — осколочная соперника взорвалась (пришёл 'boom' с её номером) — убрать её
// Граната летит по дуге и отскакивает от блоков. Полёт считают оба (картинка), а где пошёл дым —
// решает бросивший и шлёт 'smk' с pop: облако у обоих в одном месте (это важно — по нему боты решают, кого видят).
// Осколочная (v1.58, k: 'frag', числа FRAG) летит так же, а взрывается у бросившего: Game.rocketBoom без блоков,
// стены закрывают (cover), сопернику — обычный 'boom' с её номером.
// ============================================================
const Smoke = {
  nades: [],   // летящие/лежащие гранаты: { id, kind: 'smoke' | 'frag', m, pos, vel, t, mine, popped }
  clouds: [],  // облака: { c, t, puffs: [{ m, off, size, spin }] }

  // ---------- бросок. kind — 'smoke' (дымовая) или 'frag' (осколочная, v1.58) ----------
  throw(kind = 'smoke') {
    const P = App.player, G = Game;
    const s = G.inv[G.slot];
    if (!s || s.id !== kind) return;
    if (--s.n <= 0) G.inv[G.slot] = null;
    const eye = P.eyePos(), dir = P.lookDir();
    // чуть выше прицела — дуга; к скорости броска добавляется скорость бега
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    dir.applyAxisAngle(right, SMOKE.throwUp);
    const vel = dir.multiplyScalar(SMOKE.throwSpeed).add(new THREE.Vector3(P.vel.x, Math.max(0, P.vel.y) * 0.5, P.vel.z));
    const pos = eye.addScaledVector(dir.clone().normalize(), 0.4);
    // номер — из общего счётчика ракет и мин: осколочная взрывается обычным 'boom' с ним, номера не должны совпасть
    const id = (G.myTeam + 1) * 100000 + (G.rocketSeq = (G.rocketSeq || 0) + 1);
    this.spawn(id, pos, vel, true, kind);
    P.hand.swing();
    Sound.play('throw');
    const r = (v) => Math.round(v * 100) / 100;
    Net.send({ t: 'smk', id, p: [r(pos.x), r(pos.y), r(pos.z)], v: [r(vel.x), r(vel.y), r(vel.z)], ...(kind === 'frag' ? { k: 'frag' } : {}) });
    UI.hud();
  },

  spawn(id, pos, vel, mine, kind = 'smoke') {
    const g = ItemMeshes.build({ kind });
    g.scale.setScalar(0.8);
    g.position.copy(pos);
    App.scene.add(g);
    this.nades.push({ id, kind, m: g, pos: pos.clone(), vel: vel.clone(), t: 0, mine, popped: false });
  },

  // Осколочная взорвалась (только у бросившего): урон всем в FRAG.radius, кого не закрывает стена; блоки целы
  frag(n) {
    Game.rocketBoom(n.id, n.pos.clone().add(new THREE.Vector3(0, 0.15, 0)), null, new THREE.Vector3(0, -1, 0), null,
      'подорвался на своей гранате', FRAG.mul, false, { radius: FRAG.radius, cells: [], selfMul: 1, cover: true });
  },

  // осколочная соперника взорвалась (пришёл 'boom') — убрать её
  remove(id) {
    const n = this.nades.find((q) => q.id === id && q.kind === 'frag');
    if (!n) return;
    App.scene.remove(n.m);
    this.nades = this.nades.filter((q) => q !== n);
  },

  // твёрдо ли в точке (учитываем полублоки и ступеньки; сквозь проволоку граната пролетает)
  solidAt(x, y, z) {
    const W = App.world, bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    if (!W.inside(bx, by, bz)) return by < 0; // за пределами мира: внизу — пол, по бокам и сверху — пусто (край карты — чаща, она внутри мира)
    const t = W.get(bx, by, bz);
    if (t === B.AIR) return false;
    const fx = x - bx, fy = y - by, fz = z - bz;
    return blockBoxes(t).some((b) => fx >= b[0] && fy >= b[1] && fz >= b[2] && fx <= b[3] && fy <= b[4] && fz <= b[5]);
  },

  // шаг полёта: по осям по очереди, упёрлись — отскок
  move(n, dt) {
    const R = 0.08; // «радиус» гранаты — чтобы не проваливалась в щели
    n.vel.y -= SMOKE.gravity * dt;
    for (const ax of ['x', 'y', 'z']) {
      const old = n.pos[ax];
      n.pos[ax] += n.vel[ax] * dt;
      const edge = n.pos.clone(); edge[ax] += Math.sign(n.vel[ax]) * R;
      if (this.solidAt(edge.x, edge.y, edge.z)) {
        n.pos[ax] = old;
        if (ax === 'y' && n.vel.y < 0) { // упала на пол: отскок вверх слабее, по полу тормозит
          n.vel.y = Math.abs(n.vel.y) > 2.5 ? -n.vel.y * SMOKE.bounce : 0;
          n.vel.x *= 0.6; n.vel.z *= 0.6;
          if (Math.abs(n.vel.y) > 1) Sound.play('clink', { x: n.pos.x - 0.5, y: n.pos.y - 0.5, z: n.pos.z - 0.5 });
        } else n.vel[ax] = -n.vel[ax] * SMOKE.bounce;
      }
    }
  },

  update(dt) {
    const steps = Math.max(1, Math.ceil(dt / 0.01));
    this.nades = this.nades.filter((n) => {
      n.t += dt;
      if (!n.popped) {
        for (let i = 0; i < steps; i++) this.move(n, dt / steps);
        n.m.position.copy(n.pos);
        const sp = n.vel.length();
        if (sp > 0.5) { n.m.rotation.x += dt * sp * 1.5; n.m.rotation.z += dt * sp * 0.7; } // кувыркается в полёте
        if (n.kind === 'frag') { // осколочная: своя — взрываю сам; чужая — ждём 'boom', не дождались — просто пропадает
          if (n.t >= FRAG.fuse + (n.mine ? 0 : 2)) { if (n.mine) this.frag(n); App.scene.remove(n.m); return false; }
          return true;
        }
        // свою — взрываем сами; чужую — ждём сообщение (но не вечно, если оно потерялось)
        if ((n.mine && n.t >= SMOKE.fuse) || (!n.mine && n.t >= SMOKE.fuse + 2)) this.pop(n, n.pos.clone(), n.mine);
      } else if (n.t > SMOKE.last + SMOKE.fade) { App.scene.remove(n.m); return false; } // лежит, пока идёт дым
      return true;
    });
    this.clouds = this.clouds.filter((c) => this.updateCloud(c, dt));
    this.fog();
  },

  // Граната задымила: облако в точке at. tell — сообщить сопернику, где
  pop(n, at, tell) {
    n.popped = true; n.t = 0;
    n.pos.copy(at); n.m.position.copy(at);
    if (tell) Net.send({ t: 'smk', id: n.id, pop: [at.x, at.y, at.z].map((v) => Math.round(v * 100) / 100) });
    this.makeCloud(at);
  },

  // ---------- облако ----------
  // Мягкая «клякса» дыма для клубов: несколько размытых пятен с неровными краями, рисуется один раз.
  // Клубы — спрайты (плоские картинки, всегда лицом к камере): дёшево и похоже на дым, в отличие от кубов (v0.89).
  puffTexture() {
    if (this.tex) return this.tex;
    const N = 128, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const ctx = cv.getContext('2d');
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2, r = Math.random() * N * 0.18;
      const x = N / 2 + Math.cos(ang) * r, y = N / 2 + Math.sin(ang) * r, R = N * (0.16 + Math.random() * 0.18);
      const gr = ctx.createRadialGradient(x, y, 0, x, y, R);
      gr.addColorStop(0, 'rgba(255,255,255,0.5)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0.22)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, N, N);
    }
    // по краю всё гасим — чтобы у квадрата картинки не было видно границ
    ctx.globalCompositeOperation = 'destination-in';
    const edge = ctx.createRadialGradient(N / 2, N / 2, N * 0.2, N / 2, N / 2, N / 2);
    edge.addColorStop(0, 'rgba(0,0,0,1)'); edge.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = edge; ctx.fillRect(0, 0, N, N);
    this.tex = new THREE.CanvasTexture(cv);
    return this.tex;
  },

  makeCloud(at) {
    const c = { c: at.clone().add(new THREE.Vector3(0, 1.2, 0)), t: 0, puffs: [], hissT: 0 };
    const tex = this.puffTexture();
    // мир темнее (свинцовое небо «Окопов») — и дым темнее, иначе он светится
    const wc = App.world.material && App.world.material.color ? App.world.material.color : new THREE.Color(1, 1, 1);
    const lum = Math.max(0.2, Math.min(1, (wc.r + wc.g + wc.b) / 3));
    for (let i = 0; i < SMOKE.puffs; i++) {
      // случайная точка в чуть сплюснутом шаре; внутри блоков клубы не ставим (дым в стене выглядит странно)
      let off = null;
      for (let k = 0; k < 6 && !off; k++) {
        const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
        if (v.lengthSq() > 1) continue;
        v.y *= 0.7;
        const p = c.c.clone().addScaledVector(v, SMOKE.radius * 0.85);
        if (!App.world.block(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))) off = v;
      }
      if (!off) continue;
      // сверху клубы светлее (на них падает свет), снизу темнее — так облако выглядит объёмным
      // цвет мира (в «Окопах» — блёклый и тёмный) красит и дым, ещё чуть сильнее: клубы не освещаются и иначе «светятся»
      const g = (0.62 + off.y * 0.16 + Math.random() * 0.08) * Math.pow(lum, 0.5);
      const col = new THREE.Color(g, g, g * 0.97).multiply(wc);
      const m = new THREE.SpriteMaterial({ map: tex, color: col, transparent: true, opacity: 0, depthWrite: false });
      m.rotation = Math.random() * Math.PI * 2;
      const sp = new THREE.Sprite(m);
      App.scene.add(sp);
      c.puffs.push({ m: sp, off, size: 3.4 + Math.random() * 2.2, spin: (Math.random() - 0.5) * 0.25, ph: Math.random() * 6 });
    }
    // пелена внутри облака — того же оттенка, что клубы
    const fogCol = new THREE.Color(0.7, 0.7, 0.68).multiplyScalar(Math.pow(lum, 0.5)).multiply(wc);
    const el = document.getElementById('smokeFog');
    if (el) el.style.background = '#' + fogCol.getHexString();
    Sound.play('smoke', { x: at.x - 0.5, y: at.y - 0.5, z: at.z - 0.5 });
    this.clouds.push(c);
  },

  // насколько разрослось (0..1) и насколько плотное (1 — сквозь не видно, 0 — рассеялось)
  grown(c) { const k = Math.min(1, c.t / SMOKE.grow); return 1 - (1 - k) * (1 - k); },
  density(c) { return c.t < SMOKE.last ? 1 : Math.max(0, 1 - (c.t - SMOKE.last) / SMOKE.fade); },
  radius(c) { return SMOKE.radius * (0.25 + 0.75 * this.grown(c)); },

  updateCloud(c, dt) {
    c.t += dt;
    const dens = this.density(c), gk = this.grown(c);
    if (dens <= 0) { for (const p of c.puffs) { App.scene.remove(p.m); p.m.material.dispose(); } return false; }
    // пока граната шипит — ещё звук раз в 3 с
    if (c.t < SMOKE.last - 2 && (c.hissT -= dt) <= 0) { c.hissT = 3; if (c.t > 0.5) Sound.play('smoke', { x: c.c.x - 0.5, y: c.c.y - 1.7, z: c.c.z - 0.5 }); }
    const R = SMOKE.radius * 0.85 * (0.25 + 0.75 * gk);
    const cam = App.player.camera.position;
    for (const p of c.puffs) {
      const o = p.m.position;
      o.copy(c.c).addScaledVector(p.off, R);
      o.y += c.t * 0.05 + Math.sin(c.t * 0.6 + p.ph) * 0.2;   // чуть поднимается и «дышит»
      o.x += Math.sin(c.t * 0.35 + p.ph * 2) * 0.25;          // и плывёт туда-сюда
      const size = p.size * (0.35 + 0.65 * gk) * (1 + 0.25 * (1 - dens)); // рассеиваясь — расползается
      p.m.scale.set(size, size, 1);
      p.m.material.rotation += p.spin * dt;
      // Клуб, который заслонил бы почти весь экран, гаснет и не рисуется: вблизи облака экран и так серый (Smoke.fog),
      // а огромные полупрозрачные картинки, наложенные слоями, — это и были лаги (v0.89)
      const cover = size / Math.max(0.1, cam.distanceTo(o)); // ~ какую долю высоты экрана займёт
      const near = Math.min(1, Math.max(0, (1.1 - cover) / 0.5));
      p.m.visible = near > 0.02;
      p.m.material.opacity = 0.85 * dens * Math.min(1, c.t * 2) * near;
    }
    return true;
  },

  // ---------- закрывает ли дым взгляд из a в b ----------
  // Длина отрезка внутри шара облака × плотность ≥ SMOKE.thick — не видно. Сам стоишь в дыму — тебя тоже не видно.
  blocks(a, b) {
    if (!this.clouds.length) return false;
    const d = a.distanceTo(b);
    if (d < 0.01) return false;
    const dir = b.clone().sub(a).divideScalar(d);
    for (const c of this.clouds) {
      const dens = this.density(c);
      if (dens < 0.15) continue;
      const r = this.radius(c), v = c.c.clone().sub(a), t = v.dot(dir), h2 = v.lengthSq() - t * t;
      if (h2 >= r * r) continue;
      const half = Math.sqrt(r * r - h2);
      const len = Math.min(d, t + half) - Math.max(0, t - half); // сколько отрезка в шаре
      if (len * dens >= SMOKE.thick) return true;
    }
    return false;
  },

  // Свои глаза в дыму — экран серый (кубики изнутри плохо закрывают вид)
  fog() {
    const el = document.getElementById('smokeFog');
    if (!el) return;
    const eye = App.player.camera.position;
    let k = 0;
    for (const c of this.clouds) {
      // пелена начинается чуть раньше края облака (там уже гаснут ближние клубы) и густеет к середине
      const r = this.radius(c) * 1.25, d = eye.distanceTo(c.c);
      if (d < r) k = Math.max(k, Math.min(0.97, (1 - d / r) * 3 * this.density(c)));
    }
    el.style.opacity = k.toFixed(3);
  },

  // ---------- сеть ----------
  onNet(m) {
    if (m.p) { this.spawn(m.id, new THREE.Vector3(...m.p), new THREE.Vector3(...m.v), false, m.k === 'frag' ? 'frag' : 'smoke'); Sound.play('throw', { x: m.p[0] - 0.5, y: m.p[1] - 0.5, z: m.p[2] - 0.5 }); return; }
    if (m.pop) {
      const at = new THREE.Vector3(...m.pop);
      let n = this.nades.find((q) => q.id === m.id && q.kind === 'smoke');
      if (n && n.popped) return; // уже задымила по запасному таймеру — второе облако не нужно
      if (!n) { this.spawn(m.id, at, new THREE.Vector3(), false); n = this.nades[this.nades.length - 1]; }
      this.pop(n, at, false);
    }
  },

  // новый раунд — убрать всё
  clear() {
    for (const n of this.nades) App.scene.remove(n.m);
    for (const c of this.clouds) for (const p of c.puffs) { App.scene.remove(p.m); p.m.material.dispose(); }
    this.nades = []; this.clouds = [];
    this.fog();
  },
};
