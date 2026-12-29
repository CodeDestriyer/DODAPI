// Сборщик: качает ленты, отбирает важное (judge.mjs), переводит, пишет news.json. Запускает его GitHub (.github/workflows/news.yml).
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { XMLParser } from 'fast-xml-parser';
import { SOURCES, TRENDS, PLACES, EN, PER_SOURCE, KEEP_HOURS, MAX_ITEMS, MAX_JUDGE, MAX_NEW, SAME_STORY } from './sources.mjs';
import * as judge from './judge.mjs';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…', iquest: '¿', iexcl: '¡', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', ldquo: '“', rdquo: '”', rsquo: '’', lsquo: '‘' };
const cp = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
const decode = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|([a-z]+));/gi, (m, h, d, n) => (h ? cp(parseInt(h, 16)) : d ? cp(+d) : ENT[n] ?? m));
const raw = (v) => (Array.isArray(v) ? raw(v[0]) : v && typeof v === 'object' ? String(v['#text'] ?? '') : String(v ?? ''));
export const clean = (v) => decode(decode(raw(v))).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const sentences = (s) => s.match(/.+?(?:[.!?…]+(?=\s|$)|$)/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
const short = (s) => { let o = ''; for (const x of sentences(s)) { if (o && (o + x).length > 280) break; o += (o ? ' ' : '') + x; } return o.length > 420 ? o.slice(0, 400).replace(/\s\S*$/, '') + '…' : o; };

const rx = (s) => new RegExp('(?<!\\p{L})(?:' + s + ')', 'iu');
const places = PLACES.map(([ru, es, la, lo, w]) => ({ ru, es, la, lo, re: rx(EN[ru] ? w + '|' + EN[ru] : w) }));
const spot = (p) => p && { ru: p.ru, es: p.es, la: p.la, lo: p.lo };
const country = (ru) => spot(places.find((p) => p.ru === ru)) ?? null;
export function place(title, text) { // чья страна упомянута раньше, та и место; заголовок важнее
  for (const s of [title, text]) { let best = null, at = 1e9; for (const p of places) { const i = s.search(p.re); if (i >= 0 && i < at) { at = i; best = p; } } if (best) return spot(best); }
  return null;
}
const id = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
export function parse(xml, src) {
  const x = new XMLParser({ ignoreAttributes: false, processEntities: false, parseTagValue: false }).parse(xml);
  const list = [].concat(x.rss?.channel?.item ?? x['rdf:RDF']?.item ?? x.feed?.entry ?? []);
  return list.map((i) => {
    let title = clean(i.title).slice(0, 300), text = src.google ? '' : short(clean(i.description ?? i.summary ?? ''));
    if (src.google) title = title.replace(/ - [^-]{2,60}$/, ''); // Google дописывает в конец название издания
    const url = clean(i.link?.['@_href'] ?? i.link ?? i.guid), at = Date.parse(raw(i.pubDate ?? i['dc:date'] ?? i.updated ?? i.published));
    if (!title || !/^https?:\/\//.test(url) || !at || at < Date.now() - (src.keep ?? KEEP_HOURS) * 36e5) return null;
    return { id: id(url), src: src.id, lang: src.lang, url, at: Math.min(at, Date.now()), title: { [src.lang]: title }, text: { [src.lang]: text === title ? '' : text }, place: place(title, text) ?? (src.geo ? country(src.geo) : null) };
  }).filter(Boolean).sort((a, b) => b.at - a.at).slice(0, src.per ?? PER_SOURCE);
}
async function get(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; news-reader)', accept: 'application/rss+xml, application/xml, text/xml, */*' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const b = Buffer.from(await r.arrayBuffer()), cs = /charset=([\w-]+)/i.exec(r.headers.get('content-type') ?? '')?.[1] ?? /encoding=["']([\w-]+)/i.exec(b.subarray(0, 200).toString('latin1'))?.[1] ?? 'utf-8';
  return new TextDecoder(cs).decode(b);
}
async function trends(geo) {
  const x = new XMLParser({ processEntities: false, parseTagValue: false }).parse(await get('https://trends.google.com/trending/rss?geo=' + geo));
  return [].concat(x.rss?.channel?.item ?? []).map((i) => {
    const words = clean(i.title), news = [].concat(i['ht:news_item'] ?? []).map((n) => ({ title: clean(n['ht:news_item_title']), url: clean(n['ht:news_item_url']) })).filter((n) => n.title && /^https?:\/\//.test(n.url));
    return news.length ? { id: id(geo + words), geo, words, news, at: Math.min(Date.parse(raw(i.pubDate)) || Date.now(), Date.now()) } : null;
  }).filter(Boolean);
}
async function translate(items, until) { // заголовки переводит модель отбора, длинный текст — быстрая маленькая
  for (const i of items) { if (Date.now() > until) break; const to = ['ru', 'es'].filter((l) => l !== i.lang); try { Object.assign(i.title, await judge.titles(i.title[i.lang], to)); } catch (e) { console.log('заголовок не перевёлся', i.url, e.message); } }
  const { pipeline, env } = await import('@huggingface/transformers');
  env.cacheDir = new URL('./.models/', import.meta.url).pathname;
  for (const [from, to] of [['en', 'ru'], ['en', 'es'], ['es', 'ru'], ['ru', 'es']]) {
    const mine = items.filter((i) => i.lang === from && i.text[from] && i.title.ru && i.title.es); if (!mine.length) continue;
    const p = await pipeline('translation', `Xenova/opus-mt-${from}-${to}`, { dtype: 'q8' });
    for (const i of mine) try { const o = []; for (const x of sentences(i.text[from])) o.push((await p(x.slice(0, 600), { max_new_tokens: 200 }))[0].translation_text); i.text[to] = o.join(' '); } catch (e) { console.log('текст не перевёлся', i.url, e.message); }
    await p.dispose();
  }
}
const MIN = { world: 7, video: 5, ai: 5, media: 4 };
const JUNK = /^(here.s the latest|morning news brief|live updates|watch:|en vivo)|en vivo( \||$)|, en vivo/i;
export function pickTopics({ kind, score }) { return !(score >= MIN[kind]) ? null : kind === 'world' ? [] : kind === 'media' ? ['media'] : ['ai']; }
const words = (t) => new Set(t.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []);
function unique(items) { // повторы убираем, одна мировая история не занимает всю ленту
  const keep = [], many = {};
  for (const i of [...items].sort((a, b) => b.score - a.score || b.at - a.at)) {
    const w = words(i.title.ru ?? i.title[i.lang]), k = i.kind === 'world' && i.place?.ru;
    if (keep.some((o) => { const n = [...w].filter((x) => o.w.has(x)).length; return n >= 3 && n / Math.min(w.size, o.w.size) > 0.6; })) continue;
    if (k && (many[k] = (many[k] ?? 0) + 1) > SAME_STORY) continue;
    keep.push({ i, w });
  }
  return keep.map((k) => k.i);
}
export function order(items) { // важное держится наверху дольше
  const keep = unique(items);
  const seen = {}, rank = new Map();
  for (const i of keep) {
    const key = (i.topics[0] ?? 'world') + (i.place?.ru ?? i.src), n = seen[key] = (seen[key] ?? 0) + 1;
    rank.set(i, i.at + (i.score * 4 + (i.kind === 'video' ? 6 : 0) - (n - 1) * 5) * 36e5);
  }
  return keep.sort((a, b) => rank.get(b) - rank.get(a)).slice(0, MAX_ITEMS);
}
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
export async function main(file, seenFile, bin, model) {
  const by = new Map(SOURCES.map((s) => [s.id, s])), fresh = (i) => i.at > Date.now() - (by.get(i.src)?.keep ?? KEEP_HOURS) * 36e5;
  const old = (read(file, {}).items ?? []).filter((i) => i.kind && fresh(i)), known = new Set(old.map((i) => i.id));
  const seen = read(seenFile, {}), state = [], news = [], hot = []; // seen — уже отбракованное, чтобы не оценивать заново
  for (const k in seen) if (seen[k] < Date.now() - 15 * 864e5) delete seen[k];
  await Promise.all([...SOURCES.map(async (s) => {
    let ok = true; try { news.push(...parse(await get(s.url), s)); } catch (e) { ok = false; console.log('✗', s.name, e.message, e.cause?.code ?? ''); }
    state.push({ id: s.id, name: s.name, lang: s.lang, home: s.home, ok });
  }), ...Object.keys(TRENDS).map(async (g) => { try { hot.push(...await trends(g)); } catch (e) { console.log('✗ тренды', g, e.message); } })]);
  if (!news.length) throw new Error('ни одна лента не ответила, старые новости не трогаем');
  // Тренд — такая же новость: заголовок берём из статьи, которую к нему приложил Google
  const asNews = hot.map((h) => ({ id: h.id, src: 'trends', geo: h.geo, lang: 'xx', url: h.news[0].url, at: h.at, title: { xx: h.news[0].title }, text: { xx: h.words }, place: country(TRENDS[h.geo]) }));
  const heard = new Set(), isNew = (i) => { const t = i.title[i.lang].toLowerCase(); if (known.has(i.id) || seen[i.id] || heard.has(t) || JUNK.test(t)) return false; heard.add(t); return true; };
  const last = (l) => l.filter(isNew).sort((a, b) => b.at - a.at), a = last(news), b = last(asNews), todo = [];
  while (todo.length < MAX_JUDGE && (a.length || b.length)) todo.push(...a.splice(0, 2), ...b.splice(0, 1)); // две новости, один тренд
  const good = [];
  console.log('новых:', todo.length, 'осталось на потом:', a.length + b.length);
  if (todo.length) {
    await judge.start(bin, model);
    try {
      console.time('оценка');
      const marks = await judge.rate(todo.map((i) => ({ title: i.title[i.lang], text: i.text[i.lang], name: i.geo ? 'Google Trends, ' + i.place.es : by.get(i.src).name })), Date.now() + 10 * 6e4);
      console.timeEnd('оценка');
      todo.forEach((i, k) => {
        const m = marks[k]; if (!m) return;
        if (m.kind === 'world' && (by.get(i.src)?.as || i.geo)) m.kind = by.get(i.src)?.as ?? 'media';
        const t = pickTopics(m); console.log(t ? '+' : '-', m.kind, m.score, i.src, i.geo ?? '', '|', i.title[i.lang].slice(0, 110));
        if (t) good.push({ ...i, ...m, topics: t, text: i.geo ? { xx: '' } : i.text }); else seen[i.id] = Date.now();
      });
      const best = new Set(unique(good).slice(0, MAX_NEW)); for (const i of good) if (!best.has(i)) seen[i.id] = Date.now();
      good.splice(0, good.length, ...best);
      console.time('перевод ' + best.size); await translate(good, Date.now() + 9 * 6e4); console.timeEnd('перевод ' + best.size);
      good.splice(0, good.length, ...good.filter((i) => i.title.ru && i.title.es)); // непереведённое вернётся в следующий запуск
    } finally { judge.stop(); }
  }
  const items = order([...old, ...good]), shown = new Set(items.map((i) => i.id));
  for (const i of [...old, ...good]) if (!shown.has(i.id)) seen[i.id] = Date.now(); // повторы
  state.sort((a, b) => SOURCES.findIndex((s) => s.id === a.id) - SOURCES.findIndex((s) => s.id === b.id)).push({ id: 'trends', name: 'Google Trends', lang: 'xx', home: [0, 0], ok: hot.length > 0 });
  fs.writeFileSync(file, JSON.stringify({ at: Date.now(), sources: state, items })); fs.writeFileSync(seenFile, JSON.stringify(seen)); console.log('новостей:', items.length);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main(...process.argv.slice(2));
