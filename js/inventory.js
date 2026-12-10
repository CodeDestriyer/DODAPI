// ============================================================
// inventory.js — ИНВЕНТАРЬ ИЗ ЯЧЕЕК (как в Майнкрафте)
// Инвентарь — это массив ячеек. Ячейка — null (пусто) или { id, n }:
// какой предмет (ключ из ITEMS в config.js) и сколько штук.
// Здесь только «арифметика» ячеек; окно с мышкой — в ui.js.
// ============================================================

const Inv = {
  make(size) { return new Array(size).fill(null); },
  max(id) { return ITEMS[id].stack; },
  clone(slots) { return slots.map((s) => s && { ...s }); },

  // Сколько всего предметов id
  count(slots, id) { let c = 0; for (const s of slots) if (s && s.id === id) c += s.n; return c; },

  // Положить n штук: сначала доложить в начатые стопки, потом в пустые ячейки по порядку
  // (у игрока сначала идёт хотбар). Возвращает, сколько НЕ влезло.
  add(slots, id, n) {
    const max = this.max(id);
    for (const s of slots) if (n > 0 && s && s.id === id && s.n < max) { const k = Math.min(n, max - s.n); s.n += k; n -= k; }
    for (let i = 0; i < slots.length && n > 0; i++) if (!slots[i]) { const k = Math.min(n, max); slots[i] = { id, n: k }; n -= k; }
    return n;
  },

  // Забрать n штук (с конца — чтобы хотбар пустел последним). Возвращает, сколько забрали.
  take(slots, id, n) {
    let got = 0;
    for (let i = slots.length - 1; i >= 0 && got < n; i--) {
      const s = slots[i];
      if (!s || s.id !== id) continue;
      const k = Math.min(n - got, s.n);
      s.n -= k; got += k;
      if (!s.n) slots[i] = null;
    }
    return got;
  },

  // Сколько ещё влезет предметов id
  room(slots, id) {
    let r = 0;
    for (const s of slots) r += !s ? this.max(id) : s.id === id ? this.max(id) - s.n : 0;
    return r;
  },

  // Содержимое списком [{id, n}] — для пересылки по сети
  list(slots) { return slots.filter(Boolean).map((s) => ({ id: s.id, n: s.n })); },
};
