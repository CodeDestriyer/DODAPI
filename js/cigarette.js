// ============================================================
// cigarette.js — СИГАРЕТА НА X (v1.24, просьба владельца: «на Х можно курить, интерактивно»). Числа — CIG в config.js.
//   X              — достать и прикурить: снизу поднимается рука с зажигалкой, чирк, огонёк, кончик разгорается.
//   потом          — сигарета в зубах (виден кончик внизу экрана), с кончика вьётся дымок. Руки свободны: стрелять, ехать — можно.
//   держишь X      — затяжка: кончик разгорается ярче, табак трещит, сигарета прогорает быстрее.
//   отпустил X     — выдох облаком перед лицом (чем дольше тянул — тем больше облако).
//   тянул слишком долго (CIG.cough) — кашель: камеру трясёт, дым клубами.
//   X два раза быстро — выплюнуть бычок; догорела — бычок летит сам. Бычок тлеет на земле и гаснет.
// Соперник видит сигарету у тебя во рту, огонёк, дымок, выдох и бычок (поле cg в сообщении pos: 0 нет, 1 во рту, 2 затяжка).
// На бой не влияет — только картинка и звук.
// ============================================================
const Cig = {
  state: 'none',  // none — не куришь, light — прикуриваешь, smoke — сигарета в зубах
  t: 0,           // время в текущем состоянии
  burned: 0,      // сколько «секунд затяжки» уже сгорело (из CIG.life)
  dragging: false, dragT: 0, heat: 0, // затяжка: идёт ли, сколько длится, накал кончика 0..1
  wasDown: false, lastTap: -9,
  wispT: 0, dragSndT: 0,
  emit: null,     // идёт выдох: { left, amt } — клубы летят каждый кадр, пока left > 0
  coughs: 0, coughT: 0,
  own: null,      // своя сигарета (в сцене руки, у камеры)
  lighter: null,  // рука с зажигалкой
  puffs: [],      // клубы дыма в мире
  butts: [],      // бычки на земле
  remote: null,   // сигарета соперника: { av, cg, model, dragT }

  // ---------- модель ----------
  // Сигарета вдоль −z: фильтр (у губ, z = 0) → бумага → пепел → огонёк на кончике. set(f, heat): f — сколько бумаги осталось (0..1)
  model() {
    const g = new THREE.Group(), W = 0.015, FIL = 0.035, PAP = 0.11;
    const mk = (w, h, d, color) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color }));
    const filter = mk(W, W, FIL, 0xc98a44);
    filter.position.z = -FIL / 2;
    const ring = mk(W + 0.001, W + 0.001, 0.003, 0xe8c36a); // золотистая полоска у фильтра
    ring.position.z = -FIL + 0.002;
    const paper = mk(W, W, 1, 0xf3f0e8);
    const ash = mk(W * 0.95, W * 0.95, 0.008, 0x77736c);
    const ember = mk(W * 1.02, W * 1.02, 0.005, 0xff5a1a);
    // мягкое свечение вокруг огонька — спрайт, светится сложением
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTexture(), color: 0xff7a30, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.setScalar(0.06);
    g.add(filter, ring, paper, ash, ember, glow);
    const set = (f, heat) => {
      const len = Math.max(0.004, PAP * f), tip = -FIL - len;
      paper.scale.z = len; paper.position.z = -FIL - len / 2;
      ash.position.z = tip - 0.004; ember.position.z = tip - 0.0085; glow.position.z = tip - 0.01;
      ember.material.color.setRGB(0.55 + 0.45 * heat, 0.12 + 0.45 * heat * heat, 0.04 + 0.1 * heat * heat);
      glow.material.opacity = 0.25 + 0.75 * heat;
      glow.scale.setScalar(0.035 + 0.05 * heat);
    };
    set(1, 0);
    return { g, ember, glow, set, lit: true };
  },

  glowTexture() {
    if (this.glowTex) return this.glowTex;
    const N = 64, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const ctx = cv.getContext('2d'), gr = ctx.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, N, N);
    return (this.glowTex = new THREE.CanvasTexture(cv));
  },

  // Рука с зажигалкой: кулак, корпус зажигалки, огонёк. Начало координат — у основания пламени
  lighterModel() {
    const g = new THREE.Group();
    const mk = (w, h, d, color, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color })); m.position.set(x, y, z); g.add(m); return m; };
    mk(0.034, 0.06, 0.018, 0xa82424, 0, -0.034, 0);           // корпус
    mk(0.036, 0.008, 0.02, 0x9a9a9a, 0, -0.003, 0);           // металлический верх
    const fist = mk(0.075, 0.075, 0.09, 0xd9a77f, 0.006, -0.085, 0.01);
    fist.material = App.player.hand.fist.material; // кулак — как у остальных рук: кожа или перчатка из скинов (v1.59)
    Skins.uvBox(fist.geometry, Skins.SIZE.glove);
    const sleeve = mk(0.085, 0.085, 0.2, 0xffffff, 0.02, -0.12, 0.13);
    sleeve.material = App.player.hand.sleeve.material; // рукав — как у остальных рук: камуфляж команды или пальто (v1.49)
    sleeve.rotation.x = 0.7;
    // пламя: оранжевый язычок + светлая сердцевина (обе — спрайты со сложением цвета, светятся)
    const flame = new THREE.Group();
    const spr = (color, sx, sy, y) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTexture(), color, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false })); m.scale.set(sx, sy, 1); m.position.y = y; flame.add(m); return m; };
    spr(0xff8a20, 0.04, 0.085, 0.03);
    spr(0xfff0b0, 0.016, 0.04, 0.018);
    g.add(flame);
    g.userData.flame = flame;
    return g;
  },

  // ---------- каждый кадр ----------
  update(dt) {
    const P = App.player;
    if (!P || !App.started) return;
    const G = Game;
    if (!G.fighting()) { if (this.state !== 'none' || this.puffs.length) this.clear(); return; }
    if (!G.alive && this.state !== 'none') this.spit(false); // убили — сигарета выпала
    const can = G.alive && Input.locked && !Drone.piloting();
    const down = can && Input.down('KeyX');
    const pressed = down && !this.wasDown, released = !down && this.wasDown;
    this.wasDown = down;
    this.t += dt;

    if (pressed) {
      if (this.state === 'none') this.startLight();
      else if (this.state === 'smoke') {
        if (G.time - this.lastTap < CIG.doubleTap) { this.dragging = false; this.spit(true); }
        else { this.dragging = true; this.dragT = 0; }
        this.lastTap = G.time;
      }
    }
    if (this.state === 'light' && this.t >= CIG.lightTime) { this.state = 'smoke'; this.t = 0; }
    if (this.state === 'smoke') {
      if (this.dragging) {
        this.dragT += dt;
        this.burned += dt;
        if ((this.dragSndT -= dt) <= 0) { this.dragSndT = 0.1 + Math.random() * 0.1; Sound.cig('drag'); }
        if (released) { this.dragging = false; this.exhale(this.dragT); }
        else if (this.dragT > CIG.cough) { this.dragging = false; this.cough(); }
      } else this.burned += CIG.idleBurn * dt;
      if (this.burned >= CIG.life) { this.dragging = false; this.spit(true); }
    }
    // накал кончика: в затяжку (и при прикуривании, когда огонь у кончика) — ярко, иначе тлеет и чуть мерцает
    const lightHot = this.state === 'light' && this.t > 0.55 && this.t < 1.0;
    const want = this.dragging || lightHot ? 1 : 0.15 + Math.sin(G.time * 7) * 0.04;
    this.heat += (want - this.heat) * Math.min(1, dt * (want > this.heat ? 6 : 2.5));

    // прикуриваешь с АК/РПГ (v1.49): левая рука уходит с цевья к зажигалке — ствол держишь одной правой (player.js, HeldItem.free).
    // Иначе было три руки: две на автомате и ещё одна с зажигалкой
    const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    App.player.hand.free = this.state === 'light' && G.alive ? ease(this.t / 0.25) * (1 - ease((this.t - 1.1) / 0.3)) : 0;
    this.updateOwn(dt);
    this.updateEmit(dt);
    this.updateRemote(dt);
    this.updatePuffs(dt);
    this.updateButts(dt);
  },

  startLight() {
    this.state = 'light'; this.t = 0; this.burned = 0; this.heat = 0; this.dragging = false;
    this.lit = false; this.clicked = false;
  },

  // своя сигарета и рука с зажигалкой — в сцене руки (рисуется поверх мира), координаты — как у камеры
  updateOwn(dt) {
    const P = App.player, H = P.hand;
    if (!this.own) { this.own = this.model(); this.own.g.scale.setScalar(CIG.ownScale); H.pivot.add(this.own.g); }
    const show = this.state !== 'none' && Game.alive && !Drone.piloting() && !(P.binoc && P.aiming);
    this.own.g.visible = show;
    if (this.lighter) this.lighter.visible = false;
    if (!show) return;
    // в левом уголке рта: фильтр за нижним краем экрана, кончик — внизу слева, где нет сердец и ячеек.
    // Затяжка — кончик чуть приподнимается к середине. Точки — CIG.base / CIG.tip / CIG.tipDrag (как у камеры: x вправо, y вверх, −z вперёд)
    const d = this.dragging ? 1 : 0;
    this.drag01 = (this.drag01 || 0) + (d - (this.drag01 || 0)) * Math.min(1, dt * 8);
    const k = this.drag01, g = this.own.g;
    // прикуривание: сигарета приподнимается к огню (иначе зажигалке под кончиком не хватает места — уходит за край экрана)
    const lt = this.state === 'light' ? this.t : 9, sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    const kl = sm(lt / 0.3) * (1 - sm((lt - 1.05) / 0.35));
    const base = new THREE.Vector3(...CIG.base), tip = new THREE.Vector3(...CIG.tip).lerp(new THREE.Vector3(...CIG.tipDrag), k)
      .lerp(new THREE.Vector3(...CIG.tipLight), kl);
    g.position.copy(base);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), tip.sub(base).normalize());
    const unlit = this.state === 'light' && this.t < 0.75;
    this.own.set(Math.max(0, 1 - this.burned / CIG.life), unlit ? 0 : this.heat);
    this.own.ember.visible = this.own.glow.visible = !unlit;
    H.sync();
    if (this.state === 'light') this.updateLighter();
    // дымок с кончика
    if (!unlit && (this.wispT -= dt) <= 0) {
      this.wispT = CIG.wisp * (0.7 + Math.random() * 0.6);
      this.wisp(this.own.ember.getWorldPosition(new THREE.Vector3()), 0.6);
    }
  },

  // прикуривание: рука с зажигалкой поднимается к кончику, чирк, огонь, кончик разгорелся, рука уходит
  updateLighter() {
    const H = App.player.hand, t = this.t;
    const team = Game.myTeam || 0; // рукав — камуфляж своей команды (команда могла смениться с прошлого матча)
    if (this.lighter && this.lighter.userData.team !== team) { H.pivot.remove(this.lighter); this.lighter = null; }
    if (!this.lighter) { this.lighter = this.lighterModel(); this.lighter.userData.team = team; H.pivot.add(this.lighter); }
    const L = this.lighter;
    L.visible = true;
    const tip = H.pivot.worldToLocal(this.own.ember.getWorldPosition(new THREE.Vector3()));
    // рука подходит слева снизу (справа и снизу её закрыла бы сама сигарета), пламя — под кончиком, наклон к нему
    const at = tip.clone().add(new THREE.Vector3(-0.014, -0.034, 0.006));
    const rest = new THREE.Vector3(-0.34, -0.42, -0.3);
    const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    const up = ease(t / 0.35), down = ease((t - 1.05) / 0.35);
    L.position.copy(rest).lerp(at, up * (1 - down));
    L.rotation.set(0.15, 0.3, -0.35 - 0.3 * (1 - up));
    const fire = t > 0.38 && t < 1.05;
    L.userData.flame.visible = fire;
    if (fire) { const f = 0.85 + Math.random() * 0.3; L.userData.flame.scale.set(f, 0.8 + Math.random() * 0.4, 1); } // пламя дрожит
    if (!this.clicked && t > 0.36) { this.clicked = true; Sound.cig('lighter'); }
    if (!this.lit && t > 0.75) { this.lit = true; Sound.cig('drag'); this.wisp(this.own.ember.getWorldPosition(new THREE.Vector3()), 1.2); }
  },

  // ---------- дым ----------
  // клуб дыма в мире: pos, скорость, размер от s0 до s1 за life секунд, прозрачность a
  // fade — как быстро клуб проявляется (выдох — быстрее, иначе у самого рта дыма не видно)
  puff(pos, vel, s0, s1, life, a, gray = 0.86, fade = 8) {
    if (this.puffs.length > 220) { const o = this.puffs.shift(); App.scene.remove(o.s); o.s.material.dispose(); }
    const mat = new THREE.SpriteMaterial({ map: Smoke.puffTexture(), transparent: true, depthWrite: false, opacity: 0 });
    mat.color.setScalar(gray);
    mat.rotation = Math.random() * Math.PI * 2;
    const s = new THREE.Sprite(mat);
    s.position.copy(pos);
    s.scale.setScalar(s0);
    App.scene.add(s);
    this.puffs.push({ s, vel: vel.clone(), t: 0, life, s0, s1, a, fade, spin: (Math.random() - 0.5) * 0.8 });
  },

  // тонкая струйка с кончика: тянется вверх и чуть сносится
  wisp(at, k = 1) {
    const v = new THREE.Vector3((Math.random() - 0.5) * 0.06, 0.25 + Math.random() * 0.15, (Math.random() - 0.5) * 0.06);
    this.puff(at, v, 0.025 * k, 0.22 * k, 1.4 + Math.random() * 0.6, 0.22);
  },

  // выдох: облако летит перед лицом. amt — сколько секунд тянул
  exhale(amt) {
    amt = Math.max(CIG.exhaleMin, amt);
    this.emit = { left: 0.35 + amt * 0.35, amt };
    Sound.cig('exhale', null, amt);
  },

  cough() {
    this.coughs = 3; this.coughT = 0;
    this.emit = null;
  },

  // откуда дышим: рот — у фильтра сигареты, чуть ниже нижнего края экрана (CIG.mouth, как у камеры).
  // q — поворот камеры: скорость дыма задаём «как у камеры» (вперёд и чуть вверх), чтобы он выходил снизу, изо рта,
  // а не появлялся посреди экрана (так было до v1.47 — точка была перед глазами по центру, облако летело в прицел)
  mouth() {
    const cam = App.player.camera;
    cam.updateMatrixWorld();
    return { at: new THREE.Vector3(...CIG.mouth).applyMatrix4(cam.matrixWorld), q: cam.getWorldQuaternion(new THREE.Quaternion()) };
  },

  updateEmit(dt) {
    if (this.emit && Game.alive) {
      const e = this.emit, { at, q } = this.mouth(), n = Math.ceil(dt * 30);
      for (let i = 0; i < n; i++) {
        // как у камеры: вперёд струёй, вверх (из-под нижнего края экрана в поле зрения), чуть в стороны
        const v = new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.08 + Math.random() * 0.12, -(0.5 + Math.random() * 0.4 + e.amt * 0.12))
          .applyQuaternion(q).add(App.player.vel.clone().multiplyScalar(0.8));
        this.puff(at, v, 0.04, 0.24 + e.amt * 0.14 + Math.random() * 0.16, 1.6 + Math.random() * 1.2 + e.amt * 0.3, 0.32, 0.86, 20);
      }
      if ((e.left -= dt) <= 0) this.emit = null;
    }
    // кашель: три толчка с паузами — камеру дёргает, дым рывками во все стороны
    if (this.coughs > 0 && (this.coughT -= dt) <= 0) {
      this.coughs--; this.coughT = 0.32 + Math.random() * 0.1;
      Sound.cig('cough');
      const P = App.player;
      P.shake = Math.max(P.shake || 0, 0.07);
      const { at, q } = this.mouth();
      for (let i = 0; i < 10; i++) {
        const v = new THREE.Vector3((Math.random() - 0.5), 0.2 + Math.random() * 0.5, -(1 + Math.random() * 1.5)).applyQuaternion(q);
        this.puff(at, v, 0.05, 0.3 + Math.random() * 0.25, 1.2 + Math.random(), 0.3, 0.86, 20);
      }
    }
  },

  updatePuffs(dt) {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.t += dt;
      const k = p.t / p.life;
      if (k >= 1) { App.scene.remove(p.s); p.s.material.dispose(); this.puffs.splice(i, 1); continue; }
      p.vel.multiplyScalar(Math.max(0, 1 - 1.8 * dt)); // воздух тормозит
      p.vel.y += 0.25 * dt;                          // тёплый дым поднимается
      p.s.position.addScaledVector(p.vel, dt);
      const g = 1 - (1 - k) * (1 - k);               // быстро растёт, потом медленнее
      p.s.scale.setScalar(p.s0 + (p.s1 - p.s0) * g);
      p.s.material.rotation += p.spin * dt;
      p.s.material.opacity = p.a * Math.min(1, p.t * p.fade) * (1 - k);
    }
  },

  // ---------- бычок ----------
  // выплюнуть (fly — с силой вперёд; иначе просто выпал изо рта)
  spit(fly) {
    if (this.state === 'none') return;
    const P = App.player;
    let pos, rot;
    if (this.own && this.own.g.visible) {
      P.hand.sync();
      pos = this.own.ember.getWorldPosition(new THREE.Vector3());
      rot = this.own.g.getWorldQuaternion(new THREE.Quaternion());
    } else { pos = this.mouth().at; rot = P.camera.quaternion.clone(); }
    const dir = P.lookDir();
    const vel = fly ? dir.multiplyScalar(3.2).add(new THREE.Vector3(0, 1.6, 0)).add(P.vel.clone().multiplyScalar(0.5))
                    : new THREE.Vector3(0, -0.5, 0);
    this.dropButt(pos, vel, rot);
    if (fly) Sound.cig('spit');
    this.state = 'none'; this.dragging = false; this.emit = null; this.t = 0;
    if (this.lighter) this.lighter.visible = false;
  },

  dropButt(pos, vel, rot) {
    const m = this.model();
    m.set(0.18, 0.2);
    m.g.position.copy(pos);
    if (rot) m.g.quaternion.copy(rot);
    App.scene.add(m.g);
    this.butts.push({ m, vel: vel.clone(), t: 0, still: false, spin: (Math.random() - 0.5) * 14, wispT: 0 });
    if (this.butts.length > 12) this.removeButt(0);
  },

  removeButt(i) {
    const b = this.butts[i];
    App.scene.remove(b.m.g);
    this.butts.splice(i, 1);
  },

  updateButts(dt) {
    for (let i = this.butts.length - 1; i >= 0; i--) {
      const b = this.butts[i], g = b.m.g;
      b.t += dt;
      if (!b.still) {
        b.vel.y -= 14 * dt;
        const next = g.position.clone().addScaledVector(b.vel, dt);
        if (Smoke.solidAt(next.x, next.y - 0.012, next.z)) {
          // упал: ложится плашмя на пол, ещё чуть катится
          if (Math.abs(b.vel.y) > 2) { b.vel.y *= -0.25; b.vel.x *= 0.4; b.vel.z *= 0.4; }
          else {
            b.still = true;
            g.position.y = Math.floor(next.y - 0.012) + this.floorTop(next) + 0.012;
            g.rotation.set(0, Math.random() * Math.PI * 2, Math.PI / 2, 'YXZ');
          }
        } else { g.position.copy(next); g.rotation.x += b.spin * dt; g.rotation.z += b.spin * 0.6 * dt; }
      }
      // тлеет и гаснет
      const left = CIG.butt - b.t;
      const heat = left > 2 ? 0.25 + Math.sin(b.t * 5 + i) * 0.08 : Math.max(0, left / 2) * 0.25;
      b.m.set(0.18, heat);
      b.m.glow.visible = b.m.ember.visible = heat > 0.02;
      if (b.still && heat > 0.05 && (b.wispT -= dt) <= 0) {
        b.wispT = 0.35 + Math.random() * 0.3;
        this.wisp(b.m.ember.getWorldPosition(new THREE.Vector3()), 0.6);
      }
      if (b.t > CIG.butt + 20) this.removeButt(i); // погасший бычок ещё полежит
    }
  },

  // высота верха блока в точке (полублоки, тропинка) — чтобы бычок лёг ровно на пол
  floorTop(p) {
    const t = App.world.get(Math.floor(p.x), Math.floor(p.y - 0.012), Math.floor(p.z));
    const info = BLOCKS[t];
    return info && info.height ? info.height : 1;
  },

  // ---------- соперник ----------
  // что слать в pos: 0 — не курит, 1 — во рту, 2 — затяжка (прикуривание тоже 1)
  code() { return this.state === 'none' || !Game.alive ? 0 : this.dragging ? 2 : 1; },

  // пришло pos соперника (game.js)
  onNet(av, cg) {
    cg = cg | 0;
    let r = this.remote;
    if (!r || r.av !== av) {
      if (r && r.model) r.av.head.remove(r.model.g);
      r = this.remote = { av, cg: 0, model: null, dragT: 0, wispT: 0 };
    }
    if (cg === r.cg) return;
    if (r.cg === 2 && cg !== 2) this.remoteExhale(r, Math.max(CIG.exhaleMin, r.dragT));
    if (cg === 2) r.dragT = 0;
    if (cg && !r.model) {
      r.model = this.model();
      r.model.g.scale.setScalar(2.2);
      r.model.g.position.set(0.05, 0.08, -0.215); // уголок рта (голова как у рядового, v1.21)
      r.model.g.rotation.set(-0.25, -0.2, 0);
      av.head.add(r.model.g);
    }
    if (!cg && r.model) { // выплюнул / догорела: бычок падает перед ним
      av.root.updateMatrixWorld(true);
      const pos = r.model.ember.getWorldPosition(new THREE.Vector3());
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(av.head.getWorldQuaternion(new THREE.Quaternion()));
      this.dropButt(pos, dir.multiplyScalar(2.5).add(new THREE.Vector3(0, 1.2, 0)), r.model.g.getWorldQuaternion(new THREE.Quaternion()));
      av.head.remove(r.model.g);
      r.model = null;
      Sound.cig('spit', { x: pos.x - 0.5, y: pos.y - 0.5, z: pos.z - 0.5 });
    }
    r.cg = cg;
  },

  remoteExhale(r, amt) {
    const av = r.av;
    av.root.updateMatrixWorld(true);
    const at = av.head.localToWorld(new THREE.Vector3(0.02, 0.08, -0.24)); // прямо перед ртом (рот — y 0.08, лицо — z −0.21)
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(av.head.getWorldQuaternion(new THREE.Quaternion()));
    for (let i = 0; i < 10 + amt * 14; i++) {
      const v = dir.clone().multiplyScalar(0.8 + Math.random() * 0.8)
        .add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.05 + Math.random() * 0.15, (Math.random() - 0.5) * 0.3));
      const p = at.clone().addScaledVector(v, Math.random() * 0.06);
      this.puff(p, v, 0.05, 0.45 + amt * 0.2 + Math.random() * 0.2, 1.8 + Math.random() * 1.2, 0.3, 0.86, 20);
    }
    Sound.cig('exhale', { x: at.x - 0.5, y: at.y - 0.5, z: at.z - 0.5 }, amt);
  },

  updateRemote(dt) {
    const r = this.remote;
    if (!r || !r.model) return;
    if (r.cg === 2) r.dragT += dt;
    const heat = r.cg === 2 ? 1 : 0.15 + Math.sin(Game.time * 7) * 0.04;
    r.heat = (r.heat || 0) + (heat - (r.heat || 0)) * Math.min(1, dt * 5);
    r.model.set(0.7, r.heat);
    if (!r.av.visible) return;
    if ((r.wispT -= dt) <= 0) {
      r.wispT = CIG.wisp * (0.8 + Math.random() * 0.6);
      r.av.root.updateMatrixWorld(true);
      this.wisp(r.model.ember.getWorldPosition(new THREE.Vector3()), 1.1);
    }
  },

  // новый матч / выход в меню: всё убрать
  clear() {
    this.state = 'none'; this.dragging = false; this.emit = null; this.coughs = 0; this.burned = 0; this.wasDown = false;
    if (this.own) this.own.g.visible = false;
    if (this.lighter) this.lighter.visible = false;
    if (App.player) App.player.hand.free = 0;
    for (const p of this.puffs) { App.scene.remove(p.s); p.s.material.dispose(); }
    this.puffs = [];
    while (this.butts.length) this.removeButt(0);
    if (this.remote && this.remote.model) this.remote.av.head.remove(this.remote.model.g);
    this.remote = null;
  },
};
