import * as j from '../tools/judge.mjs';
const all=(await (await fetch('https://raw.githubusercontent.com/CodeDestriyer/DODAPI/data/news.json')).json()).items;
await j.start(process.argv[2],process.argv[3]);const t0=Date.now();let n=0;
for(const i of all.slice(0,26)){const to=['ru','es'].filter(l=>l!==i.lang);const t=Date.now();try{const o=await j.titles(i.title[i.lang],to,i.text[i.lang]||'');console.log('T',((Date.now()-t)/1000).toFixed(1),i.title[i.lang],'\nT    ',o.ru??'','\nT    ',o.es??'')}catch(e){console.log('T ERR',e.message)}n++}
console.log('T всего',n,(Date.now()-t0)/1000);j.stop();process.exit(0);
