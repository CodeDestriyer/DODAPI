// =====================================================================
//  map.js — превращает готовые геоданные (js/mapdata.js) в игровую карту.
//  Сами границы собирает скрипт tools/build_map.py из реальных районов.
// =====================================================================

const MAP_W = MAPDATA.W;
const MAP_H = MAPDATA.H;

function project(lat, lon) {
  const [lonMin, , , latMax] = MAPDATA.bounds;
  return [
    (lon - lonMin) * Math.cos(50 * Math.PI / 180) * MAPDATA.scale,
    (latMax - lat) * MAPDATA.scale,
  ];
}

// Победные очки и заводы считаем из населения городов в провинции
function provinceVP(p) {
  let vp = 1 + Math.round(Math.sqrt(p.pop / 60000));
  if (p.capital) vp += 15;
  return vp;
}

function provinceIndustry(p) {
  return Math.min(5, Math.floor(p.pop / 250000));
}

// Строит MAP: { id: { ...данные, vp, ind, adj: [] } }
function buildMap() {
  const map = {};
  for (const src of MAPDATA.provinces) {
    const p = Object.assign({}, src);
    p.adj = src.adj.slice();
    if (p.n === CAPITALS.UA) p.capital = 'UA';
    if (p.n === CAPITALS.RU) p.capital = 'RU';
    p.vp = provinceVP(p);
    p.ind = provinceIndustry(p);
    map[p.id] = p;
  }
  const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const rivers = new Set(MAPDATA.riverLinks.map(([a, b]) => key(a, b)));
  // В mapdata ключи вида "p1|p2" с меньшим номером первым — переводим в наш формат
  const edges = {};
  for (const k in MAPDATA.edges) {
    const [a, b] = k.split('|');
    edges[key(a, b)] = MAPDATA.edges[k];
  }
  Object.defineProperty(map, '_isRiver', { value: (a, b) => rivers.has(key(a, b)) });
  Object.defineProperty(map, '_edges', { value: edges });
  return map;
}

function isLand(p) {
  return !!p && (p.side === 'UA' || p.side === 'RU');
}

// Ближайшая провинция к точке (широта, долгота), можно с фильтром
function nearestProvince(map, lat, lon, filter) {
  const [x, y] = project(lat, lon);
  let best = null, bestD = Infinity;
  for (const id in map) {
    const p = map[id];
    if (filter && !filter(p)) continue;
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bestD) { bestD = d; best = id; }
  }
  return best;
}
