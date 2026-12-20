// tools/make_previews.js — картинки карт для меню (img/maps/<карта>.png), v1.08.
// Строит каждую карту в браузере с её погодой, ставит камеру в точку VIEWS и снимает квадратный 3D-кадр.
// Поменял карту в map.js → перезапусти, иначе в меню останется старая картинка:
//   node tools/make_previews.js
// Нужны node и playwright (в облачной сессии Claude уже есть). Сам поднимает локальный сервер.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SIZE = 320; // сторона картинки в пикселях (в меню показывается 150 — запас на чёткие экраны)
// Откуда смотрит камера: pos — где стоит, look — куда смотрит, fov — угол обзора. Координаты — блоки мира.
const VIEWS = {
  field:  { pos: [150, 42, 104], look: [90, 22, 172], fov: 62 }, // «Большая Токмачка» (v1.19): над частным сектором на город
  trench: { pos: [72, 30, 339], look: [72, 19, 394], fov: 60 }, // «Малая Токмачка»: над своей траншеей на нейтральную полосу
};
// для проб: VIEWS='{"a":{"map":"field","pos":[..],"look":[..],"fov":60}}' node tools/make_previews.js папка
if (process.env.VIEWS) Object.assign(VIEWS, JSON.parse(process.env.VIEWS));
const OUT = process.argv[2] || path.join(ROOT, 'img', 'maps'); // папку можно передать первым аргументом (для проб)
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
  fs.mkdirSync(OUT, { recursive: true });
  for (const [map, v] of Object.entries(VIEWS)) {
    // всё в одном вызове: главный цикл меню не успеет передвинуть камеру между постановкой и снимком
    const url = await page.evaluate(([map, v, size]) => {
      const { App } = DBG;
      map = v.map || map;
      if (DBG.built !== map) { buildMap(App.world, map, false); setAtmosphere(map); DBG.built = map; }
      App.world.update();               // собрать сетки всех кусков
      Grass.update(0);
      const cam = App.camera, r = App.renderer;
      cam.fov = v.fov; cam.aspect = 1; cam.updateProjectionMatrix();
      cam.position.set(...v.pos);
      cam.lookAt(...v.look);
      r.setPixelRatio(1);
      r.setSize(size, size, false);
      r.render(App.scene, cam);
      return r.domElement.toDataURL('image/png');
    }, [map, v, SIZE]);
    const out = path.join(OUT, map + '.png');
    fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
    console.log('готово:', path.relative(ROOT, out));
  }
  await browser.close();
  server.close();
});
