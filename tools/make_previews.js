// tools/make_previews.js — картинки карт для меню (img/maps/<карта>.png), v1.05.
// Строит каждую карту в браузере и снимает её сверху (Minimap.snapshot) — квадрат из середины, красные внизу.
// Поменял карту в map.js → перезапусти, иначе в меню останется старая картинка:
//   node tools/make_previews.js
// Нужны node и playwright (в облачной сессии Claude уже есть). Сам поднимает локальный сервер.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MAPS = { field: 128, trench: 96 }; // карта → сторона квадрата в блоках
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg' };

const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

server.listen(0, async () => {
  const port = server.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('Ошибка на странице:', e.message));
  await page.goto(`http://localhost:${port}/?local`);
  await page.waitForFunction(() => window.DBG && DBG.App.world);
  fs.mkdirSync(path.join(ROOT, 'img', 'maps'), { recursive: true });
  for (const [map, size] of Object.entries(MAPS)) {
    const url = await page.evaluate(([map, size]) => {
      buildMap(DBG.App.world, map, false);
      return Minimap.snapshot(size).toDataURL('image/png');
    }, [map, size]);
    const out = path.join(ROOT, 'img', 'maps', map + '.png');
    fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
    console.log('готово:', path.relative(ROOT, out));
  }
  await browser.close();
  server.close();
});
