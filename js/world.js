// ============================================================
// world.js — МИР ИЗ БЛОКОВ
// Хранит, какой блок где стоит, строит из блоков 3D-сетку
// (только видимые грани) и ищет, на какой блок смотрит игрок.
// ============================================================

// Грани куба: нормаль и 4 угла (против часовой стрелки, если смотреть снаружи)
const FACES = [
  { n: [1, 0, 0],  side: 1, light: 0.82, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], side: 1, light: 0.82, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0],  side: 0, light: 1.0,  c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], side: 2, light: 0.55, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1],  side: 1, light: 0.7,  c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], side: 1, light: 0.7,  c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
const FACE_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
const AO_LEVELS = [0.45, 0.62, 0.8, 1.0]; // затенение в углах (как в настоящих воксельных играх)

function blockHeight(t) { return t === B.AIR ? 0 : (BLOCKS[t].height || 1); }

// Из каких коробок состоит блок: [x0, y0, z0, x1, y1, z1] в долях клетки (0..1).
// Обычный блок — одна коробка высотой height. Ступенька — две: нижняя половинка на всю клетку
// и верхняя половинка на дальней (по направлению подъёма) половине клетки.
const BOX_CACHE = {};
function blockBoxes(t) {
  if (BOX_CACHE[t]) return BOX_CACHE[t];
  const def = BLOCKS[t];
  let boxes;
  if (!def || def.pass) boxes = []; // проходимый блок (колючая проволока): в нём нечему мешать и не во что попасть пулей
  else if (def.stair) {
    const [sx, sz] = def.stair;
    const up = [sx > 0 ? 0.5 : 0, 0.5, sz > 0 ? 0.5 : 0, sx < 0 ? 0.5 : 1, 1, sz < 0 ? 0.5 : 1];
    boxes = [[0, 0, 0, 1, 0.5, 1], up];
  } else boxes = [[0, 0, 0, 1, blockHeight(t), 1]];
  return (BOX_CACHE[t] = boxes);
}
// Обычный ли это кубик/плитка (одна коробка на всю клетку снизу)? Ступенька — нет
function simpleBlock(t) { return !BLOCKS[t] || (!BLOCKS[t].stair && !BLOCKS[t].pass); }
// Проходимый ли блок (сквозь проволоку идут, пуля и взгляд пролетают)
function passBlock(t) { return !!(BLOCKS[t] && BLOCKS[t].pass); }

// Пересечение луча с коробкой: {dist, n:[нормаль грани]} или null
function rayBox(o, d, x0, y0, z0, x1, y1, z1) {
  let tmin = -Infinity, tmax = Infinity, n = null;
  const lo = [x0, y0, z0], hi = [x1, y1, z1], O = [o.x, o.y, o.z], D = [d.x, d.y, d.z];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(D[a]) < 1e-9) { if (O[a] < lo[a] || O[a] > hi[a]) return null; continue; }
    let t1 = (lo[a] - O[a]) / D[a], t2 = (hi[a] - O[a]) / D[a];
    let sign = -1;
    if (t1 > t2) { [t1, t2] = [t2, t1]; sign = 1; }
    if (t1 > tmin) { tmin = t1; n = [0, 0, 0]; n[a] = sign; }
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (tmax < 0 || !n) return null;
  return { dist: Math.max(0, tmin), n };
}

class World {
  constructor(scene, atlas) {
    this.scene = scene;
    this.atlas = atlas;
    this.data = new Uint8Array(WORLD.X * WORLD.Y * WORLD.Z);
    // alphaTest: у проволоки фон картинки прозрачный — эти пиксели не рисуем (остальные плитки непрозрачные)
    this.material = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true, alphaTest: 0.5 });
    this.meshes = {};           // ключ "cx,cy,cz" → THREE.Mesh
    this.dirty = new Set();     // какие куски надо перерисовать
    this.group = new THREE.Group();
    scene.add(this.group);
  }

  inside(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < WORLD.X && y < WORLD.Y && z < WORLD.Z; }
  idx(x, y, z) { return x + WORLD.X * (z + WORLD.Z * y); }
  get(x, y, z) { return this.inside(x, y, z) ? this.data[this.idx(x, y, z)] : B.AIR; }
  solid(x, y, z) { return this.get(x, y, z) !== B.AIR; }
  // Мешает ли блок ходить (стоять на нём, упереться)? Проволока — нет
  block(x, y, z) { const t = this.get(x, y, z); return t !== B.AIR && !passBlock(t); }
  // Касается ли коробка тела (ноги px,py,pz, полуширина hw, рост h) блока типа type? (стоит ли в проволоке)
  touches(px, py, pz, hw, h, type) {
    for (let y = Math.floor(py); y <= Math.floor(py + h - 0.001); y++)
      for (let z = Math.floor(pz - hw); z <= Math.floor(pz + hw - 0.001); z++)
        for (let x = Math.floor(px - hw); x <= Math.floor(px + hw - 0.001); x++) if (this.get(x, y, z) === type) return true;
    return false;
  }
  // Полный ли это кубик? (кровать и лавка ниже — они не закрывают соседей и не дают тени)
  full(x, y, z) { const t = this.get(x, y, z); return t !== B.AIR && !BLOCKS[t].hidden && blockHeight(t) === 1 && simpleBlock(t); }

  // Поставить блок
  set(x, y, z, type) {
    if (!this.inside(x, y, z)) return;
    const i = this.idx(x, y, z);
    this.data[i] = type;
    if (this.changed) this.changed.add(i); // с начала матча: какие клетки менялись (для возвращения в бой, resume.js)
    this.markDirty(x, y, z);
    if (this.onSet) this.onSet(x, z); // миникарта: перерисовать этот столбец (minimap.js)
  }

  // Поставить блок по номеру клетки (номер — как в idx)
  setIdx(i, type) {
    const x = i % WORLD.X, t = (i - x) / WORLD.X, z = t % WORLD.Z;
    this.set(x, (t - z) / WORLD.Z, z, type);
  }
  // Что поменялось с начала матча: [номер, блок, номер, блок, …]
  diff() {
    const out = [];
    if (this.changed) for (const i of this.changed) out.push(i, this.data[i]);
    return out;
  }

  markDirty(x, y, z) {
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK), cz = Math.floor(z / CHUNK);
    this.dirty.add(`${cx},${cy},${cz}`);
    // блок на краю куска — соседний кусок тоже надо обновить (там могла открыться грань)
    const lx = x % CHUNK, ly = y % CHUNK, lz = z % CHUNK;
    if (lx === 0) this.dirty.add(`${cx - 1},${cy},${cz}`);
    if (lx === CHUNK - 1) this.dirty.add(`${cx + 1},${cy},${cz}`);
    if (ly === 0) this.dirty.add(`${cx},${cy - 1},${cz}`);
    if (ly === CHUNK - 1) this.dirty.add(`${cx},${cy + 1},${cz}`);
    if (lz === 0) this.dirty.add(`${cx},${cy},${cz - 1}`);
    if (lz === CHUNK - 1) this.dirty.add(`${cx},${cy},${cz + 1}`);
  }

  // Сменить размер мира (v0.80: у «Окопов» карта длиннее — сзади тыл; у «Большой Токмачки» шире — 96).
  // Старые куски убираем, массив блоков — новый.
  resize(z, x = FIELD_X) {
    if (WORLD.Z === z && WORLD.X === x) return;
    for (const key in this.meshes) { const m = this.meshes[key]; this.group.remove(m); m.geometry.dispose(); }
    this.meshes = {};
    this.dirty.clear();
    WORLD.Z = z; WORLD.X = x;
    this.data = new Uint8Array(WORLD.X * WORLD.Y * WORLD.Z);
  }

  // Очистить весь мир
  clear() {
    this.data.fill(0);
    for (let cy = 0; cy < Math.ceil(WORLD.Y / CHUNK); cy++)
      for (let cz = 0; cz < Math.ceil(WORLD.Z / CHUNK); cz++)
        for (let cx = 0; cx < Math.ceil(WORLD.X / CHUNK); cx++) this.dirty.add(`${cx},${cy},${cz}`);
  }

  // Перерисовать изменившиеся куски (вызывается каждый кадр)
  update() {
    for (const key of this.dirty) {
      const [cx, cy, cz] = key.split(',').map(Number);
      if (cx < 0 || cy < 0 || cz < 0 || cx * CHUNK >= WORLD.X || cy * CHUNK >= WORLD.Y || cz * CHUNK >= WORLD.Z) continue;
      this.buildChunk(cx, cy, cz, key);
    }
    this.dirty.clear();
  }

  buildChunk(cx, cy, cz, key) {
    const pos = [], uv = [], col = [], ind = [];
    const atlasW = TILE_NAMES.length;
    const eps = 0.001; // крошечный отступ, чтобы на краях не «проступали» соседние плитки

    for (let y = cy * CHUNK; y < Math.min(WORLD.Y, (cy + 1) * CHUNK); y++)
      for (let z = cz * CHUNK; z < Math.min(WORLD.Z, (cz + 1) * CHUNK); z++)
        for (let x = cx * CHUNK; x < Math.min(WORLD.X, (cx + 1) * CHUNK); x++) {
          const t = this.data[this.idx(x, y, z)];
          if (t === B.AIR) continue;
          const def = BLOCKS[t];
          if (def.hidden) continue; // чаща по краю — невидимая (вместо неё виден лес, forest.js)
          if (def.cross) { this.meshCross(x, y, z, t, pos, uv, col, ind); continue; }
          if (!simpleBlock(t)) { this.meshBoxes(x, y, z, t, pos, uv, col, ind); continue; }
          const h = blockHeight(t);
          for (const f of FACES) {
            const nx = x + f.n[0], ny = y + f.n[1], nz = z + f.n[2];
            // грань закрыта полным соседом — не рисуем (верх невысокого блока видно всегда)
            if (this.full(nx, ny, nz) && !(f.n[1] === 1 && h < 1)) continue;
            const isSide = f.n[1] === 0;

            const tile = TILE_INDEX[def.tiles[f.side]];
            const u0 = (tile + eps) / atlasW, u1 = (tile + 1 - eps) / atlasW;
            const base = pos.length / 3;
            const ao = [];
            // две оси «вдоль» грани
            const axis = f.n[0] ? 0 : f.n[1] ? 1 : 2;
            const t1 = (axis + 1) % 3, t2 = (axis + 2) % 3;

            for (let k = 0; k < 4; k++) {
              const c = f.c[k];
              pos.push(x + c[0], y + c[1] * h, z + c[2]);
              // у невысокого блока на боках берём нижнюю часть картинки, а не сплющиваем её
              const vTop = isSide ? h : 1;
              uv.push(FACE_UV[k][0] ? u1 : u0, FACE_UV[k][1] ? vTop - eps : eps);
              // затенение угла: смотрим на 3 соседних блока возле этого угла
              const o = [nx, ny, nz];
              const s1 = c[t1] ? 1 : -1, s2 = c[t2] ? 1 : -1;
              const a = [...o]; a[t1] += s1;
              const b = [...o]; b[t2] += s2;
              const d = [...o]; d[t1] += s1; d[t2] += s2;
              const side1 = this.full(a[0], a[1], a[2]) ? 1 : 0;
              const side2 = this.full(b[0], b[1], b[2]) ? 1 : 0;
              const corner = this.full(d[0], d[1], d[2]) ? 1 : 0;
              const level = side1 && side2 ? 0 : 3 - (side1 + side2 + corner);
              ao.push(level);
              const light = f.light * AO_LEVELS[level];
              col.push(light, light, light);
            }
            // диагональ квадрата выбираем так, чтобы тени не «ломались»
            if (ao[0] + ao[2] < ao[1] + ao[3]) ind.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
            else ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }

    const old = this.meshes[key];
    if (old) { this.group.remove(old); old.geometry.dispose(); delete this.meshes[key]; }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(ind);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.material);
    this.meshes[key] = mesh;
    this.group.add(mesh);
  }

  // Блок из нескольких коробок (ступенька): рисуем каждую коробку, без затенения углов.
  // Грань на краю клетки, закрытую полным соседом, не рисуем; низ верхней коробки лежит на нижней — тоже.
  meshBoxes(x, y, z, t, pos, uv, col, ind) {
    const def = BLOCKS[t], atlasW = TILE_NAMES.length, eps = 0.001;
    for (const b of blockBoxes(t)) {
      const lo = [b[0], b[1], b[2]], hi = [b[3], b[4], b[5]];
      for (const f of FACES) {
        const axis = f.n[0] ? 0 : f.n[1] ? 1 : 2, dir = f.n[axis];
        if (dir < 0 && axis === 1 && lo[1] > 0) continue;                       // низ верхней половинки — внутри
        const onEdge = dir > 0 ? hi[axis] === 1 : lo[axis] === 0;
        if (onEdge && this.full(x + f.n[0], y + f.n[1], z + f.n[2])) continue;
        const tile = TILE_INDEX[def.tiles[f.side]];
        const base = pos.length / 3;
        // по горизонтали картинка — по второй оси грани, по вертикали — по высоте (бок) или по z (верх/низ)
        const ua = axis === 0 ? 2 : 0, va = axis === 1 ? 2 : 1;
        for (let k = 0; k < 4; k++) {
          const c = f.c[k];
          const p = [0, 1, 2].map((a) => (c[a] ? hi[a] : lo[a]));
          pos.push(x + p[0], y + p[1], z + p[2]);
          const u = Math.min(1 - eps, Math.max(eps, p[ua])), v = Math.min(1 - eps, Math.max(eps, p[va]));
          uv.push((tile + u) / atlasW, v);
          col.push(f.light, f.light, f.light);
        }
        ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
  }

  // Блок-крест (колючая проволока): две картинки накрест по диагоналям клетки, каждая с двух сторон
  meshCross(x, y, z, t, pos, uv, col, ind) {
    const tile = TILE_INDEX[BLOCKS[t].tiles[1]], atlasW = TILE_NAMES.length, eps = 0.001;
    const u0 = (tile + eps) / atlasW, u1 = (tile + 1 - eps) / atlasW;
    const quads = [[[0.05, 0.05], [0.95, 0.95]], [[0.05, 0.95], [0.95, 0.05]]];
    for (const [[ax, az], [bx, bz]] of quads) for (const flip of [false, true]) {
      const base = pos.length / 3;
      const pts = flip ? [[bx, 0, bz], [ax, 0, az], [ax, 1, az], [bx, 1, bz]] : [[ax, 0, az], [bx, 0, bz], [bx, 1, bz], [ax, 1, az]];
      pts.forEach((pt, k) => {
        pos.push(x + pt[0], y + pt[1], z + pt[2]);
        uv.push(k === 1 || k === 2 ? u1 : u0, k >= 2 ? 1 - eps : eps);
        col.push(0.85, 0.85, 0.85);
      });
      ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  // Луч из глаз: на какой блок смотрим? (алгоритм «шагания по клеткам»)
  // Возвращает {x,y,z, nx,ny,nz, dist} или null. n — сторона, в которую попали.
  // Проходимые блоки (проволоку) луч пролетает насквозь; pass = true — останавливается и на них (чтобы ломать рукой)
  raycast(origin, dir, maxDist, pass = false) {
    let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
    const stepX = Math.sign(dir.x), stepY = Math.sign(dir.y), stepZ = Math.sign(dir.z);
    const tDeltaX = stepX ? Math.abs(1 / dir.x) : Infinity;
    const tDeltaY = stepY ? Math.abs(1 / dir.y) : Infinity;
    const tDeltaZ = stepZ ? Math.abs(1 / dir.z) : Infinity;
    let tMaxX = stepX > 0 ? (x + 1 - origin.x) * tDeltaX : stepX < 0 ? (origin.x - x) * tDeltaX : Infinity;
    let tMaxY = stepY > 0 ? (y + 1 - origin.y) * tDeltaY : stepY < 0 ? (origin.y - y) * tDeltaY : Infinity;
    let tMaxZ = stepZ > 0 ? (z + 1 - origin.z) * tDeltaZ : stepZ < 0 ? (origin.z - z) * tDeltaZ : Infinity;
    let nx = 0, ny = 0, nz = 0, t = 0;
    while (t <= maxDist) {
      const bt = this.get(x, y, z);
      if (bt !== B.AIR && !BLOCKS[bt].hidden) { // сквозь чащу луч проходит: пули улетают в лес, к ней нельзя пристроить блок
        if (this.full(x, y, z) || (pass && passBlock(bt))) return { x, y, z, nx, ny, nz, dist: t };
        // невысокий блок или ступенька: луч мог пройти над ним — проверяем каждую коробку, берём ближнюю
        let hit = null;
        for (const b of blockBoxes(bt)) {
          const h2 = rayBox(origin, dir, x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]);
          if (h2 && (!hit || h2.dist < hit.dist)) hit = h2;
        }
        if (hit && hit.dist <= maxDist) return { x, y, z, nx: hit.n[0], ny: hit.n[1], nz: hit.n[2], dist: hit.dist };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) { x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0; }
      else if (tMaxY < tMaxZ) { y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0; }
      else { z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ; }
    }
    return null;
  }
}
