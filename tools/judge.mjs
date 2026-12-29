// Отбор: открытая модель работает прямо на машине GitHub (llama.cpp), ключи и деньги не нужны.
import { spawn } from 'node:child_process';

const PORT = 8137;
const RULES = `You are the news editor for one reader. He makes a Spanish-language media project about psychology and human behaviour and looks for stories the whole world is talking about. For every numbered item write one line: number, category, score.

Categories:
world = events that matter far beyond one country: wars and strikes between states, coups, changes of power, huge disasters, world economy, big scientific discoveries; also new research findings about how the human mind and relationships work
video = AI that makes or edits video, images, photos, films, music clips, avatars, deepfakes: new models, tools, AI films and ads, scandals and lawsuits about them
ai = other important AI news: new models, companies, laws, how AI changes people's lives
media = pop culture and the internet in ANY country: viral stories, memes, social media trends, platforms (TikTok, YouTube, Instagram), creators, celebrities, music, K-pop, film, series, TV, fashion, fan culture, unusual ads
drop = everything else

Score 0-10, how much the reader needs it:
9-10 the whole world discusses it; 7-8 very big, or a striking new trend; 5-6 interesting and fresh; 3-4 minor; 0-2 noise.

Always drop: single accidents and crimes, one drone or shelling with few victims, daily war reports, local politics and courts, sports results and transfers, weather, exchange rates, lotteries, horoscopes, advice and how-to ("how to", "5 signs", tips for parents or pregnant women, recipes), shopping deals, reviews of gadgets, tutorials, job appointments, price lists and buyer's guides, pages that just advertise an app or AI service ("X – AI video editor for YouTube"), interviews with athletes, song charts and lineups, news digests, live blogs without a clear event.
Lines marked [Google Trends, country] show what a whole country is searching for right now: the headline explains why. Judge them by the same rules; big ones about celebrities, internet, film, music, technology or society deserve 5 or more.
The reader wants WORLD trends, not only Europe and the USA, but there are no quotas for countries. Score by scale: how many people in the world it touches or could catch on with. Big US stories naturally score high. A story from any other country scores high when it is huge there, spreads abroad or shows a striking new trend. Gossip about celebrities known only inside one country, their relationships, TV show episodes and routine releases: 0-3.`;
const TITLES = `Translate the news headline into the requested languages. Natural, short, like a newspaper. Do not translate names of people, bands, brands, films and AI models; in Russian write well-known people in Cyrillic. Keep exactly who did what to whom (who sues whom, who attacked whom); if the headline is ambiguous, rely on the context. A military strike is «удар», not «забастовка». Add nothing.`;

let server;
export async function start(bin, model) {
  server = spawn(bin, ['-m', model, '--port', PORT, '-c', '8192', '-np', '1', '-t', '4', '--reasoning-budget', '0', '--no-webui'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let log = ''; server.stderr.on('data', (d) => { log = (log + d).slice(-3000); });
  for (let i = 0; i < 120; i++) { if (server.exitCode !== null) break; try { if ((await fetch(`http://127.0.0.1:${PORT}/health`)).ok) return; } catch { /* ещё грузится */ } await new Promise((r) => setTimeout(r, 1000)); }
  stop(); throw new Error('модель не запустилась: ' + log);
}
export const stop = () => server?.kill();
async function ask(system, user, extra) {
  const r = await fetch(`http://127.0.0.1:${PORT}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(240000),
    body: JSON.stringify({ messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: 0, max_tokens: 700, chat_template_kwargs: { enable_thinking: false }, ...extra }) });
  if (!r.ok) throw new Error('модель: ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return (await r.json()).choices[0].message.content;
}
// items: [{ title, text, name }] → [{ kind, score }]
export async function rate(items, until) {
  const out = [];
  for (let k = 0; k < items.length && Date.now() < until; k += 12) { // не успели — оценим в следующий раз
    const part = items.slice(k, k + 12);
    const grammar = 'root ::= ' + part.map((_, i) => `"${i + 1} " c " " s "\\n"`).join(' ') + '\nc ::= "world" | "video" | "ai" | "media" | "drop"\ns ::= "10" | [0-9]';
    const a = await ask(RULES, part.map((x, i) => `${i + 1}. [${x.name}] ${x.title}${x.text ? ' — ' + x.text.slice(0, 160) : ''}`).join('\n'), { grammar });
    const lines = a.trim().split('\n');
    part.forEach((_, i) => { const m = /^\d+ (\w+) (\d+)/.exec(lines[i] ?? ''); out.push(m ? { kind: m[1], score: +m[2] } : null); });
  }
  return out;
}
export async function titles(title, langs, about = '') { // about — подробности, чтобы не перепутать, кто что сделал
  const g = 'root ::= ' + langs.map((l) => `"${l}: " t`).join(' "\\n" ') + '\nt ::= [^\\n<>|]{4,220}'; // после последней строки перевод строки не требовать: модель дописывает мусор
  const a = await ask(TITLES + ' Translate only the headline itself, one version, about the same length; never add details from the context.', `Languages: ${langs.map((l) => (l === 'ru' ? 'Russian (ru)' : 'Spanish (es)')).join(', ')}\n${about ? `Context, do not translate: ${about.slice(0, 350)}\n` : ''}Headline: ${title.replace(/https?:\/\/\S+/g, '').trim()}`, { grammar: g, max_tokens: 260 });
  const o = Object.fromEntries(langs.map((l) => [l, (new RegExp('^' + l + ': (.+)$', 'm').exec(a)?.[1] ?? '').trim()]));
  if (about && langs.some((l) => o[l].length > title.length * 1.7 + 25)) return titles(title, langs); // пересказала подробности — ещё раз без них
  // Иногда модель вместо перевода пишет название языка
  if (langs.some((l) => o[l].length < Math.min(12, title.length / 3)) || (o.ru && !/[а-яё]{3}/i.test(o.ru))) throw new Error('странный перевод: ' + a.slice(0, 120));
  for (const l of langs) o[l] = o[l].replace(/([^.!?…])\.$/, '$1');
  return o;
}
