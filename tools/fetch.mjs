// Сборщик: качает ленты, переводит бесплатной моделью, пишет news.json. Запускает его GitHub (.github/workflows/news.yml).
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { XMLParser } from 'fast-xml-parser';
import { SOURCES, PLACES, TOPICS, PER_SOURCE, KEEP_HOURS, MAX_ITEMS } from './sources.mjs';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…', iquest: '¿', iexcl: '¡', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', ldquo: '“', rdquo: '”', rsquo: '’', lsquo: '‘' };
const cp = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
const decode = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|([a-z]+));/gi, (m, h, d, n) => (h ? cp(parseInt(h, 16)) : d ? cp(+d) : ENT[n] ?? m));
const raw = (v) => (Array.isArray(v) ? raw(v[0]) : v && typeof v === 'object' ? String(v['#text'] ?? '') : String(v ?? ''));
export const clean = (v) => decode(decode(raw(v))).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const sentences = (s) => s.match(/.+?(?:[.!?…]+(?=\s|$)|$)/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
const short = (s) => { let o = ''; for (const x of sentences(s)) { if (o && (o + x).length > 280) break; o += (o ? ' ' : '') + x; } return o.length > 420 ? o.slice(0, 400).replace(/\s\S*$/, '') + '…' : o; };

const rx = (s) => new RegExp('(?<!\\p{L})(?:' + s + ')', 'iu');
const places = PLACES.map(([ru, es, la, lo, w]) => ({ ru, es, la, lo, re: rx(w) }));
const topics = Object.entries(TOPICS).map(([k, w]) => [k, rx(w)]);
export function place(title, text) { // чья страна упомянута раньше, та и место; заголовок важнее
  for (const s of [title, text]) { let best = null, at = 1e9; for (const p of places) { const i = s.search(p.re); if (i >= 0 && i < at) { at = i; best = p; } } if (best) return { ru: best.ru, es: best.es, la: best.la, lo: best.lo }; }
  return null;
}
export function tag(i) { // место и темы считаем по оригиналу, не по переводу
  const t = i.title[i.lang], x = i.text[i.lang] ?? '', own = SOURCES.find((s) => s.id === i.src)?.topic;
  return { place: place(t, x), topics: topics.filter(([k, re]) => k === own || re.test(t + ' ' + x)).map(([k]) => k) };
}
export function parse(xml, src) {
  const x = new XMLParser({ ignoreAttributes: false, processEntities: false, parseTagValue: false }).parse(xml);
  const list = [].concat(x.rss?.channel?.item ?? x['rdf:RDF']?.item ?? x.feed?.entry ?? []);
  return list.map((i) => {
    const title = clean(i.title).slice(0, 300), url = clean(i.link?.['@_href'] ?? i.link ?? i.guid), text = short(clean(i.description ?? i.summary ?? '')), at = Date.parse(raw(i.pubDate ?? i['dc:date'] ?? i.updated ?? i.published));
    if (!title || !/^https?:\/\//.test(url) || !at) return null;
    return { id: createHash('sha1').update(url).digest('hex').slice(0, 12), src: src.id, lang: src.lang, url, at: Math.min(at, Date.now()), title: { [src.lang]: title }, text: { [src.lang]: text === title ? '' : text }, ...tag({ src: src.id, lang: src.lang, title: { [src.lang]: title }, text: { [src.lang]: text } }) };
  }).filter(Boolean).sort((a, b) => b.at - a.at).slice(0, src.per ?? PER_SOURCE);
}
async function load(src) {
  const r = await fetch(src.url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; news-reader)', accept: 'application/rss+xml, application/xml, text/xml, */*' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const b = Buffer.from(await r.arrayBuffer()), cs = /charset=([\w-]+)/i.exec(r.headers.get('content-type') ?? '')?.[1] ?? /encoding=["']([\w-]+)/i.exec(b.subarray(0, 200).toString('latin1'))?.[1] ?? 'utf-8';
  const items = parse(new TextDecoder(cs).decode(b), src);
  if (!items.length) throw new Error('лента пустая');
  return items;
}
async function translate(items) {
  if (!items.length) return;
  const { pipeline, env } = await import('@huggingface/transformers');
  env.cacheDir = new URL('./.models/', import.meta.url).pathname;
  for (const [from, to] of [['es', 'ru'], ['ru', 'es']]) {
    const mine = items.filter((i) => i.lang === from); if (!mine.length) continue;
    const p = await pipeline('translation', `Xenova/opus-mt-${from}-${to}`, { dtype: 'q8' });
    const tr = async (s) => { const o = []; for (const x of sentences(s)) o.push((await p(x.slice(0, 600), { max_new_tokens: 200 }))[0].translation_text); return o.join(' '); };
    for (const i of mine) try { const t = (await tr(i.title[from])).replace(/([^.])\.$/, '$1'); i.text[to] = await tr(i.text[from]); i.title[to] = t; } catch (e) { console.log('не перевелось', i.url, e.message); }
  }
}
export async function main(file) {
  let old = []; try { old = JSON.parse(fs.readFileSync(file, 'utf8')).items; } catch { /* первый запуск */ }
  const known = new Map(old.map((i) => [i.id, i])), state = [], fresh = [];
  await Promise.all(SOURCES.map(async (s) => {
    let ok = true; try { fresh.push(...await load(s)); } catch (e) { ok = false; console.log('✗', s.name, e.message, e.cause?.code ?? ''); }
    state.push({ id: s.id, name: s.name, lang: s.lang, home: s.home, ok });
  }));
  console.log('работают:', state.filter((s) => s.ok).map((s) => s.name).join(', '));
  if (!fresh.length) throw new Error('ни одна лента не ответила, старые новости не трогаем');
  const todo = [];
  for (const f of fresh) { const k = known.get(f.id), other = f.lang === 'ru' ? 'es' : 'ru';
    if (k && k.title[f.lang] === f.title[f.lang] && k.title[other]) { f.title[other] = k.title[other]; f.text = k.text; } else todo.push(f); known.set(f.id, f); }
  console.time('перевод ' + todo.length); await translate(todo); console.timeEnd('перевод ' + todo.length);
  const by = new Map(SOURCES.map((s) => [s.id, s])), items = [...known.values()].filter((i) => by.has(i.src) && i.at > Date.now() - (by.get(i.src).keep ?? KEEP_HOURS) * 36e5).map((i) => ({ ...i, ...tag(i) })).sort((a, b) => b.at - a.at).slice(0, MAX_ITEMS);
  state.sort((a, b) => SOURCES.findIndex((s) => s.id === a.id) - SOURCES.findIndex((s) => s.id === b.id));
  fs.writeFileSync(file, JSON.stringify({ at: Date.now(), sources: state, items })); console.log('новостей:', items.length);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv[2] ?? 'news.json');
