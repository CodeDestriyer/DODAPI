// ============================================================
// hero.js — ТВОЙ ПЕРСОНАЖ В МЕНЮ (справа от меню)
// Тот же человечек, что видит соперник (Avatar из avatars.js), над ним — поле с ником,
// в своей маленькой 3D-сцене: медленно крутится, его можно повернуть мышкой.
// Кнопки «Красные / Синие» — за кого хочешь играть (запоминается).
// Стрелки ‹ › у головы — что на голове: каска / генеральская фуражка; у глаз — что на лице: ничего / очки-авиаторы
// (запоминается, соперник видит).
// ============================================================

const Hero = {
  team: 0,          // выбранная команда: 0 — красные, 1 — синие
  HATS: ['helmet', 'cap', 'papakha', 'beret'], // что можно надеть, по порядку стрелок; новый убор — сюда и в Avatar
  FACES: ['none', 'aviators', 'mustache', 'both'], // что на лице, по порядку нижних стрелок; новое — сюда и в Avatar (v1.33)
  face: 'none',
  SUITS: ['camo', 'coat'], // одежда, по порядку стрелок у груди; новое — сюда и в Avatar (v1.41)
  suit: 'camo',     // 'camo' — камуфляж, 'coat' — генеральское пальто с медалями (соперник тоже видит)     // 'none' — ничего, 'aviators' — очки-авиаторы (соперник тоже видит)
  hat: 'helmet',    // что на голове: 'helmet' — каска, 'cap' — генеральская фуражка (соперник тоже видит)
  name: '',
  running: false,

  init() {
    const t = Number(localStorage.getItem('nk_team'));
    this.team = t === 1 ? 1 : 0;
    this.suit = this.SUITS.includes(localStorage.getItem('nk_suit')) ? localStorage.getItem('nk_suit') : 'camo';
    this.face = this.FACES.includes(localStorage.getItem('nk_face')) ? localStorage.getItem('nk_face') : 'none';
    this.hat = this.HATS.includes(localStorage.getItem('nk_hat')) ? localStorage.getItem('nk_hat') : 'helmet';

    const canvas = $('heroView');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(canvas.clientWidth || 220, canvas.clientHeight || 300, false);

    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(-0.6, 1, -0.8);
    this.scene.add(sun);
    // подставка под ногами
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.7, 0.12, 24),
      new THREE.MeshLambertMaterial({ color: 0x3a3d48 }));
    stand.position.y = -0.06;
    this.scene.add(stand);

    this.camera = new THREE.PerspectiveCamera(32, 220 / 300, 0.1, 50);
    this.camera.position.set(0, 1.45, -5.3); // лицо человечка смотрит в сторону −z
    this.camera.lookAt(0, 1.15, 0);

    // повернуть мышкой (или пальцем)
    this.yaw = 0.5; this.spin = 0.5; this.dragX = null;
    canvas.addEventListener('pointerdown', (e) => { this.dragX = e.clientX; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (this.dragX === null) return;
      this.yaw += (e.clientX - this.dragX) * 0.012; this.dragX = e.clientX;
    });
    const up = () => { this.dragX = null; };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);

    $('pickRed').onclick = () => this.setTeam(0);
    $('pickBlue').onclick = () => this.setTeam(1);
    // стрелки у головы — листать головные уборы по кругу (HATS)
    const flip = (d) => this.setHat(Hero.HATS[(Hero.HATS.indexOf(this.hat) + d + Hero.HATS.length) % Hero.HATS.length]);
    $('hatPrev').onclick = () => flip(-1);
    $('hatNext').onclick = () => flip(1);
    // стрелки у глаз — листать, что на лице (FACES)
    const flipFace = (d) => this.setFace(Hero.FACES[(Hero.FACES.indexOf(this.face) + d + Hero.FACES.length) % Hero.FACES.length]);
    $('facePrev').onclick = () => flipFace(-1);
    $('faceNext').onclick = () => flipFace(1);
    // стрелки у груди — листать одежду (SUITS)
    const flipSuit = (d) => this.setSuit(Hero.SUITS[(Hero.SUITS.indexOf(this.suit) + d + Hero.SUITS.length) % Hero.SUITS.length]);
    $('suitPrev').onclick = () => flipSuit(-1);
    $('suitNext').onclick = () => flipSuit(1);
    this.setHat(this.hat);
    this.setTeam(this.team);
    SkinsUI.init(); // кнопка «Скины» под командами (v1.59)

    this.running = true;
    let last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      this.animate(dt);
      this.renderer.render(this.scene, this.camera);
    };
    requestAnimationFrame(loop);
  },

  setTeam(team) {
    this.team = team;
    localStorage.setItem('nk_team', String(team));
    $('pickRed').classList.toggle('on', team === 0);
    $('pickBlue').classList.toggle('on', team === 1);
    $('name').style.color = TEAMS[team].css; // ник цвета команды, как табличка в игре
    this.rebuild();
  },

  setHat(hat) {
    this.hat = hat;
    localStorage.setItem('nk_hat', hat);
    this.rebuild();
  },

  setSuit(suit) {
    this.suit = suit;
    localStorage.setItem('nk_suit', suit);
    this.rebuild();
  },

  setFace(face) {
    this.face = face;
    localStorage.setItem('nk_face', face);
    this.rebuild();
  },

  // Ник поменяли (поле над персонажем) — 3D-табличку в меню не показываем, поле и есть табличка
  setName(name) { this.name = name; },

  rebuild() {
    if (!this.scene) return;
    if (this.avatar) this.avatar.dispose();
    this.avatar = new Avatar(this.scene, this.name || 'Игрок', this.team, this.hat, this.face, this.suit, Skins.cur);
    this.t = 0;
  },

  // «Живой» человечек: дышит, покачивает руками, иногда машет
  animate(dt) {
    const a = this.avatar;
    if (!a) return;
    this.t += dt;
    if (this.dragX === null) this.yaw += dt * this.spin;
    a.root.rotation.y = this.yaw;
    const breathe = Math.sin(this.t * 2);
    a.body.position.y = 1.1 + breathe * 0.008;
    a.head.position.y = 1.45 + breathe * 0.008;
    a.armL.rotation.z = -0.06 - breathe * 0.03;
    a.armR.rotation.z = 0.06 + breathe * 0.03;
    // раз в 6 секунд машет правой рукой: поднимает в сторону и качает кистью
    const w = this.t % 6;
    if (w < 1.6) {
      const up = Math.min(1, w / 0.3, (1.6 - w) / 0.3); // плавно поднять и опустить
      a.armR.rotation.z = 0.06 + up * (2.4 + Math.sin(w * 12) * 0.3);
    }
    a.head.rotation.y = Math.sin(this.t * 0.7) * 0.15;
  },

  // Игра началась — превью больше не нужно
  stop() {
    this.running = false;
    if (SkinsUI.open_) SkinsUI.close();
    if (this.renderer) { this.renderer.dispose(); this.renderer.forceContextLoss(); }
  },
};
