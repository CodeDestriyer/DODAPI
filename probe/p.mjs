const G=(q,l='en-US',g='US',c='US:en')=>`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${l}&gl=${g}&ceid=${c}`;
const F=`https://feeds.bbci.co.uk/news/world/rss.xml
https://www.theguardian.com/world/rss
https://rss.nytimes.com/services/xml/rss/nyt/World.xml
https://www.aljazeera.com/xml/rss/all.xml
https://feeds.npr.org/1004/rss.xml
https://www.psypost.org/feed/
https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-US&gl=US&ceid=US:en
https://news.google.com/rss/headlines/section/topic/WORLD?hl=es-419&gl=MX&ceid=MX:es-419
https://techcrunch.com/category/artificial-intelligence/feed/
https://www.theverge.com/rss/ai-artificial-intelligence/index.xml
https://the-decoder.com/feed/
https://arstechnica.com/ai/feed/
https://www.technologyreview.com/topic/artificial-intelligence/feed
https://venturebeat.com/category/ai/feed/
https://petapixel.com/feed/
https://petapixel.com/topic/ai/feed/
https://nofilmschool.com/rss.xml
https://www.cined.com/feed/
https://openai.com/news/rss.xml
https://deepmind.google/blog/rss.xml
https://blog.google/technology/ai/rss/
https://replicate.com/blog/rss
https://blog.fal.ai/rss/
https://blog.comfy.org/feed
https://huggingface.co/blog/feed.xml
https://www.reddit.com/r/StableDiffusion/top/.rss?t=day
https://www.reddit.com/r/aivideo/top/.rss?t=day
https://www.xataka.com/tag/inteligencia-artificial/rss2.xml
https://www.xataka.com/feedburner.xml
https://hipertextual.com/feed
https://habr.com/ru/rss/hubs/artificial_intelligence/articles/?fl=ru
https://www.socialmediatoday.com/feeds/news/
https://www.tubefilter.com/feed/
https://knowyourmeme.com/newsfeed.rss
https://www.dailydot.com/feed/
https://variety.com/feed/
https://www.hollywoodreporter.com/feed/
https://www.billboard.com/feed/
https://www.soompi.com/feed
https://www.koreaboo.com/feed/
https://www.allkpop.com/rss/news
https://www.koreaherald.com/rss/kh_Kculture
https://en.yna.co.kr/RSS/culture.xml
https://www.animenewsnetwork.com/all/rss.xml?ann-edition=us
https://www.dexerto.com/feed/
https://www.dexerto.com/entertainment/feed/
https://restofworld.org/feed/latest
https://digiday.com/feed/
https://radii.co/feed
https://www.whatsonweibo.com/feed/
https://soranews24.com/feed/
https://www.clarin.com/rss/espectaculos/
https://www.infobae.com/arc/outboundfeeds/rss/category/teleshow/
https://www.lanacion.com.ar/arc/outboundfeeds/rss/category/espectaculos/
https://www.socialsamosa.com/rss
https://marketing4ecommerce.net/feed/
https://www.puromarketing.com/rss
https://www.reasonwhy.es/rss.xml
https://www.pulse.ng/rss
https://www.vulture.com/rss/index.xml`.split('\n');
F.push(G('("AI video" OR "AI image" OR Veo OR Kling OR Runway OR Seedance OR Midjourney OR Sora) when:2d'),G('(TikTok OR influencer OR viral OR "K-pop") Korea when:2d'),G('(viral OR tendencia OR TikTok OR influencer) when:1d','es-419','AR','AR:es-419'));
for(const g of 'KR JP AR MX ES BR CO CL US GB FR DE IT IN ID TR NG RU PH EG'.split(' '))F.push('https://trends.google.com/trending/rss?geo='+g);
const one=async u=>{try{const r=await fetch(u,{headers:{'user-agent':'Mozilla/5.0 (compatible; news-reader)',accept:'application/rss+xml, application/xml, text/xml, */*'},signal:AbortSignal.timeout(20000)});const t=await r.text();const it=t.split(/<(?:item|entry)[\s>]/).slice(1);const ti=x=>(/<title[^>]*>([\s\S]*?)<\/title>/.exec(x)||[])[1]?.replace(/<!\[CDATA\[|\]\]>/g,'').trim().slice(0,90);const ds=it.map(x=>Date.parse((/<(?:pubDate|published|updated)>([^<]*)/.exec(x)||[])[1])).filter(Boolean);
return `${it.length&&r.ok?'OK':'BAD'} ${r.status} n=${it.length} day=${ds.filter(d=>d>Date.now()-864e5).length} newest=${ds.length?((Date.now()-Math.max(...ds))/36e5).toFixed(0)+'h':'-'} ${u}\n     ${it.slice(0,3).map(ti).join(' || ')}`+(/geo=(KR|AR)/.test(u)?'\n'+it.slice(0,1).join('').slice(0,1500):'')}catch(e){return `BAD ${e.message} ${e.cause?.code??''} ${u}`}};
for(const x of await Promise.all(F.map(one)))console.log(x);
for(const m of ['openai/gpt-4.1','openai/gpt-4.1-mini','openai/gpt-4o-mini'])try{const r=await fetch('https://models.github.ai/inference/chat/completions',{method:'POST',headers:{authorization:'Bearer '+process.env.T,'content-type':'application/json'},body:JSON.stringify({model:m,messages:[{role:'user',content:'Translate to Russian and Spanish, JSON {ru,es}: BLACKPINK comeback teaser made with AI video breaks YouTube record'}]}),signal:AbortSignal.timeout(40000)});console.log('MODEL',m,r.status,[...r.headers].filter(h=>/rate/.test(h[0])).join(' '),(await r.text()).slice(0,900))}catch(e){console.log('MODEL',m,e.message)}
for(const m of ['Xenova/opus-mt-en-ru','Xenova/opus-mt-en-es','Xenova/opus-mt-ko-en','Xenova/opus-mt-ja-en','Xenova/opus-mt-mul-en','Xenova/opus-mt-ROMANCE-en','Xenova/m2m100_418M']){const r=await fetch(`https://huggingface.co/${m}/resolve/main/config.json`);console.log('HF',m,r.status)}
