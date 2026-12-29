// Весь текст из лент вставляется только через textContent: чужая разметка на страницу не попадает
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('vt_' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('vt_' + k, JSON.stringify(v)); } catch { /* хранилище закрыто */ } } };
const S = { data: null, cur: null, lang: store.get('lang', 'ru'), topic: store.get('topic', 'all'), q: '', limit: PAGE, plan: store.get('plan', []) };
if (!TOPIC_NAMES[S.topic]) S.topic = 'all'; // тема из старой версии
const globe = new Globe($('globe'));

const title = (i, l = S.lang) => i.title[l] || i.title[i.lang], text = (i) => i.text[S.lang] || i.text[i.lang] || '';
const src = (i) => S.data.sources.find((s) => s.id === i.src) ?? { name: i.src, home: [0, 0] };
const time = (t) => { const d = new Date(t), s = d.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? s : d.toLocaleDateString('ru', { day: 'numeric', month: 'short' }) + ', ' + s; };
const spot = (i) => { const p = i.place, h = src(i).home; return { la: p ? p.la : h[0], lo: p ? p.lo : h[1], label: [time(i.at), p ? p[S.lang] : src(i).name] }; };
const meta = (i) => [time(i.at), src(i).name, i.place?.[S.lang]].filter(Boolean).join(', ');
const link = (i, name) => el('a', { href: i.url, target: '_blank', rel: 'noopener noreferrer', textContent: name });
const list = () => { const q = S.q.trim().toLowerCase(); return S.data.items.filter((i) => (S.topic === 'all' || i.topics.includes(S.topic)) && (!q || [i.title.ru, i.title.es, i.text.ru, i.text.es, i.place?.ru, i.place?.es, src(i).name].join(' ').toLowerCase().includes(q))); };
const planned = (i) => S.plan.some((p) => p.id === i.id);
function toggle(i) { S.plan = planned(i) ? S.plan.filter((p) => p.id !== i.id) : [...S.plan, { id: i.id, url: i.url, title: { ru: title(i, 'ru'), es: title(i, 'es') }, day: 0, note: '' }]; store.set('plan', S.plan); render(); }
const planBtn = (i) => { const on = planned(i), b = el('button', { type: 'button', className: on ? 'pill on' : 'pill', textContent: on ? 'В плане' : 'В план', onclick: () => toggle(i) }); b.setAttribute('aria-pressed', on); return b; };
function pick(i, up) { S.cur = i.id; render(); if (up) scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }

function render() {
  for (const b of $('langs').children) b.setAttribute('aria-pressed', b.dataset.l === S.lang);
  $('planCount').textContent = 'План: ' + S.plan.length; renderPlan(); if (!S.data) return;
  const all = list(), cur = S.data.items.find((i) => i.id === S.cur) ?? all[0] ?? S.data.items[0]; S.cur = cur?.id;
  const old = Date.now() - S.data.at > 3 * 36e5; $('status').textContent = (old ? 'Лента давно не обновлялась: ' : 'Обновлено ') + time(S.data.at);
  if (cur) {
    $('headline').textContent = title(cur); $('headline').lang = S.lang;
    $('story').replaceChildren(el('p', { className: 'dim', textContent: meta(cur) }), el('p', { className: 'lead', textContent: text(cur), lang: S.lang }),
      ...(cur.lang !== S.lang && cur.title[cur.lang] && cur.title[S.lang] ? [el('p', { className: 'dim', textContent: 'Перевод автоматический. Оригинал:' }), el('p', { textContent: cur.title[cur.lang], lang: cur.lang })] : []),
      el('div', { className: 'row' }, planBtn(cur), link(cur, 'Читать источник')));
    globe.show(spot(cur), all.slice(0, 40).map(spot));
  }
  const at = Math.max(0, all.indexOf(cur)), from = Math.min(Math.max(0, at - 1), Math.max(0, all.length - 5));
  $('near').replaceChildren(...all.slice(from, from + 5).map((i) => { const b = el('button', { type: 'button', onclick: () => pick(i, innerWidth <= 900) }, el('small', { textContent: meta(i) }), el('span', { textContent: title(i), lang: S.lang })); b.setAttribute('aria-pressed', i === cur); return b; }));
  $('topics').replaceChildren(...Object.entries(TOPIC_NAMES).map(([k, n]) => { const b = el('button', { type: 'button', className: k === S.topic ? 'pill on' : 'pill', textContent: n + ' ' + (k === 'all' ? S.data.items.length : S.data.items.filter((i) => i.topics.includes(k)).length), onclick: () => { S.topic = k; S.limit = PAGE; S.cur = null; store.set('topic', k); render(); } }); b.setAttribute('aria-pressed', k === S.topic); return b; }));
  $('feed').replaceChildren(...all.slice(0, S.limit).map((i) => el('li', {}, el('div', {}, el('small', { textContent: meta(i) }), el('button', { type: 'button', className: 'title', textContent: title(i), lang: S.lang, onclick: () => pick(i, true) })), planBtn(i))));
  $('empty').hidden = all.length > 0; $('more').hidden = all.length <= S.limit;
  $('sources').textContent = 'Источники: ' + S.data.sources.filter((s) => s.ok).map((s) => s.name).join(', ');
}
function renderPlan() {
  $('planEmpty').hidden = S.plan.length > 0; $('copy').hidden = !S.plan.length;
  if ($('plan').contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') return; // не сбивать набор текста
  $('plan').replaceChildren(...S.plan.map((p) => {
    const day = el('select', { id: 'day-' + p.id, onchange: () => { p.day = +day.value; store.set('plan', S.plan); } }, ...DAYS.map((d, k) => el('option', { value: k, textContent: d, selected: k === p.day }))); day.setAttribute('aria-label', 'День');
    const note = el('textarea', { id: 'note-' + p.id, value: p.note, rows: 3, placeholder: 'Идея поста', oninput: () => { p.note = note.value; store.set('plan', S.plan); } }); note.setAttribute('aria-label', 'Идея поста');
    return el('li', {}, el('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', textContent: p.title[S.lang], lang: S.lang }), note, el('div', { className: 'row' }, day, el('button', { type: 'button', className: 'pill', textContent: 'Убрать', onclick: () => toggle(p) })));
  }));
}
async function load() {
  try { const r = await fetch(DATA_URL + '?t=' + Math.floor(Date.now() / 6e4)); if (!r.ok) throw new Error(r.status); const d = await r.json(); d.items = d.items.filter((i) => /^https?:\/\//.test(i.url)); if (d.at !== S.data?.at) { S.data = d; render(); } }
  catch (e) { console.warn('Новости не загрузились', e); if (!S.data) $('status').textContent = 'Новости не загрузились, пробую ещё раз'; }
}
for (const b of $('langs').children) b.onclick = () => { S.lang = b.dataset.l; store.set('lang', S.lang); render(); };
$('q').oninput = () => { S.q = $('q').value; S.limit = PAGE; if (S.data) render(); };
$('more').onclick = () => { S.limit += PAGE; render(); };
$('copy').onclick = async () => { const t = [...S.plan].sort((a, b) => (a.day || 9) - (b.day || 9)).map((p) => `${DAYS[p.day]}\n${p.title[S.lang]}\n${p.note}\n${p.url}`).join('\n\n'); try { await navigator.clipboard.writeText(t); $('copy').textContent = 'Скопировано'; } catch { $('copy').textContent = 'Не получилось'; } setTimeout(() => { $('copy').textContent = 'Скопировать план'; }, 1500); };
$('version').textContent = 'v' + VERSION;
render(); load(); setInterval(load, REFRESH_MIN * 6e4);
