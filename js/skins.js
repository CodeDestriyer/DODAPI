// ============================================================
// skins.js — СКИНЫ (v1.59; сделаны в чужой копии v1.54 по просьбе владельца «скины на всё, перчатки и нож-бабочку»,
// перенесены в v1.59 без ножа — нож убран из игры в v1.58). Окраски пистолета, АК и РПГ, перчатки.
// Выбираются в меню кнопкой «Скины» (окно SkinsUI ниже), запоминаются (localStorage nk_skins),
// соперник их видит (едут в hello.sk / start.hostSkins). На бой не влияют — только картинка.
// Окраска — узор, нарисованный кодом на холсте 32×32 (как камуфляж в textures.js), чужих картинок нет.
// Новая окраска: строка в PAINTS + рисовалка в PAINT_DRAW. Новые перчатки: GLOVES + GLOVE_DRAW.
// ============================================================

const Skins = {
  PAINTS: [['std', 'Заводской'], ['gold', 'Золото'], ['tiger', 'Тигр'], ['winter', 'Зима'], ['forest', 'Лес'],
           ['carbon', 'Карбон'], ['neon', 'Неон'], ['blood', 'Кровь'], ['ocean', 'Океан']],
  GLOVES: [['none', 'Без перчаток'], ['tactical', 'Тактические'], ['leather', 'Кожаные'], ['winter', 'Зимние'], ['sport', 'Спортивные']],
  GLOVE_CUFF: { tactical: 0x18191a, leather: 0x3f2614, winter: 0xa82828, sport: 0x2fbf48 }, // манжета на запястье
  // вкладки окна: что показываем и какие ряды стрелок (ключ в cur, список)
  TABS: [
    { id: 'gun', name: 'Пистолет', rows: ['gun'] },
    { id: 'ak', name: 'АК-47', rows: ['ak'] },
    { id: 'rpg', name: 'РПГ', rows: ['rpg'] },
    { id: 'gloves', name: 'Перчатки', rows: ['gloves'] },
  ],
  DEF: { gun: 'std', ak: 'std', rpg: 'std', gloves: 'none' },
  SIZE: { gun: 0.3, glove: 0.22 }, // сколько метров на один повтор узора
  cur: null,
  ver: 0, // растёт при каждой смене — рука от первого лица пересобирает модель

  listOf(key) { return key === 'gloves' ? this.GLOVES : this.PAINTS; },
  nameOf(key, id) { const r = this.listOf(key).find((x) => x[0] === id); return r ? r[1] : ''; },

  // Привести к допустимому виду (чужое по сети или старое из памяти): незнакомое — по умолчанию
  clean(o) {
    const out = {};
    for (const k in this.DEF) out[k] = o && this.listOf(k).some((x) => x[0] === o[k]) ? o[k] : this.DEF[k];
    return out;
  },
  load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('nk_skins') || 'null'); } catch (e) { saved = null; }
    this.cur = this.clean(saved);
  },
  set(key, id) {
    this.cur[key] = id;
    localStorage.setItem('nk_skins', JSON.stringify(this.cur));
    this.ver++;
  },
  flip(key, d) {
    const L = this.listOf(key), i = L.findIndex((x) => x[0] === this.cur[key]);
    this.set(key, L[(i + d + L.length) % L.length][0]);
  },

  // ---------- текстуры узоров ----------
  texCache: {},
  makeTex(name, draw) {
    if (this.texCache[name]) return this.texCache[name];
    const N = 32, c = document.createElement('canvas');
    c.width = c.height = N;
    const ctx = c.getContext('2d');
    let seed = 0; for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
    draw(ctx, N, mulberry32(seed));
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return (this.texCache[name] = tex);
  },
  paintTex(id) { return id && id !== 'std' && this.PAINT_DRAW[id] ? this.makeTex('p:' + id, this.PAINT_DRAW[id]) : null; },
  gloveTex(id) { return id && id !== 'none' && this.GLOVE_DRAW[id] ? this.makeTex('g:' + id, this.GLOVE_DRAW[id]) : null; },

  // Пятна, растущие случайными шагами (как камуфляж), бесшовно по краям
  blobs(ctx, N, rnd, color, count, steps, size = 2) {
    ctx.fillStyle = color;
    for (let b = 0; b < count; b++) {
      let x = (rnd() * N) | 0, y = (rnd() * N) | 0;
      const n = steps + ((rnd() * steps) | 0);
      for (let i = 0; i < n; i++) {
        const px = ((x % N) + N) % N, py = ((y % N) + N) % N;
        ctx.fillRect(px, py, size, size);
        if (px + size > N) ctx.fillRect(px - N, py, size, size);
        if (py + size > N) ctx.fillRect(px, py - N, size, size);
        const r = rnd();
        if (r < 0.3) x += 1; else if (r < 0.55) x -= 1; else if (r < 0.8) y += 1; else y -= 1;
      }
    }
  },

  // ---------- UV: узор одного размера на всех коробках (как camoBox) ----------
  uvShift: 0,
  uvBox(geo, size) {
    const p = geo.parameters;
    if (!p || p.width === undefined || p.depth === undefined || geo.userData.skinUV) return;
    geo.userData.skinUV = true;
    const uv = geo.attributes.uv, { width: w, height: h, depth: d } = p;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    const sh = ++this.uvShift;
    for (let f = 0; f < 6; f++) {
      for (let i = f * 4; i < f * 4 + 4; i++) {
        uv.setXY(i, uv.getX(i) * dims[f][0] / size + sh * 0.37 + f * 0.21, uv.getY(i) * dims[f][1] / size + sh * 0.61 + f * 0.13);
      }
    }
    uv.needsUpdate = true;
  },

  // Покрыть деталь узором. Тёмные детали остаются чуть темнее — модель не сливается в одно пятно
  dress(mesh, tex, size) {
    const old = mesh.material, c = old.color;
    const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; // цвет в линейном виде
    const k = Math.min(1, 0.62 + lum * 2.4);
    const M = old.isMeshLambertMaterial ? THREE.MeshLambertMaterial : THREE.MeshBasicMaterial;
    mesh.material = new M({ map: tex, color: new THREE.Color(k, k, k) });
    this.uvBox(mesh.geometry, size);
  },

  // Покрасить всю модель. Не трогаем: вспышку (прозрачная), белые точки мушки (светлые), детали с userData.np
  paintGroup(g, id, size) {
    const tex = this.paintTex(id);
    if (!tex) return;
    const list = [];
    g.traverse((o) => {
      if (!o.isMesh || o.userData.np || !o.material || !o.material.color || o.material.transparent || o.material.map) return;
      const c = o.material.color;
      if (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.75) return; // белые точки мушки (~0.8)
      list.push(o);
    });
    for (const o of list) this.dress(o, tex, size);
  },

  // Предмет из ItemMeshes.build — в окраску из набора skins
  applyItem(g, what, skins) {
    if (!what || !skins) return;
    if (what.kind === 'gun') this.paintGroup(g, skins[what.gun], this.SIZE.gun);
  },

  // Перчатка на кулак (свой от первого лица и человечек соперника)
  dressGlove(mesh, id) {
    const tex = this.gloveTex(id);
    if (!tex) return false;
    const M = mesh.material.isMeshLambertMaterial ? THREE.MeshLambertMaterial : THREE.MeshBasicMaterial;
    mesh.material = new M({ map: tex });
    this.uvBox(mesh.geometry, this.SIZE.glove);
    return true;
  },
};

// Рисовалки окрасок (ctx, N — размер холста, rnd — случайные числа с зерном)
Skins.PAINT_DRAW = {
  gold(ctx, N, rnd) {
    ctx.fillStyle = '#c99a22'; ctx.fillRect(0, 0, N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = (x + y) % 16;
      if (d < 3) { ctx.fillStyle = '#f3d870'; ctx.fillRect(x, y, 1, 1); }     // блики по диагонали
      else if (d > 12) { ctx.fillStyle = '#a07514'; ctx.fillRect(x, y, 1, 1); }
    }
    ctx.fillStyle = '#fff6c4';
    for (let i = 0; i < 14; i++) ctx.fillRect((rnd() * N) | 0, (rnd() * N) | 0, 1, 1); // искорки
  },
  tiger(ctx, N, rnd) {
    ctx.fillStyle = '#e2842c'; ctx.fillRect(0, 0, N, N);
    Skins.blobs(ctx, N, rnd, '#f2a24a', 5, 10);
    ctx.fillStyle = '#1a120c';
    for (let s = 0; s < 5; s++) {                       // волнистые чёрные полосы поперёк
      const x0 = s * N / 5 + rnd() * 3, ph = rnd() * 6;
      for (let y = 0; y < N; y++) {
        const x = Math.round(x0 + Math.sin(y * 0.39 + ph) * 2.5), w = 1 + Math.round(1.5 + Math.sin(y * 0.2 + ph * 2) * 1.3);
        for (let i = 0; i < w; i++) ctx.fillRect(((x + i) % N + N) % N, y, 1, 1);
      }
    }
  },
  winter(ctx, N, rnd) {
    ctx.fillStyle = '#e3e8ec'; ctx.fillRect(0, 0, N, N);
    Skins.blobs(ctx, N, rnd, '#aab4be', 8, 18);
    Skins.blobs(ctx, N, rnd, '#6c7884', 5, 14);
  },
  forest(ctx, N, rnd) {
    ctx.fillStyle = '#5c6b3b'; ctx.fillRect(0, 0, N, N);
    Skins.blobs(ctx, N, rnd, '#8a9056', 7, 16);
    Skins.blobs(ctx, N, rnd, '#39452a', 7, 16);
    Skins.blobs(ctx, N, rnd, '#1f2419', 4, 12);
  },
  carbon(ctx, N) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const a = ((x >> 1) + (y >> 1)) % 2;              // плетение 2×2
      ctx.fillStyle = a ? ((x & 1) ? '#2c2e33' : '#36383e') : ((y & 1) ? '#16171a' : '#1e1f23');
      ctx.fillRect(x, y, 1, 1);
    }
  },
  neon(ctx, N) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const t = ((x + y) % N) / N, tt = t < 0.5 ? t * 2 : 2 - t * 2; // туда-обратно — бесшовно
      const r = Math.round(255 - 221 * tt), g = Math.round(43 + 187 * tt), b = Math.round(214 + 41 * tt);
      ctx.fillStyle = (x % 8 === 0 || y % 8 === 0) ? '#170c2a' : `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 1, 1);
    }
  },
  blood(ctx, N, rnd) {
    ctx.fillStyle = '#5a0a0d'; ctx.fillRect(0, 0, N, N);
    Skins.blobs(ctx, N, rnd, '#9e141a', 7, 14);
    Skins.blobs(ctx, N, rnd, '#240304', 5, 10);
    ctx.fillStyle = '#c21e24';
    for (let i = 0; i < 6; i++) {                       // потёки вниз
      const x = (rnd() * N) | 0, y = (rnd() * N) | 0, len = 3 + ((rnd() * 6) | 0);
      for (let k = 0; k < len; k++) ctx.fillRect(x, (y + k) % N, 1, 1);
    }
  },
  ocean(ctx, N, rnd) {
    ctx.fillStyle = '#1c4e88'; ctx.fillRect(0, 0, N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const w = Math.sin((x / N) * Math.PI * 4 + y * 0.6);   // волны
      if (w > 0.75) { ctx.fillStyle = '#3f87c8'; ctx.fillRect(x, y, 1, 1); }
      else if (w < -0.8) { ctx.fillStyle = '#0f2d55'; ctx.fillRect(x, y, 1, 1); }
    }
    ctx.fillStyle = '#d4ecff';
    for (let i = 0; i < 10; i++) ctx.fillRect((rnd() * N) | 0, (rnd() * N) | 0, 1, 1); // пена
  },
};

// Рисовалки перчаток
Skins.GLOVE_DRAW = {
  tactical(ctx, N) {
    ctx.fillStyle = '#25272a'; ctx.fillRect(0, 0, N, N);
    ctx.fillStyle = '#3d4230';                          // накладки на костяшках
    for (let y = 2; y < N; y += 8) for (let x = 1; x < N; x += 8) ctx.fillRect(x, y, 6, 4);
    ctx.fillStyle = '#4a4d52';                          // строчка
    for (let x = 0; x < N; x += 2) { ctx.fillRect(x, 0, 1, 1); ctx.fillRect(x, 16, 1, 1); }
  },
  leather(ctx, N, rnd) {
    ctx.fillStyle = '#6b4226'; ctx.fillRect(0, 0, N, N);
    Skins.blobs(ctx, N, rnd, '#5a3720', 8, 12, 1);
    Skins.blobs(ctx, N, rnd, '#7c5030', 6, 10, 1);
    ctx.fillStyle = '#d0aa76';                          // светлая строчка
    for (let y = 0; y < N; y += 3) { ctx.fillRect(4, y, 1, 2); ctx.fillRect(27, y, 1, 2); }
  },
  winter(ctx, N) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { // вязка «ёлочкой» с красной полосой
      const v = (x + (y % 4 < 2 ? y % 2 : 1 - (y % 2))) % 2;
      ctx.fillStyle = y >= 12 && y < 16 ? (v ? '#b02c2c' : '#8f2222') : (v ? '#e8e8e2' : '#c4c8cc');
      ctx.fillRect(x, y, 1, 1);
    }
  },
  sport(ctx, N) {
    ctx.fillStyle = '#1b1d20'; ctx.fillRect(0, 0, N, N);
    for (let x = 0; x < N; x++) {                       // зелёная молния и белая полоса
      const y = 8 + Math.abs(((x % 8) - 4)) * 1.5;
      ctx.fillStyle = '#3ad457'; ctx.fillRect(x, Math.round(y), 1, 3);
      ctx.fillStyle = '#f0f0f0'; ctx.fillRect(x, 24, 1, 2);
    }
  },
};

Skins.load();


// ============================================================
// Окно «Скины» в меню: вкладки (пистолет, АК, РПГ, перчатки), крутящееся превью, стрелки ‹ ›
// ============================================================
const SkinsUI = {
  tab: 'gun',
  open_: false,

  init() {
    $('skinsBtn').onclick = () => this.open();
    $('skinsClose').onclick = () => this.close();
    $('skins').addEventListener('pointerdown', (e) => { if (e.target.id === 'skins') this.close(); }); // клик мимо окна
    addEventListener('keydown', (e) => { if (this.open_ && e.code === 'Escape') this.close(); });
    const tabs = $('skinTabs');
    for (const t of Skins.TABS) {
      const b = document.createElement('button');
      b.textContent = t.name; b.dataset.t = t.id;
      b.onclick = () => { this.tab = t.id; this.render(); };
      tabs.appendChild(b);
    }
    const cv = $('skinView');
    this.yaw = 0.6; this.dragX = null;
    cv.addEventListener('pointerdown', (e) => { this.dragX = e.clientX; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => { if (this.dragX === null) return; this.yaw += (e.clientX - this.dragX) * 0.012; this.dragX = e.clientX; });
    const up = () => { this.dragX = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  },

  open() {
    $('skins').hidden = false;
    this.open_ = true;
    if (!this.renderer) {
      const cv = $('skinView');
      this.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      this.renderer.setSize(cv.clientWidth || 420, cv.clientHeight || 260, false);
      this.scene = new THREE.Scene();
      this.scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 2.2)); // для перчаток (у предметов цвет без света)
      this.camera = new THREE.PerspectiveCamera(30, (cv.clientWidth || 420) / (cv.clientHeight || 260), 0.1, 50);
      this.camera.position.set(0, 0.25, 4.2);
      this.camera.lookAt(0, 0, 0);
      this.holder = new THREE.Group();
      this.scene.add(this.holder);
    }
    this.render();
    let last = performance.now();
    const loop = (now) => {
      if (!this.open_) return;
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      this.t += dt;
      if (this.dragX === null) this.yaw += dt * 0.5;
      this.holder.rotation.y = this.yaw;
      this.renderer.render(this.scene, this.camera);
    };
    requestAnimationFrame(loop);
  },

  close() {
    this.open_ = false;
    $('skins').hidden = true;
    Hero.rebuild(); // перчатки видно и на персонаже в меню
  },

  // Перерисовать вкладки, стрелки и превью
  render() {
    for (const b of $('skinTabs').children) b.classList.toggle('on', b.dataset.t === this.tab);
    const rows = $('skinRows');
    rows.innerHTML = '';
    const tab = Skins.TABS.find((t) => t.id === this.tab);
    for (const key of tab.rows) {
      const row = document.createElement('div');
      row.className = 'skinRow';
      const prev = document.createElement('button'), next = document.createElement('button'), name = document.createElement('b');
      prev.textContent = '‹'; next.textContent = '›';
      name.textContent = Skins.nameOf(key, Skins.cur[key]);
      prev.onclick = () => { Skins.flip(key, -1); this.render(); };
      next.onclick = () => { Skins.flip(key, 1); this.render(); };
      row.append(prev, name, next);
      rows.appendChild(row);
    }
    this.buildModel();
  },

  buildModel() {
    if (!this.holder) return;
    if (this.model) { this.holder.remove(this.model); this.model.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    let m;
    if (this.tab === 'gloves') m = this.gloveModel();
    else {
      m = ItemMeshes.build({ kind: 'gun', gun: this.tab }, Skins.cur);
      m.rotation.y = Math.PI / 2; // боком к камере
    }
    // вписать в кадр: по центру, самый длинный размер — 1.7 (длинные стволы — крупнее, 2.4)
    const wrap = new THREE.Group(); wrap.add(m);
    const b = new THREE.Box3().setFromObject(wrap), size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    const s = (this.tab === 'ak' || this.tab === 'rpg' ? 2.4 : 1.7) / Math.max(size.x, size.y, size.z, 0.01);
    m.position.sub(c);
    wrap.scale.setScalar(s);
    this.model = wrap;
    this.holder.add(wrap);
    this.t = 0;
  },

  // Рука в перчатке, как от первого лица: кулак, манжета, рукав (камуфляж команды или пальто)
  gloveModel() {
    const g = new THREE.Group(), id = Skins.cur.gloves;
    const fist = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.36), new THREE.MeshLambertMaterial({ color: 0xd9a77f }));
    fist.position.z = -0.18;
    g.add(fist);
    if (Skins.dressGlove(fist, id)) {
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.215, 0.07), new THREE.MeshLambertMaterial({ color: Skins.GLOVE_CUFF[id] }));
      cuff.position.z = -0.03; g.add(cuff);
    }
    const coat = Hero.suit === 'coat';
    const sleeve = new THREE.Mesh(camoBox(0.23, 0.23, 0.5, 1),
      new THREE.MeshLambertMaterial(coat ? { color: Avatar.COAT.cloth } : { map: camoTexture(Hero.team) }));
    sleeve.position.z = 0.25;
    g.add(sleeve);
    g.rotation.set(0.3, -Math.PI / 2, 0); // кулаком вбок
    return g;
  },
};
