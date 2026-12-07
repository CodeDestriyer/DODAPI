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
    this.placed = new Uint8Array(WORLD.X * WORLD.Y * WORLD.Z); // 1 = блок поставил игрок (его можно сломать)
    this.material = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true });
    this.meshes = {};           // ключ "cx,cy,cz" → THREE.Mesh
    this.dirty = new Set();     // какие куски надо перерисовать
    this.group = new THREE.Group();
    scene.add(this.group);
  }

  inside(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < WORLD.X && y < WORLD.Y && z < WORLD.Z; }
  idx(x, y, z) { return x + WORLD.X * (z + WORLD.Z * y); }
  get(x, y, z) { return this.inside(x, y, z) ? this.data[this.idx(x, y, z)] : B.AIR; }
  isPlaced(x, y, z) { return this.inside(x, y, z) && this.placed[this.idx(x, y, z)] === 1; }
  solid(x, y, z) { return this.get(x, y, z) !== B.AIR; }
  // Полный ли это кубик? (кровать и лавка ниже — они не закрывают соседей и не дают тени)
  full(x, y, z) { const t = this.get(x, y, z); return t !== B.AIR && blockHeight(t) === 1; }

  // Поставить блок. placed=true — его поставил игрок.
  set(x, y, z, type, placed = false) {
    if (!this.inside(x, y, z)) return;
    const i = this.idx(x, y, z);
    this.data[i] = type;
    this.placed[i] = placed && type !== B.AIR ? 1 : 0;
    this.markDirty(x, y, z);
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

  // Очистить весь мир
  clear() {
    this.data.fill(0);
    this.placed.fill(0);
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

  // Луч из глаз: на какой блок смотрим? (алгоритм «шагания по клеткам»)
  // Возвращает {x,y,z, nx,ny,nz, dist} или null. n — сторона, в которую попали.
  raycast(origin, dir, maxDist) {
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
      if (this.solid(x, y, z)) {
        const h = blockHeight(this.get(x, y, z));
        if (h === 1) return { x, y, z, nx, ny, nz, dist: t };
        const hit = rayBox(origin, dir, x, y, z, x + 1, y + h, z + 1); // невысокий блок: луч мог пройти над ним
        if (hit && hit.dist <= maxDist) return { x, y, z, nx: hit.n[0], ny: hit.n[1], nz: hit.n[2], dist: hit.dist };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) { x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0; }
      else if (tMaxY < tMaxZ) { y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0; }
      else { z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ; }
    }
    return null;
  }
}
