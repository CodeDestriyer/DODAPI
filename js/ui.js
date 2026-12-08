// ============================================================
// ui.js — ИНТЕРФЕЙС: здоровье, хотбар, ресурсы, сообщения,
// магазин, экраны паузы/победы
// ============================================================

const $ = (id) => document.getElementById(id);

const UI = {
  icons: {},

  init() {
    // иконки блоков берём прямо из атласа текстур
    this.icons = {
      wool: () => tileDataURL(App.atlas.canvas, Game.myTeam === 0 ? 'wool_r' : 'wool_b'),
      planks: () => tileDataURL(App.atlas.canvas, 'planks'),
      hard: () => tileDataURL(App.atlas.canvas, 'hard'),
    };
    const bar = $('hotbar');
    bar.innerHTML = '';
    HOTBAR.forEach((item, i) => {
      const d = document.createElement('div');
      d.className = 'slot';
      d.innerHTML = `<span class="key">${i + 1}</span><span class="ico"></span><span class="cnt"></span>`;
      d.onclick = () => { Game.slot = i; this.hud(); };
      bar.appendChild(d);
    });
    // магазин
    const list = $('shopList');
    list.innerHTML = '';
    SHOP.forEach((it, i) => {
      const b = document.createElement('button');
      const cost = `${it.cost.coin} <img class="coin" src="${itemIconURL('coin', 0)}">`;
      b.innerHTML = `<span class="key">${i + 1}</span> ${it.name} <span class="cost">${cost}</span>`;
      b.onclick = () => Game.buy(i);
      list.appendChild(b);
    });
  },

  // Обновить нижнюю панель и кровати
  hud() {
    const inv = Game.inv;
    if (!inv) return;
    // сердечки: 1 сердце = 2 единицы здоровья
    const hp = Math.max(0, Game.hp);
    let h = '';
    for (let i = 0; i < PLAYER.maxHp / 2; i++) h += hp >= (i + 1) * 2 ? '<i class="full">♥</i>' : hp === i * 2 + 1 ? '<i class="half">♥</i>' : '<i>♥</i>';
    $('hearts').innerHTML = h;
    $('res').innerHTML = `<img class="coin" src="${itemIconURL('coin', 0)}"> ${inv.coin}`;

    const slots = $('hotbar').children;
    HOTBAR.forEach((item, i) => {
      const s = slots[i];
      s.classList.toggle('sel', i === Game.slot);
      const ico = s.querySelector('.ico'), cnt = s.querySelector('.cnt');
      if (item === 'sword') { ico.innerHTML = inv.sword >= 0 ? `<img src="${itemIconURL('sword', inv.sword)}">` : ''; ico.title = inv.sword >= 0 ? SWORDS[inv.sword].name : 'Пустая рука'; cnt.textContent = ''; }
      else if (item === 'apple') { ico.innerHTML = inv.apple ? `<img src="${itemIconURL('apple', 0)}">` : ''; cnt.textContent = inv.apple || ''; }
      else {
        const src = this.icons[item]();
        ico.innerHTML = inv[item] ? `<img src="${src}">` : '';
        cnt.textContent = inv[item] || '';
      }
    });

    const bed = (t) => `<span style="color:${TEAMS[t].css}">${TEAMS[t].name}${t === Game.myTeam ? ' (ты)' : ''}: ${Game.beds[t] ? '🛏️ цела' : '❌ сломана'}</span>`;
    $('beds').innerHTML = bed(0) + bed(1);
    const s = $('sword');
    s.textContent = HOTBAR[Game.slot] === 'sword' ? (inv.sword >= 0 ? SWORDS[inv.sword].name : 'Кулак — меч купи у торговца') : '';
  },

  // Лента событий справа сверху
  feed(text) {
    const d = document.createElement('div');
    d.textContent = text;
    $('feed').appendChild(d);
    setTimeout(() => d.classList.add('fade'), 5000);
    setTimeout(() => d.remove(), 6000);
    while ($('feed').children.length > 6) $('feed').firstChild.remove();
  },

  // Крупная надпись в центре экрана
  center(text, secs) {
    const c = $('center');
    c.textContent = text;
    c.classList.add('show');
    clearTimeout(this.centerTimer);
    this.centerTimer = setTimeout(() => c.classList.remove('show'), secs * 1000);
  },

  setBreak(f) {
    $('breakbar').style.display = f > 0 ? 'block' : 'none';
    $('breakbar').firstElementChild.style.width = Math.min(100, f * 100) + '%';
  },

  setRespawn(n) {
    $('respawn').style.display = n > 0 ? 'block' : 'none';
    $('respawn').textContent = `Возрождение через ${n}…`;
  },

  flashDamage() {
    const d = $('damage');
    d.classList.remove('hit'); void d.offsetWidth; d.classList.add('hit');
  },

  lobby(html) { $('lobby').innerHTML = html; },

  // Подсказки внизу над хотбаром
  hint() {
    let t = '';
    if (Game.alive && Game.phase !== 'end' && Game.nearShop()) t = '<b>Клик по торговцу</b> (или <b>B</b>) — лавка';
    else if (Game.alive && Game.phase !== 'end' && Game.nearChest()) t = '<b>Клик по сундуку</b> — хранилище: его содержимое не пропадёт после смерти';
    if ($('hint').innerHTML !== t) $('hint').innerHTML = t;
  },

  // ---------- Магазин ----------
  openShop(force) {
    if (!Game.alive) return;
    if (!force && !Game.nearShop()) { this.feed('Подойди к торговцу на своём острове (клик по нему или B)'); return; }
    Game.shopOpen = true;
    if (Game.traders[Game.myTeam]) Game.traders[Game.myTeam].react('open'); // торговец кивает: «Чего желаешь?»
    $('shop').hidden = false;
    $('shopMsg').textContent = '';
    document.exitPointerLock();
  },
  closeShop() {
    if (!Game.shopOpen) return;
    Game.shopOpen = false;
    $('shop').hidden = true;
    App.lock();
  },
  shopMsg(t) { $('shopMsg').textContent = t; },

  // ---------- Сундук-хранилище ----------
  openChest() {
    if (!Game.alive) return;
    Game.chestOpen = true;
    $('chest').hidden = false;
    this.renderChest();
    document.exitPointerLock();
  },
  closeChest() {
    if (!Game.chestOpen) return;
    Game.chestOpen = false;
    $('chest').hidden = true;
    App.lock();
  },
  // Таблица: слева — что у тебя, справа — что в сундуке. Клик переносит всё этого вида.
  renderChest() {
    const icon = (id) => id === 'coin' ? `<img src="${itemIconURL('coin', 0)}">` : id === 'apple' ? `<img src="${itemIconURL('apple', 0)}">`
      : `<img src="${tileDataURL(App.atlas.canvas, id === 'wool' ? (Game.myTeam === 0 ? 'wool_r' : 'wool_b') : id)}">`;
    $('chestList').innerHTML = CHEST_ITEMS.map((it) => `
      <div class="crow">
        <button data-id="${it.id}" data-to="1" ${Game.inv[it.id] ? '' : 'disabled'}>${Game.inv[it.id]} →</button>
        <span class="cname">${icon(it.id)} ${it.name}</span>
        <button data-id="${it.id}" data-to="0" ${Game.chest[it.id] ? '' : 'disabled'}>← ${Game.chest[it.id]}</button>
      </div>`).join('');
    $('chestList').querySelectorAll('button').forEach((b) => b.onclick = () => Game.chestMove(b.dataset.id, b.dataset.to === '1'));
  },

  // ---------- Конец матча ----------
  showEnd(won, winner) {
    $('end').hidden = false;
    $('endTitle').textContent = won ? '🏆 ПОБЕДА!' : 'Поражение';
    $('endTitle').style.color = won ? '#ffd84a' : '#ff6a6a';
    $('endText').textContent = `Победили «${TEAMS[winner].name}».`;
    $('again').hidden = !Net.isHost;
    $('againWait').hidden = Net.isHost;
    document.exitPointerLock();
  },
  hideEnd() { $('end').hidden = true; },

  fatal(text) {
    $('fatalText').textContent = text;
    $('fatal').hidden = false;
    document.exitPointerLock();
  },

  // ---------- Надпись над генератором ----------
  textSprite(text) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    s.scale.set(0.9, 0.45, 1);
    s.userData.canvas = c;
    this.setTextSprite(s, text);
    return s;
  },
  setTextSprite(s, text) {
    const c = s.userData.canvas, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    if (text) {
      ctx.font = 'bold 40px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.strokeText(text, 64, 32);
      ctx.fillStyle = '#fff';
      ctx.fillText(text, 64, 32);
    }
    s.material.map.needsUpdate = true;
  },
};
