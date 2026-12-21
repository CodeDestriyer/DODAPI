// ============================================================
// ui.js — ИНТЕРФЕЙС: здоровье, хотбар, ресурсы, сообщения,
// магазин, экраны паузы/победы
// ============================================================

const $ = (id) => document.getElementById(id);

// 75 → «1:15»
function clockText(sec) { return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }

const UI = {
  icons: {},

  init() {
    const bar = $('hotbar');
    bar.innerHTML = '';
    for (let i = 0; i < INV_HOTBAR; i++) {
      const d = document.createElement('div');
      d.className = 'slot';
      d.innerHTML = `<span class="key">${i + 1}</span><span class="ico"></span><span class="cnt"></span>`;
      d.onclick = () => { Game.slot = i; this.hud(); };
      bar.appendChild(d);
    }
    this.initInvWindow();
  },

  // Картинка предмета: блоки — кубиком, остальное — пиксельной иконкой
  itemIcon(id) {
    const it = ITEMS[id];
    if (id === 'coin') return itemIconURL('coin', 0);
    if (it.gun) return itemIconURL(it.gun, 0);
    if (id === 'ammo') return itemIconURL('ammo', 0);
    if (it.sword !== undefined) return itemIconURL('sword', it.sword);
    if (it.tool) return itemIconURL(it.tool, 0);
    if (id === 'chest') return blockIconURL('chest_top', 'chest_side');
    if (id === 'depot') return blockIconURL('planks', 'chest_side'); // склад в руках (v1.55)
    if (id === 'bed') return Game.myTeam ? blockIconURL('bed_b_head', 'bed_b_side') : blockIconURL('bed_r_head', 'bed_r_side');
    const tile = id === 'wood' ? 'planks' : id;
    return blockIconURL(tile, tile);
  },

  // Нарисовать ячейку: картинка + количество (если больше одного; у пистолета и автомата — патроны)
  drawSlot(el, s) {
    const gun = s && ITEMS[s.id].gun && !GUNS[ITEMS[s.id].gun].rocket; // у РПГ цифры нет — она одноразовая
    const key = s ? s.id + ':' + s.n + (gun ? ':' + Game.ammo[gun] : '') + ':' + Game.myTeam : '';
    if (el.dataset.k === key) return; // не изменилось — не трогаем (чтобы не мигало)
    el.dataset.k = key;
    const cnt = !s ? '' : gun ? Game.ammo[gun] : s.n > 1 ? s.n : '';
    el.querySelector('.ico').innerHTML = s ? `<img src="${this.itemIcon(s.id)}">` : '';
    el.querySelector('.cnt').textContent = cnt;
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
    $('res').innerHTML = Game.free ? 'тестовый режим' : `<img class="coin" src="${itemIconURL('coin', 0)}"> ${Game.coins()}`;
    this.updateShop(); // монетки могли прийти, пока лавка открыта
    if (Game.mapOpen) this.updateCoins(); // и на карте планшета

    const slots = $('hotbar').children;
    for (let i = 0; i < INV_HOTBAR; i++) {
      slots[i].classList.toggle('sel', i === Game.slot);
      this.drawSlot(slots[i], inv[i]);
    }
    if (Game.chestOpen) this.renderInv(); // окно сундука открыто — тоже обновить

    this.top();
    this.itemName();
    // патроны — только когда ствол в руке: «в магазине / в запасе»
    const a = $('ammo');
    let gun = inv[Game.slot] && ITEMS[inv[Game.slot].id].gun;
    if (gun && GUNS[gun].rocket) gun = null; // у РПГ счётчика нет
    a.hidden = !gun;
    if (gun) {
      const n = Game.ammo[gun], G = GUNS[gun], left = Game.ammoLeft();
      a.classList.toggle('low', n <= Math.ceil(G.mag / 4));
      a.classList.toggle('none', left === 0);
      a.innerHTML = Game.reloadT > 0 && Game.reloadGun === gun ? '<span class="rl">перезарядка…</span>' :
        `<b>${n}</b> / <span class="left">${left}</span>`; // запас 0 — просто красная цифра, без надписей
    }
  },

  // Прицел-крестик: show — показывать ли (со стволом в руке его нет, v0.65)
  crosshair(show) {
    if (this.xhairShow === show) return; // не изменилось — не трогаем
    this.xhairShow = show;
    $('crosshair').style.display = show ? '' : 'none';
  },

  // Бинокль (v0.84): r — { d } (дальномер, d = null — далеко) или null — не смотрим. Крестик под маской прячем.
  binoc(r) {
    const on = !!r;
    if (on !== this.binocOn) {
      this.binocOn = on;
      $('binoc').hidden = !on;
      $('crosshair').style.visibility = on ? 'hidden' : '';
    }
    if (on) {
      const t = r.d === null ? '— — — м' : Math.round(r.d) + ' м';
      if (t !== this.binocTxt) { this.binocTxt = t; $('binocRange').textContent = t; }
    }
  },

  // Отметка попадания у прицела: белая — в тело, красная — в голову
  hitMarker(head) {
    const h = $('hitmark');
    h.className = ''; void h.offsetWidth;
    h.className = head ? 'show head' : 'show';
  },

  // Название предмета над хотбаром — мелькает на секунду, когда берёшь другой предмет
  itemName() {
    const cur = Game.inv[Game.slot];
    const name = cur ? ITEMS[cur.id].name : '';
    if (name === this.shownName) return;
    this.shownName = name;
    const s = $('sword');
    s.textContent = name;
    s.classList.add('show');
    clearTimeout(this.nameTimer);
    this.nameTimer = setTimeout(() => s.classList.remove('show'), 1200);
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

  setRespawn(n) {
    $('respawn').style.display = n > 0 ? 'block' : 'none';
    $('respawn').textContent = `Возрождение через ${n}…`;
  },

  // чёрный экран после смерти (v1.38): включается и гаснет резко, без плавности
  setBlack(on) { $('deathBlack').classList.toggle('show', on); },

  flashDamage() {
    const d = $('damage');
    d.classList.remove('hit'); void d.offsetWidth; d.classList.add('hit');
  },

  lobby(html) { $('lobby').innerHTML = html; },

  // ---------- Закупки (v1.27: вкладка планшета, B — где угодно; сам планшет — tacmap.js) ----------
  openShop() { TacMap.open('shop'); },
  closeShop() { if (Game.shopOpen) TacMap.close(); },
  shopMsg(t) { $('shopMsg').textContent = t; },

  // картинка товара: блоки — кубиком, мечи/яблоко — пиксельной иконкой
  shopIcon(it) {
    if (it.icon === 'sword') return itemIconURL('sword', it.tier);
    if (it.icon === 'gun' || it.icon === 'ak' || it.icon === 'ammo' || it.icon === 'rpg' || it.icon === 'fpv' || it.icon === 'shahed' || it.icon === 'medkit' || it.icon === 'car' || it.icon === 'pickup' || it.icon === 'heli' || it.icon === 'binoc' || it.icon === 'smoke' || it.icon === 'mine') return itemIconURL(it.icon, 0);
    if (it.icon === 'chest') return blockIconURL('chest_top', 'chest_side');
    if (it.icon === 'soldier') return itemIconURL('soldier', Game.myTeam); // каска с полосой своей команды
    if (it.icon === 'medic') return itemIconURL('medic', Game.myTeam);     // то же + белый крест
    if (it.icon === 'uav') return itemIconURL('uav', Game.myTeam);         // то же + очки и антенна (оператор БПЛА)
    const tile = it.icon;
    return blockIconURL(tile, tile);
  },

  // Плитки лавки (строим при каждом открытии и при смене вкладки)
  // Сверху — вкладки-разделы (SHOP_TABS), ниже — товары только этого раздела.
  // У плитки data-i — номер товара в SHOP (по нему покупаем), клавиши товаров общие на всю лавку.
  shopTab: 0, // открытая вкладка — помнится между открытиями лавки
  buildShop() {
    const tabs = $('shopTabs');
    tabs.innerHTML = '';
    SHOP_TABS.forEach((t, k) => {
      const b = document.createElement('button');
      b.className = 'stab' + (k === this.shopTab ? ' on' : '');
      b.textContent = t.name;
      b.onpointerdown = (e) => { if (e.button === 0) this.setShopTab(k); };
      tabs.appendChild(b);
    });
    const list = $('shopList');
    list.innerHTML = '';
    const tab = SHOP_TABS[this.shopTab].id;
    SHOP.forEach((it, i) => {
      if (it.tab !== tab) return;
      const b = document.createElement('button');
      b.className = 'tile';
      b.dataset.i = i;
      b.innerHTML = (it.key ? `<span class="num">${it.key}</span>` : '') + `<img class="tico" src="${this.shopIcon(it)}">` + // нет клавиши — нет и значка
        (it.count ? `<span class="tcnt">${it.count}</span>` : '') +
        `<span class="tname">${it.name}</span><span class="tprice"></span>`;
      // покупаем сразу при нажатии (не ждём, пока кнопку отпустят) — так быстрее
      b.onpointerdown = (e) => { if (e.button === 0) Game.buy(i); };
      list.appendChild(b);
    });
    this.updateShop();
  },

  // Переключить вкладку лавки: k — номер вкладки, step — на сколько сдвинуть (Q/E — ±1, по кругу)
  setShopTab(k, step) {
    const n = SHOP_TABS.length;
    k = step ? (this.shopTab + step + n) % n : k;
    if (k === this.shopTab) return;
    this.shopTab = k;
    Sound.play('click');
    this.buildShop();
  },

  // Монетки в углу планшета (видно и на карте)
  updateCoins() {
    $('shopCoins').innerHTML = Game.free ? 'всё бесплатно' : `<img src="${itemIconURL('coin', 0)}"> ${Game.coins()}`;
  },

  // Что по карману, что уже есть — перекрашиваем плитки
  updateShop() {
    if (!Game.shopOpen) return;
    const coinImg = `<img src="${itemIconURL('coin', 0)}">`;
    this.updateCoins();
    [...$('shopList').children].forEach((b) => {
      const i = +b.dataset.i, it = SHOP[i];
      // нельзя купить (уже есть / не хватает монеток / нет места) — плитка серая
      const why = Game.planBuy(i).why;
      b.classList.toggle('owned', why === 'owned');
      b.classList.toggle('cant', !!why && why !== 'owned');
      b.querySelector('.tprice').innerHTML =
        why === 'owned' ? '✔ есть' :
        why === 'full' ? 'нет места' :
        why === 'nodepot' ? 'склад не стоит' :
        Game.free ? 'бесплатно' : `${coinImg} ${it.cost.coin} <i class="lock">🔒</i>`;
    });
  },

  // Отклик плитки на покупку: ok — вспышка и «+16», иначе — тряска.
  // Купил клавишей товар из другой вкладки — открываем его вкладку, чтобы было видно, что купилось.
  shopResult(i, ok) {
    const k = SHOP_TABS.findIndex(t => t.id === SHOP[i].tab);
    if (k >= 0 && k !== this.shopTab) { this.shopTab = k; this.buildShop(); }
    const b = $('shopList').querySelector(`[data-i="${i}"]`);
    if (!b) return;
    b.classList.remove('okFlash', 'noFlash');
    void b.offsetWidth; // перезапуск анимации
    b.classList.add(ok ? 'okFlash' : 'noFlash');
    if (ok) {
      const plus = document.createElement('span');
      plus.className = 'plus';
      plus.textContent = SHOP[i].count ? '+' + SHOP[i].count : '+1';
      b.appendChild(plus);
      setTimeout(() => plus.remove(), 700);
    }
    this.updateShop();
  },

  // ---------- Окно сундука (как в Майнкрафте) ----------
  // Сверху — сундук, снизу — 4 ячейки игрока. Мышка:
  //   ЛКМ — взять стопку / положить / сложить в одну / поменять местами;
  //   ПКМ — взять половину / положить одну штуку;
  //   Shift + ЛКМ — перекинуть стопку в другую часть (сундук ⇄ инвентарь);
  //   цифра 1–4 над ячейкой — поменять её с ячейкой игрока. E или Esc — закрыть.
  cursor: null,  // стопка, которую держим мышкой
  hover: null,   // над какой ячейкой мышка: { box: 'inv' | 'chest', i }
  chestCells: null, // ячейки открытого сундука: армейский (Game.chest) или в вездеходе (v0.89)

  initInvWindow() {
    const grid = (id, box, from, to) => {
      const g = $(id);
      g.innerHTML = '';
      for (let i = from; i < to; i++) {
        const d = document.createElement('div');
        d.className = 'islot';
        d.innerHTML = '<span class="ico"></span><span class="cnt"></span>';
        d.dataset.box = box; d.dataset.i = i;
        d.onmousedown = (e) => { e.preventDefault(); this.slotClick(box, i, e); };
        d.onmouseenter = () => { this.hover = { box, i }; this.showTip(); };
        d.onmouseleave = () => { this.hover = null; this.showTip(); };
        g.appendChild(d);
      }
    };
    this.chestGridOf = (n) => { // ячеек сверху столько, сколько в открытом хранилище (v1.12: в кузове пикапа их больше)
      if ($('chestGrid').children.length === n) return;
      grid('chestGrid', 'chest', 0, n);
      $('chestGrid').style.gridTemplateColumns = `repeat(${n > CHEST_SIZE ? Math.ceil(n / 2) : 5}, 44px)`; // всегда 2 ряда
    };
    this.chestGridOf(CHEST_SIZE);
    grid('hotGrid', 'inv', 0, INV_SIZE);
    const win = $('chest');
    win.oncontextmenu = (e) => e.preventDefault();
    win.onmousemove = (e) => {
      const c = $('cursorItem');
      c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px';
      const t = $('tip');
      t.style.left = e.clientX + 14 + 'px'; t.style.top = e.clientY - 30 + 'px';
    };
    // клик мимо окна — закрыть (стопка с мышки вернётся в инвентарь)
    win.onmousedown = (e) => { if (e.target === win) this.closeChest(); };
  },

  // cells — чьи ячейки показать (по умолчанию армейский сундук), title — заголовок окна
  openChest(cells, title) {
    if (!Game.alive || Game.panelOpen()) return;
    this.chestCells = cells || Game.chest;
    this.chestGridOf(this.chestCells.length);
    document.querySelector('#chestPart h3').textContent = title || 'Армейский сундук';
    Game.chestOpen = true;
    this.cursor = null;
    $('chest').hidden = false;
    this.renderInv();
    document.exitPointerLock();
    Sound.play('chest');
  },
  closeChest() {
    if (!Game.chestOpen) return;
    this.dropCursor();
    Game.chestOpen = false;
    $('chest').hidden = true;
    this.hover = null; this.showTip();
    App.lock();
    this.hud();
  },

  // Стопку с мышки — обратно: в инвентарь, а не влезет — в сундук
  dropCursor() {
    const c = this.cursor;
    this.cursor = null;
    if (!c) return;
    const left = Inv.add(Game.inv, c.id, c.n);
    if (left) Inv.add(this.chestCells || Game.chest, c.id, left);
  },

  boxOf(box) { return box === 'chest' ? this.chestCells || Game.chest : Game.inv; },

  slotClick(box, i, e) {
    const arr = this.boxOf(box), s = arr[i], c = this.cursor;
    if (box === 'chest' && c && c.id === 'depot') { Sound.play('deny'); return; } // склад в сундук/машину/сам в себя не кладётся (v1.55)
    if (e.button === 0 && e.shiftKey) { if (s && !c) this.quickMove(box, i); }
    else if (e.button === 0) {
      if (!c) { this.cursor = s; arr[i] = null; }                            // взять стопку
      else if (!s) { arr[i] = c; this.cursor = null; }                       // положить
      else if (s.id === c.id) {                                              // сложить в одну
        const k = Math.min(c.n, Inv.max(s.id) - s.n);
        s.n += k; c.n -= k;
        if (!c.n) this.cursor = null;
      } else { arr[i] = c; this.cursor = s; }                                // поменять местами
    } else if (e.button === 2) {
      if (!c) {                                                              // взять половину
        if (s) { const k = Math.ceil(s.n / 2); this.cursor = { id: s.id, n: k }; s.n -= k; if (!s.n) arr[i] = null; }
      } else if (!s || (s.id === c.id && s.n < Inv.max(s.id))) {             // положить одну
        if (s) s.n++; else arr[i] = { id: c.id, n: 1 };
        if (!--c.n) this.cursor = null;
      } else if (s.id !== c.id) { arr[i] = c; this.cursor = s; }
    } else return;
    Sound.play('click');
    this.hud();
  },

  // Shift + клик: стопку — в другую часть окна
  quickMove(box, i) {
    const arr = this.boxOf(box), s = arr[i];
    if (s.id === 'depot') { Sound.play('deny'); return; } // склад — только в руках (v1.55)
    const left = Inv.add(box === 'chest' ? Game.inv : this.boxOf('chest'), s.id, s.n);
    if (left) s.n = left; else arr[i] = null;
  },

  // Цифра над ячейкой — поменять её с ячейкой хотбара h
  hotSwap(h) {
    const hv = this.hover;
    if (!hv || this.cursor || h >= INV_HOTBAR) return;
    const arr = this.boxOf(hv.box);
    if (arr === Game.inv && hv.i === h) return;
    if (arr !== Game.inv && Game.inv[h] && Game.inv[h].id === 'depot') { Sound.play('deny'); return; } // склад — только в руках (v1.55)
    const t = arr[hv.i]; arr[hv.i] = Game.inv[h]; Game.inv[h] = t;
    Sound.play('click');
    this.hud();
  },

  renderInv() {
    if (!Game.chestOpen) return;
    for (const el of document.querySelectorAll('#chest .islot')) {
      this.drawSlot(el, this.boxOf(el.dataset.box)[+el.dataset.i]);
      el.classList.toggle('sel', el.dataset.box === 'inv' && +el.dataset.i === Game.slot);
    }
    const c = $('cursorItem'), cur = this.cursor;
    c.hidden = !cur;
    if (cur) c.innerHTML = `<img src="${this.itemIcon(cur.id)}"><span>${cur.n > 1 ? cur.n : ''}</span>`;
    this.showTip();
  },

  // Подсказка с названием предмета под мышкой
  showTip() {
    const t = $('tip'), hv = this.hover, s = hv && !this.cursor && this.boxOf(hv.box)[hv.i];
    t.hidden = !s;
    if (s) t.textContent = ITEMS[s.id].name + (s.n > 1 ? ' ×' + s.n : '');
  },

  // Строка сверху справа: онлайн — чьи кровати стоят; офлайн — кровати, сколько ботов осталось и время
  top() {
    let h;
    if (Game.goal === 'points') { // захват точек (v1.58): кроватей нет; офлайн — оборона, атакующие и время
      const sec = Game.phase === 'play' || Game.phase === 'end' ? Math.floor(Game.time - Game.huntStart) : 0;
      const att = Game.single() ? Mobs.attackersLeft() : 0;
      h = Game.single() ? `<span>🎯 Оборона: ${Mobs.defendersLeft()}/${Mobs.defenders()}</span>${att ? `<span style="color:#ff8a6a">⚔ Атакуют: ${att}</span>` : ''}<span>⏱ ${clockText(sec)}</span>` : '';
    } else if (Game.single()) {
      const sec = Game.phase === 'play' || Game.phase === 'end' ? Math.floor(Game.time - Game.huntStart) : 0;
      const bed = !Game.beds[Game.myTeam] ? '❌ сломана' : MAP.beds[Game.myTeam] ? '🛏️ стоит' : '✋ не стоит!';
      const theirs = Game.bedStanding(Game.enemyTeam()) ? '🛏️ стоит' : '❌ сломана';
      const att = Mobs.attackersLeft(); // сколько ботов сейчас бежит в атаку
      h = `<span>🎯 Оборона: ${Mobs.defendersLeft()}/${Mobs.defenders()}</span>${att ? `<span style="color:#ff8a6a">⚔ Атакуют: ${att}</span>` : ''}<span>⏱ ${clockText(sec)}</span><span>Твоя кровать: ${bed}</span><span style="color:${TEAMS[Game.enemyTeam()].css}">Их кровать: ${theirs}</span>`;
    } else {
      const bed = (t) => `<span style="color:${TEAMS[t].css}">${TEAMS[t].name}${t === Game.myTeam ? ' (ты)' : ''}: ${!Game.beds[t] ? '❌ сломана' : MAP.beds[t] ? '🛏️ стоит' : '✋ не стоит!'}</span>`;
      h = bed(0) + bed(1);
    }
    if (Game.phase === 'end' && Game.single()) return; // часы на экране конца не тикают
    if ($('beds').innerHTML !== h) $('beds').innerHTML = h;
  },

  // ---------- Конец матча ----------
  showEnd(won, winner) {
    $('end').hidden = false;
    $('endTitle').textContent = won ? '🏆 ПОБЕДА!' : 'Поражение';
    $('endTitle').style.color = won ? '#ffd84a' : '#ff6a6a';
    $('endText').textContent = `Победили «${TEAMS[winner].name}».`;
    if (Game.single()) {
      const sec = Math.floor(Game.time - Game.huntStart), tr = Game.map === 'trench';
      $('endTitle').textContent = won ? (tr ? '🏆 МАЛАЯ ТОКМАЧКА ВЗЯТА!' : '🏆 БОЛЬШАЯ ТОКМАЧКА ВЗЯТА!') : 'Поражение';
      $('endText').textContent = Game.goal === 'points' // захват точек (v1.58)
        ? (won ? `Их ангар взят за ${clockText(sec)}. Убито врагов: ${Game.kills}. Смертей: ${Game.deaths}.` : `Наш ангар взят. Убито врагов: ${Game.kills}.`)
        : won
        ? `Кровать врага сломана, все добиты за ${clockText(sec)}. Убито врагов: ${Game.kills}. Смертей: ${Game.deaths}.`
        : `Ты погиб, а кровать не стояла. Убито врагов: ${Game.kills}.`;
      $('again').textContent = 'Ещё раз';
    }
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
