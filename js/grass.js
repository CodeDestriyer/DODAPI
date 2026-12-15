// ============================================================
// grass.js — ЖИВАЯ ТРАВА: пучки травинок на травяных блоках
// Это НЕ блоки мира: сквозь траву можно ходить, она не мешает
// ставить блоки и бить. Зато она «физическая»: качается на ветру,
// расступается, когда через неё идёшь, и пружинит обратно.
// Все пучки — один InstancedMesh (одна команда видеокарте).
// ============================================================

const GRASS = {
  chance: 0.3,      // доля травяных блоков с пучком
  radius: 0.75,     // насколько далеко от ног трава расступается
  push: 0.45,       // насколько сильно её отгибают ноги
  stiff: 55,        // жёсткость пружины травинки (больше — быстрее выпрямляется)
  damp: 7,          // затухание (меньше — дольше качается после того, как прошли)
  wind: 0.05,       // сила ветра
};

const Grass = {
  mesh: null,
  tufts: [],        // {x,y,z, bx,bz (наклон), vx,vz (скорость), shown}
  time: 0,

  // Пучок: 6 узких травинок-треугольников, у основания темнее, к кончику светлее
  makeGeometry() {
    const rnd = mulberry32(4242);
    const pos = [], col = [];
    const dark = new THREE.Color('#3d7a2c'), light = new THREE.Color('#7cc25a');
    for (let i = 0; i < 6; i++) {
      const a = rnd() * Math.PI * 2, r = 0.05 + rnd() * 0.17;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;             // где растёт травинка
      const h = 0.28 + rnd() * 0.3, w = 0.035 + rnd() * 0.02;       // высота и полуширина
      const ta = rnd() * Math.PI;                                     // куда повёрнута плоскость травинки
      const tx = Math.cos(ta) * w, tz = Math.sin(ta) * w;
      const lean = 0.08 + rnd() * 0.1;                                // кончик немного наклонён наружу
      pos.push(cx - tx, 0, cz - tz,  cx + tx, 0, cz + tz,  cx + Math.cos(a) * lean, h, cz + Math.sin(a) * lean);
      for (const c of [dark, dark, light]) col.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  },

  // Материал как у мира (без освещения), но вершины травинок сдвигаются: ветер + наклон aBend.
  // Наклон растёт к кончику (k²), а сама травинка при этом немного «приседает».
  makeMaterial() {
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = { value: 0 };
      sh.uniforms.uWind = { value: GRASS.wind };
      this.uniforms = sh.uniforms;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aBend;\nattribute float aRot;\nuniform float uTime, uWind;')
        .replace('#include <begin_vertex>', `
          vec3 transformed = vec3(position);
          float ca = cos(aRot), sa = sin(aRot);
          transformed.xz = mat2(ca, sa, -sa, ca) * transformed.xz;   // каждый пучок повёрнут по-своему
          float k = position.y / 0.58;
          vec3 base = instanceMatrix[3].xyz;
          vec2 wind = vec2(sin(uTime * 1.7 + base.x * 0.7 + base.z * 0.4), cos(uTime * 1.3 + base.z * 0.6)) * uWind;
          vec2 bend = aBend + wind;
          transformed.xz += bend * k * k;
          transformed.y -= dot(bend, bend) * k * 0.9;`);
    };
    return mat;
  },

  // Расставить пучки по карте (после buildMap)
  build(world) {
    if (this.mesh) { world.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
    const rnd = mulberry32(MAP_SEED + 1);
    this.tufts = [];
    for (let y = 1; y < WORLD.Y - 1; y++)
      for (let z = 0; z < WORLD.Z; z++)
        for (let x = 0; x < WORLD.X; x++) {
          const b = world.get(x, y, z);
          if ((b !== B.GRASS && b !== B.DEAD_GRASS) || world.get(x, y + 1, z) !== B.AIR) continue;
          if (rnd() > GRASS.chance) continue;
          this.tufts.push({ block: b,
            x: x + 0.25 + rnd() * 0.5, y: y + 1, z: z + 0.25 + rnd() * 0.5, cx: x, cy: y, cz: z,
            s: 0.8 + rnd() * 0.5, rot: rnd() * Math.PI * 2, tint: 0.85 + rnd() * 0.25,
            bx: 0, bz: 0, vx: 0, vz: 0, shown: true,
          });
        }
    const n = this.tufts.length;
    // какие пучки в какой клетке (x, z) — ноги ищут траву только в своей и соседних клетках (v0.96: с сотней бойцов
    // перебор «каждый пучок × каждые ноги» съедал заметную часть кадра)
    this.cells = new Map();
    this.tufts.forEach((t, i) => { const k = t.cx + t.cz * 4096; if (!this.cells.has(k)) this.cells.set(k, []); this.cells.get(k).push(i); });
    this.push = new Float32Array(n * 2);
    const geo = this.makeGeometry();
    this.bend = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
    this.bend.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aBend', this.bend);
    geo.setAttribute('aRot', new THREE.InstancedBufferAttribute(new Float32Array(this.tufts.map((t) => t.rot)), 1));
    if (!this.material) this.material = this.makeMaterial();
    this.mesh = new THREE.InstancedMesh(geo, this.material, n);
    this.mesh.frustumCulled = false; // пучки разбросаны по всей карте — проще не отсекать
    const c = new THREE.Color();
    this.tufts.forEach((t, i) => {
      this.place(i, true);
      // сухая трава («Окопы», v0.64) — тот же пучок, перекрашенный в солому: зелёный × (2.6, 0.9, 0.45)
      if (t.block === B.DEAD_GRASS) c.setRGB(2.6 * t.tint, 0.9 * t.tint, 0.45 * t.tint); else c.setScalar(t.tint);
      this.mesh.setColorAt(i, c);
    });
    world.scene.add(this.mesh);
  },

  // Показать/спрятать пучок i (спрятанный — сжат в точку)
  place(i, show) {
    const t = this.tufts[i], m = new THREE.Matrix4();
    t.shown = show;
    m.makeScale(show ? t.s : 0, show ? t.s : 0, show ? t.s : 0).setPosition(t.x, t.y, t.z);
    this.mesh.setMatrixAt(i, m);
    this.mesh.instanceMatrix.needsUpdate = true;
  },

  // Кто мнёт траву: позиции ног
  pushers() {
    const list = [];
    if (App.started && App.player) list.push(App.player.pos);
    if (typeof Game !== 'undefined' && Game.remote && Game.remote.visible) list.push(Game.remote.root.position);
    if (typeof Mobs !== 'undefined') for (const m of Mobs.list) if (m.alive && m.x !== undefined) list.push(m); // боевики тоже мнут
    if (typeof Soldiers !== 'undefined') for (const s of Soldiers.list) if (s.alive) list.push(s.view.root.position); // и рядовые
    return list;
  },

  update(dt) {
    if (!this.mesh) return;
    this.time += dt;
    if (this.uniforms) this.uniforms.uTime.value = this.time;
    const W = App.world, feet = this.pushers(), arr = this.bend.array, push = this.push;
    // куда ноги отгибают траву: прочь от ног, сильнее — чем ближе (считаем от ног к пучкам рядом с ними)
    push.fill(0);
    for (const p of feet) {
      const fx = Math.floor(p.x), fz = Math.floor(p.z);
      for (let cx = fx - 1; cx <= fx + 1; cx++) for (let cz = fz - 1; cz <= fz + 1; cz++) {
        const ids = this.cells.get(cx + cz * 4096);
        if (ids) for (const i of ids) {
          const t = this.tufts[i], dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
          if (d > GRASS.radius || Math.abs(p.y - t.y) > 0.8) continue;
          const f = (1 - d / GRASS.radius) * GRASS.push / Math.max(d, 0.05);
          push[i * 2] += dx * f; push[i * 2 + 1] += dz * f;
        }
      }
    }
    for (let i = 0; i < this.tufts.length; i++) {
      const t = this.tufts[i];
      // на пучок поставили блок — прячем; блок убрали — трава снова видна
      const free = W.get(t.cx, t.cy + 1, t.cz) === B.AIR && W.get(t.cx, t.cy, t.cz) === t.block;
      if (free !== t.shown) this.place(i, free);
      if (!free) continue;
      const tx = push[i * 2], tz = push[i * 2 + 1];
      // пружина: тянется к цели, с затуханием — после того как прошли, качается и выпрямляется
      t.vx += ((tx - t.bx) * GRASS.stiff - t.vx * GRASS.damp) * dt;
      t.vz += ((tz - t.bz) * GRASS.stiff - t.vz * GRASS.damp) * dt;
      t.bx += t.vx * dt; t.bz += t.vz * dt;
      arr[i * 2] = t.bx; arr[i * 2 + 1] = t.bz;
    }
    this.bend.needsUpdate = true;
  },
};
