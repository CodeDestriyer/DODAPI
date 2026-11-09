// =====================================================================
//  map.js — строит границы провинций из точек-городов (диаграмма Вороного)
//  и находит, какие провинции соседние.
// =====================================================================

const MAP_BOUNDS = { lonMin: 21.0, lonMax: 46.5, latMin: 43.4, latMax: 56.2 };
const MAP_SCALE = 60;                       // пикселей на градус широты
const LON_K = Math.cos(50 * Math.PI / 180); // сжатие долготы на ~50° с.ш.

const MAP_W = (MAP_BOUNDS.lonMax - MAP_BOUNDS.lonMin) * LON_K * MAP_SCALE;
const MAP_H = (MAP_BOUNDS.latMax - MAP_BOUNDS.latMin) * MAP_SCALE;

function project(lat, lon) {
  return [
    (lon - MAP_BOUNDS.lonMin) * LON_K * MAP_SCALE,
    (MAP_BOUNDS.latMax - lat) * MAP_SCALE,
  ];
}

// Отрезать от выпуклого многоугольника poly всё, что ближе к точке b, чем к a
function clipByBisector(poly, a, b) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const nx = b[0] - a[0], ny = b[1] - a[1];
  const side = p => (p[0] - mx) * nx + (p[1] - my) * ny; // <=0 — сторона a
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const sp = side(p), sq = side(q);
    if (sp <= 0) out.push(p);
    if ((sp < 0 && sq > 0) || (sp > 0 && sq < 0)) {
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

// Строит MAP: { id: { ...данные, x, y, poly, adj: [] } }
function buildMap() {
  const ids = Object.keys(PROVINCES);
  const map = {};
  for (const id of ids) {
    const p = PROVINCES[id];
    const [x, y] = project(p.lat, p.lon);
    map[id] = Object.assign({ id }, p, { x, y, adj: [] });
  }

  const rect = [[0, 0], [MAP_W, 0], [MAP_W, MAP_H], [0, MAP_H]];
  for (const id of ids) {
    let poly = rect;
    const a = [map[id].x, map[id].y];
    for (const other of ids) {
      if (other === id) continue;
      poly = clipByBisector(poly, a, [map[other].x, map[other].y]);
      if (poly.length === 0) break;
    }
    map[id].poly = poly;
  }

  // Соседи: у двух ячеек есть общий отрезок границы
  const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const forbidden = new Set(FORBIDDEN_LINKS.map(([a, b]) => key(a, b)));
  const links = new Set();
  const edges = {}; // общий отрезок границы для каждой пары соседей
  for (const id of ids) {
    const poly = map[id].poly;
    const a = map[id];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 2) continue; // крохотные стыки по углу не считаем
      const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const da = Math.hypot(m[0] - a.x, m[1] - a.y);
      for (const other of ids) {
        if (other === id) continue;
        const b = map[other];
        const db = Math.hypot(m[0] - b.x, m[1] - b.y);
        if (Math.abs(da - db) < 0.5) {
          links.add(key(id, other));
          edges[key(id, other)] = [p, q];
        }
      }
    }
  }
  for (const [a, b] of EXTRA_LINKS) links.add(key(a, b));

  for (const k of links) {
    if (forbidden.has(k)) continue;
    const [a, b] = k.split('|');
    // ходить можно только по суше между воюющими территориями
    if (!isLand(map[a]) || !isLand(map[b])) continue;
    map[a].adj.push(b);
    map[b].adj.push(a);
  }

  const rivers = new Set(RIVER_LINKS.map(([a, b]) => key(a, b)));
  map._isRiver = (a, b) => rivers.has(key(a, b));
  map._linkKey = key;
  map._edges = edges;
  return map;
}

function isLand(p) {
  return p.side === 'UA' || p.side === 'RU';
}

function polyToPath(poly) {
  return 'M' + poly.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L') + 'Z';
}
