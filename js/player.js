// ============================================================
// player.js — СВОЙ ИГРОК: управление, физика, предмет в руке
// ============================================================

// ---------- Клавиатура и мышь ----------
const Input = {
  keys: new Set(),
  mouseLeft: false,
  mouseLeftPressed: false,  // нажали в этом кадре
  mouseRight: false,
  mouseRightPressed: false,
  locked: false,            // мышь «захвачена» игрой
  dx: 0, dy: 0,             // движение мыши за кадр

  init(canvas) {
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || (this.locked && e.code === 'Space')) e.preventDefault();
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouseLeft = this.mouseRight = false; });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) { this.mouseLeft = true; this.mouseLeftPressed = true; }
      if (e.button === 2) { this.mouseRight = true; this.mouseRightPressed = true; }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseLeft = false; if (e.button === 2) this.mouseRight = false; });
    // Меню браузера по ПКМ («Копировать» и т.п.) запрещаем во ВСЕЙ игре, а не только на холсте:
    // ПКМ по торговцу/сундуку открывает окно прямо под курсором, и кнопку отпускаешь уже над ним.
    // Оставляем меню только в полях ввода (ник, код комнаты) — чтобы можно было вставить код.
    addEventListener('contextmenu', (e) => {
      if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
    });
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.dx += e.movementX; this.dy += e.movementY;
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) { this.mouseLeft = this.mouseRight = false; this.keys.clear(); }
    });
  },
  down(code) { return this.keys.has(code); },
  endFrame() { this.mouseLeftPressed = false; this.mouseRightPressed = false; this.dx = 0; this.dy = 0; },
};

// ---------- Физика игрока ----------
class LocalPlayer {
  constructor(world, camera) {
    this.world = world;
    this.camera = camera;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.onGround = false;
    this.sneaking = false;
    this.sprinting = false;
    this.frozen = false;   // во время отсчёта и после смерти
    this.hand = new HeldItem(camera);
    this.lean = 0;                      // наклон из-за угла (updateLean)
    this.leanOff = new THREE.Vector3(); // на сколько сдвинута голова
    this.leanPos = new THREE.Vector3(); // ноги + этот сдвиг — «где я» для ботов и соперника
  }

  // Где моё тело для чужих глаз и пуль: с наклоном — там, куда я высунулся
  bodyPos() { return this.lean ? this.leanPos : this.pos; }

  spawnAt(s) {
    this.pos.set(s.x, s.y, s.z);
    this.vel.set(0, 0, 0);
    this.yaw = s.yaw; this.pitch = 0;
  }

  // Пересекается ли тело игрока (коробка 0.6×1.8) с блоками?
  // Возвращает null или {top, bottom, x0, x1, z0, z1} — верх самого высокого и низ самого низкого мешающего куска блока,
  // и ближние грани мешающих кусков по x и z (чтобы встать вплотную). Блок — набор коробок (у ступеньки их две).
  collides(px, py, pz) {
    const hw = PLAYER.width / 2, H = PLAYER.height;
    let res = null;
    for (let y = Math.floor(py); y <= Math.floor(py + H - 0.001); y++)
      for (let z = Math.floor(pz - hw); z <= Math.floor(pz + hw - 0.001); z++)     // -0.001: блок вплотную не мешает
        for (let x = Math.floor(px - hw); x <= Math.floor(px + hw - 0.001); x++) {
          const t = this.world.get(x, y, z);
          if (t === B.AIR) continue;
          for (const b of blockBoxes(t)) {
            const bx0 = x + b[0], by0 = y + b[1], bz0 = z + b[2], bx1 = x + b[3], by1 = y + b[4], bz1 = z + b[5];
            if (py >= by1 || py + H <= by0) continue;
            if (px + hw - 0.001 <= bx0 || px - hw >= bx1 || pz + hw - 0.001 <= bz0 || pz - hw >= bz1) continue;
            if (!res) res = { top: by1, bottom: by0, x0: bx0, x1: bx1, z0: bz0, z1: bz1 };
            else {
              res.top = Math.max(res.top, by1); res.bottom = Math.min(res.bottom, by0);
              res.x0 = Math.min(res.x0, bx0); res.x1 = Math.max(res.x1, bx1);
              res.z0 = Math.min(res.z0, bz0); res.z1 = Math.max(res.z1, bz1);
            }
          }
        }
    // вездеходы тоже твёрдые (v0.86, car.js): сквозь них не пройти, на них можно стоять
    const car = Car.bodyHit(px, py, pz, hw, H);
    if (car) {
      if (!res) res = car;
      else { res.top = Math.max(res.top, car.top); res.bottom = Math.min(res.bottom, car.bottom); res.x0 = Math.min(res.x0, car.x0); res.x1 = Math.max(res.x1, car.x1); res.z0 = Math.min(res.z0, car.z0); res.z1 = Math.max(res.z1, car.z1); }
    }
    return res;
  }

  // Есть ли пол прямо под ногами (для «присел — не падаем с края»)
  groundBelow(px, py, pz) {
    const hw = PLAYER.width / 2;
    const y = Math.floor(py - 0.05);
    for (let z = Math.floor(pz - hw); z <= Math.floor(pz + hw); z++)
      for (let x = Math.floor(px - hw); x <= Math.floor(px + hw); x++) {
        const t = this.world.get(x, y, z);
        if (t === B.AIR) continue;
        for (const b of blockBoxes(t)) {
          if (px + hw < x + b[0] || px - hw > x + b[3] || pz + hw < z + b[2] || pz - hw > z + b[5]) continue;
          if (y + b[4] >= py - 0.06) return true;
        }
      }
    return false;
  }

  // Сдвинуть по одной оси и упереться в блоки
  moveAxis(axis, d) {
    if (!d) return;
    const hw = PLAYER.width / 2, H = PLAYER.height, p = this.pos;
    const before = p[axis];
    p[axis] += d;
    const hit = this.collides(p.x, p.y, p.z);
    if (!hit) {
      // присели у края — не даём сойти в пустоту
      if (this.sneaking && this.onGround && axis !== 'y' && !this.groundBelow(p.x, p.y, p.z)) p[axis] = before;
      return;
    }
    if (axis === 'y') {
      if (d < 0) { p.y = hit.top; this.onGround = true; }
      else p.y = hit.bottom - H - 0.001;
      this.vel.y = 0;
      return;
    }
    // невысокое препятствие (кровать, ступенька) — просто перешагиваем
    if (this.onGround && hit.top - p.y <= 0.6 && !this.collides(p.x, hit.top + 0.001, p.z)) { p.y = hit.top + 0.001; return; }
    // встаём вплотную к ближней грани того, во что упёрлись (у ступеньки она может быть посреди клетки)
    p[axis] = d > 0 ? hit[axis + '0'] - hw - 0.001 : hit[axis + '1'] + hw + 0.001;
    this.vel[axis] = 0;
    if (this.collides(p.x, p.y, p.z)) p[axis] = before; // на всякий случай
  }

  update(dt) {
    // ----- поворот мышью -----
    // piloting — летим на FPV-дроне (drone.js): мышь и клавиши у дрона, тело просто стоит
    const ctl = Input.locked && !this.piloting && !this.tablet; // tablet — смотришь в планшет шахеда (v1.16): мышь двигает точку на карте
    if (ctl) {
      // в бинокль (v0.84) мышь медленнее — во столько раз, во сколько приблизили, иначе прицел скачет
      const sens = 0.0022 * (this.binoc && this.aiming ? this.camera.fov / PLAYER.fov : 1);
      this.yaw -= Input.dx * sens;
      this.pitch -= Input.dy * sens;
      this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch));
    }

    // driving — сидим в вездеходе (car.js): тело ставит машина, мышь смотрит по сторонам
    if (!this.frozen && !this.driving) {
      Car.pushOut(this.pos, PLAYER.width / 2); // машина наехала — вытолкнуло вбок
      // ----- куда хотим идти -----
      let fx = 0, fz = 0;
      if (ctl) {
        if (Input.down('KeyW')) fz -= 1;
        if (Input.down('KeyS')) fz += 1;
        if (Input.down('KeyA')) fx -= 1;
        if (Input.down('KeyD')) fx += 1;
      }
      // C — присесть, Shift — бежать (бежим только вперёд и не приседая)
      this.sneaking = ctl && Input.down('KeyC');
      this.sprinting = ctl && !this.sneaking && fz < 0 && (Input.down('ShiftLeft') || Input.down('ShiftRight'));
      const len = Math.hypot(fx, fz) || 1;
      fx /= len; fz /= len;
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      if (this.aiming || this.healing) this.sprinting = false;
      // колючая проволока (v0.77): в ней еле идёшь и почти не прыгаешь (ранит — Game.wireUpdate)
      this.inWire = this.world.touches(this.pos.x, this.pos.y, this.pos.z, PLAYER.width / 2, PLAYER.height, B.WIRE);
      if (this.inWire) this.sprinting = false;
      const speed = (this.sneaking ? PLAYER.sneak : this.sprinting ? PLAYER.sprint : this.healing ? PLAYER.walk * MEDKIT.slow : this.aiming ? PLAYER.walk * 0.6 : PLAYER.walk) * (this.inWire ? WIRE.slow : 1);
      const wx = (fx * cos + fz * sin) * speed;
      const wz = (-fx * sin + fz * cos) * speed;
      // на земле слушаемся сразу, в воздухе — слабо (поэтому отбрасывание после удара работает)
      const k = Math.min(1, (this.onGround ? 14 : 2.2) * dt);
      this.vel.x += (wx - this.vel.x) * k;
      this.vel.z += (wz - this.vel.z) * k;

      if (ctl && Input.down('Space') && this.onGround) { this.vel.y = PLAYER.jump * (this.inWire ? WIRE.jump : 1); this.onGround = false; }
      this.vel.y -= PLAYER.gravity * dt;
      this.vel.y = Math.max(this.vel.y, -50);

      // двигаемся маленькими шажками, чтобы не «проскочить» сквозь блок
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(this.vel.x), Math.abs(this.vel.y), Math.abs(this.vel.z)) * dt / 0.35));
      const sdt = dt / steps;
      for (let i = 0; i < steps; i++) {
        const wasOnGround = this.onGround;
        this.onGround = false;
        this.moveAxis('y', this.vel.y * sdt);
        if (!this.onGround && wasOnGround && this.vel.y <= 0 && this.groundBelow(this.pos.x, this.pos.y, this.pos.z)) this.onGround = true;
        this.moveAxis('x', this.vel.x * sdt);
        this.moveAxis('z', this.vel.z * sdt);
      }
    }

    // камерой сейчас управляет дрон (Drone.update ставит её сам)
    if (this.piloting) { this.sprinting = false; this.lean = 0; return; }

    // ----- камера в глазах -----
    const eye = this.sneaking ? PLAYER.eyeSneak : PLAYER.eye;
    this.camera.position.set(this.pos.x, this.pos.y + eye, this.pos.z);
    this.updateLean(dt, ctl);
    // отдача: прицел подкидывает и он плавно возвращается (recoil — добавка к наклону)
    this.recoil = (this.recoil || 0) * Math.max(0, 1 - (this.recoilBack || GUN.recoilBack) * dt);
    // тряска камеры от очереди: мелкое дрожание наклона и крена, быстро затухает
    this.shake = (this.shake || 0) * Math.max(0, 1 - 12 * dt);
    const sh = this.shake > 0.0005 ? this.shake : 0;
    this.camera.rotation.set(Math.min(1.55, this.pitch + this.recoil + (Math.random() - 0.5) * sh),
      this.yaw + (Math.random() - 0.5) * sh * 0.6, (Math.random() - 0.5) * sh * 1.6 - this.lean * LEAN.roll, 'YXZ');
    if (this.frozen) this.sprinting = false;
    if (this.aiming) this.sprinting = false;
    const fov = this.aiming ? (this.aimFov || GUN.aimFov) : this.sprinting ? PLAYER.fovSprint : PLAYER.fov;
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 14);
      this.camera.updateProjectionMatrix();
    }
    this.hand.aiming = this.aiming;
    this.hand.update(dt, Math.hypot(this.vel.x, this.vel.z) * (this.onGround ? 1 : 0) * (this.aiming ? 0.25 : 1));
  }

  // Наклон из-за угла: Q — влево, E — вправо, со стволом в руке — с бедра и в прицеле (v1.07), где можно (canLean ставит game.js).
  // lean — от −1 (влево) до 1 (вправо), плавно. Голова уходит вбок, но не сквозь стену: луч вбок от глаз.
  // leanOff — на сколько реально сдвинута голова (вектор), leanPos — «где я» для ботов и соперника (ноги + этот сдвиг).
  updateLean(dt, ctl) {
    let want = 0;
    if (ctl && this.canLean && !this.frozen) {
      if (Input.down('KeyQ')) want -= 1;
      if (Input.down('KeyE')) want += 1;
    }
    this.lean += (want - this.lean) * Math.min(1, LEAN.speed * dt);
    if (Math.abs(this.lean) < 0.001) this.lean = 0;
    // вправо от взгляда: (cos yaw, 0, −sin yaw)
    const side = Math.sign(this.lean), rx = Math.cos(this.yaw) * side, rz = -Math.sin(this.yaw) * side;
    let off = Math.abs(this.lean) * LEAN.off;
    if (off > 0) { // стена сбоку — высовываемся только до неё
      const hit = this.world.raycast(this.camera.position, new THREE.Vector3(rx, 0, rz), off + LEAN.wallGap);
      if (hit) { off = Math.max(0, hit.dist - LEAN.wallGap); this.lean = side * Math.min(Math.abs(this.lean), off / LEAN.off + 0.05); }
    }
    this.leanSide = side * off; // со знаком: − влево, + вправо (шлём сопернику в 'pos')
    this.leanOff.set(rx * off, -Math.abs(this.lean) * LEAN.drop, rz * off);
    this.camera.position.add(this.leanOff);
    this.leanPos.set(this.pos.x + this.leanOff.x, this.pos.y, this.pos.z + this.leanOff.z);
  }

  eyePos() { return this.camera.position.clone(); }
  lookDir() { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion); }
}


// ---------- 3D-модели предметов (общие для своей руки и для соперника) ----------
const ItemMeshes = {
  tileMats: {},
  tileMaterial(tileName) {
    if (!this.tileMats[tileName]) {
      const c = document.createElement('canvas');
      c.width = c.height = TILE;
      c.getContext('2d').drawImage(App.atlas.canvas, TILE_INDEX[tileName] * TILE, 0, TILE, TILE, 0, 0, TILE, TILE);
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = tex.minFilter = THREE.NearestFilter;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.tileMats[tileName] = new THREE.MeshBasicMaterial({ map: tex });
    }
    return this.tileMats[tileName];
  },
  // what: {kind:'block', type} | {kind:'gun', gun: 'gun' | 'ak'} | null
  // skins (v1.59) — набор скинов (Skins.cur или соперника): окраска ствола; без него — заводской вид
  build(what, skins = null) {
    const g = this.buildBase(what);
    if (skins) Skins.applyItem(g, what, skins);
    return g;
  },
  buildBase(what) {
    const g = new THREE.Group();
    if (!what) return g;
    const basic = (c) => new THREE.MeshBasicMaterial({ color: c });
    if (what.kind === 'block') {
      const def = BLOCKS[what.type];
      const mats = [1, 1, 0, 2, 1, 1].map((s) => this.tileMaterial(def.tiles[s]));
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), mats));
    } else if (what.kind === 'gun' && what.gun === 'ak') {
      this.buildAK(g, basic);
    } else if (what.kind === 'fpv') {
      const m = Drone.buildModel(-1); // дрон в руке: держим снизу, пропеллеры стоят
      m.scale.setScalar(0.55); m.position.set(0, 0.06, -0.05);
      g.add(m);
    } else if (what.kind === 'shahed') {
      // шахед в руке (v1.16) — пульт-планшет: тёмный корпус, зелёный экран с картой, антенна
      const box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), basic(c)); m.position.set(x, y, z); g.add(m); return m; };
      const t = new THREE.Group(); g.add(t);
      const tb = (w, h, d, c, x, y, z) => { const m = box(w, h, d, c, x, y, z); g.remove(m); t.add(m); return m; };
      tb(0.3, 0.22, 0.03, 0x1e201d, 0, 0.1, 0);          // корпус
      tb(0.25, 0.17, 0.004, 0x2f5a34, 0, 0.1, -0.017);   // экран
      tb(0.2, 0.01, 0.005, 0x6fcf6a, 0, 0.13, -0.02);    // линия полёта на экране
      tb(0.02, 0.02, 0.005, 0xff5a30, 0.06, 0.07, -0.02); // точка цели
      tb(0.015, 0.12, 0.015, 0x111210, 0.13, 0.26, 0);   // антенна
    } else if (what.kind === 'binoc') {
      // бинокль (v0.84): две тёмные трубы с перемычкой, спереди линзы с синим отблеском, сзади окуляры
      const box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), basic(c)); m.position.set(x, y, z); g.add(m); return m; };
      for (const sx of [-1, 1]) {
        box(0.1, 0.1, 0.22, 0x2e3329, sx * 0.07, 0.05, 0);          // труба
        box(0.106, 0.04, 0.12, 0x23271f, sx * 0.07, 0.05, 0.01);   // резиновая накладка
        box(0.11, 0.11, 0.05, 0x1c1e1a, sx * 0.07, 0.05, -0.12);   // объектив
        box(0.07, 0.07, 0.004, 0x3d6a8a, sx * 0.07, 0.05, -0.147); // линза
        box(0.075, 0.075, 0.05, 0x151714, sx * 0.07, 0.05, 0.13);  // окуляр
      }
      box(0.06, 0.04, 0.1, 0x1c1e1a, 0, 0.06, 0.02);                // перемычка
      box(0.03, 0.04, 0.04, 0x55584f, 0, 0.09, 0.02);               // колёсико фокуса
    } else if (what.kind === 'smoke') {
      // дымовая граната (v0.84): серо-зелёный цилиндр (две коробки накрест), белая полоса, тёмная крышка, рычаг и кольцо
      const box = (w, h, d, c, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), basic(c)); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m; };
      box(0.09, 0.17, 0.09, 0x5b6048, 0, 0.02, 0);
      box(0.09, 0.17, 0.09, 0x535842, 0, 0.02, 0, Math.PI / 4);
      box(0.096, 0.025, 0.096, 0xe8e8e0, 0, 0.04, 0);               // белая полоса — «дым»
      box(0.096, 0.025, 0.096, 0xe8e8e0, 0, 0.04, 0, Math.PI / 4);
      box(0.06, 0.035, 0.06, 0x2a2c30, 0, 0.12, 0);                 // крышка-запал
      box(0.02, 0.15, 0.025, 0x8a8c88, 0.05, 0.06, 0);              // рычаг вдоль корпуса
      box(0.04, 0.04, 0.008, 0xb0b2ae, -0.04, 0.15, 0);             // кольцо чеки
    } else if (what.kind === 'frag') {
      // осколочная граната (v1.58): тёмно-оливковое «яйцо» в насечках (коробки накрест + тёмные поясы), запал, рычаг и кольцо
      const box = (w, h, d, c, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), basic(c)); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m; };
      box(0.1, 0.12, 0.1, 0x48522c, 0, 0.02, 0);
      box(0.1, 0.12, 0.1, 0x414a28, 0, 0.02, 0, Math.PI / 4);
      box(0.075, 0.16, 0.075, 0x48522c, 0, 0.02, 0, Math.PI / 8);             // вытянута сверху и снизу
      for (const y of [-0.015, 0.035]) {                                       // насечки поясом
        box(0.106, 0.008, 0.106, 0x2c321c, 0, y, 0);
        box(0.106, 0.008, 0.106, 0x2c321c, 0, y, 0, Math.PI / 4);
      }
      box(0.04, 0.04, 0.04, 0x5c5e58, 0, 0.115, 0);                            // запал
      box(0.018, 0.13, 0.024, 0x7c7e78, 0.045, 0.06, 0);                       // рычаг
      box(0.04, 0.04, 0.008, 0xb0b2ae, -0.035, 0.145, 0);                      // кольцо чеки
    } else if (what.kind === 'mine') {
      // мина (v1.35): оливковый «блин» с тёмным взрывателем сверху, держим ребром к себе
      const cyl = (r0, r1, h, c, y) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 12), basic(c)); m.position.y = y; g.add(m); return m; };
      cyl(0.11, 0.125, 0.06, 0x4a4f2e, 0);
      cyl(0.115, 0.115, 0.008, 0x3a3e24, 0.031);
      cyl(0.04, 0.04, 0.03, 0x24261f, 0.04);
      g.rotation.x = 0.6;
    } else if (what.kind === 'medkit') {
      // аптечка: оливковая сумка-коробка, белый крест на боку, ручка сверху, застёжки
      const box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), basic(c)); m.position.set(x, y, z); g.add(m); return m; };
      box(0.3, 0.2, 0.12, 0x4f5a2c, 0, 0.05, 0);            // корпус
      box(0.31, 0.03, 0.125, 0x3c4522, 0, 0.13, 0);         // крышка (кант потемнее)
      box(0.17, 0.05, 0.004, 0xf0f0ea, 0, 0.05, -0.062);    // крест на передней грани: перекладина
      box(0.05, 0.15, 0.004, 0xf0f0ea, 0, 0.05, -0.062);    //   стойка
      box(0.17, 0.05, 0.004, 0xf0f0ea, 0, 0.05, 0.062);     // и на задней
      box(0.05, 0.15, 0.004, 0xf0f0ea, 0, 0.05, 0.062);
      box(0.12, 0.03, 0.03, 0x22261a, 0, 0.17, 0);          // ручка
      box(0.03, 0.05, 0.13, 0x8a8a80, -0.1, 0.11, 0);       // застёжки
      box(0.03, 0.05, 0.13, 0x8a8a80, 0.1, 0.11, 0);
    } else if (what.kind === 'gun' && what.gun === 'rpg') {
      this.buildRPG(g, basic);
    } else if (what.kind === 'gun') {
      // пистолет: ствол смотрит вперёд (−z), рукоять вниз. Затвор, рамка, рукоять с накладками, мушка.
      const box = (w, h, d, c, x, y, z, rx = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), basic(c)); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };
      box(0.075, 0.075, 0.36, 0x2b2d31, 0, 0.06, -0.1);          // затвор
      // прицельные (v0.65, как у АК): спереди тёмная мушка с белой точкой, сзади целик с прорезью и двумя белыми точками.
      // В прицеле (ПКМ) три точки в ряд, средняя — ровно в центре экрана: туда и летит пуля (крестика со стволом нет).
      box(0.012, 0.03, 0.02, 0x111214, 0, 0.112, -0.25);        // мушка
      box(0.016, 0.012, 0.024, 0xe8e8e8, 0, 0.127, -0.25);       // белая точка на мушке
      box(0.075, 0.014, 0.03, 0x111214, 0, 0.104, 0.06);         // целик: основание поперёк затвора
      box(0.024, 0.034, 0.03, 0x111214, -0.025, 0.128, 0.06);    //   левая стоечка
      box(0.024, 0.034, 0.03, 0x111214, 0.025, 0.128, 0.06);     //   правая, между ними прорезь — в ней мушка
      box(0.01, 0.01, 0.004, 0xe8e8e8, -0.025, 0.127, 0.077);    //   белые точки на стоечках (на задней грани,
      box(0.01, 0.01, 0.004, 0xe8e8e8, 0.025, 0.127, 0.077);     //   чуть отступив — без мерцания)
      box(0.07, 0.05, 0.3, 0x3a3c41, 0, 0.0, -0.08);             // рамка
      box(0.035, 0.035, 0.05, 0x111214, 0, 0.065, -0.3);         // дуло
      box(0.065, 0.19, 0.09, 0x1c1d20, 0, -0.1, 0.02, -0.25);    // рукоять
      box(0.07, 0.12, 0.07, 0x5a3b26, 0, -0.09, 0.025, -0.25);   // деревянные накладки
      box(0.02, 0.05, 0.08, 0x1c1d20, 0, -0.04, -0.05);          // спусковая скоба
      const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.065, -0.34); g.add(muzzle);
      const flash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.16), new THREE.MeshBasicMaterial({ color: 0xffd060, transparent: true, opacity: 0.95 }));
      flash.position.z = -0.06; flash.visible = false; muzzle.add(flash);
      g.userData.muzzle = muzzle; g.userData.flash = flash;
    }
    return g;
  },

  // Автомат АК-47: ствол смотрит вперёд (−z), рукоять — там же, где у пистолета (её держит кулак).
  // Ствольная коробка из воронёного металла, деревянные приклад и цевьё, изогнутый магазин, мушка и целик.
  buildAK(g, basic) {
    const box = (w, h, d, c, x, y, z, rx = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), basic(c));
      m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m;
    };
    const METAL = 0x2a2c30, METAL_L = 0x41444b, METAL_D = 0x18191b;
    const WOOD = 0x9a5428, WOOD_D = 0x6e3818, MAG = 0x6b2e14, MAG_L = 0x84401e;
    // ствольная коробка и крышка сверху
    box(0.08, 0.1, 0.44, METAL, 0, 0.05, -0.08);
    box(0.074, 0.028, 0.4, METAL_L, 0, 0.113, -0.07);
    box(0.082, 0.012, 0.3, METAL_D, 0, 0.02, -0.06);                 // шов снизу
    box(0.04, 0.022, 0.025, METAL_L, 0.058, 0.08, -0.03);            // рукоять затвора справа
    box(0.008, 0.03, 0.16, METAL_L, 0.043, 0.06, 0.0);               // флажок переводчика
    // целик (прицельная планка) — две стоечки с прорезью
    box(0.05, 0.03, 0.08, METAL, 0, 0.14, -0.27);
    box(0.014, 0.024, 0.02, METAL_D, -0.017, 0.166, -0.29);
    box(0.014, 0.024, 0.02, METAL_D, 0.017, 0.166, -0.29);
    // цевьё: нижнее (с бороздками) и верхнее — на газовой трубке
    box(0.096, 0.085, 0.26, WOOD, 0, 0.04, -0.44);
    box(0.098, 0.012, 0.2, WOOD_D, 0, 0.055, -0.44);
    box(0.098, 0.012, 0.2, WOOD_D, 0, 0.025, -0.44);
    box(0.066, 0.05, 0.22, WOOD_D, 0, 0.115, -0.43);
    // газовая трубка, газовый блок, ствол, основание мушки, мушка, дульный тормоз
    box(0.04, 0.04, 0.12, METAL, 0, 0.115, -0.6);
    box(0.05, 0.065, 0.05, METAL, 0, 0.095, -0.68);
    box(0.034, 0.034, 0.4, METAL_D, 0, 0.06, -0.72);
    box(0.046, 0.045, 0.045, METAL, 0, 0.088, -0.84);
    box(0.012, 0.05, 0.014, METAL_D, 0, 0.13, -0.84);
    box(0.016, 0.014, 0.016, 0xe8e8e8, 0, 0.158, -0.84);             // светлая точка на мушке — видно в прицеле
    box(0.048, 0.048, 0.07, METAL_L, 0, 0.06, -0.94);
    // изогнутый магазин: три сегмента, каждый наклонён вперёд сильнее, на каждом — рёбрышко
    [[-0.04, -0.15, 0.12], [-0.125, -0.175, 0.34], [-0.2, -0.22, 0.56]].forEach(([y, z, rx]) => {
      box(0.06, 0.1, 0.1, MAG, 0, y, z, rx);
      box(0.064, 0.05, 0.02, MAG_L, 0, y, z - 0.02, rx);
    });
    // спусковая скоба, пистолетная рукоять, приклад с затыльником
    box(0.02, 0.015, 0.1, METAL, 0, -0.03, -0.02);
    box(0.02, 0.05, 0.015, METAL, 0, -0.01, -0.07);
    box(0.064, 0.17, 0.08, WOOD_D, 0, -0.1, 0.05, -0.3);
    // приклад — в прицеле прячем (он у щеки, его не видно, а иначе закрывает пол-экрана)
    g.userData.stock = [
      box(0.07, 0.11, 0.38, WOOD, 0, 0.01, 0.33, 0.12),
      box(0.072, 0.02, 0.3, WOOD_D, 0, 0.05, 0.31, 0.12),
      box(0.076, 0.13, 0.025, METAL_D, 0, -0.02, 0.52, 0.12),
    ];
    // дуло и вспышка
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.06, -0.98); g.add(muzzle);
    const flash = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.17, 0.22), new THREE.MeshBasicMaterial({ color: 0xffc850, transparent: true, opacity: 0.95 }));
    flash.position.z = -0.08; flash.visible = false; muzzle.add(flash);
    g.userData.muzzle = muzzle; g.userData.flash = flash;
  },
};

ItemMeshes.buildRPG = function (g, basic) {
  // РПГ (v0.40): восьмигранная оливковая труба, деревянная накладка посередине, сзади раструб,
  // спереди ракета с тёмной боеголовкой. Снизу две рукояти: задняя — для правой руки (здесь начало координат),
  // передняя — для левой (GUN_HOLD.rpg.left). Слева сверху — оптический прицел на кронштейне, через него и целимся.
  // Ствол смотрит вперёд (−z), как у АК.
  const box = (w, h, d, c, x, y, z, rx = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), basic(c));
    m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); return m;
  };
  const TUBE = 0x55602f, TUBE_D = 0x3f4823, TUBE_L = 0x6b7840, METAL = 0x2a2c30, METAL_L = 0x41444b, WOOD = 0x8a4a22, WOOD_D = 0x6e3818;
  const TY = 0.11; // высота оси трубы над рукоятью
  // труба: две коробки (вторая повёрнута на 45°) — получается восьмигранник
  box(0.11, 0.11, 0.9, TUBE, 0, TY, -0.05);
  box(0.11, 0.11, 0.9, TUBE_D, 0, TY, -0.05, 0, Math.PI / 4);
  box(0.06, 0.012, 0.9, TUBE_L, 0, TY + 0.058, -0.05);     // блик сверху
  // деревянная накладка (чтобы не обжечь руки) и хомуты
  box(0.14, 0.14, 0.24, WOOD, 0, TY, -0.13);
  box(0.145, 0.03, 0.24, WOOD_D, 0, TY + 0.03, -0.13);
  box(0.13, 0.13, 0.03, METAL, 0, TY, -0.27);
  box(0.13, 0.13, 0.03, METAL, 0, TY, 0.01);
  // раструб сзади
  box(0.16, 0.16, 0.1, TUBE_D, 0, TY, 0.39);
  box(0.16, 0.16, 0.1, TUBE, 0, TY, 0.39, 0, Math.PI / 4);
  // рукояти и спуск
  box(0.06, 0.17, 0.08, WOOD_D, 0, -0.02, 0.02, -0.25);      // задняя (правая рука)
  box(0.06, 0.15, 0.07, WOOD_D, 0, -0.01, -0.42, -0.1);      // передняя (левая рука)
  box(0.02, 0.05, 0.02, METAL, 0, 0.04, -0.06);              // спусковой крючок
  box(0.02, 0.015, 0.12, METAL, 0, 0.01, -0.07);             // скоба
  // открытый прицел слева на двух кронштейнах (как мушка и целик у АК — сквозь них видно, куда целишься):
  // сзади целик — две стоечки с прорезью, спереди мушка с белой точкой. В прицеле (ПКМ) точка — ровно в центре экрана.
  box(0.11, 0.02, 0.04, METAL, -0.105, TY + 0.06, -0.04);       // задний кронштейн
  box(0.012, 0.05, 0.02, METAL, -0.18, TY + 0.09, -0.04);       // целик: левая стоечка
  box(0.012, 0.05, 0.02, METAL, -0.14, TY + 0.09, -0.04);       //        правая стоечка
  box(0.11, 0.02, 0.04, METAL, -0.105, TY + 0.06, -0.33);       // передний кронштейн
  box(0.012, 0.07, 0.012, METAL, -0.16, TY + 0.1, -0.33);       // мушка
  box(0.012, 0.012, 0.012, 0xf0f0f0, -0.16, TY + 0.136, -0.33); // белая точка на мушке
  // ракета: шейка, корпус боеголовки и конус ступеньками
  box(0.07, 0.07, 0.1, METAL, 0, TY, -0.55);
  box(0.18, 0.18, 0.16, 0x4a5a32, 0, TY, -0.67);
  box(0.18, 0.18, 0.16, 0x3f4f2a, 0, TY, -0.67, 0, Math.PI / 4);
  box(0.13, 0.13, 0.08, 0x3a4628, 0, TY, -0.78);
  box(0.08, 0.08, 0.07, METAL, 0, TY, -0.85);
  box(0.035, 0.035, 0.06, 0x18191b, 0, TY, -0.91);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, TY, -0.94); g.add(muzzle);
  const flash = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.3), new THREE.MeshBasicMaterial({ color: 0xffc850, transparent: true, opacity: 0.95 }));
  flash.position.z = -0.1; flash.visible = false; muzzle.add(flash);
  g.userData.muzzle = muzzle; g.userData.flash = flash;
};

// Где держать ствол в кадре: hip — с бедра, ads — в прицеле (ПКМ), [x, y, z]; y у hip — добавка к HAND_Y.
// tilt — наклон в прицеле (у пистолета чуть видно затвор сверху), kick — сила рывка в руке.
const GUN_HOLD = {
  gun: { hip: [0.3, 0.03, -0.68], ads: [0, -0.185, -0.9], tilt: 0 },
  ak:  { hip: [0.2, -0.03, -0.72], ads: [0, -0.207, -0.62], tilt: 0, left: [-0.02, -0.04, -0.45] },
  // РПГ (v0.40): труба лежит на правом плече — задний раструб уходит за камеру, видно бок трубы и боеголовку впереди.
  // В прицеле белая точка мушки (слева от трубы) — ровно в центре экрана. Левая рука держит трубу спереди (left — где кулак,
  // leftTo — куда уходит локоть), кулаки не прячем.
  rpg: { hip: [0.28, 0.04, -0.38], ads: [0.12, -0.274, -0.36], tilt: 0, left: [-0.02, -0.04, -0.5], leftTo: [-0.5, -0.55, -0.15], keepFist: true },
};

// Короткая запись предмета для сети: 'b4' блок, 'g' пистолет, 'a' автомат, 'r' РПГ, 'f' FPV-дрон, 'm' аптечка, 'o' бинокль, 'd' дымовая граната, 'k' осколочная, 'n' мина, '' пусто
function itemCode(what) {
  if (!what) return '';
  if (what.kind === 'fpv') return 'f';
  if (what.kind === 'shahed') return 'h';
  if (what.kind === 'medkit') return 'm';
  if (what.kind === 'binoc') return 'o';
  if (what.kind === 'smoke') return 'd';
  if (what.kind === 'frag') return 'k';
  if (what.kind === 'mine') return 'n';
  return what.kind === 'block' ? 'b' + what.type : what.gun === 'ak' ? 'a' : what.gun === 'rpg' ? 'r' : 'g';
}
function itemFromCode(code) {
  if (!code) return null;
  if (code[0] === 'b') return { kind: 'block', type: +code.slice(1) };
  if (code[0] === 'g') return { kind: 'gun', gun: 'gun' };
  if (code[0] === 'a') return { kind: 'gun', gun: 'ak' };
  if (code[0] === 'r') return { kind: 'gun', gun: 'rpg' };
  if (code[0] === 'f') return { kind: 'fpv' };
  if (code[0] === 'h') return { kind: 'shahed' };
  if (code[0] === 'm') return { kind: 'medkit' };
  if (code[0] === 'o') return { kind: 'binoc' };
  if (code[0] === 'd') return { kind: 'smoke' };
  if (code[0] === 'k') return { kind: 'frag' };
  if (code[0] === 'n') return { kind: 'mine' };
  return null;
}

// ---------- Своя рука с предметом (вид от первого лица) ----------
const HAND_Y = -0.37; // высота руки в кадре (меньше — ниже)

class HeldItem {
  constructor(camera) {
    this.root = new THREE.Group();
    this.root.scale.setScalar(0.75);
    // v0.52: рука с предметом живёт в СВОЕЙ маленькой сцене и рисуется поверх мира (main.js: сначала мир,
    // потом стираем глубину и рисуем руку). Поэтому ствол больше не уходит в стену, когда стоишь вплотную.
    // pivot каждый кадр повторяет положение камеры (sync).
    this.camera = camera;
    this.scene = new THREE.Scene();
    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);
    this.pivot.add(this.root);
    // рука: кулак (кожа) + камуфляжный рукав (как у бойца, v0.45). Тянется из правого нижнего угла к центру.
    this.arm = new THREE.Group();
    this.root.add(this.arm);
    this.fist = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.36), new THREE.MeshBasicMaterial({ color: 0xd9a77f }));
    this.fist.position.z = 0.18;
    this.sleeve = new THREE.Mesh(camoBox(0.23, 0.23, 0.5, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.sleeve.position.z = 0.6;
    this.arm.add(this.fist, this.sleeve);
    // золотой галун на обшлаге — только в генеральском пальто (setSuit, v1.43); ребёнок рукава — прячется вместе с ним
    this.cuffMat = new THREE.MeshBasicMaterial({ color: Avatar.COAT.gold });
    this.cuff = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.05), this.cuffMat);
    this.cuff.position.z = -0.21;
    this.cuff.visible = false;
    this.sleeve.add(this.cuff);
    this.arm.rotation.set(0.35, 0.32, 0);
    // предмет держим в кулаке
    this.slot = new THREE.Group();
    this.slot.position.set(0, 0.12, 0.02);
    this.arm.add(this.slot);
    this.current = null;
    this.key = null;
    this.swingT = 1;     // 0..1 — фаза взмаха
    this.bob = 0;
  }

  // Поставить руку туда же, где камера (перед рисованием и перед расчётом дула)
  sync() {
    this.camera.updateMatrixWorld();
    this.camera.matrixWorld.decompose(this.pivot.position, this.pivot.quaternion, this.pivot.scale);
    this.pivot.updateMatrixWorld(true);
  }

  setTeam(team) { this.team = team; this.setSuit(this.suit); }

  // Перчатки из скинов (v1.59): кулак — в узор перчатки и манжета на запястье; 'none' — голая рука
  setGloves(id) {
    this.gloves = id;
    const tex = Skins.gloveTex(id), m = this.fist.material;
    m.map = tex;
    m.color.setHex(tex ? 0xffffff : 0xd9a77f);
    m.needsUpdate = true;
    Skins.uvBox(this.fist.geometry, Skins.SIZE.glove);
    if (!this.gloveCuff) {
      this.gloveCuffMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
      this.gloveCuff = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.215, 0.07), this.gloveCuffMat);
      this.gloveCuff.position.z = 0.15; // у запястья, рядом с рукавом
      this.fist.add(this.gloveCuff);
    }
    this.gloveCuff.visible = !!tex;
    if (tex) this.gloveCuffMat.color.setHex(Skins.GLOVE_CUFF[id]);
    this.key = null; // пересобрать левую руку у АК
  }

  // Рукав от первого лица — под одежду, выбранную в меню (v1.43): камуфляж команды или рукав генеральского пальто с галуном
  setSuit(suit) {
    this.suit = suit;
    const coat = suit === 'coat', m = this.sleeve.material;
    m.map = coat ? null : camoTexture(this.team || 0);
    m.color.setHex(coat ? Avatar.COAT.cloth : 0xffffff);
    m.needsUpdate = true;
    this.cuff.visible = coat;
    this.key = null; // пересобрать левую руку у АК (у неё свой галун)
  }

  show(what) {
    const key = JSON.stringify(what) + '|' + Skins.ver; // сменили скин — пересобрать
    if (key === this.key) return;
    this.key = key;
    if (this.current) this.slot.remove(this.current);
    this.current = ItemMeshes.build(what, Skins.cur);
    if (what && what.kind === 'block') this.current.rotation.set(0, 0.6, 0);
    if (what && what.kind === 'medkit') this.current.rotation.set(0, -1.1, 0); // крестом к тебе
    if (what && what.kind === 'shahed') this.current.rotation.set(-0.35, -1.1 + Math.PI, 0); // планшет шахеда — экраном к тебе
    this.gun = what && what.kind === 'gun';
    this.hold = this.gun ? GUN_HOLD[what.gun] || GUN_HOLD.gun : null;
    // у автомата левая рука держит цевьё. Делаем её как правую (та же толщина, кулак + рукав),
    // а не тонкой палкой: кулак обхватывает цевьё снизу, рука уходит вниз-влево-назад за край экрана.
    this.leftArm = null;
    if (this.gun && this.hold && this.hold.left) {
      const la = new THREE.Group();
      const grip = new THREE.Vector3(...this.hold.left), to = new THREE.Vector3(...(this.hold.leftTo || [-0.42, -0.6, -0.02])); // куда уходит локоть
      const arm = new THREE.Group();            // ось руки: +z — от кулака к локтю
      arm.position.copy(grip);
      arm.lookAt(to);
      const fist = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.26), this.fist.material);
      fist.position.z = 0.1;
      Skins.uvBox(fist.geometry, Skins.SIZE.glove);
      if (this.gloveCuff && this.gloveCuff.visible) { // манжета перчатки и на левой руке
        const gc = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.055), this.gloveCuffMat);
        gc.position.z = 0.11;
        fist.add(gc);
      }
      const sleeve = new THREE.Mesh(camoBox(0.19, 0.19, 0.5, 2), this.sleeve.material);
      sleeve.position.z = 0.47;
      if (this.suit === 'coat') { // галун и на левом обшлаге
        const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.045), this.cuffMat);
        cuff.position.z = -0.2;
        sleeve.add(cuff);
      }
      arm.add(fist, sleeve);
      la.add(arm);
      la.userData.sleeve = sleeve;
      this.current.add(la);
      this.leftArm = la;
    }
    this.slot.add(this.current);
  }

  // Выстрел: вспышка у дула и рывок руки назад-вверх (pow — сила рывка: у автомата больше)
  fire(pow = 1) { this.kickT = 1; this.kickPow = pow; this.flashT = 0.05; }
  // Где дуло (в координатах мира) — оттуда летит трассер
  muzzlePos() {
    const m = this.current && this.current.userData.muzzle;
    if (!m) return null;
    this.sync();
    return m.getWorldPosition(new THREE.Vector3());
  }

  setVisible(v) { this.root.visible = v; }

  swing() { this.swingT = 0; }

  update(dt, moveSpeed) {
    this.swingT = Math.min(1, this.swingT + dt * 4);
    this.bob += dt * moveSpeed * 2.2;
    const s = Math.sin(this.swingT * Math.PI);
    const bobY = Math.abs(Math.sin(this.bob)) * 0.035, bobX = Math.sin(this.bob) * 0.02;
    this.root.position.set(0.4 + bobX - s * 0.2, HAND_Y + bobY + s * 0.05, -0.72 - s * 0.1);
    this.root.rotation.set(-s * 0.7, s * 0.4, 0);
    // пистолет: рука вытянута вперёд, в прицеле (ПКМ) — по центру экрана, белая точка мушки ровно в центре экрана
    const gk = this.gunK = Math.max(0, Math.min(1, (this.gunK || 0) + (this.gun ? dt : -dt) * 10));
    const fr = this.free || 0; // левая рука занята зажигалкой (cigarette.js, v1.49): 0 — держит цевьё, 1 — ушла
    const ak = this.aimK = Math.max(0, Math.min(1, (this.aimK || 0) + (this.gun && this.aiming && !fr ? dt : -dt) * 9));
    this.arm.rotation.set(0.35 * (1 - gk), 0.32 * (1 - gk), 0);
    if (gk > 0) {
      this.kickT = Math.max(0, (this.kickT || 0) - dt * 9);
      const kick = Math.sin(this.kickT * Math.PI) * (1 - ak * 0.5) * (this.kickPow || 1);
      const dip = Math.sin((this.reloadK || 0) * Math.PI); // перезарядка: ствол уходит вниз и наклоняется
      // где держим: с бедра — справа внизу, в прицеле — по центру, белая точка мушки — в центре экрана (ads подобран замером, v0.65)
      const H = this.hold || GUN_HOLD.gun;
      const hx = H.hip[0] + bobX, hy = HAND_Y + H.hip[1] + bobY, hz = H.hip[2];
      const gx = hx + (H.ads[0] - hx) * ak, gy = hy + (H.ads[1] - hy) * ak, gz = hz + (H.ads[2] - hz) * ak;
      const p = this.root.position;
      p.set(p.x + (gx - p.x) * gk, p.y + (gy - p.y) * gk - dip * 0.25 + kick * 0.03, p.z + (gz - p.z) * gk + kick * 0.08);
      this.root.rotation.set(this.root.rotation.x * (1 - gk) + kick * 0.3 + dip * 0.9, this.root.rotation.y * (1 - gk), dip * 0.5);
    }
    // одной рукой (прикуриваешь): ствол опущен и завален вправо, левая рука соскальзывает с цевья вниз и прячется —
    // дальше её роль играет рука с зажигалкой (она поднимается снизу слева)
    if (this.leftArm && gk > 0 && fr > 0) {
      const p = this.root.position, r = this.root.rotation;
      p.x += 0.04 * fr; p.y -= 0.09 * fr; p.z += 0.06 * fr;
      r.x -= 0.22 * fr; r.y += 0.2 * fr; r.z -= 0.45 * fr;
    }
    if (this.leftArm) { this.leftArm.position.set(0, -0.6 * fr, 0.25 * fr); this.leftArm.visible = fr < 0.6; }
    this.sleeve.visible = ak < 0.35; // в прицеле рукав закрывал бы пол-экрана
    if (this.leftArm) this.leftArm.userData.sleeve.visible = ak < 0.35;
    const stock = this.current && this.current.userData.stock;
    if (stock) for (const m of stock) m.visible = ak < 0.6;
    this.fist.visible = !(stock && ak > 0.6) || !!(this.hold && this.hold.keepFist); // у автомата в прицеле правый кулак у самого лица — тоже прячем
    this.fist.scale.set(1 - 0.45 * gk, 1, 1 - 0.3 * gk); // с пистолетом кулак уже — обхватывает рукоять
    this.root.rotation.x += ((this.hold && this.hold.tilt) || 0) * ak; // у пистолета в прицеле чуть видно затвор сверху
    // аптечка: пока держишь ЛКМ — рука подносит её к центру экрана, к концу крышка «щёлкает» (дрожь)
    const hk = this.heal || 0;
    if (hk > 0) {
      const e = Math.min(1, hk * 3);              // за первую треть — поднесли
      const sh = hk > 0.35 ? Math.sin(hk * 60) * 0.012 : 0;
      const p = this.root.position;
      p.set(p.x + (0.12 - p.x) * e + sh, p.y + (HAND_Y + 0.12 - p.y) * e, p.z + (-0.6 - p.z) * e);
      this.root.rotation.set(-0.25 * e, 0.3 * e, 0.15 * e);
    }
    const fl = this.current && this.current.userData.flash;
    if (fl) { this.flashT = (this.flashT || 0) - dt; fl.visible = this.flashT > 0; fl.rotation.z = Math.random() * 3; }
  }
}
