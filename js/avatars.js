// ============================================================
// avatars.js — КАК ВЫГЛЯДЯТ ДРУГИЕ ИГРОКИ
// Человечек из коробок: голова, тело, руки, ноги + табличка с ником.
// Позиция приходит по сети 15 раз в секунду, а мы плавно
// «доводим» человечка до неё, чтобы он не дёргался.
// ============================================================

class Avatar {
  constructor(scene, name, team) {
    this.scene = scene;
    this.team = team;
    this.root = new THREE.Group();
    const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
    const shirt = TEAMS[team].color;

    // ноги и руки крепим за «плечо/бедро», чтобы ими махать.
    // Рука = рукав цвета команды + кисть цвета кожи (так руки видно на фоне тела)
    const limb = (x, y, w, h, color, skinPart) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      const top = h * (1 - skinPart);
      const m = box(w, top, w, color);
      m.position.y = -top / 2;
      pivot.add(m);
      if (skinPart) {
        const hand = box(w * 0.92, h * skinPart, w * 0.92, 0xe0b48a);
        hand.position.y = -top - (h * skinPart) / 2;
        pivot.add(hand);
      }
      this.root.add(pivot);
      return pivot;
    };
    const sleeve = new THREE.Color(shirt).multiplyScalar(0.75).getHex(); // рукав чуть темнее тела
    this.legL = limb(-0.13, 0.75, 0.24, 0.75, 0x3b3b55, 0);
    this.legR = limb(0.13, 0.75, 0.24, 0.75, 0x3b3b55, 0);
    this.armL = limb(-0.38, 1.45, 0.22, 0.72, sleeve, 0.45);
    this.armR = limb(0.38, 1.45, 0.22, 0.72, sleeve, 0.45);
    // предмет в правой руке
    this.heldSlot = new THREE.Group();
    this.heldSlot.position.set(0, -0.66, -0.08);
    this.heldSlot.scale.setScalar(0.75);
    this.armR.add(this.heldSlot);
    this.heldCode = null;

    this.body = box(0.5, 0.7, 0.26, shirt);
    this.body.position.y = 1.1;
    this.root.add(this.body);

    this.head = new THREE.Group();
    this.head.position.y = 1.45;
    const skull = box(0.46, 0.46, 0.46, 0xe0b48a);
    skull.position.y = 0.23;
    const eyeL = box(0.08, 0.06, 0.02, 0x222222); eyeL.position.set(-0.1, 0.27, -0.235);
    const eyeR = box(0.08, 0.06, 0.02, 0x222222); eyeR.position.set(0.1, 0.27, -0.235);
    const hair = box(0.48, 0.1, 0.48, 0x4a3020); hair.position.y = 0.44;
    this.head.add(skull, eyeL, eyeR, hair);
    this.root.add(this.head);

    this.nameTag = this.makeNameTag(name, TEAMS[team].css);
    this.nameTag.position.y = 2.25;
    this.root.add(this.nameTag);

    this.target = new THREE.Vector3();
    this.targetYaw = 0;
    this.yaw = 0;
    this.walk = 0;
    this.swingT = 1;
    this.hurtT = 0;
    this.visible = true;
    this.lastPos = new THREE.Vector3();
    scene.add(this.root);
  }

  makeNameTag(text, color) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 8, 256, 48);
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text.slice(0, 14), 128, 33);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    s.scale.set(1.6, 0.4, 1);
    return s;
  }

  // Пришла новая позиция по сети
  setState(st) {
    this.target.set(st.p[0], st.p[1], st.p[2]);
    this.targetYaw = st.yaw;
    this.head.rotation.x = st.pitch * 0.8;
    this.sneak = st.sneak;
    this.setHeld(st.held || '');
    if (this.lastPos.lengthSq() === 0) { this.root.position.copy(this.target); this.lastPos.copy(this.target); }
  }

  setHeld(code) {
    if (code === this.heldCode) return;
    this.heldCode = code;
    this.heldSlot.clear();
    const what = itemFromCode(code);
    const m = ItemMeshes.build(what);
    if (what && what.kind === 'sword') m.rotation.x = -Math.PI / 2; // клинок вперёд
    this.heldSlot.add(m);
  }

  swing() { this.swingT = 0; }
  hurt() { this.hurtT = 0.3; }

  setVisible(v) { this.visible = v; this.root.visible = v; }

  update(dt) {
    const p = this.root.position;
    const k = Math.min(1, dt * 12);
    p.lerp(this.target, k);
    // угол поворачиваем по короткой дуге
    let dy = this.targetYaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * k;
    this.root.rotation.y = this.yaw;

    const moved = Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z) / Math.max(dt, 0.001);
    this.lastPos.copy(p);
    this.walk += dt * Math.min(moved, 6) * 2.4;
    const amp = Math.min(1, moved / 3) * 0.7;
    this.legL.rotation.x = Math.sin(this.walk) * amp;
    this.legR.rotation.x = -Math.sin(this.walk) * amp;
    this.armL.rotation.x = -Math.sin(this.walk) * amp;
    this.swingT = Math.min(1, this.swingT + dt * 4);
    // удар: рука взлетает вперёд-вверх и рубит наискосок к центру
    const sw = this.swingT < 1 ? Math.sin(Math.sqrt(this.swingT) * Math.PI) : 0;
    this.armR.rotation.x = Math.sin(this.walk) * amp * (1 - sw) - sw * 1.7;
    this.armR.rotation.z = sw * 0.45;
    this.body.position.y = this.sneak ? 1.02 : 1.1;
    this.body.rotation.x = this.sneak ? 0.35 : 0;

    // красная вспышка при ударе
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.root.traverse((o) => {
      if (o.isMesh && o.material.emissive) o.material.emissive.setHex(this.hurtT > 0 ? 0x880000 : 0x000000);
    });
  }

  // Попадает ли луч в коробку игрока? Возвращает расстояние или null
  rayHit(origin, dir, maxDist) {
    const p = this.root.position, hw = 0.4;
    const min = new THREE.Vector3(p.x - hw, p.y, p.z - hw);
    const max = new THREE.Vector3(p.x + hw, p.y + 1.9, p.z + hw);
    const ray = new THREE.Ray(origin, dir);
    const hit = ray.intersectBox(new THREE.Box3(min, max), new THREE.Vector3());
    if (!hit) return null;
    const d = hit.distanceTo(origin);
    return d <= maxDist ? d : null;
  }

  // Мешает ли этот игрок поставить блок в клетку (x,y,z)?
  occupies(x, y, z) {
    const p = this.target, hw = 0.3;
    return x + 1 > p.x - hw && x < p.x + hw && z + 1 > p.z - hw && z < p.z + hw && y + 1 > p.y && y < p.y + 1.8;
  }

  dispose() { this.scene.remove(this.root); }
}
