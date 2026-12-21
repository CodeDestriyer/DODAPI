// ============================================================
// net.js — ОНЛАЙН
// Два способа связи с одинаковыми командами:
//  • 'online' — через интернет (библиотека PeerJS, связь напрямую
//    браузер↔браузер; бесплатный сервер PeerJS только «знакомит» игроков);
//  • 'local'  — две вкладки одного браузера (для проверки без друга).
// Тот, кто создал комнату, — «хост»: он считает генераторы и победу.
// Возвращение (v1.54, просьба владельца «кто-то вышел — чтобы мог заново зайти»): связь пропала — гость сам
// стучится к хосту снова (retry), хост ждёт и пускает того же игрока обратно; пока связи нет, важные сообщения
// (блоки, кровати, взрывы, мины…) копятся в очереди и уходят, когда соперник вернётся (flush). Хост после перезагрузки
// занимает тот же код комнаты (host(mode, code)). Что досылать после перезагрузки — resume.js.
// ============================================================

const Net = {
  mode: null,        // 'online' | 'local'
  isHost: false,
  code: '',
  myId: '',
  peers: new Map(),  // id → { send(msg), close(), lastSeen }
  handlers: { message: () => {}, join: () => {}, leave: () => {}, ready: () => {}, error: () => {} },
  peer: null, channel: null,
  retrying: false,   // гость: связь с хостом пропала — переподключаемся (ошибки «нет комнаты» не показываем)
  keep: false,       // идёт матч: пока соперника нет, важные сообщения копим в очереди (ставит game.js)
  queue: [],
  // какие сообщения нельзя терять, пока соперника нет: то, что меняет мир и чужие вещи
  QUEUE: new Set(['block', 'bed', 'bedTake', 'bedPut', 'boom', 'mn', 'carWreck', 'sdead', 'loot', 'dep', 'depBreak']), // dep, depBreak — склад (v1.55)

  on(event, fn) { this.handlers[event] = fn; },

  makeCode() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без похожих O/0, I/1
    let s = '';
    for (let i = 0; i < 5; i++) s += abc[(Math.random() * abc.length) | 0];
    return s;
  },

  // ---------- Создать комнату (code — занять старый код: хост вернулся после перезагрузки) ----------
  host(mode, code, tries = 0) {
    this.mode = mode; this.isHost = true;
    this.code = code || this.makeCode();
    if (mode === 'local') return this.localStart(true);

    this.peer = new Peer(NET_PREFIX + this.code, { debug: 0 });
    this.peer.on('open', (id) => { this.myId = id; this.handlers.ready(this.code); });
    this.peer.on('connection', (conn) => {
      conn.on('open', () => {
        // кто-то уже есть: если он давно молчит — это прошлое подключение вернувшегося гостя, его убираем
        for (const [id, p] of this.peers) if (id === conn.peer || performance.now() - p.lastSeen > NET_STALE * 1000) this.dropPeer(id);
        if (this.peers.size >= 1) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 500); return; }
        const entry = this.addPeer(conn.peer, (m) => conn.send(m), () => conn.close());
        conn.on('data', (m) => this.receive(conn.peer, m));
        conn.on('close', () => { if (this.peers.get(conn.peer) === entry) this.dropPeer(conn.peer); });
      });
    });
    this.peer.on('disconnected', () => this.wakePeer()); // отвалились от сервера знакомств — новые подключения не придут, вернуться
    this.peer.on('error', (e) => {
      if (e.type === 'unavailable-id') {
        this.peer.destroy();
        // код занят: новая комната — новый код; возвращаемся в свою — сервер ещё помнит старую вкладку, ждём
        if (!code) { this.host(mode); return; }
        if (tries >= NET_RECLAIM) { this.handlers.error('Комната ещё занята. Попробуй через минуту.'); return; }
        setTimeout(() => this.host(mode, code, tries + 1), 3000);
        return;
      }
      if (this.peer.open && e.type !== 'browser-incompatible') return; // комната открыта — сбой связи не смертелен, гость переподключится
      this.handlers.error(this.errorText(e));
    });
  },

  // ---------- Войти по коду ----------
  join(mode, code) {
    this.mode = mode; this.isHost = false;
    this.code = code.trim().toUpperCase();
    if (mode === 'local') return this.localStart(false);
    this.newPeer();
  },
  newPeer() {
    this.peer = new Peer({ debug: 0 });
    this.peer.on('open', (id) => { this.myId = id; this.connect(); });
    this.peer.on('disconnected', () => this.wakePeer());
    this.peer.on('error', (e) => {
      // переподключаемся: «комната не найдена» — хост ещё не вернулся, стучимся дальше; связь с хостом есть — сбой сервера знакомств не важен
      if ((this.retrying || this.peers.has('host')) && e.type !== 'browser-incompatible') return;
      this.handlers.error(this.errorText(e));
    });
  },
  connect() {
    this.connectAt = performance.now();
    const conn = this.peer.connect(NET_PREFIX + this.code, { reliable: true, serialization: 'json' });
    let entry = null;
    conn.on('open', () => {
      if (this.peers.has('host')) { conn.close(); return; } // уже подключились другим стуком
      this.retrying = false;
      entry = this.addPeer('host', (m) => conn.send(m), () => conn.close());
      this.handlers.ready(this.code);
    });
    conn.on('data', (m) => { if (this.peers.get('host') === entry) this.receive('host', m); });
    conn.on('close', () => { if (entry && this.peers.get('host') === entry) this.dropPeer('host'); });
  },
  // сервер знакомств отключил нас (сон компьютера, обрыв) — подключиться снова
  wakePeer() {
    setTimeout(() => { if (this.peer && !this.peer.destroyed && this.peer.disconnected) try { this.peer.reconnect(); } catch (e) { /* попробуем позже */ } }, 1000);
  },

  // Гость: связь с хостом пропала — стучимся снова, пока не ответит (хост мог перезагрузить вкладку)
  retry() {
    if (this.isHost || this.retryTimer) return;
    this.retrying = true;
    const tick = () => {
      if (this.peers.has('host')) { clearInterval(this.retryTimer); this.retryTimer = null; return; }
      if (this.mode === 'local') { this.channel.postMessage({ from: this.myId, to: 'host', msg: { t: '_join' } }); return; }
      if (!this.peer || this.peer.destroyed) { this.newPeer(); return; }
      if (this.peer.disconnected) { try { this.peer.reconnect(); } catch (e) { this.peer.destroy(); } return; }
      if (this.peer.open && performance.now() - (this.connectAt || 0) > 6000) this.connect(); // прошлый стук ещё в пути — не дублируем
    };
    this.retryTimer = setInterval(tick, NET_RETRY * 1000);
    tick();
  },

  errorText(e) {
    const map = {
      'peer-unavailable': 'Комната не найдена. Проверь код (и что друг не закрыл вкладку).',
      'network': 'Нет связи с сервером знакомств. Проверь интернет.',
      'server-error': 'Сервер знакомств не отвечает. Попробуй позже.',
      'browser-incompatible': 'Браузер не умеет онлайн. Попробуй Chrome, Edge или Firefox.',
      'socket-error': 'Связь с сервером знакомств оборвалась.',
    };
    return map[e.type] || ('Ошибка сети: ' + (e.type || e.message || e));
  },

  // ---------- Две вкладки (BroadcastChannel) ----------
  localStart(asHost) {
    this.myId = asHost ? 'host' : 'g' + Math.random().toString(36).slice(2, 8);
    this.channel = new BroadcastChannel(NET_PREFIX + this.code);
    this.channel.onmessage = (e) => {
      const { from, to, msg } = e.data;
      if (to && to !== this.myId) return;
      if (asHost && msg.t === '_join') {
        if (this.peers.has(from)) { this.channel.postMessage({ from: 'host', to: from, msg: { t: '_ok' } }); return; } // уже здесь — повтор
        for (const [id, p] of this.peers) if (performance.now() - p.lastSeen > NET_STALE * 1000) this.dropPeer(id);
        if (this.peers.size >= 1) { this.channel.postMessage({ from: 'host', to: from, msg: { t: 'full' } }); return; }
        this.addPeer(from, (m) => this.channel.postMessage({ from: 'host', to: from, msg: m }), () => this.channel.postMessage({ from: 'host', to: from, msg: { t: '_leave' } }));
        this.channel.postMessage({ from: 'host', to: from, msg: { t: '_ok' } });
        return;
      }
      if (!asHost && msg.t === '_ok') {
        clearTimeout(this.joinTimer);
        if (this.peers.has('host')) return; // уже подключены (ответ на повторный стук)
        this.retrying = false;
        this.addPeer('host', (m) => this.channel.postMessage({ from: this.myId, to: 'host', msg: m }),
          () => this.channel.postMessage({ from: this.myId, to: 'host', msg: { t: '_leave' } }));
        this.handlers.ready(this.code);
        return;
      }
      if (msg.t === '_leave') { this.dropPeer(asHost ? from : 'host'); return; }
      this.receive(asHost ? from : 'host', msg);
    };
    addEventListener('beforeunload', () => this.channel && this.channel.postMessage({ from: this.myId, msg: { t: '_leave' } }));
    if (asHost) setTimeout(() => this.handlers.ready(this.code), 0);
    else {
      this.channel.postMessage({ from: this.myId, to: 'host', msg: { t: '_join' } });
      this.joinTimer = setTimeout(() => { if (!this.retrying) this.handlers.error('Комната не найдена (во второй вкладке нужно сначала создать комнату).'); }, 2500);
    }
  },

  // ---------- Общее ----------
  addPeer(id, send, close) {
    const entry = { send, close, lastSeen: performance.now() };
    this.peers.set(id, entry);
    if (this.isHost) this.handlers.join(id);
    return entry;
  },
  dropPeer(id) {
    const p = this.peers.get(id);
    if (!p) return;
    this.peers.delete(id);
    try { p.close(); } catch (e) { /* уже закрыто */ }
    this.handlers.leave(id);
  },
  receive(from, msg) {
    const p = this.peers.get(from);
    if (p) p.lastSeen = performance.now();
    if (msg.t === 'full') { this.handlers.error('Комната уже занята (игра 1 на 1).'); return; }
    if (!p) return;
    this.handlers.message(from, msg);
  },
  send(msg, to) {
    if (!this.peers.size) { // соперника нет — важное копим до его возвращения
      if (this.keep && this.QUEUE.has(msg.t) && this.queue.length < NET_QUEUE) this.queue.push(msg);
      return;
    }
    for (const [id, p] of this.peers) if (!to || to === id) { try { p.send(msg); } catch (e) { /* связь оборвалась */ } }
  },
  // Соперник вернулся (у него всё в памяти) — отдать, что накопилось без него
  flush() {
    const q = this.queue;
    this.queue = [];
    for (const m of q) this.send(m);
  },
  // Проверка «молчунов»: если от игрока давно ничего нет — считаем, что он ушёл (подключение закрываем — он переподключится)
  checkTimeouts() {
    const now = performance.now();
    for (const [id, p] of this.peers) if (now - p.lastSeen > NET_TIMEOUT * 1000) this.dropPeer(id);
  },
};
