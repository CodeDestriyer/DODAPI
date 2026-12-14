// ============================================================
// Дымовая граната (v0.84, просьба владельца). Числа — SMOKE в config.js.
//   Smoke.throw()        — бросить гранату из руки (ЛКМ, вызывает game.js)
//   Smoke.blocks(a, b)   — закрывает ли дым взгляд из точки a в точку b (боты: mobs.js, soldiers.js, drone.js)
//   Smoke.onNet(m)       — сообщение 'smk' от соперника: бросок { id, p, v } или облако { id, pop }
// Граната летит по дуге и отскакивает от блоков. Полёт считают оба (картинка), а где пошёл дым —
// решает бросивший и шлёт 'smk' с pop: облако у обоих в одном месте (это важно — по нему боты решают, кого видят).
// ============================================================
const Smoke = {
  nades: [],   // летящие/лежащие гранаты: { id, m, pos, vel, t, mine, popped }
  clouds: [],  // облака: { c, t, puffs: [{ m, off, size, spin }] }
  seq: 0,

  // ---------- бросок ----------
  throw() {
    const P = App.player, G = Game;
    const s = G.inv[G.slot];
    if (!s || s.id !== 'smoke') return;
    if (--s.n <= 0) G.inv[G.slot] = null;
    const eye = P.eyePos(), dir = P.lookDir();
    // чуть выше прицела — дуга; к скорости броска добавляется скорость бега
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    dir.applyAxisAngle(right, SMOKE.throwUp);
    const vel = dir.multiplyScalar(SMOKE.throwSpeed).add(new THREE.Vector3(P.vel.x, Math.max(0, P.vel.y) * 0.5, P.vel.z));
    const pos = eye.addScaledVector(dir.clone().normalize(), 0.4);
    const id = (G.myTeam + 1) * 100000 + (++this.seq);
    this.spawn(id, pos, vel, true);
    P.hand.swing();
    Sound.play('throw');
    const r = (v) => Math.round(v * 100) / 100;
    Net.send({ t: 'smk', id, p: [r(pos.x), r(pos.y), r(pos.z)], v: [r(vel.x), r(vel.y), r(vel.z)] });
    UI.hud();
  },

  spawn(id, pos, vel, mine) {
    const g = ItemMeshes.build({ kind: 'smoke' });
    g.scale.setScalar(0.8);
    g.position.copy(pos);
    App.scene.add(g);
    this.nades.push({ id, m: g, pos: pos.clone(), vel: vel.clone(), t: 0, mine, popped: false });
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
  makeCloud(at) {
    const c = { c: at.clone().add(new THREE.Vector3(0, 1.2, 0)), t: 0, puffs: [], hissT: 0 };
    if (!this.geo) this.geo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < SMOKE.puffs; i++) {
      // случайная точка в чуть сплюснутом шаре; внутри блоков клубы не ставим (дым в стене выглядит странно)
      let off = null;
      for (let k = 0; k < 6 && !off; k++) {
        const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
        if (v.lengthSq() > 1) continue;
        v.y *= 0.75;
        const p = c.c.clone().addScaledVector(v, SMOKE.radius * 0.9);
        if (!App.world.block(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))) off = v;
      }
      if (!off) continue;
      const g = 0.5 + Math.random() * 0.14; // оттенок серого — чуть разный у клубов
      // Lambert — грани освещены по-разному, клуб выглядит объёмным; DoubleSide — изнутри облака тоже видно
      const m = new THREE.MeshLambertMaterial({ color: new THREE.Color(g, g, g * 0.96), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      m.emissive = new THREE.Color(g * 0.3, g * 0.3, g * 0.29); // чтобы в тени не чернел
      const mesh = new THREE.Mesh(this.geo, m);
      mesh.rotation.y = Math.random() * 0.6 - 0.3; // стоят почти ровно — дым «из кубиков», как всё в этом мире
      App.scene.add(mesh);
      c.puffs.push({ m: mesh, off, size: 1.3 + Math.random() * 1.4, spin: (Math.random() - 0.5) * 0.3, ph: Math.random() * 6 });
    }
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
    const R = SMOKE.radius * 0.9 * (0.25 + 0.75 * gk);
    for (const p of c.puffs) {
      p.m.position.copy(c.c).addScaledVector(p.off, R);
      p.m.position.y += c.t * 0.04 + Math.sin(c.t * 0.7 + p.ph) * 0.15; // чуть поднимается и «дышит»
      p.m.scale.setScalar(p.size * (0.4 + 0.6 * gk) * (1 + 0.15 * (1 - dens)));
      p.m.rotation.y += p.spin * dt * 0.3;
      p.m.material.opacity = 0.55 * dens * Math.min(1, c.t * 2);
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
      const r = this.radius(c), d = eye.distanceTo(c.c);
      if (d < r) k = Math.max(k, Math.min(0.93, (1 - d / r) * 2.2 * this.density(c)));
    }
    el.style.opacity = k.toFixed(3);
  },

  // ---------- сеть ----------
  onNet(m) {
    if (m.p) { this.spawn(m.id, new THREE.Vector3(...m.p), new THREE.Vector3(...m.v), false); Sound.play('throw', { x: m.p[0] - 0.5, y: m.p[1] - 0.5, z: m.p[2] - 0.5 }); return; }
    if (m.pop) {
      const at = new THREE.Vector3(...m.pop);
      let n = this.nades.find((q) => q.id === m.id);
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
