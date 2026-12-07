// ============================================================
// player.js — СВОЙ ИГРОК: управление, физика, предмет в руке
// ============================================================

// ---------- Клавиатура и мышь ----------
const Input = {
  keys: new Set(),
  mouseLeft: false,
  mouseLeftPressed: false,  // нажали в этом кадре
  mouseRightPressed: false,
  locked: false,            // мышь «захвачена» игрой
  dx: 0, dy: 0,             // движение мыши за кадр

  init(canvas) {
    addEventListener('keydown', (e) => {
      // Ctrl — присед. Не даём браузеру сделать закладку (Ctrl+D), сохранить страницу (Ctrl+S) и т.п.
      // Ctrl+W браузер запретить не даёт — от него защищает вопрос «Покинуть сайт?» (main.js)
      if (e.code === 'Tab' || (this.locked && (e.ctrlKey || e.code === 'Space'))) e.preventDefault();
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouseLeft = false; });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) { this.mouseLeft = true; this.mouseLeftPressed = true; }
      if (e.button === 2) this.mouseRightPressed = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseLeft = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.dx += e.movementX; this.dy += e.movementY;
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) { this.mouseLeft = false; this.keys.clear(); }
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
  }

  spawnAt(s) {
    this.pos.set(s.x, s.y, s.z);
    this.vel.set(0, 0, 0);
    this.yaw = s.yaw; this.pitch = 0;
  }

  // Пересекается ли тело игрока (коробка 0.6×1.8) с каким-нибудь блоком?
  collides(px, py, pz) {
    const hw = PLAYER.width / 2;
    const x0 = Math.floor(px - hw), x1 = Math.floor(px + hw);
    const y0 = Math.floor(py), y1 = Math.floor(py + PLAYER.height - 0.001);
    const z0 = Math.floor(pz - hw), z1 = Math.floor(pz + hw);
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) if (this.world.solid(x, y, z)) return true;
    return false;
  }

  // Есть ли пол прямо под ногами (для «крадучись не падаем с края»)
  groundBelow(px, py, pz) {
    const hw = PLAYER.width / 2;
    const y = Math.floor(py - 0.05);
    for (let z = Math.floor(pz - hw); z <= Math.floor(pz + hw); z++)
      for (let x = Math.floor(px - hw); x <= Math.floor(px + hw); x++) if (this.world.solid(x, y, z)) return true;
    return false;
  }

  // Сдвинуть по одной оси и упереться в блоки
  moveAxis(axis, d) {
    if (!d) return;
    const hw = PLAYER.width / 2, h = PLAYER.height, p = this.pos;
    const before = p[axis];
    p[axis] += d;
    if (!this.collides(p.x, p.y, p.z)) {
      // крадёмся по краю — не даём сойти в пустоту
      if (this.sneaking && this.onGround && axis !== 'y' && !this.groundBelow(p.x, p.y, p.z)) p[axis] = before;
      return;
    }
    if (axis === 'y') {
      if (d < 0) { p.y = Math.floor(p.y) + 1; this.onGround = true; }
      else p.y = Math.floor(p.y + h) - h - 0.001;
      this.vel.y = 0;
    } else {
      p[axis] = d > 0 ? Math.floor(p[axis] + hw) - hw - 0.001 : Math.floor(p[axis] - hw) + 1 + hw + 0.001;
      this.vel[axis] = 0;
      if (this.collides(p.x, p.y, p.z)) p[axis] = before; // на всякий случай
    }
  }

  update(dt) {
    // ----- поворот мышью -----
    if (Input.locked) {
      this.yaw -= Input.dx * 0.0022;
      this.pitch -= Input.dy * 0.0022;
      this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch));
    }

    if (!this.frozen) {
      // ----- куда хотим идти -----
      let fx = 0, fz = 0;
      if (Input.locked) {
        if (Input.down('KeyW')) fz -= 1;
        if (Input.down('KeyS')) fz += 1;
        if (Input.down('KeyA')) fx -= 1;
        if (Input.down('KeyD')) fx += 1;
      }
      // Ctrl — присесть, Shift — бежать (бежим только вперёд и не приседая)
      this.sneaking = Input.locked && (Input.down('ControlLeft') || Input.down('ControlRight'));
      this.sprinting = Input.locked && !this.sneaking && fz < 0 && (Input.down('ShiftLeft') || Input.down('ShiftRight'));
      const len = Math.hypot(fx, fz) || 1;
      fx /= len; fz /= len;
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      const speed = this.sneaking ? PLAYER.sneak : this.sprinting ? PLAYER.sprint : PLAYER.walk;
      const wx = (fx * cos + fz * sin) * speed;
      const wz = (-fx * sin + fz * cos) * speed;
      // на земле слушаемся сразу, в воздухе — слабо (поэтому отбрасывание после удара работает)
      const k = Math.min(1, (this.onGround ? 14 : 2.2) * dt);
      this.vel.x += (wx - this.vel.x) * k;
      this.vel.z += (wz - this.vel.z) * k;

      if (Input.locked && Input.down('Space') && this.onGround) { this.vel.y = PLAYER.jump; this.onGround = false; }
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

    // ----- камера в глазах -----
    const eye = this.sneaking ? PLAYER.eyeSneak : PLAYER.eye;
    this.camera.position.set(this.pos.x, this.pos.y + eye, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    if (this.frozen) this.sprinting = false;
    const fov = this.sprinting ? PLAYER.fovSprint : PLAYER.fov;
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }
    this.hand.update(dt, Math.hypot(this.vel.x, this.vel.z) * (this.onGround ? 1 : 0));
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
  // what: {kind:'sword', tier} | {kind:'block', type} | {kind:'apple'} | null
  build(what) {
    const g = new THREE.Group();
    if (!what) return g;
    const basic = (c) => new THREE.MeshBasicMaterial({ color: c });
    if (what.kind === 'block') {
      const def = BLOCKS[what.type];
      const mats = [1, 1, 0, 2, 1, 1].map((s) => this.tileMaterial(def.tiles[s]));
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), mats));
    } else if (what.kind === 'sword') {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.04), basic(SWORDS[what.tier].color));
      blade.position.y = 0.36;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.04), basic(SWORDS[what.tier].color));
      tip.position.y = 0.7;
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.07), basic(0x5a3b1e));
      guard.position.y = 0.04;
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.06), basic(0x6b4423));
      handle.position.y = -0.08;
      g.add(blade, tip, guard, handle);
    } else if (what.kind === 'apple') {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), basic(0xd43030));
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.05), basic(0x3a8a2a));
      leaf.position.y = 0.16;
      g.add(m, leaf);
    }
    return g;
  },
};

// Короткая запись предмета для сети: 's1' меч, 'b4' блок, 'a' яблоко, '' пусто
function itemCode(what) {
  if (!what) return '';
  return what.kind === 'sword' ? 's' + what.tier : what.kind === 'block' ? 'b' + what.type : 'a';
}
function itemFromCode(code) {
  if (!code) return null;
  if (code[0] === 's') return { kind: 'sword', tier: +code.slice(1) };
  if (code[0] === 'b') return { kind: 'block', type: +code.slice(1) };
  return { kind: 'apple' };
}

// ---------- Своя рука с предметом (вид от первого лица) ----------
class HeldItem {
  constructor(camera) {
    this.root = new THREE.Group();
    this.root.scale.setScalar(0.75);
    camera.add(this.root);
    // рука: кулак (кожа) + рукав цвета команды. Тянется из правого нижнего угла к центру.
    this.arm = new THREE.Group();
    this.root.add(this.arm);
    this.fist = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.36), new THREE.MeshBasicMaterial({ color: 0xd9a77f }));
    this.fist.position.z = 0.18;
    this.sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.23, 0.5), new THREE.MeshBasicMaterial({ color: 0x888888 }));
    this.sleeve.position.z = 0.6;
    this.arm.add(this.fist, this.sleeve);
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

  setTeam(team) { this.sleeve.material.color.setHex(TEAMS[team].color); }

  show(what) {
    const key = JSON.stringify(what);
    if (key === this.key) return;
    this.key = key;
    if (this.current) this.slot.remove(this.current);
    this.current = ItemMeshes.build(what);
    if (what && what.kind === 'sword') this.current.rotation.set(-0.6, 0, 0.15);
    if (what && what.kind === 'block') this.current.rotation.set(0, 0.6, 0);
    this.slot.add(this.current);
  }

  setVisible(v) { this.root.visible = v; }

  swing() { this.swingT = 0; }

  update(dt, moveSpeed) {
    this.swingT = Math.min(1, this.swingT + dt * 4);
    this.bob += dt * moveSpeed * 2.2;
    const s = Math.sin(this.swingT * Math.PI);
    const bobY = Math.abs(Math.sin(this.bob)) * 0.035, bobX = Math.sin(this.bob) * 0.02;
    this.root.position.set(0.4 + bobX - s * 0.2, -0.3 + bobY + s * 0.05, -0.72 - s * 0.1);
    this.root.rotation.set(-s * 0.7, s * 0.4, 0);
  }
}
