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
    if (this.master) this.master.gain.value = this.muted ? 0 : SOUND_VOLUME;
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
