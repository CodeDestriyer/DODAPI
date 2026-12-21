// ============================================================
// sound.js — ЗВУКИ, СИНТЕЗИРОВАННЫЕ КОДОМ
// Никаких чужих звуковых файлов: каждый звук собирается из «шума»
// (как шорох) и «тона» (как писк), пропущенных через фильтры.
// Ткань — глухо, дерево — стук, камень — звонко и сухо.
//
// v0.58 — звук «в пространстве» и живые выстрелы:
//  • Sound.bus: слева/справа (по взгляду), вдали тише и ГЛУШЕ, дальнее — с эхом;
//  • эхо двух видов: «поле» (реверберация) и отражение от стен (для выстрелов и взрывов);
//  • компрессор на выходе — очереди и взрывы не хрипят;
//  • выстрел из слоёв: щелчок + хлопок + удар + хвост; свой ствол ещё лязгает затвором;
//  • каждый выстрел чуть другой (высота, громкость) — очередь не звучит одним сэмплом;
//  • пуля пролетела у головы — свист (Sound.bullet), пуля в камень/металл — иногда рикошет (Sound.impact);
//  • взрыв рядом — звук глохнет и звенит в ушах.
// v0.70 — не «отлетает» в большом бою:
//  • выстрелы заранее «записаны» в буферы (prerender): выстрел = 1 источник вместо ~50 узлов;
//  • лимит одновременных звуков SOUND_MAX_VOICES: лишние дальние тихие — пропускаем;
//  • оглушает только взрыв ближе SOUND_DEAFEN_DIST блоков, гильз больше нет (звенели).
// Ручки громкости — SOUND_* в config.js.
// ============================================================

// Слои выстрела для каждого ствола. Числа подобраны на слух:
// crack — резкий щелчок (высокие частоты), body — хлопок (частота «съезжает» вниз),
// thump — низкий удар в грудь (только вблизи), tail — хвост, как выстрел гуляет по полю.
const GUN_SOUNDS = {
  pistol: { crack: [3600, 0.022, 1.0], body: [1500, 520, 0.12, 1.2], thump: [190, 50, 0.09, 0.8], tail: [950, 0.45, 0.32], bolt: 0.05 },
  ak:     { crack: [2900, 0.028, 1.0],  body: [950, 300, 0.14, 1.15], thump: [140, 40, 0.13, 0.9], tail: [750, 0.7, 0.42], bolt: 0.03 },
  shot:   { crack: [3200, 0.03, 0.8],   body: [1200, 420, 0.15, 0.95], thump: [120, 45, 0.14, 0.6], tail: [850, 0.6, 0.38] }, // боевик
};

const Sound = {
  ctx: null,
  master: null,   // общая громкость (её же приглушает голос торговца)
  muffle: null,   // фильтр «оглушило»: после взрыва рядом срезает верха
  verb: null,     // вход реверберации («поле»)
  slap: null,     // вход отражения от стен (выстрелы, взрывы)
  out: null,      // куда сейчас подключать звук (ставит bus)
  muted: false,
  noiseBuf: null,
  deafUntil: 0,   // до какого времени уже оглушены

  // Звук можно включить только после клика игрока — браузер так требует
  ensure() {
    if (this.ctx) { this.wake(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const c = this.ctx = new AC();
    // v1.53: браузер или Windows могут «усыпить» звук (сменились колонки/наушники, вкладку свернули) —
    // будим сразу и на любое нажатие (без нажатия браузер может не дать разбудить)
    c.onstatechange = () => this.wake();
    addEventListener('pointerdown', () => this.wake(), true);
    addEventListener('keydown', () => this.wake(), true);

    // master → «оглушение» → мягкий ограничитель → колонки.
    // Ограничитель: тихое и среднее пропускает как есть, а громкое (очередь + взрыв разом)
    // плавно «скругляет» вместо хрипа. Встроенный компрессор браузера не берём — он глушит всё подряд.
    const comp = c.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / 1024 - 1) * 2, a = Math.abs(x); // вход от −2 до 2
      curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.4 * Math.tanh((a - 0.6) / 0.4));
    }
    comp.curve = curve; comp.oversample = 'none';
    const pre = c.createGain(); pre.gain.value = 0.5; // ограничитель читает вход от −1 до 1, а кривая рассчитана до ±2 — уменьшаем вдвое
    pre.connect(comp); comp.connect(c.destination);
    this.comp = pre;
    this.muffle = c.createBiquadFilter();
    this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000;
    this.muffle.connect(pre);
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : SOUND_VOLUME;
    this.master.connect(this.muffle);

    // одна секунда белого шума — из неё режем все шорохи
    const n = c.sampleRate;
    this.noiseBuf = c.createBuffer(1, n, n);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;

    // реверберация: «отклик поля» — шум, затухающий за ~1.6 с (в каждом ухе свой)
    const len = Math.floor(n * 1.6);
    const ir = c.createBuffer(2, len, n);
    for (let ch = 0; ch < 2; ch++) {
      const a = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
    }
    const conv = c.createConvolver();
    conv.buffer = ir;
    const verbOut = c.createGain();
    verbOut.gain.value = SOUND_REVERB;
    this.verb = c.createGain();
    this.verb.connect(conv); conv.connect(verbOut); verbOut.connect(this.master);

    // отражение от стен: два глухих повтора (0.13 и 0.29 с) с затуханием
    this.slap = c.createGain();
    const slapLp = c.createBiquadFilter();
    slapLp.type = 'lowpass'; slapLp.frequency.value = 2200;
    const slapOut = c.createGain(); slapOut.gain.value = SOUND_ECHO;
    for (const [t, v] of [[0.13, 1], [0.29, 0.55]]) {
      const dl = c.createDelay(1); dl.delayTime.value = t;
      const g = c.createGain(); g.gain.value = v;
      this.slap.connect(dl); dl.connect(g); g.connect(slapLp);
    }
    slapLp.connect(slapOut); slapOut.connect(this.master); slapOut.connect(this.verb);
    this.prerender();
    return true;
  },

  wake() {
    const c = this.ctx;
    if (c && c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => {});
  },

  // Для проверки (v1.53): звук пропал — набери в консоли (F12) DBG.sound() и пришли, что выдаст
  report() {
    const c = this.ctx;
    if (!c) return 'звук ещё не включался';
    return {
      состояние: c.state, время: +c.currentTime.toFixed(1), частота: c.sampleRate,
      громкость: +this.master.gain.value.toFixed(2), выключен: this.muted,
      оглушение: Math.round(this.muffle.frequency.value), звуков: this.voices.filter((e) => e > c.currentTime).length,
      рация: !!Voice.audio, голос: !!(window.speechSynthesis && speechSynthesis.speaking),
    };
  },

  // Заранее «записываем» выстрелы: по 4 варианта каждого ствола (свой и чужой).
  // Потом выстрел — это просто проиграть готовую запись с чуть другой скоростью. Пока записи
  // не готовы (первые доли секунды), выстрел собирается вживую, как раньше.
  prerender() {
    this.gunBufs = {};
    if (!window.OfflineAudioContext) return;
    const sr = this.ctx.sampleRate;
    for (const name of Object.keys(GUN_SOUNDS)) for (const own of [true, false]) {
      const list = this.gunBufs[name + (own ? 1 : 0)] = [];
      for (let i = 0; i < 4; i++) {
        const oc = new OfflineAudioContext(1, Math.ceil(sr * 0.9), sr);
        const real = this.ctx;
        this.ctx = oc; this.out = oc.destination;
        try { this.gun(name, own, true); } finally { this.ctx = real; this.out = null; }
        oc.startRendering().then((b) => list.push(b)).catch(() => {});
      }
    }
  },

  // Учёт звучащих звуков: можно ли ещё один? own — у нас в руках (его пускаем всегда)
  voices: [],
  admit(k, dur, own) {
    const now = this.ctx.currentTime;
    if (this.voices.length > 8) this.voices = this.voices.filter((e) => e > now);
    const n = this.voices.length;
    if (!own && (n >= SOUND_MAX_VOICES * 1.5 || (n >= SOUND_MAX_VOICES && k < 0.5))) return false;
    this.voices.push(now + dur);
    return true;
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) Voice.stop(); // торговец замолкает сразу
    if (this.master) { this.master.gain.cancelScheduledValues(this.ctx.currentTime); this.master.gain.value = this.muted ? 0 : SOUND_VOLUME; }
    return this.muted;
  },

  // ---------- «Откуда» звук ----------
  // Насколько громко (0..1) и далеко. pos — левый-нижний угол клетки {x,y,z} (как раньше), ничего = у нас в голове.
  far(pos, range = 28) {
    if (!pos || !App.player) return 1;
    const p = App.player.pos;
    const d = Math.hypot(pos.x + 0.5 - p.x, pos.y + 0.5 - (p.y + 1.5), pos.z + 0.5 - p.z);
    return Math.max(0, 1 - d / range);
  },

  // Готовит вход для одного звука и кладёт его в this.out:
  // громкость по расстоянию, вдали глуше, поворот влево/вправо, часть — в эхо.
  // echo — сколько слать в отражение от стен (выстрелы, взрывы). Возвращает k (0..1) или 0 — не слышно.
  // dur — сколько примерно звучит (для лимита одновременных звуков).
  bus(pos, range = 28, echo = 0, dur = 0.4) {
    const c = this.ctx;
    let k = 1, pan = 0, near = 1;
    this.dist = 0;
    if (pos && App.player) {
      const p = App.player.pos;
      const dx = pos.x + 0.5 - p.x, dy = pos.y + 0.5 - (p.y + 1.5), dz = pos.z + 0.5 - p.z;
      const dist = this.dist = Math.hypot(dx, dy, dz);
      if (!Number.isFinite(dist)) return 0; // битые координаты — без звука (иначе NaN может «убить» эхо навсегда)
      near = Math.max(0, 1 - dist / range);
      if (near <= 0) return 0;
      k = Math.pow(near, 1.2); // затихает чуть быстрее, чем по прямой, — как в жизни
      const h = Math.hypot(dx, dz);
      if (h > 0.3) { // вектор «вправо» от взгляда: (cos yaw, −sin yaw)
        const yaw = App.player.yaw;
        pan = ((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / h) * Math.min(1, h / 3) * 0.8;
      }
    }
    if (!this.admit(k, dur, !pos)) return 0;
    const g = c.createGain();
    g.gain.value = k;
    let o = g;
    if (near < 0.9) { // вдали верха пропадают — звук глуше (вблизи фильтр не нужен)
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 700 + 19000 * near * near;
      o.connect(lp); o = lp;
    }
    if (Math.abs(pan) > 0.05 && c.createStereoPanner) { const pn = c.createStereoPanner(); pn.pan.value = pan; o.connect(pn); o = pn; }
    o.connect(this.master);
    const rv = c.createGain(); // чем дальше — тем больше «поля» относительно самого звука
    rv.gain.value = 0.35 + 1.4 * (1 - near);
    o.connect(rv); rv.connect(this.verb);
    // эхо от стен — когда звуков немного (в мясорубке его и так не разобрать)
    if (echo && this.voices.length < SOUND_MAX_VOICES / 2) { const s = c.createGain(); s.gain.value = echo * (0.5 + (1 - near)); o.connect(s); s.connect(this.slap); }
    this.out = g;
    return k;
  },

  // Случайный множитель: звук каждый раз чуть другой
  vary(spread = 0.06) { return 1 + (Math.random() * 2 - 1) * spread; },

  // Шорох: шум через фильтр. type — lowpass/bandpass/highpass, freq — «высота»,
  // to — к какой частоте фильтр «съезжает» (0 — стоит), attack — плавное начало (с)
  noise(dur, type, freq, q, vol, delay = 0, to = 0, attack = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true; // буфер шума — 1 с; длинное шипение (дым, v0.84) крутит его по кругу
    src.playbackRate.value = 0.8 + Math.random() * 0.4; // каждый раз чуть по-разному
    const f = c.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + attack + dur);
    const g = c.createGain();
    if (attack) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); }
    else g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + attack + dur);
    src.connect(f); f.connect(g); g.connect(this.out || this.master);
    src.start(t, Math.random() * 0.4, attack + dur + 0.05);
  },

  // Тон: волна заданной частоты, может «съезжать» к to
  tone(freq, dur, vol, wave = 'sine', to = 0, delay = 0, attack = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + attack + dur);
    const g = c.createGain();
    if (attack) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); }
    else g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + attack + dur);
    o.connect(g); g.connect(this.out || this.master);
    o.start(t); o.stop(t + attack + dur + 0.05);
  },

  // Звон металла: несколько «нестройных» тонов (гильза, рикошет, попадание в каску)
  ring(base, dur, vol, delay = 0) {
    for (const [m, v] of [[1, 1], [1.47, 0.6], [2.09, 0.4], [2.76, 0.25]])
      this.tone(base * m, dur * (1.1 - m * 0.2), vol * v, 'sine', 0, delay);
  },

  // Из чего блок: ткань / дерево / камень / металл
  material(type) {
    if (type === B.WOOL_R || type === B.WOOL_B || type === B.LEAVES || type === B.SANDBAG || bedTeam(type) >= 0) return 'cloth';
    if (type === B.PLANKS || type === B.CRATE || type === B.LOG || type === B.CHEST || type === B.BENCH) return 'wood';
    if (type === B.METAL || type === B.TRIM_R || type === B.TRIM_B || type === B.BARREL || type === B.PIPE || type === B.TRASH) return 'metal';
    return 'stone';
  },

  // Звук блока: what — dig (стук при ломании), break (сломали), place (поставили)
  block(what, type, pos) {
    if (!this.ensure() || !this.bus(pos)) return;
    const m = this.material(type), v = this.vary();
    const loud = what === 'dig' ? 0.35 : what === 'break' ? 0.9 : 0.7;
    const len = what === 'dig' ? 0.07 : what === 'break' ? 0.22 : 0.12;
    if (m === 'cloth') {
      this.noise(len * 1.2, 'lowpass', 700 * v, 0.7, loud * 0.9);
      if (what === 'break') this.noise(0.14, 'lowpass', 500, 0.7, loud * 0.4, 0.07);
    } else if (m === 'wood') {
      this.noise(len, 'bandpass', 900 * v, 1.5, loud);
      this.tone((what === 'break' ? 160 : 210) * v, len * 0.9, loud * 0.5, 'triangle', 120);
      if (what === 'break') { // треск щепок
        this.noise(0.12, 'bandpass', 600, 2, loud * 0.6, 0.06);
        this.noise(0.04, 'highpass', 2500, 1, loud * 0.35, 0.11);
      }
    } else {
      this.noise(len, 'highpass', 1800 * v, 0.8, loud * 0.8);
      this.noise(len * 0.8, 'bandpass', 3200 * v, 3, loud * 0.5);
      if (m === 'metal' && what !== 'dig') this.ring(850 * v, 0.22, loud * 0.1); // звон — только когда сломали/поставили, не на каждое попадание
      if (what === 'break') for (let i = 0; i < 3; i++) // осыпаются камешки
        this.noise(0.04, 'bandpass', 1800 + Math.random() * 2200, 2, loud * 0.3, 0.06 + i * 0.05 + Math.random() * 0.03);
    }
    this.out = null;
  },

  // Пуля попала в блок: стук по материалу и иногда рикошет (камень, металл)
  impact(type, pos) {
    this.block('dig', type, pos);
    const m = this.material(type);
    if ((m === 'stone' || m === 'metal') && Math.random() < (m === 'metal' ? 0.35 : 0.15) && this.bus(pos, 40, 0, 0.25)) {
      const f = 2400 + Math.random() * 1600;
      this.tone(f, 0.2, 0.1, 'sine', f * 0.45, 0.01);           // «пиу» — уходит вниз
      this.noise(0.05, 'highpass', 4000, 1, 0.2, 0.01);
      this.out = null;
    }
  },

  // Пуля пролетела мимо нас (from → to): свист и сухой щелчок, если близко к голове
  bullet(from, to) {
    if (!this.ctx || !App.player) return;
    const P = App.player, e = { x: P.pos.x, y: P.pos.y + 1.5, z: P.pos.z };
    const ax = to.x - from.x, ay = to.y - from.y, az = to.z - from.z;
    const L2 = ax * ax + ay * ay + az * az;
    if (L2 < 1) return;
    const t = Math.max(0, Math.min(1, ((e.x - from.x) * ax + (e.y - from.y) * ay + (e.z - from.z) * az) / L2));
    const cx = from.x + ax * t, cy = from.y + ay * t, cz = from.z + az * t;
    const d = Math.hypot(cx - e.x, cy - e.y, cz - e.z);
    if (d > SOUND_WHIZ_DIST || Math.hypot(from.x - e.x, from.z - e.z) < 4) return; // далеко или стреляем рядом
    const k = 1 - d / SOUND_WHIZ_DIST;
    if (!this.bus({ x: cx - 0.5, y: cy - 0.5, z: cz - 0.5 }, 8, 0, 0.2)) return;
    const v = this.vary(0.15);
    this.noise(0.012, 'highpass', 4500, 1, 1.0 * k);                        // щелчок рассекаемого воздуха
    this.noise(0.14, 'bandpass', 4800 * v, 1.8, 1.4 * k, 0, 1200 * v, 0.015); // «фьюу» с понижением
    this.out = null;
  },

  // Выстрел из слоёв. own — наш ствол (у уха: ещё затвор), иначе — чужой (только сам выстрел).
  // Есть готовые записи (prerender) — играем одну из них; live — собрать вживую (так и записываем).
  gun(name, own, live) {
    const list = !live && this.gunBufs && this.gunBufs[name + (own ? 1 : 0)];
    if (list && list.length) {
      const src = this.ctx.createBufferSource();
      src.buffer = list[(Math.random() * list.length) | 0];
      src.playbackRate.value = this.vary(0.04); // чуть выше/ниже — каждый выстрел свой
      const g = this.ctx.createGain(); g.gain.value = this.vary(0.08);
      src.connect(g); g.connect(this.out || this.master);
      src.start();
      return;
    }
    const S = GUN_SOUNDS[name], v = this.vary(0.06), l = this.vary(0.1);
    this.noise(S.crack[1], 'highpass', S.crack[0] * v, 0.7, S.crack[2] * l);
    this.noise(S.body[2], 'bandpass', S.body[0] * v, 0.9, S.body[3] * l, 0, S.body[1] * v);
    this.tone(S.thump[0] * v, S.thump[2], S.thump[3] * l * (own ? 1 : 0.6), 'sine', S.thump[1]);
    this.noise(S.tail[1], 'lowpass', S.tail[0] * v, 0.7, S.tail[2] * l, 0.01, S.tail[0] * 0.35, 0.015);
    if (!own) return;
    if (S.bolt) this.noise(0.018, 'bandpass', 2600 * v, 3, 0.28, S.bolt); // лязг затвора (гильзы убраны в v0.70 — звенели)
  },

  // Жужжание FPV-дрона (v0.59): непрерывный звук, пока он летит. Два моторных тона (пила + меандр) через фильтр.
  // Возвращает { set(freq, vol), stop() } — частота растёт с газом, громкость — от расстояния.
  // Мотор вездехода (v0.81): низкое «тарахтение» — пила + квадрат через низкочастотный фильтр, с «пульсом» цилиндров.
  // set(обороты в Гц, громкость), stop(). Как у buzz — громкость сам считаешь (Sound.far).
  engine() {
    if (!this.ensure()) return null;
    const c = this.ctx;
    const g = c.createGain(); g.gain.value = 0;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; f.Q.value = 2;
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'square';
    o1.frequency.value = 35; o2.frequency.value = 17.5;
    const g2 = c.createGain(); g2.gain.value = 0.5;
    // «пульс»: громкость дрожит с частотой оборотов/2 — похоже на стук цилиндров
    const lfo = c.createOscillator(), lg = c.createGain(), pulse = c.createGain();
    lfo.frequency.value = 17; lg.gain.value = 0.4; pulse.gain.value = 0.7;
    lfo.connect(lg); lg.connect(pulse.gain);
    o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(pulse); pulse.connect(g); g.connect(this.master);
    o1.start(); o2.start(); lfo.start();
    let dead = false;
    return {
      set(freq, vol) {
        if (dead) return;
        const t = c.currentTime;
        o1.frequency.setTargetAtTime(freq, t, 0.08);
        o2.frequency.setTargetAtTime(freq / 2, t, 0.08);
        lfo.frequency.setTargetAtTime(freq / 2, t, 0.08);
        f.frequency.setTargetAtTime(180 + freq * 5, t, 0.08);
        g.gain.setTargetAtTime(Math.max(0, vol), t, 0.1);
      },
      stop() {
        if (dead) return;
        dead = true;
        const t = c.currentTime;
        g.gain.setTargetAtTime(0, t, 0.05);
        o1.stop(t + 0.4); o2.stop(t + 0.4); lfo.stop(t + 0.4);
      },
    };
  },

  // Винт вертолёта (v1.56): «чоп-чоп» — шум через низкочастотный фильтр, громкость бьётся с частотой лопастей,
  // под ним глухой гул, сверху тихий свист турбин. set(обороты 0..1, громкость), stop(). Громкость сам считаешь (Sound.far).
  heli() {
    if (!this.ensure()) return null;
    const c = this.ctx;
    const g = c.createGain(); g.gain.value = 0;
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380; f.Q.value = 0.9;
    const chop = c.createGain(); chop.gain.value = 0.3;
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.type = 'triangle'; lfo.frequency.value = 1; lg.gain.value = 0.7;
    lfo.connect(lg); lg.connect(chop.gain);
    const hum = c.createOscillator(), hg = c.createGain();
    hum.type = 'sine'; hum.frequency.value = 40; hg.gain.value = 0.35;
    const whine = c.createOscillator(), wg = c.createGain();
    whine.type = 'sine'; whine.frequency.value = 500; wg.gain.value = 0;
    src.connect(f); f.connect(chop); hum.connect(hg); hg.connect(chop); chop.connect(g);
    whine.connect(wg); wg.connect(g); g.connect(this.master);
    src.start(); lfo.start(); hum.start(); whine.start();
    let dead = false;
    return {
      set(rate, vol) {
        if (dead) return;
        const t = c.currentTime, r = Math.max(0, Math.min(1, rate));
        lfo.frequency.setTargetAtTime(0.8 + 5.6 * r, t, 0.15);      // удары лопастей: от редких до ~6 в секунду
        f.frequency.setTargetAtTime(220 + 300 * r, t, 0.15);
        hum.frequency.setTargetAtTime(28 + 22 * r, t, 0.15);
        whine.frequency.setTargetAtTime(380 + 900 * r, t, 0.2);
        wg.gain.setTargetAtTime(0.035 * r, t, 0.2);
        g.gain.setTargetAtTime(Math.max(0, vol) * Math.min(1, r * 3), t, 0.1);
      },
      stop() {
        if (dead) return;
        dead = true;
        const t = c.currentTime;
        g.gain.setTargetAtTime(0, t, 0.08);
        for (const o of [src, lfo, hum, whine]) o.stop(t + 0.6);
      },
    };
  },

  buzz() {
    if (!this.ensure()) return null;
    const c = this.ctx;
    const g = c.createGain(); g.gain.value = 0;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.7;
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'square';
    o1.frequency.value = 180; o2.frequency.value = 272;
    const g2 = c.createGain(); g2.gain.value = 0.35; // второй тон тише
    o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(this.master);
    o1.start(); o2.start();
    let dead = false;
    return {
      set(freq, vol) {
        if (dead) return;
        const t = c.currentTime;
        o1.frequency.setTargetAtTime(freq, t, 0.06);
        o2.frequency.setTargetAtTime(freq * 1.51, t, 0.06);
        f.frequency.setTargetAtTime(freq * 4, t, 0.06);
        g.gain.setTargetAtTime(Math.max(0, vol), t, 0.06);
      },
      stop() {
        if (dead) return;
        dead = true;
        const t = c.currentTime;
        g.gain.setTargetAtTime(0, t, 0.03);
        o1.stop(t + 0.3); o2.stop(t + 0.3);
      },
    };
  },

  // Прочие звуки
  // Сигарета (v1.24, cigarette.js): kind — lighter / drag / exhale / cough / spit. amt — сила выдоха (секунды затяжки).
  // Тихие звуки: слышно в паре десятков блоков (кашель — дальше)
  cig(kind, pos, amt = 1) {
    if (!this.ensure()) return;
    const dur = kind === 'exhale' ? 0.5 + amt * 0.45 : kind === 'cough' ? 0.4 : 0.3;
    if (!this.bus(pos, kind === 'cough' ? 26 : 12, 0, dur)) return;
    switch (kind) {
      case 'lighter': // зажигалка: чирк колёсиком по кремню, щелчок, тихое «пых» пламени
        this.noise(0.06, 'highpass', 4000, 1, 0.3);
        this.noise(0.03, 'bandpass', 2600, 3, 0.25, 0.07);
        this.noise(0.4, 'bandpass', 500, 0.7, 0.1, 0.09, 0, 0.05);
        break;
      case 'drag': // затяжка: табак потрескивает
        for (let i = 0; i < 3; i++)
          this.noise(0.01 + Math.random() * 0.02, 'bandpass', 2500 + Math.random() * 3500, 2, 0.04 + Math.random() * 0.06, Math.random() * 0.12);
        break;
      case 'exhale': // выдох: мягкое «фууу», затихает
        this.noise(dur, 'bandpass', 700, 0.5, 0.14, 0, 380, 0.08);
        this.noise(dur * 0.8, 'highpass', 2600, 0.5, 0.04, 0, 0, 0.1);
        break;
      case 'cough': // кашель: хриплый толчок и низкое «кх»
        this.noise(0.16, 'bandpass', 520, 0.9, 0.5, 0, 260, 0.01);
        this.noise(0.12, 'bandpass', 1500, 1.2, 0.2, 0.01);
        this.tone(140, 0.12, 0.16, 'sawtooth', 90);
        break;
      case 'spit': // выплюнул бычок: короткое «тьфу»
        this.noise(0.07, 'bandpass', 1800, 1.5, 0.22);
        this.noise(0.1, 'lowpass', 600, 1, 0.14, 0.02);
        break;
    }
  },

  play(name, pos) {
    if (!this.ensure()) return;
    const gun = name === 'shot' || name === 'pistol' || name === 'ak';
    const range = name === 'boom' ? 110 : gun || name === 'rocket' ? 70 : 28; // выстрелы и взрывы слышно издалека
    const dur = name === 'boom' ? 1.5 : name === 'rocket' ? 1 : name === 'smoke' ? 3.2 : gun ? 0.8 : 0.3;
    const k = this.bus(pos, range, name === 'boom' ? 1 : gun || name === 'rocket' ? 0.7 : 0, dur);
    if (!k) return;
    switch (name) {
      case 'pistol': // пистолет: резкий хлопок + щелчок затвора
      case 'ak':     // автомат: громче и ниже пистолета — тяжёлый хлопок, «бум»
      case 'shot':   // выстрел боевика
        this.gun(name, !pos);
        break;
      case 'whistle': // свисток (v0.84) — враг пошёл в атаку (две трели, слышно издалека — зовётся без pos)
        for (const d of [0, 0.42]) {
          this.tone(2600, 0.32, 0.22, 'square', 2500, d, 0.01);
          this.tone(2750, 0.32, 0.12, 'sine', 2650, d + 0.01, 0.01);
        }
        this.tone(2600, 0.6, 0.2, 'square', 2450, 0.85, 0.01);
        break;
      case 'rocket': // выстрел РПГ: глухой хлопок пуска и нарастающее шипение двигателя
        this.noise(0.08, 'lowpass', 500, 0.7, 1.0);
        this.tone(90, 0.18, 0.7, 'sine', 40);
        this.noise(0.9, 'bandpass', 700, 0.7, 0.5, 0.03, 2600, 0.06);
        this.noise(0.7, 'highpass', 3000, 0.5, 0.22, 0.05, 0, 0.05);
        break;
      case 'boom': { // взрыв: удар, низкий гул, осыпающиеся обломки
        const v = this.vary(0.08);
        this.noise(0.05, 'highpass', 1500, 0.5, 1.0);
        this.noise(1.2, 'lowpass', 320 * v, 0.8, 1.4, 0, 120);
        this.noise(0.5, 'bandpass', 700 * v, 0.7, 0.8, 0.02);
        this.tone(70 * v, 0.9, 1.0, 'sine', 25);
        this.tone(45 * v, 1.1, 0.6, 'triangle', 22, 0.05);
        for (let i = 0; i < 6; i++) // обломки падают вразнобой
          this.noise(0.04, 'bandpass', 1500 + Math.random() * 2500, 1.5, 0.15 + Math.random() * 0.15, 0.25 + Math.random() * 0.8);
        if (this.dist < SOUND_DEAFEN_DIST) this.deafen(1 - this.dist / SOUND_DEAFEN_DIST); // совсем рядом — оглушило
        break;
      }
      case 'empty':  // пустой магазин — сухой щелчок
        this.noise(0.02, 'highpass', 4000, 2, 0.5);
        this.tone(2400, 0.015, 0.06, 'square');
        break;
      case 'reload':  // магазин вынули
        this.noise(0.03, 'bandpass', 2500, 3, 0.5);
        this.tone(700, 0.04, 0.15, 'square', 400, 0.05);
        this.noise(0.06, 'lowpass', 900, 1, 0.2, 0.08); // магазин в подсумок
        break;
      case 'reload2': // магазин вставили и передёрнули затвор
        this.noise(0.03, 'bandpass', 2000, 3, 0.6);
        this.noise(0.04, 'highpass', 3000, 2, 0.6, 0.12);
        this.tone(900, 0.03, 0.15, 'square', 500, 0.14);
        this.ring(1500, 0.08, 0.04, 0.14);
        break;
      case 'hitmark':  // попал в тело: короткий «тук» и писк
        this.noise(0.05, 'lowpass', 700, 1, 0.35);
        this.tone(1500, 0.05, 0.22, 'square');
        break;
      case 'headshot': // попал в голову — звонко, как по каске
        this.noise(0.04, 'lowpass', 900, 1, 0.3);
        this.tone(2200, 0.06, 0.28, 'square');
        this.tone(3000, 0.08, 0.18, 'square', 0, 0.04);
        this.ring(1700, 0.25, 0.06, 0.01);
        break;
      case 'hit':   // удар по игроку
        this.noise(0.1, 'lowpass', 900 * this.vary(), 1, 0.9);
        this.tone(140 * this.vary(), 0.12, 0.6, 'sine', 60);
        break;
      case 'hurt':  // попали по нам
        this.noise(0.12, 'lowpass', 1200, 1, 1);
        this.tone(220 * this.vary(), 0.18, 0.5, 'square', 110);
        break;
      case 'swing': // взмах мимо: «вжух»
        this.noise(0.11, 'bandpass', 600 * this.vary(0.15), 1.2, 0.22, 0, 2400, 0.03);
        break;
      case 'coin':  // монетки
        this.tone(1320, 0.08, 0.25, 'square');
        this.tone(1980, 0.12, 0.2, 'square', 0, 0.06);
        break;
      case 'click': // переложил предмет в инвентаре
        this.noise(0.025, 'bandpass', 3000, 2, 0.25);
        break;
      case 'chest': // открыл армейский сундук: металлические защёлки и крышка
        this.noise(0.03, 'highpass', 3500, 2, 0.5);
        this.noise(0.03, 'highpass', 3500, 2, 0.5, 0.07);
        this.noise(0.18, 'lowpass', 600, 1, 0.5, 0.12);
        this.tone(180, 0.15, 0.25, 'square', 120, 0.12);
        break;
      case 'medkit': // открыл аптечку: липучка и шуршание бинта
        this.noise(0.18, 'highpass', 2500, 0.8, 0.35, 0, 5000, 0.01);
        this.noise(0.5, 'bandpass', 1800, 0.6, 0.12, 0.25);
        break;
      case 'healed': // вылечился: мягкий восходящий «динь-динь»
        this.tone(660, 0.12, 0.18, 'triangle');
        this.tone(990, 0.2, 0.16, 'triangle', 0, 0.09);
        break;
      case 'door':  // дверь вездехода (v0.81): щелчок замка и глухой хлопок
        this.noise(0.03, 'highpass', 3000, 2, 0.4);
        this.noise(0.14, 'lowpass', 400, 1, 0.8, 0.04);
        this.tone(110, 0.12, 0.4, 'sine', 70, 0.04);
        break;
      case 'fire':  // горящий остов (v0.86): треск и хлопки в огне
        this.noise(0.03 + Math.random() * 0.05, 'bandpass', 1200 + Math.random() * 2500, 1.5, 0.12 + Math.random() * 0.12);
        if (Math.random() < 0.3) this.noise(0.25, 'lowpass', 350, 0.7, 0.18);   // гул пламени
        break;
      case 'crash': // вездеход врезался (v0.81): удар железа и скрежет
        this.noise(0.25, 'lowpass', 700, 1, 1.1);
        this.tone(80, 0.3, 0.7, 'sine', 40);
        this.noise(0.35, 'bandpass', 1800, 2, 0.25, 0.05, 900);
        break;
      case 'throw': // бросил гранату (v0.84): короткий «вжух»
        this.noise(0.18, 'bandpass', 900, 0.8, 0.35, 0, 2200, 0.04);
        break;
      case 'clink': // граната стукнулась о пол: глухой металлический тук
        this.tone(520, 0.06, 0.25, 'triangle', 300);
        this.noise(0.04, 'bandpass', 2400, 2, 0.15);
        break;
      case 'smoke': // дымовая шашка шипит (v0.84): длинное шипение, затухает
        this.noise(3.2, 'highpass', 2200, 0.6, 0.32, 0, 0, 0.15);
        this.noise(3.0, 'bandpass', 900, 0.5, 0.18, 0.05, 0, 0.3);
        break;
      case 'mine':  // мину поставил/снял (v1.35): два сухих металлических щелчка взрывателя
        this.noise(0.02, 'highpass', 3800, 2, 0.4);
        this.tone(900, 0.04, 0.18, 'square', 600, 0.09);
        this.noise(0.02, 'highpass', 3800, 2, 0.35, 0.09);
        break;
      case 'deny':  // не хватает / нельзя
        this.tone(180, 0.15, 0.3, 'square', 140);
        break;
      case 'bed':   // кровать сломана
        this.tone(660, 0.25, 0.4, 'square', 330);
        this.tone(440, 0.35, 0.4, 'square', 220, 0.2);
        break;
    }
    this.out = null;
  },

  // Оглушило взрывом: на s (0..1) звук глохнет и звенит в ушах, потом проходит
  // Уже оглушён — новый взрыв не продлевает (иначе в мясорубке звук «пропадает» надолго).
  deafen(s) {
    s = Math.min(1, s) * SOUND_DEAFEN;
    const c = this.ctx, t = c.currentTime;
    if (s <= 0.05 || t < this.deafUntil) return;
    this.deafUntil = t + 1.5 + s;
    const f = this.muffle.frequency;
    f.cancelScheduledValues(t);
    f.setValueAtTime(20000, t);
    f.setValueAtTime(20000, t + 0.12); // сам удар слышен целиком, уши закладывает после
    f.exponentialRampToValueAtTime(Math.max(600, 4000 * (1 - s)), t + 0.25);
    f.setTargetAtTime(20000, t + 0.5 + s, 0.4);
    if (this.muted) return;
    this.out = this.comp; // «пиии» в ушах — мимо фильтра (он сейчас срезает верха)
    this.tone(3700, 1 + s, 0.04 * s * SOUND_VOLUME, 'sine', 3500, 0.2, 0.1);
    this.out = null;
  },
};

// ============================================================
// Voice — ГОЛОС ТОРГОВЦЕВ (v0.37, живые записи — v0.41)
// Сначала ищем готовую запись фразы (voice/<торговец>/<хеш>.mp3, нейро-голос Piper,
// делает tools/make_voices.py). Нет записи — голос браузера, как раньше.
// Говорит голосом, встроенным в браузер/Windows (speechSynthesis), — никаких
// чужих звуковых файлов. Ищем русский мужской голос (в Edge — «Dmitry», в Windows —
// «Pavel»). Нет русского голоса вообще — торговец «бубнит» звуком из Sound.
// ============================================================
const Voice = {
  ru: null,        // выбранный русский голос (или null)
  ready: false,

  // Голоса браузер подгружает не сразу — выбираем, когда появятся
  init() {
    if (!window.speechSynthesis) return;
    const pick = () => {
      const all = speechSynthesis.getVoices().filter((v) => /^ru/i.test(v.lang));
      if (!all.length) return;
      const score = (v) => {
        const n = v.name.toLowerCase();
        let s = 0;
        if (/dmitry|pavel|maxim|yuri|male|муж/.test(n)) s += 10; // мужской голос — торговцы же мужчины
        if (/natural|online/.test(n)) s += 5;                     // «живые» голоса Edge звучат лучше
        if (v.localService) s += 1;                               // работает и без интернета
        return s;
      };
      this.ru = all.sort((a, b) => score(b) - score(a))[0];
      this.ready = true;
    };
    pick();
    speechSynthesis.addEventListener('voiceschanged', pick);
  },

  stop() {
    if (window.speechSynthesis) speechSynthesis.cancel();
    if (this.audio) { const a = this.audio; this.audio = null; a.pause(); this.free(a); }
    this.hiss(false);
    this.duck(false);
  },

  // Запись договорила или её перебили — отцепляем от звуковой цепочки (v1.53). Раньше каждая фраза рации
  // оставалась подключённой навсегда, браузер обрабатывал их все каждый миг — за долгую игру копились сотни.
  free(a) {
    a.onplay = a.onended = a.onerror = null;
    if (a.node) { try { a.node.disconnect(); } catch (e) { /* уже отцеплена */ } a.node = null; }
    a.removeAttribute('src'); a.load();
  },

  // ---------- Рация (v1.27, владелец: «по рации и добавь эффект рации») ----------
  // Вход «динамика рации»: срез низа и верха, гнусавый пик посередине, хрип перегруза. Числа — RADIO в config.js.
  // Выход — мимо master: master приглушается, пока голос говорит (duck), а сама рация должна звучать громко.
  radioIn() {
    if (this.rin) return this.rin;
    if (!Sound.ensure()) return null;
    const c = Sound.ctx, R = RADIO;
    const filt = (type, f, q, gain = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; };
    const hp1 = filt('highpass', R.low, 0.8), hp2 = filt('highpass', R.low, 0.8);   // два подряд — срез круче
    const pk = filt('peaking', 1600, 1.1, 7);                                         // «гнусавость» динамика
    const ws = c.createWaveShaper(), curve = new Float32Array(1025), d = Math.max(0.01, R.drive);
    for (let i = 0; i < curve.length; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(d * x) / Math.tanh(d); }
    ws.curve = curve; ws.oversample = '2x';
    const lp1 = filt('lowpass', R.high, 0.8), lp2 = filt('lowpass', R.high, 0.8);
    const out = c.createGain(); out.gain.value = R.gain;
    hp1.connect(hp2); hp2.connect(pk); pk.connect(ws); ws.connect(lp1); lp1.connect(lp2); lp2.connect(out); out.connect(c.destination);
    return (this.rin = hp1);
  },

  // Шипение эфира, пока говорят (on) / стоп
  hiss(on) {
    if (!Sound.ctx) return;
    const c = Sound.ctx, t = c.currentTime;
    if (on && !this.hissNode && Sound.noiseBuf) {
      const src = c.createBufferSource(); src.buffer = Sound.noiseBuf; src.loop = true;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 0.6;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(RADIO.hiss, t + 0.05);
      src.connect(bp); bp.connect(g); g.connect(c.destination);
      src.start();
      this.hissNode = { src, g };
    } else if (!on && this.hissNode) {
      const { src, g } = this.hissNode;
      this.hissNode = null;
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      src.stop(t + 0.1);
    }
  },

  // Щелчок тангенты; end — в конце ещё короткое «кшш» (шумодав закрылся)
  click(end) {
    if (!Sound.ensure() || !Sound.noiseBuf || Sound.muted) return;
    const c = Sound.ctx, t = c.currentTime, len = end ? 0.2 : 0.035;
    const src = c.createBufferSource(); src.buffer = Sound.noiseBuf;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = end ? 1800 : 3200; bp.Q.value = end ? 0.7 : 2;
    const g = c.createGain();
    g.gain.setValueAtTime(RADIO.click * (end ? 0.6 : 1), t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(bp); bp.connect(g); g.connect(c.destination);
    src.start(t, Math.random() * 0.5); src.stop(t + len + 0.02);
    // короткий писк в начале передачи
    if (!end) {
      const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 1450;
      const og = c.createGain(); og.gain.setValueAtTime(0.0001, t + 0.03); og.gain.exponentialRampToValueAtTime(0.05, t + 0.04); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      o.connect(og); og.connect(c.destination); o.start(t + 0.03); o.stop(t + 0.12);
    }
  },
  radioOn() { this.click(false); this.hiss(true); },
  radioOff() { this.hiss(false); this.click(true); },

  // Имя файла записи по тексту фразы (FNV-1a) — то же самое считает tools/make_voices.py
  hash(text) {
    let h = 0x811c9dc5;
    for (const b of new TextEncoder().encode(text)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
  },

  // Есть ли у этого торговца живая запись фразы (список — в js/voices.js)
  // Если записей меньше, чем торговцев (с v0.48 голос у всех один) — берём папку 0.
  recorded(who, h) {
    if (typeof VOICE_FILES === 'undefined' || !VOICE_FILES.length) return false;
    if (!this.sets) this.sets = VOICE_FILES.map((list) => new Set(list));
    return this.sets[this.folder(who)].has(h);
  },
  folder(who) { return VOICE_FILES[who] ? who : 0; },

  // Приглушить (on=true) или вернуть громкость остальных звуков игры
  duck(on) {
    clearTimeout(this.duckT);
    if (on) this.duckT = setTimeout(() => this.unstick(), 1000);
    if (!Sound.master || Sound.muted) return;
    const g = Sound.master.gain, t = Sound.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(SOUND_VOLUME * (on ? TRADER_VOICE.duck : 1), t, 0.08);
  },

  // Страховка (v1.53): голос уже молчит, а звуки игры всё ещё приглушены — браузер иногда не сообщает,
  // что голос договорил. Раз в секунду проверяем; молчит — возвращаем громкость и гасим шипение рации.
  unstick() {
    const talking = (this.audio && !this.audio.paused && !this.audio.ended) || (window.speechSynthesis && speechSynthesis.speaking);
    if (talking) { this.duckT = setTimeout(() => this.unstick(), 1000); return; }
    this.hiss(false);
    this.duck(false);
  },

  // Сказать фразу. who — чей голос (свой тембр), vol — громкость 0..1, radio — через эффект рации (v1.27)
  speak(text, who = 0, vol = 1, radio = false) {
    if (!TRADER_VOICE.on || Sound.muted || vol <= 0) return;
    const tune = TRADER_VOICE.voices[who] || TRADER_VOICE.voices[0];
    // 1) живая запись нейро-голосом (v0.41) — если фраза озвучена заранее
    const h = this.hash(text);
    if (this.recorded(who, h)) {
      this.stop(); // новая фраза перебивает старую
      const a = this.audio = new Audio('voice/' + this.folder(who) + '/' + h + '.mp3'); // так работает и при открытии index.html двойным кликом
      a.volume = Math.min(1, vol);
      // рация: запись идёт через фильтры. При открытии двойным кликом (file://) браузер не даёт пропустить файл
      // через фильтры (выдал бы тишину) — тогда голос чистый, но щелчки и шипение всё равно есть
      if (radio && location.protocol !== 'file:' && this.radioIn()) {
        try { (a.node = Sound.ctx.createMediaElementSource(a)).connect(this.rin); } catch (e) { a.node = null; /* не вышло — звучит без фильтра */ }
      }
      // перебитая фраза могла ещё успеть «начаться» — тогда она глушила остальные звуки и уже не возвращала (v1.53)
      a.onplay = () => { if (this.audio !== a) return; this.duck(true); if (radio) this.radioOn(); };
      a.onended = a.onerror = () => { if (this.audio !== a) return; this.audio = null; this.free(a); this.duck(false); if (radio) this.radioOff(); };
      a.play().catch(() => { if (this.audio === a && a.paused) { this.audio = null; this.free(a); this.duck(false); } });
      return;
    }
    // 2) нет записи (новая фраза из config.js) — голос браузера, 3) нет и его — бубнёж
    text = text.replace(/[^\p{L}\p{N}\s.,!?:;—–\-…«»"']/gu, ''); // смайлики вслух не читаем
    if (this.ru) {
      this.stop(); // новая фраза перебивает старую
      const u = new SpeechSynthesisUtterance(text);
      u.voice = this.ru; u.lang = this.ru.lang;
      u.pitch = tune.pitch; u.rate = tune.rate; u.volume = Math.min(1, vol); // 1 — это потолок голоса браузера
      // громче 1 браузер не умеет — поэтому, пока торговец говорит, приглушаем остальные звуки игры
      // голос браузера через фильтры не пропустить — по рации у него только щелчки и шипение
      u.onstart = () => { this.duck(true); if (radio) this.radioOn(); };
      u.onend = u.onerror = () => setTimeout(() => { if (!speechSynthesis.speaking) { this.duck(false); if (radio) this.radioOff(); } }, 150);
      speechSynthesis.speak(u);
    } else {
      const dest = radio ? this.radioIn() : null;
      if (radio) { this.radioOn(); setTimeout(() => this.radioOff(), 250 + text.length * 70); }
      this.mumble(text, tune.pitch, vol, dest);
    }
  },

  // «Бубнёж»: на каждый слог — короткий гудок с гласным призвуком. Смешно и понятно, что он что-то говорит.
  mumble(text, pitch, vol, dest = null) {
    if (!Sound.ensure()) return;
    const c = Sound.ctx;
    const syll = (text.match(/[аеёиоуыэюяaeiouy]/gi) || []).length || 3;
    const base = 95 + 70 * pitch; // Гц: чем выше pitch, тем выше голос
    let t = c.currentTime;
    for (let i = 0; i < Math.min(syll, 24); i++) {
      const d = 0.07 + Math.random() * 0.06;
      const o = c.createOscillator(); o.type = 'sawtooth';
      const f0 = base * (0.85 + Math.random() * 0.35) * (/[!?]/.test(text) && i > syll - 3 ? 1.25 : 1);
      o.frequency.setValueAtTime(f0, t);
      o.frequency.linearRampToValueAtTime(f0 * 0.9, t + d);
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 4;
      f.frequency.value = [500, 750, 1100, 650, 900][(Math.random() * 5) | 0]; // «гласная»
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.9 * vol, t + 0.015); // v0.40: громче
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(f); f.connect(g); g.connect(dest || Sound.master);
      o.start(t); o.stop(t + d + 0.02);
      t += d + 0.02 + (/[ ,]/.test(text[(i * text.length / syll) | 0]) ? 0.06 : 0);
    }
  },
};
Voice.init();

// ============================================================
// РАЦИЯ С БАЗЫ (v1.27): торговца больше нет, его голос остался — говорит по рации (Voice с эффектом).
// what — имя списка реплик в TRADER_LINES (buy, poor, have, full, gun, rpg, ammo, sword, died, kill, bed) или готовая фраза.
// Текст — в ленту событий с позывным (TRADERS[команда].name), голос — записи из voice/0 через фильтры рации.
// ============================================================
const Radio = {
  last: '',
  say(what) {
    let text = what;
    if (TRADER_LINES[what]) {
      const ch = TRADER_VOICE.chance[what];
      if (ch !== undefined && Math.random() > ch) return; // не на каждое событие — иначе болтает без умолку
      const list = TRADER_LINES[what].concat(TRADER_MAT && TRADER_LINES_MAT[what] || []);
      let k = (Math.random() * list.length) | 0;
      if (list.length > 1 && list[k] === this.last) k = (k + 1) % list.length; // не повторять одно и то же подряд
      text = this.last = list[k];
    }
    if (!text) return;
    const team = Game.myTeam || 0;
    UI.feed(`📻 ${TRADERS[team].name}: ${text}`);
    Voice.speak(text, team, 1, true);
  },
};
