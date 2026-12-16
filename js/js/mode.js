// ============================================================
// mode.js — МОДЫ (ЧИТ-МЕНЮ) (аим, подсветка врагов, полёт, сквозь стены, бессмертие, патроны, скорость, монетки)
// Подключать последним, после main.js. Можно просто вставить в консоль браузера (F12).
// Работает офлайн, а онлайн — если хост включил галочку «Моды» (или «Тестовый режим») при создании комнаты.
// С галочкой «Моды» они есть у ОБОИХ игроков, поэтому mode.js должен быть загружен у обоих.
// ============================================================
(() => {
  if (window.Cheats) return;

  const FLY = { speed: 12, fast: 28 };   // блоков в секунду: обычный полёт и с Shift
  const RUN_MUL = 2;                     // во сколько раз быстрее бег
  const AIM = { fov: 25, range: 120 };   // аим: на сколько градусов от центра экрана ловит врага и как далеко (блоков)
  const COINS = 1000;                    // сколько монеток за нажатие

  const LIST = [
    { id: 'aim', key: 'KeyX', name: 'Аим' },
    { id: 'esp', key: 'KeyZ', name: 'Подсветка врагов' },
    { id: 'fly', key: 'KeyV', name: 'Полёт' },
    { id: 'noclip', key: 'KeyN', name: 'Сквозь стены' },
    { id: 'god', key: 'KeyG', name: 'Бессмертие' },
    { id: 'ammo', key: 'KeyJ', name: 'Бесконечные патроны' },
    { id: 'speed', key: 'KeyH', name: 'Быстрый бег' },
    { id: 'coins', key: 'KeyK', name: `+${COINS} монеток`, once: true },
  ];
  const on = { aim: false, esp: false, fly: false, noclip: false, god: false, ammo: false, speed: false };
  let agreed = false; // онлайн: хост включил «Моды», и у второго игрока они тоже есть
  const allowed = () => App.started && (Game.single() || Game.free || agreed);
  const active = (id) => on[id] && allowed();

  // ---------- Онлайн: галочка «Моды» у хоста, согласование со вторым игроком ----------
  const label = document.createElement('label'), check = document.createElement('input');
  label.className = 'freeMode'; label.style.marginBottom = '10px';
  check.type = 'checkbox'; check.id = 'modeCheats';
  check.checked = localStorage.getItem('nk_cheats') === '1';
  check.onchange = () => localStorage.setItem('nk_cheats', check.checked ? '1' : '0');
  label.append(check, ' Моды: полёт, аим, подсветка (у обоих игроков)');
  $('menuOnline').insertBefore(label, $('create'));

  const startMsg = Game.startMsg, onMessage = Game.onMessage;
  Game.startMsg = function () { return { ...startMsg.call(this), cheats: check.checked }; };
  Game.onMessage = function (from, m) {
    if (m.t === 'hello') agreed = false;                       // новый гость — ждём его ответа
    if (m.t === 'cheatsOk') {                                  // у гостя читы тоже загружены
      if (Net.isHost && check.checked) { agreed = true; UI.feed('Моды (полёт, аим, подсветка) включены у обоих игроков'); }
      return;
    }
    onMessage.call(this, from, m);
    if (m.t === 'start' && !Net.isHost) {                      // решает хост
      agreed = !!m.cheats;
      if (agreed) { Net.send({ t: 'cheatsOk' }); UI.feed('Хост включил моды (полёт, аим, подсветка) — они есть у обоих игроков'); }
    }
  };

  // ---------- Табличка слева ----------
  const box = document.createElement('div');
  box.id = 'cheats';
  box.style.cssText = 'position:fixed;left:8px;top:34%;z-index:5;font:13px monospace;color:#fff;background:rgba(0,0,0,.5);padding:6px 10px;border-radius:4px;pointer-events:none;line-height:1.6';
  document.body.appendChild(box);
  const draw = () => {
    box.replaceChildren(...LIST.map((c) => {
      const row = document.createElement('div');
      row.textContent = `[${c.key.slice(3)}] ${c.name}${c.once ? '' : on[c.id] ? ': ВКЛ' : ': выкл'}`;
      row.style.color = on[c.id] ? '#7dff7d' : '#fff';
      return row;
    }));
  };

  // Выключили «сквозь стены» внутри блока или под картой — поднимаем наверх, чтобы не застрять и не упасть в пустоту
  const unstick = () => {
    const P = App.player, p = P.pos, x = Math.floor(p.x), z = Math.floor(p.z);
    let floor = false;
    for (let y = Math.floor(p.y); y >= 0 && !floor; y--) floor = App.world.solid(x, y, z);
    if (!floor) for (let y = WORLD.Y - 1; y >= 0; y--) if (App.world.solid(x, y, z)) { p.y = y + 1; break; }
    for (let i = 0; i < 200 && P.collides(p.x, p.y, p.z); i++) p.y += 0.5;
    P.vel.set(0, 0, 0);
  };

  function toggle(id) {
    if (!allowed()) { if (App.started) UI.feed('Моды выключены: хост ставит галочку «Моды» при создании комнаты, и mode.js нужен обоим'); return; }
    if (id === 'coins') {
      if (Game.free) { UI.feed('В тестовом режиме и так всё бесплатно'); return; }
      Game.cash += COINS; UI.hud(); UI.feed(`Чит: +${COINS} монеток`);
      return;
    }
    on[id] = !on[id];
    if (id === 'noclip' && on.noclip) on.fly = true;         // без полёта провалился бы под карту
    if (id === 'fly' && !on.fly && on.noclip) { on.noclip = false; unstick(); }
    if (id === 'noclip' && !on.noclip) unstick();
    if (id === 'fly') App.player.vel.set(0, 0, 0);
    draw();
  }

  addEventListener('keydown', (e) => {
    if (e.repeat || !Input.locked || Game.panelOpen()) return;
    const c = LIST.find((x) => x.key === e.code);
    if (c) toggle(c.id);
  });

  // ---------- Враги: соперник, боты и бойцы чужой команды ----------
  // Возвращает [{ key, pos (ноги), hp, maxHp, name }]
  function enemies() {
    const list = [];
    const R = Game.remote;
    if (R && Game.remoteAlive && R.visible) list.push({ key: R, pos: R.bodyPos(), name: 'Соперник' });
    for (const m of Mobs.list) if (m.alive && m.view.alive) list.push({ key: m, pos: m.view.root.position, hp: m.hp, maxHp: MOB.hp, name: 'Враг' });
    for (const s of Soldiers.list) if (s.alive && s.team !== Game.myTeam) list.push({ key: s, pos: s.view.root.position, hp: s.hp, maxHp: s.view.maxHp, name: 'Боец' });
    return list;
  }

  // Куда целиться: голова, а если она за стеной — грудь. null — врага не видно
  function aimPoint(eye, pos) {
    for (const h of [1.62, 1.1]) {
      const to = new THREE.Vector3(pos.x, pos.y + h, pos.z), dir = to.clone().sub(eye), d = dir.length();
      if (d < 0.3) continue;
      const wall = App.world.raycast(eye, dir.divideScalar(d), d);
      if (!wall || wall.dist >= d - 0.4) return { dir, d };
    }
    return null;
  }

  // ---------- Аим: ствол в руке + зажата ЛКМ или ПКМ — прицел держится на ближайшем к центру видимом враге ----------
  let aimAt = null; // кого держим (пока кнопка зажата и его видно)
  function aimUpdate(P, dt) {
    const h = Game.heldItem(), G = h && h.kind === 'gun' ? GUNS[h.gun] : null;
    if (!G || G.rocket || !(Input.mouseLeft || Input.mouseRight) || !Game.canAct() || Car.driving) { aimAt = null; return; }
    const eye = P.eyePos(), look = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ'));
    let best = null, bestAng = AIM.fov * Math.PI / 180;
    for (const e of enemies()) {
      const a = aimPoint(eye, e.pos);
      if (!a || a.d > Math.min(AIM.range, G.range)) continue;
      const ang = e.key === aimAt ? -1 : look.angleTo(a.dir); // уже держим — не перескакиваем
      if (ang < bestAng) { bestAng = ang; best = { key: e.key, dir: a.dir }; }
    }
    aimAt = best && best.key;
    if (!best) return;
    // отдача — добавка к наклону камеры, вычитаем её (с тем же затуханием, что в player.js)
    const recoil = (P.recoil || 0) * Math.max(0, 1 - (P.recoilBack || GUN.recoilBack) * dt);
    P.yaw = Math.atan2(-best.dir.x, -best.dir.z);
    P.pitch = Math.asin(Math.max(-1, Math.min(1, best.dir.y))) - recoil;
    P.shake = 0;
    Input.dx = Input.dy = 0;
  }

  // ---------- Подсветка: рамки поверх картинки. Зелёная — врага видно, красная — он за стеной ----------
  const cv = document.createElement('canvas'), cx = cv.getContext('2d');
  cv.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none';
  App.canvas.after(cv);
  let dirty = false;
  function drawEsp() {
    const show = active('esp');
    if (!show && !dirty) return;
    if (cv.width !== innerWidth || cv.height !== innerHeight) { cv.width = innerWidth; cv.height = innerHeight; }
    cx.clearRect(0, 0, cv.width, cv.height);
    dirty = show;
    if (!show) return;
    const cam = App.camera, eye = cam.position, v = new THREE.Vector3();
    cx.font = '12px monospace'; cx.textAlign = 'center';
    for (const e of enemies()) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, behind = false;
      for (let i = 0; i < 8; i++) { // 8 углов коробки врага → рамка на экране
        v.set(e.pos.x + (i & 1 ? 0.4 : -0.4), e.pos.y + (i & 2 ? 1.95 : 0), e.pos.z + (i & 4 ? 0.4 : -0.4)).applyMatrix4(cam.matrixWorldInverse);
        if (v.z > -0.1) { behind = true; break; }
        v.applyMatrix4(cam.projectionMatrix);
        const x = (v.x + 1) / 2 * cv.width, y = (1 - v.y) / 2 * cv.height;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      if (behind || x1 < 0 || y1 < 0 || x0 > cv.width || y0 > cv.height) continue;
      const color = aimPoint(eye, e.pos) ? '#5dff5d' : '#ff4a4a', w = x1 - x0, h = y1 - y0;
      cx.lineWidth = 3; cx.strokeStyle = 'rgba(0,0,0,.6)'; cx.strokeRect(x0, y0, w, h);
      cx.lineWidth = 1.5; cx.strokeStyle = color; cx.strokeRect(x0, y0, w, h);
      if (e.hp >= 0 && e.maxHp) { // полоска здоровья слева
        const k = Math.min(1, e.hp / e.maxHp);
        cx.fillStyle = 'rgba(0,0,0,.6)'; cx.fillRect(x0 - 6, y0, 4, h);
        cx.fillStyle = '#5dff5d'; cx.fillRect(x0 - 6, y1 - h * k, 4, h * k);
      }
      const dist = Math.round(eye.distanceTo(e.pos)), text = h < 40 ? String(dist) : `${e.name} ${dist}м`; // далеко — только число
      cx.lineWidth = 3; cx.strokeStyle = 'rgba(0,0,0,.8)'; cx.strokeText(text, (x0 + x1) / 2, y0 - 5);
      cx.fillStyle = color; cx.fillText(text, (x0 + x1) / 2, y0 - 5);
    }
  }
  const render = App.renderer.render;
  App.renderer.render = function (scene, camera) { // рисуем сразу после кадра мира — рамки не отстают
    render.call(this, scene, camera);
    if (scene === App.scene) drawEsp();
  };

  // ---------- Полёт и скорость: оборачиваем физику игрока ----------
  const proto = LocalPlayer.prototype;
  const collides = proto.collides, update = proto.update;
  proto.collides = function (x, y, z) { return active('noclip') && this.flyingNow ? null : collides.call(this, x, y, z); };

  proto.update = function (dt) {
    const old = { gravity: PLAYER.gravity, walk: PLAYER.walk, sprint: PLAYER.sprint };
    this.flyingNow = active('fly') && !this.frozen && !this.driving;
    if (active('speed')) { PLAYER.walk *= RUN_MUL; PLAYER.sprint *= RUN_MUL; }
    if (this.flyingNow) {
      const ctl = Input.locked && !this.piloting, d = (k) => (ctl && Input.down(k) ? 1 : 0);
      const fx = d('KeyD') - d('KeyA'), fz = d('KeyS') - d('KeyW'), fy = d('Space') - d('KeyC');
      const v = (d('ShiftLeft') || d('ShiftRight') ? FLY.fast : FLY.speed), len = Math.hypot(fx, fz) || 1;
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      this.vel.set((fx * cos + fz * sin) / len * v, fy * v, (-fx * sin + fz * cos) / len * v);
      if (this.pos.y < 1 && this.vel.y < 0) this.vel.y = 0;   // под карту не улетаем
      this.onGround = false;                                  // чтобы Пробел не был прыжком
      PLAYER.gravity = 0;
    }
    if (active('aim')) aimUpdate(this, dt); else aimAt = null;
    try { update.call(this, dt); } finally { Object.assign(PLAYER, old); }
  };

  // ---------- Бессмертие и патроны ----------
  const die = Game.die, gameUpdate = Game.update;
  Game.die = function (...a) {
    if (active('god')) {
      this.hp = PLAYER.maxHp;
      if (App.player.pos.y < VOID_Y) App.player.spawnAt(this.spawnPoint());
      UI.hud();
      return;
    }
    return die.apply(this, a);
  };
  Game.update = function (dt) {
    if (active('ammo') && this.alive) {
      const h = this.heldItem();
      if (h && h.kind === 'gun' && this.ammo[h.gun] < GUNS[h.gun].mag) { this.ammo[h.gun] = GUNS[h.gun].mag; UI.hud(); }
    }
    gameUpdate.call(this, dt);
    if (active('god') && this.alive && this.hp < PLAYER.maxHp) { this.hp = PLAYER.maxHp; UI.hud(); }
  };

  draw();
  setInterval(() => { box.hidden = !allowed(); }, 300);
  box.hidden = !allowed();
  window.Cheats = { on, toggle };
  console.log('Читы загружены: X Z V N G J H K');
})();
