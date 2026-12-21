// ============================================================
// main.js — ЗАПУСК: 3D-сцена, меню, клавиши, главный цикл
// ============================================================

const App = {
  scene: null, camera: null, renderer: null, atlas: null, world: null, player: null,
  started: false,
  canvas: null,

  lock() { if (this.started && !Game.panelOpen() && Game.phase !== 'end') this.canvas.requestPointerLock(); },
};

function setupScene() {
  const canvas = $('game');
  App.canvas = canvas;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  App.renderer = renderer;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8cc4f0);
  scene.fog = new THREE.Fog(0x8cc4f0, 45, 120);
  App.hemi = new THREE.HemisphereLight(0xffffff, 0x667788, 2.2);
  scene.add(App.hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(0.5, 1, 0.3);
  scene.add(sun);
  App.sun = sun;
  App.scene = scene;

  const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 300);
  scene.add(camera); // камера в сцене — чтобы был виден предмет в руке
  App.camera = camera;

  // облака — просто плоские белые коробки высоко в небе
  const rnd = mulberry32(7);
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false });
  App.cloudMat = cloudMat;
  for (let i = 0; i < 56; i++) { // облака и над тылами «Окопов» на двоих (карта до z 288, v0.94) и над «Большой Токмачкой» (x до 96)
    const c = new THREE.Mesh(new THREE.BoxGeometry(6 + rnd() * 12, 1.5, 4 + rnd() * 10), cloudMat);
    c.position.set(-40 + rnd() * 180, 46 + rnd() * 6, -30 + rnd() * 350);
    scene.add(c);
  }

  App.atlas = buildAtlas();
  App.world = new World(scene, App.atlas);
  App.player = new LocalPlayer(App.world, camera);

  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  // пока в меню — показываем красивый облёт карты
  buildMap(App.world);
}

// ---------- Погода карты (v0.64) ----------
// «Большая Токмачка» — пасмурно (CITY); «Малая Токмачка» — свинцовое небо, низкие тучи, густой туман, блёклый мир и пепел в воздухе.
// Без карты (null) — голубое небо (облёт в меню).
function setAtmosphere(map) {
  const M = map === 'trench' ? TRENCH : map === 'field' ? CITY : null;
  const sky = M ? M.sky : 0x8cc4f0;
  App.scene.background = new THREE.Color(sky);
  App.scene.fog.color.setHex(sky);
  App.scene.fog.near = M ? M.fogNear : 45;
  App.scene.fog.far = M ? M.fogFar : 120;
  App.cloudMat.color.setHex(M ? M.clouds : 0xffffff);
  App.cloudMat.opacity = M ? M.cloudOpacity : 0.85;
  App.world.material.color.setHex(M ? M.tint : 0xffffff);
  if (Grass.material) Grass.material.color.setHex(M ? M.tint : 0xffffff);
  App.hemi.intensity = 2.2 * (M ? M.light : 1);
  App.sun.intensity = 1.2 * (M ? M.light : 1);
  Ash.set(M ? M.ash : 0);
}

// Пепел: серые хлопья медленно падают и кружатся в кубе вокруг камеры (одна точечная сетка)
const Ash = {
  pts: null, n: 0, R: 18,
  set(n) {
    if (this.pts) { App.scene.remove(this.pts); this.pts.geometry.dispose(); this.pts = null; }
    this.n = n;
    if (!n) return;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * this.R;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    this.pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9a9890, size: 0.07, transparent: true, opacity: 0.8, depthWrite: false }));
    this.pts.frustumCulled = false;
    App.scene.add(this.pts);
    this.t = 0;
  },
  // хлопья живут в координатах вокруг камеры: вылетел за куб — появляется с другой стороны
  update(dt) {
    if (!this.pts) return;
    this.t += dt;
    const a = this.pts.geometry.attributes.position.array, R = this.R, c = App.camera.position;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      a[k] += Math.sin(this.t * 0.7 + i) * 0.25 * dt + 0.35 * dt; // ветер и кружение
      a[k + 1] -= (0.5 + (i % 7) * 0.08) * dt;                    // падают
      a[k + 2] += Math.cos(this.t * 0.5 + i * 1.3) * 0.25 * dt;
      for (let j = 0; j < 3; j++) { if (a[k + j] > R) a[k + j] -= 2 * R; else if (a[k + j] < -R) a[k + j] += 2 * R; }
    }
    this.pts.position.set(Math.floor(c.x / (2 * R)) * 2 * R, Math.floor(c.y / (2 * R)) * 2 * R, Math.floor(c.z / (2 * R)) * 2 * R);
    this.pts.geometry.attributes.position.needsUpdate = true;
  },
};

// ---------- Меню ----------
function setupMenu() {
  $('version').textContent = VERSION;
  // метка файлов в index.html (BUILD) должна совпадать с VERSION — иначе после обновления у игроков останется старый кэш
  if (typeof BUILD !== 'undefined' && BUILD !== VERSION) console.error(`BUILD в index.html (${BUILD}) не равен VERSION (${VERSION}) — подними BUILD`);
  document.title = GAME_TITLE;
  $('name').value = localStorage.getItem('nk_name') || 'Игрок' + ((Math.random() * 900 + 100) | 0);
  const params = new URLSearchParams(location.search);

  // «Две вкладки (без интернета)» из меню убраны (v0.73, решение владельца). Скрытая ссылка ?local (и старая ?test) —
  // только для проверки разработчиком: связь через вкладки этого браузера (BroadcastChannel), можно одному.
  // Тестовый режим (галочка) — отдельно: всё в лавке бесплатно, монеток нет (Game.free).
  // Работает и онлайн: его включает ХОСТ, гость получает его в сообщении 'start' (поле free).
  const isLocal = params.has('local') || params.has('test');
  if (params.has('test') || params.has('free')) $('modeFree').checked = true;
  const test = () => $('modeFree').checked;
  const mode = () => (isLocal ? 'local' : 'online');
  const name = () => { const n = $('name').value.trim().slice(0, 14) || 'Игрок'; localStorage.setItem('nk_name', n); return n; };
  let joining = null; // ник гостя, пока ждём 'start' от хоста
  // экраны меню: главный (Онлайн / Офлайн) → второй экран выбранного режима (там же галочка «Тестовый режим»)
  const showScreen = (which) => { // 'online' | 'offline' | null — главный
    $('menuMain').hidden = !!which;
    $('menuSub').hidden = !which;
    $('menuOnline').hidden = which !== 'online';
    $('menuOffline').hidden = which !== 'offline';
    $('status').textContent = '';
  };
  $('goOnline').onclick = () => showScreen('online');
  $('goOffline').onclick = () => showScreen('offline');
  // карта (v0.99 — общая для онлайна и офлайна): онлайн выбирает тот, кто создаёт комнату; гость получает её в 'start'
  let mapPick = localStorage.getItem('nk_map') === 'trench' ? 'trench' : 'field';
  const mapBtns = document.querySelectorAll('#mapPick button');
  const showMap = () => mapBtns.forEach((b) => b.classList.toggle('on', b.dataset.map === mapPick));
  mapBtns.forEach((b) => (b.onclick = () => { mapPick = b.dataset.map; localStorage.setItem('nk_map', mapPick); showMap(); }));
  showMap();
  // режим (v1.60): «Кровати» или «Захват точек» — тоже решает тот, кто создаёт комнату; гость получает его в 'start'
  let goalPick = localStorage.getItem('nk_goal') === 'points' ? 'points' : 'beds';
  const goalBtns = document.querySelectorAll('#goalPick button');
  const showGoal = () => goalBtns.forEach((b) => b.classList.toggle('on', b.dataset.goal === goalPick));
  goalBtns.forEach((b) => (b.onclick = () => { goalPick = b.dataset.goal; localStorage.setItem('nk_goal', goalPick); showGoal(); }));
  showGoal();
  $('back').onclick = () => showScreen(null);
  if (params.get('join')) { $('code').value = params.get('join').toUpperCase(); showScreen('online'); } // пришёл по ссылке друга
  const busy = (text) => { $('status').textContent = text; $('create').disabled = $('join').disabled = $('back').disabled = !!text; };

  Net.on('error', (text) => {
    if (App.started) UI.fatal(text);
    else { busy(''); $('resume').disabled = $('goOnline').disabled = $('goOffline').disabled = false; $('status').textContent = text; }
  });
  Net.on('message', (from, m) => {
    if (!App.started) { // гость ещё в меню: ждём от хоста 'start' — в нём команда хоста
      if (m.t === 'start' && joining) beginAsGuest(m);
      else return;
    }
    Game.onMessage(from, m);
  });
  Net.on('join', (id) => Game.onPeerJoin(id));
  Net.on('leave', (id) => Game.onPeerLeave(id));

  // Стартовые монетки с другом (v1.13): ползунок над «Создать комнату», решает хост. Выбор запоминаем
  const cashIn = $('startCash'), cashShow = () => ($('startCashVal').textContent = cashIn.value);
  if (localStorage.getItem('nk_coins') !== null) cashIn.value = localStorage.getItem('nk_coins'); // v1.14: новый ключ — у всех снова 5000 по умолчанию
  $('startCashIco').src = itemIconURL('coin', 0);
  cashShow();
  cashIn.oninput = () => { cashShow(); localStorage.setItem('nk_coins', cashIn.value); };

  $('create').onclick = () => {
    if (mode() === 'online' && typeof Peer === 'undefined') { $('status').textContent = 'Не загрузилась библиотека PeerJS.'; return; }
    busy('Создаю комнату…');
    const n = name();
    Resume.clear(); Resume.newRid(); // новая комната — старый бой забываем
    Net.on('ready', (code) => {
      if (App.started) return; // сервер знакомств переподключился — игра уже идёт
      Game.startCash = +cashIn.value || 0; // уйдут гостю в 'start'
      startGame(n, Hero.team, test(), 'beds', mapPick, goalPick); // хост играет за ту команду, которую выбрал, на выбранной карте
      const link = location.origin + location.pathname + '?join=' + code + (mode() === 'local' ? '&local' : '');
      UI.lobby(`Код комнаты: <b>${code}</b> — ждём соперника… <button id="copyLink">Скопировать ссылку для друга</button>`);
      $('copyLink').onclick = () => { navigator.clipboard.writeText(link); UI.feed('Ссылка скопирована — отправь её другу'); };
    });
    Net.host(mode());
  };

  $('join').onclick = () => {
    const code = $('code').value.trim();
    if (code.length < 4) { $('status').textContent = 'Введи код комнаты'; return; }
    busy('Подключаюсь…');
    const n = name();
    Resume.clear(); Resume.newRid();
    Net.on('ready', () => {
      // команду решает хост: он выбрал свою, гостю достаётся другая (её узнаем из 'start')
      busy('Подключено, ждём хоста…');
      joining = n;
      Net.send(Game.helloMsg(n));
    });
    Net.join(mode(), code);
  };

  // «Вернуться в бой» (v1.54): вышел из боя с другом — карта заново, своё из браузера, мир пришлёт соперник (resume.js)
  const back = Resume.load();
  if (back && !(params.get('join') && params.get('join').toUpperCase() !== back.code)) $('resume').hidden = false;
  $('resume').onclick = () => {
    const s = Resume.load();
    if (!s) { $('resume').hidden = true; return; }
    if (s.net === 'online' && typeof Peer === 'undefined') { $('status').textContent = 'Не загрузилась библиотека PeerJS.'; return; }
    Game.startCash = s.cash0;
    const go = () => { startGame(s.name, s.team, s.free, 'beds', s.map, s.goal); Resume.apply(s); };
    if (s.host) {
      $('resume').disabled = $('goOnline').disabled = $('goOffline').disabled = true;
      $('status').textContent = 'Возвращаюсь в комнату…';
      Net.on('ready', (code) => {
        if (App.started) return;
        go();
        UI.lobby(`Код комнаты: <b>${code}</b> — ждём соперника…`);
      });
      Net.host(s.net, s.code); // тот же код — гость стучится именно туда
    } else {
      go();
      UI.lobby('Переподключаюсь…');
      Net.on('ready', () => Net.send(Game.helloMsg()));
      Net.retrying = true; // хоста может ещё не быть — стучимся, пока не ответит
      Net.join(s.net, s.code);
      Net.retry();
    }
  };

  // «Офлайн» (v0.99): та же карта, что онлайн, но вместо соперника — боты. Без комнаты и без сети — сам себе хост
  // (боты работают). Играешь за ту команду, что выбрал (v1.10), боты — бойцы другой команды на её половине и в её ангаре.
  $('solo').onclick = () => {
    Net.isHost = true;
    startGame(name(), Hero.team, test(), 'bots', mapPick, goalPick);
    Game.startMatch();
  };

  // Хост прислал 'start': берём команду, противоположную его
  function beginAsGuest(m) {
    const team = 1 - (m.hostTeam === 1 ? 1 : 0); // старые версии не шлют hostTeam — хост красный
    const wanted = Hero.team, n = joining;
    joining = null;
    startGame(n, team, !!m.free, 'beds', m.map, m.goal); // тестовый режим, карту и режим решает хост
    Net.on('ready', () => Net.send(Game.helloMsg())); // связь пропала и вернулась — представляемся снова (тот же rid)
    if (!!m.free !== test()) UI.feed(m.free ? 'Хост включил тестовый режим — всё бесплатно' : 'Хост играет без тестового режима — всё за монетки');
    const za = ['красных', 'синих'];
    if (team !== wanted) UI.feed(`За ${za[wanted]} уже играет соперник — ты за ${za[team]}`);
  }

  $('name').addEventListener('input', () => Hero.setName(name())); // name() заодно запоминает ник
  $('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('name').blur(); });
  Hero.init();
  Hero.setName(name());

  $('again').onclick = () => { Net.send(Game.startMsg()); Game.startMatch(); App.lock(); };
  $('fatalBtn').onclick = () => location.href = location.pathname;
  $('pause').onclick = () => App.lock();
  $('ordersClose').onclick = () => Soldiers.closeOrders();
  document.querySelectorAll('#orders [data-o]').forEach((b) => (b.onclick = () => Soldiers.order(b.dataset.o, !!b.dataset.all)));
}

function startGame(name, team, free, mode, map, goal) {
  $('menu').hidden = true;
  $('hud').hidden = false;
  App.started = true;
  Hero.stop();
  UI.init();
  Game.free = !!free; // тестовый режим — всё бесплатно
  Game.init(name, team, mode, map, goal); // goal — 'beds' кровати / 'points' захват точек (v1.60) // mode 'bots' — офлайн против ботов, иначе игра с другом; map — 'field' «Большая Токмачка» / 'trench' «Малая Токмачка»
  App.lock();
}

// ---------- Клавиши-действия ----------
function setupKeys() {
  addEventListener('keydown', (e) => {
    if (!App.started || e.repeat) return;
    const digit = e.code.startsWith('Digit') ? Number(e.code.slice(5)) : 0;
    if (e.code === 'KeyN') { UI.feed(Sound.toggleMute() ? 'Звук выключен' : 'Звук включён'); return; } // N — звук (v1.22: M теперь карта)
    if (Game.mapOpen) { // планшет на карте (tacmap.js): M или Esc — закрыть, B — к закупкам
      if (e.code === 'KeyM' || e.code === 'Escape') TacMap.close();
      if (e.code === 'KeyB') TacMap.setTab('shop');
      return;
    }
    if (Game.chestOpen) { // окно сундука
      if (e.code === 'Escape' || e.code === 'KeyE') UI.closeChest();
      if (digit >= 1 && digit <= INV_HOTBAR) UI.hotSwap(digit - 1);
      return;
    }
    if (Game.ordersOpen) { // окно приказов рядовому: 1–3 — этому, 4–6 — всем
      const o = ['follow', 'stay', 'clear'];
      if (digit >= 1 && digit <= 6) Soldiers.order(o[(digit - 1) % 3], digit > 3);
      if (e.code === 'Escape') Soldiers.closeOrders();
      return;
    }
    if (Game.shopOpen) {
      if (e.code.startsWith('Digit') || e.code === 'Minus' || e.code === 'Equal') { // клавиша товара — поле key в SHOP (1…9, 0, минус, «=»)
        const k = e.code === 'Minus' ? '-' : e.code === 'Equal' ? '=' : String(digit), i = SHOP.findIndex((it) => it.key === k);
        if (i >= 0) Game.buy(i);
      }
      if (e.code === 'KeyQ') UI.setShopTab(0, -1); // Q / E — вкладка левее / правее (v0.82)
      if (e.code === 'KeyE') UI.setShopTab(0, 1);
      if (e.code === 'KeyB' || e.code === 'Escape') UI.closeShop();
      if (e.code === 'KeyM') TacMap.setTab('map'); // планшет (v1.27): M — к карте
      return;
    }
    if (Drone.piloting()) return; // летим на дроне — клавиши управляют им (drone.js), а не игроком
    // вездеход: F — сесть/выйти (v1.02, решение владельца: E занята наклоном Q/E), ещё садятся ПКМ по машине
    if (e.code === 'KeyF' && Input.locked && Game.alive && Game.fighting()) { Car.toggle(); return; }
    if (Car.driving) return;      // за рулём W/A/S/D и Пробел — у машины (car.js), лавку и ячейки не трогаем
    if (e.code === 'KeyM') { TacMap.open('map'); return; } // планшет на карте (v1.26: квадрат, противник сверху)
    if (digit >= 1 && digit <= INV_HOTBAR) { Game.slot = digit - 1; UI.hud(); }
    if (e.code === 'KeyB' && Input.locked) TacMap.open('shop'); // планшет на закупках — где угодно (v1.27, торговца нет)
    if (e.code === 'KeyR' && Input.locked && Game.heldItem() && Game.heldItem().kind === 'gun') Game.reload();
  });
  addEventListener('wheel', (e) => {
    if (!Input.locked || Drone.piloting()) return;
    Game.slot = (Game.slot + (e.deltaY > 0 ? 1 : INV_HOTBAR - 1)) % INV_HOTBAR;
    UI.hud();
  }, { passive: true });
}

// ---------- Главный цикл ----------
let lastT = performance.now();
let menuAngle = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  fpsMeter(now - lastT);
  lastT = now;

  if (App.started) {
    App.player.update(dt);
    Game.update(dt);
    $('pause').hidden = Input.locked || Game.panelOpen() || Game.phase === 'end' || !$('fatal').hidden;
  } else {
    // облёт карты за меню
    menuAngle += dt * 0.08;
    // камера выше ограды (стена до y=40), иначе в меню видно только стену
    const cz = WORLD.Z / 2, cx = WORLD.X / 2; // середина карты (у «Кроватей» с v0.85 она длиннее, у «Большой Токмачки» шире)
    App.camera.position.set(cx + Math.sin(menuAngle) * (cx + 16), 62, cz + Math.cos(menuAngle) * cz * 1.15);
    App.camera.lookAt(cx, 20, cz);
  }
  App.world.update();
  Grass.update(dt);
  Ash.update(dt);
  Minimap.update(dt);
  TacMap.update(dt);
  Input.endFrame();
  App.renderer.render(App.scene, App.camera);
  // рука с предметом — поверх мира (стираем глубину), чтобы не проваливалась в блоки (v0.52)
  if (App.started) {
    const h = App.player.hand;
    h.sync();
    App.renderer.autoClear = false;
    App.renderer.clearDepth();
    App.renderer.render(h.scene, App.camera);
    App.renderer.autoClear = true;
  }
}

setupScene();
Input.init(App.canvas);
setupMenu();
setupKeys();
requestAnimationFrame(loop);
console.log(`${GAME_TITLE} ${VERSION} загружена`);

// Счётчик кадров (v0.97) — только в тестовом режиме, в левом верхнем углу: кадров в секунду и самый долгий кадр за полсекунды
let fpsN = 0, fpsT = 0, fpsMax = 0;
function fpsMeter(ms) {
  const el = $('fps');
  el.hidden = !(App.started && Game.free);
  if (el.hidden) return;
  fpsN++; fpsT += ms; fpsMax = Math.max(fpsMax, ms);
  if (fpsT < 500) return;
  const n = Soldiers.list.filter((s) => s.alive).length;
  el.textContent = `${Math.round(fpsN * 1000 / fpsT)} кадр/с · худший ${Math.round(fpsMax)} мс · бойцов ${n}`;
  fpsN = fpsT = fpsMax = 0;
}

// Проверка «потянет ли мой компьютер» (v0.97): в тестовом режиме в консоли (F12) набери DBG.stress(25) —
// у каждой кровати появится по 25 бойцов, и обе толпы пойдут в атаку на кровати друг друга. Смотри на счётчик кадров.
// Синие бойцы тоже «твои» (ими управляет твой компьютер) — только для проверки, в настоящей игре так не бывает.
function stress(n = 25) {
  if (!App.started || !Game.free) return 'Только в тестовом режиме, во время игры';
  for (let team = 0; team < 2; team++) {
    const sp = MAP.spawns[team], f = team ? -1 : 1, ctx = { ban: new Map(), dig: false, team };
    let made = 0;
    for (let r = 0; made < n && r < 60; r++) for (let c = -6; c <= 6 && made < n; c++) {
      const x = Math.floor(sp.x) + Math.round(c * 1.5), z = Math.floor(sp.z) + f * Math.round(5 + r * 1.5), y = Math.floor(sp.y);
      if (Soldiers.stand(x, y, z, ctx) !== 0) continue;
      const s = Soldiers.make(team * 100000 + (++Soldiers.seq), team, true, x + 0.5, Soldiers.floorY(x, y, z), z + 0.5);
      Soldiers.setMode(s, Game.bedStanding(1 - team) ? 'bed' : 'stay');
      made++;
    }
  }
  return `Готово: по ${n} бойцов за каждую сторону`;
}

// для отладки из консоли браузера (F12): DBG.Game, DBG.App …
window.DBG = { App, Game, Net, Input, Soldiers, Drone, Car, stress, sound: () => Sound.report() };
