// ============================================================
// net.js — ОНЛАЙН
// Два способа связи с одинаковыми командами:
//  • 'online' — через интернет (библиотека PeerJS, связь напрямую
//    браузер↔браузер; бесплатный сервер PeerJS только «знакомит» игроков);
//  • 'local'  — две вкладки одного браузера (для проверки без друга).
// Тот, кто создал комнату, — «хост»: он считает генераторы и победу.
// ============================================================

const Net = {
  mode: null,        // 'online' | 'local'
  isHost: false,
  code: '',
  myId: '',
  peers: new Map(),  // id → { send(msg), lastSeen }
  handlers: { message: () => {}, join: () => {}, leave: () => {}, ready: () => {}, error: () => {} },
  peer: null, channel: null,

  on(event, fn) { this.handlers[event] = fn; },

  makeCode() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без похожих O/0, I/1
    let s = '';
    for (let i = 0; i < 5; i++) s += abc[(Math.random() * abc.length) | 0];
    return s;
  },

  // ---------- Создать комнату ----------
  host(mode) {
    this.mode = mode; this.isHost = true;
    this.code = this.makeCode();
    if (mode === 'local') return this.localStart(true);

    this.peer = new Peer(NET_PREFIX + this.code, { debug: 0 });
    this.peer.on('open', (id) => { this.myId = id; this.handlers.ready(this.code); });
    this.peer.on('connection', (conn) => {
      conn.on('open', () => {
        if (this.peers.size >= 1) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 500); return; }
        this.addPeer(conn.peer, (m) => conn.send(m));
        conn.on('data', (m) => this.receive(conn.peer, m));
        conn.on('close', () => this.dropPeer(conn.peer));
      });
    });
    this.peer.on('error', (e) => {
      if (e.type === 'unavailable-id') { this.peer.destroy(); this.host(mode); return; } // код занят — новый
      this.handlers.error(this.errorText(e));
    });
  },

  // ---------- Войти по коду ----------
  join(mode, code) {
    this.mode = mode; this.isHost = false;
    this.code = code.trim().toUpperCase();
    if (mode === 'local') return this.localStart(false);

    this.peer = new Peer({ debug: 0 });
    this.peer.on('open', (id) => {
      this.myId = id;
      const conn = this.peer.connect(NET_PREFIX + this.code, { reliable: true, serialization: 'json' });
      conn.on('open', () => {
        this.addPeer('host', (m) => conn.send(m));
        this.handlers.ready(this.code);
      });
      conn.on('data', (m) => this.receive('host', m));
      conn.on('close', () => this.dropPeer('host'));
    });
    this.peer.on('error', (e) => this.handlers.error(this.errorText(e)));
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
        if (this.peers.size >= 1) { this.channel.postMessage({ from: 'host', to: from, msg: { t: 'full' } }); return; }
        this.addPeer(from, (m) => this.channel.postMessage({ from: 'host', to: from, msg: m }));
        this.channel.postMessage({ from: 'host', to: from, msg: { t: '_ok' } });
        return;
      }
      if (!asHost && msg.t === '_ok') {
        clearTimeout(this.joinTimer);
        this.addPeer('host', (m) => this.channel.postMessage({ from: this.myId, to: 'host', msg: m }));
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
      this.joinTimer = setTimeout(() => this.handlers.error('Комната не найдена (во второй вкладке нужно сначала создать комнату).'), 2500);
    }
  },

  // ---------- Общее ----------
  addPeer(id, send) {
    this.peers.set(id, { send, lastSeen: performance.now() });
    if (this.isHost) this.handlers.join(id);
  },
  dropPeer(id) {
    if (!this.peers.has(id)) return;
    this.peers.delete(id);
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
    for (const [id, p] of this.peers) if (!to || to === id) { try { p.send(msg); } catch (e) { /* связь оборвалась */ } }
  },
  // Проверка «молчунов»: если от игрока давно ничего нет — считаем, что он ушёл
  checkTimeouts() {
    const now = performance.now();
    for (const [id, p] of this.peers) if (now - p.lastSeen > NET_TIMEOUT * 1000) this.dropPeer(id);
  },
};
