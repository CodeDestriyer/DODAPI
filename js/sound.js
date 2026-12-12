// ============================================================
// sound.js — ЗВУКИ, СИНТЕЗИРОВАННЫЕ КОДОМ
// Никаких чужих звуковых файлов: каждый звук собирается из «шума»
// (как шорох) и «тона» (как писк), пропущенных через фильтры.
// Ткань — глухо, дерево — стук, камень — звонко и сухо.
// ============================================================

const Sound = {
  ctx: null,
  master: null,
  muted: false,
  noiseBuf: null,

  // Звук можно включить только после клика игрока — браузер так требует
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = SOUND_VOLUME;
    this.master.connect(this.ctx.destination);
    // одна секунда белого шума — из неё режем все шорохи
    const n = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, n, n);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return true;
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) Voice.stop(); // торговец замолкает сразу
    if (this.master) { this.master.gain.cancelScheduledValues(this.ctx.currentTime); this.master.gain.value = this.muted ? 0 : SOUND_VOLUME; }
    return this.muted;
  },

  // Шорох: шум через фильтр. type — lowpass/bandpass/highpass, freq — «высота»
  noise(dur, type, freq, q, vol, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4; // каждый раз чуть по-разному
    const f = c.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  },

  // Тон: волна заданной частоты, может «съезжать» к to
  tone(freq, dur, vol, wave = 'sine', to = 0, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  },

  // Из чего блок: ткань / дерево / камень
  material(type) {
    if (type === B.WOOL_R || type === B.WOOL_B || type === B.LEAVES || type === B.SANDBAG || bedTeam(type) >= 0) return 'cloth';
    if (type === B.PLANKS || type === B.CRATE || type === B.LOG || type === B.CHEST) return 'wood';
    return 'stone';
  },

  // Тише, если далеко от нас (pos — {x,y,z} или ничего = рядом)
  far(pos, range = 28) {
    if (!pos || !App.player) return 1;
    const p = App.player.pos;
    const d = Math.hypot(pos.x + 0.5 - p.x, pos.y + 0.5 - p.y, pos.z + 0.5 - p.z);
    return Math.max(0, 1 - d / range);
  },

  // Звук блока: what — dig (стук при ломании), break (сломали), place (поставили)
  block(what, type, pos) {
    if (!this.ensure()) return;
    const k = this.far(pos);
    if (k <= 0) return;
    const m = this.material(type);
    const loud = (what === 'dig' ? 0.35 : what === 'break' ? 0.9 : 0.7) * k;
    const len = what === 'dig' ? 0.07 : what === 'break' ? 0.22 : 0.12;
    if (m === 'cloth') this.noise(len * 1.2, 'lowpass', 700, 0.7, loud * 0.9);
    else if (m === 'wood') {
      this.noise(len, 'bandpass', 900, 1.5, loud);
      this.tone(what === 'break' ? 160 : 210, len * 0.9, loud * 0.5, 'triangle', 120);
      if (what === 'break') this.noise(0.12, 'bandpass', 600, 2, loud * 0.6, 0.06);
    } else {
      this.noise(len, 'highpass', 1800, 0.8, loud * 0.8);
      this.noise(len * 0.8, 'bandpass', 3200, 3, loud * 0.5);
      if (what === 'break') this.noise(0.15, 'highpass', 1200, 0.7, loud * 0.5, 0.05);
    }
  },

  // Жужжание FPV-дрона (v0.58): непрерывный звук, пока он летит. Два моторных тона (пила + меандр) через фильтр.
  // Возвращает { set(freq, vol), stop() } — частота растёт с газом, громкость — от расстояния.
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
  play(name, pos) {
    if (!this.ensure()) return;
    const k = this.far(pos, name === 'boom' ? 110 : name === 'shot' || name === 'pistol' || name === 'ak' || name === 'rocket' ? 70 : 28); // выстрелы и взрывы слышно издалека
    if (k <= 0) return;
    switch (name) {
      case 'pistol': // пистолет игрока: резкий хлопок + щелчок затвора
        this.noise(0.04, 'highpass', 3500, 0.7, 0.8 * k);
        this.noise(0.16, 'bandpass', 1100, 0.9, 1.0 * k);
        this.tone(160, 0.1, 0.6 * k, 'square', 60);
        this.noise(0.02, 'highpass', 5000, 2, 0.25 * k, 0.07);
        break;
      case 'ak': // автомат: громче и ниже пистолета — тяжёлый хлопок, «бум» и звон металла
        this.noise(0.035, 'highpass', 2800, 0.7, 0.9 * k);
        this.noise(0.13, 'bandpass', 650, 0.8, 1.1 * k);
        this.noise(0.22, 'lowpass', 900, 0.7, 0.7 * k);
        this.tone(120, 0.12, 0.7 * k, 'square', 45);
        this.tone(2600, 0.03, 0.06 * k, 'square', 1800, 0.03);
        break;
      case 'rocket': // выстрел РПГ: глухой хлопок пуска и долгое шипение двигателя
        this.noise(0.08, 'lowpass', 500, 0.7, 1.0 * k);
        this.tone(90, 0.18, 0.6 * k, 'sine', 40);
        this.noise(0.9, 'bandpass', 1800, 0.6, 0.45 * k, 0.03);
        this.noise(0.6, 'highpass', 3000, 0.5, 0.2 * k, 0.05);
        break;
      case 'boom': // взрыв: удар, низкий гул и осыпающиеся обломки
        this.noise(0.06, 'highpass', 1500, 0.5, 1.0 * k);
        this.noise(0.9, 'lowpass', 300, 0.8, 1.4 * k);
        this.noise(0.5, 'bandpass', 700, 0.7, 0.8 * k, 0.02);
        this.tone(70, 0.7, 0.9 * k, 'sine', 28);
        this.tone(45, 0.9, 0.6 * k, 'triangle', 25, 0.05);
        this.noise(0.4, 'highpass', 2500, 0.7, 0.25 * k, 0.25); // камешки сыплются
        break;
      case 'empty':  // пустой магазин — сухой щелчок
        this.noise(0.02, 'highpass', 4000, 2, 0.5 * k);
        break;
      case 'reload':  // магазин вынули
        this.noise(0.03, 'bandpass', 2500, 3, 0.5 * k);
        this.tone(700, 0.04, 0.15 * k, 'square', 400, 0.05);
        break;
      case 'reload2': // магазин вставили и передёрнули затвор
        this.noise(0.03, 'bandpass', 2000, 3, 0.6 * k);
        this.noise(0.04, 'highpass', 3000, 2, 0.6 * k, 0.12);
        this.tone(900, 0.03, 0.15 * k, 'square', 500, 0.14);
        break;
      case 'hitmark':  // попал в тело
        this.tone(1500, 0.05, 0.25 * k, 'square');
        break;
      case 'headshot': // попал в голову — звонче
        this.tone(2200, 0.06, 0.3 * k, 'square');
        this.tone(3000, 0.08, 0.2 * k, 'square', 0, 0.04);
        break;
      case 'shot':  // выстрел боевика: хлопок + низкий «бум»
        this.noise(0.05, 'highpass', 2500, 0.7, 0.7 * k);
        this.noise(0.22, 'lowpass', 1400, 0.8, 0.9 * k);
        this.tone(110, 0.16, 0.5 * k, 'sine', 45);
        break;
      case 'hit':   // удар по игроку
        this.noise(0.1, 'lowpass', 900, 1, 0.9 * k);
        this.tone(140, 0.12, 0.6 * k, 'sine', 60);
        break;
      case 'hurt':  // попали по нам
        this.noise(0.12, 'lowpass', 1200, 1, 1 * k);
        this.tone(220, 0.18, 0.5 * k, 'square', 110);
        break;
      case 'swing': // взмах мимо
        this.noise(0.09, 'bandpass', 2400, 0.8, 0.15 * k);
        break;
      case 'coin':  // монетки
        this.tone(1320, 0.08, 0.25 * k, 'square');
        this.tone(1980, 0.12, 0.2 * k, 'square', 0, 0.06);
        break;
      case 'click': // переложил предмет в инвентаре
        this.noise(0.025, 'bandpass', 3000, 2, 0.25 * k);
        break;
      case 'chest': // открыл армейский сундук: металлические защёлки и крышка
        this.noise(0.03, 'highpass', 3500, 2, 0.5 * k);
        this.noise(0.03, 'highpass', 3500, 2, 0.5 * k, 0.07);
        this.noise(0.18, 'lowpass', 600, 1, 0.5 * k, 0.12);
        this.tone(180, 0.15, 0.25 * k, 'square', 120, 0.12);
        break;
      case 'deny':  // не хватает / нельзя
        this.tone(180, 0.15, 0.3 * k, 'square', 140);
        break;
      case 'bed':   // кровать сломана
        this.tone(660, 0.25, 0.4 * k, 'square', 330);
        this.tone(440, 0.35, 0.4 * k, 'square', 220, 0.2);
        break;
    }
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
    if (this.audio) { this.audio.pause(); this.audio = null; }
    this.duck(false);
  },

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
    if (!Sound.master || Sound.muted) return;
    const g = Sound.master.gain, t = Sound.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(SOUND_VOLUME * (on ? TRADER_VOICE.duck : 1), t, 0.08);
  },

  // Сказать фразу. who — номер торговца (свой тембр), vol — громкость 0..1
  speak(text, who = 0, vol = 1) {
    if (!TRADER_VOICE.on || Sound.muted || vol <= 0) return;
    const tune = TRADER_VOICE.voices[who] || TRADER_VOICE.voices[0];
    // 1) живая запись нейро-голосом (v0.41) — если фраза озвучена заранее
    const h = this.hash(text);
    if (this.recorded(who, h)) {
      this.stop(); // новая фраза перебивает старую
      const a = this.audio = new Audio('voice/' + this.folder(who) + '/' + h + '.mp3'); // так работает и при открытии index.html двойным кликом
      a.volume = Math.min(1, vol);
      a.onplay = () => this.duck(true);
      a.onended = a.onerror = () => { if (this.audio === a) { this.audio = null; this.duck(false); } };
      a.play().catch(() => {});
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
      u.onstart = () => this.duck(true);
      u.onend = u.onerror = () => setTimeout(() => { if (!speechSynthesis.speaking) this.duck(false); }, 150);
      speechSynthesis.speak(u);
    } else {
      this.mumble(text, tune.pitch, vol);
    }
  },

  // «Бубнёж»: на каждый слог — короткий гудок с гласным призвуком. Смешно и понятно, что он что-то говорит.
  mumble(text, pitch, vol) {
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
      o.connect(f); f.connect(g); g.connect(Sound.master);
      o.start(t); o.stop(t + d + 0.02);
      t += d + 0.02 + (/[ ,]/.test(text[(i * text.length / syll) | 0]) ? 0.06 : 0);
    }
  },
};
Voice.init();
