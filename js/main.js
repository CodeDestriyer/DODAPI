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
  scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(0.5, 1, 0.3);
  scene.add(sun);
  App.scene = scene;

  const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 300);
  scene.add(camera); // камера в сцене — чтобы был виден предмет в руке
  App.camera = camera;

  // облака — просто плоские белые коробки высоко в небе
  const rnd = mulberry32(7);
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false });
  for (let i = 0; i < 18; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(6 + rnd() * 12, 1.5, 4 + rnd() * 10), cloudMat);
    c.position.set(-40 + rnd() * 130, 46 + rnd() * 6, -30 + rnd() * 160);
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
  $('back').onclick = () => showScreen(null);
  if (params.get('join')) { $('code').value = params.get('join').toUpperCase(); showScreen('online'); } // пришёл по ссылке друга
  const busy = (text) => { $('status').textContent = text; $('create').disabled = $('join').disabled = $('back').disabled = !!text; };

  Net.on('error', (text) => {
    if (App.started) UI.fatal(text);
    else { busy(''); $('status').textContent = text; }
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

  $('create').onclick = () => {
    if (mode() === 'online' && typeof Peer === 'undefined') { $('status').textContent = 'Не загрузилась библиотека PeerJS.'; return; }
    busy('Создаю комнату…');
    const n = name();
    Net.on('ready', (code) => {
      startGame(n, Hero.team, test()); // хост играет за ту команду, которую выбрал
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
    Net.on('ready', () => {
      // команду решает хост: он выбрал свою, гостю достаётся другая (её узнаем из 'start')
      busy('Подключено, ждём хоста…');
      joining = n;
      Net.send({ t: 'hello', name: n, team: Hero.team });
    });
    Net.join(mode(), code);
  };

  // «Офлайн» = одиночная «Зачистка»: без комнаты и без сети — сам себе хост (генераторы и террористы работают)
  $('solo').onclick = () => {
    Net.isHost = true;
    startGame(name(), 0, test(), 'hunt'); // в «Зачистке» ты всегда на красной базе — застройка террористов на синей стороне
    Game.startMatch();
  };

  // Хост прислал 'start': берём команду, противоположную его
  function beginAsGuest(m) {
    const team = 1 - (m.hostTeam === 1 ? 1 : 0); // старые версии не шлют hostTeam — хост красный
    const wanted = Hero.team, n = joining;
    joining = null;
    startGame(n, team, !!m.free); // тестовый режим решает хост
    if (!!m.free !== test()) UI.feed(m.free ? 'Хост включил тестовый режим — всё бесплатно' : 'Хост играет без тестового режима — всё за монетки');
    const za = ['красных', 'синих'];
    if (team !== wanted) UI.feed(`За ${za[wanted]} уже играет соперник — ты за ${za[team]}`);
  }

  $('name').addEventListener('input', () => Hero.setName(name())); // name() заодно запоминает ник
  $('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('name').blur(); });
  Hero.init();
  Hero.setName(name());

  $('again').onclick = () => { Net.send({ t: 'start', hostName: Game.myName, hostTeam: Game.myTeam, free: Game.free }); Game.startMatch(); App.lock(); };
  $('fatalBtn').onclick = () => location.href = location.pathname;
  $('pause').onclick = () => App.lock();
  $('shopClose').onclick = () => UI.closeShop();
  $('ordersClose').onclick = () => Soldiers.closeOrders();
  document.querySelectorAll('#orders [data-o]').forEach((b) => (b.onclick = () => Soldiers.order(b.dataset.o, !!b.dataset.all)));
}

function startGame(name, team, free, mode) {
  $('menu').hidden = true;
  $('hud').hidden = false;
  App.started = true;
  Hero.stop();
  UI.init();
  Game.free = !!free; // тестовый режим — всё бесплатно
  Game.init(name, team, mode); // mode 'hunt' — одиночная «Зачистка», иначе обычная онлайн-игра
  App.lock();
}

// ---------- Клавиши-действия ----------
function setupKeys() {
  addEventListener('keydown', (e) => {
    if (!App.started || e.repeat) return;
    const digit = e.code.startsWith('Digit') ? Number(e.code.slice(5)) : 0;
    if (Game.chestOpen) { // окно сундука
      if (e.code === 'Escape' || e.code === 'KeyE') UI.closeChest();
      if (digit >= 1 && digit <= INV_HOTBAR) UI.hotSwap(digit - 1);
      return;
    }
    if (Game.ordersOpen) { // окно приказов рядовому: 1–3 — этому, 4–6 — всем
      const o = ['follow', 'stay', thirdOrder()];
      if (digit >= 1 && digit <= 6) Soldiers.order(o[(digit - 1) % 3], digit > 3);
      if (e.code === 'Escape') Soldiers.closeOrders();
      return;
    }
    if (Game.shopOpen) {
      if (e.code.startsWith('Digit') || e.code === 'Minus' || e.code === 'Equal') { const i = SHOP_KEYS.indexOf(e.code === 'Minus' ? '-' : e.code === 'Equal' ? '=' : String(digit)); if (i >= 0 && i < SHOP.length) Game.buy(i); } // 1…9, 0, минус, «=» — по SHOP_KEYS
      if (e.code === 'KeyB' || e.code === 'Escape') UI.closeShop();
      return;
    }
    if (e.code === 'KeyM') { UI.feed(Sound.toggleMute() ? 'Звук выключен (M — включить)' : 'Звук включён'); return; }
    if (Drone.piloting()) return; // летим на дроне — клавиши управляют им (drone.js), а не игроком
    if (digit >= 1 && digit <= INV_HOTBAR) { Game.slot = digit - 1; UI.hud(); }
    if (e.code === 'KeyB' && Input.locked) UI.openShop();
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
  lastT = now;

  if (App.started) {
    App.player.update(dt);
    Game.update(dt);
    $('pause').hidden = Input.locked || Game.panelOpen() || Game.phase === 'end' || !$('fatal').hidden;
  } else {
    // облёт карты за меню
    menuAngle += dt * 0.08;
    // камера выше ограды (стена до y=40), иначе в меню видно только стену
    App.camera.position.set(24 + Math.sin(menuAngle) * 40, 62, 48 + Math.cos(menuAngle) * 55);
    App.camera.lookAt(24, 20, 48);
  }
  App.world.update();
  Grass.update(dt);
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

// для отладки из консоли браузера (F12): DBG.Game, DBG.App …
window.DBG = { App, Game, Net, Input, Soldiers, Drone };
