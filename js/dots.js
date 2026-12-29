// Точечный экран: сцена пишет яркость в сетку, сетка рисуется точками, поверх стеклянная линза
const CELL = 5, SC = devicePixelRatio > 1.2 ? 2 : 1, PX = CELL * SC;
const KER = Array.from({ length: 17 }, (_, l) => { const r = (0.9 + l / 16 * 2.9) * SC / 2, k = [];
  for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) { const a = Math.min(1, Math.max(0, r + 0.5 - Math.hypot(x - PX / 2 + 0.5, y - PX / 2 + 0.5))); if (a) k.push(x, y, a); } return k; });
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const mix = (a, b, t) => a + (b - a) * t, sm = (t) => t * t * (3 - 2 * t);
const noise = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = sm(x - i), v = sm(y - j), w = sm(z - k);
  const f = (c) => mix(mix(hash(i, j, c), hash(i + 1, j, c), u), mix(hash(i, j + 1, c), hash(i + 1, j + 1, c), u), v); return mix(f(k), f(k + 1), w); };
class Dots {
  constructor(el, scene) {
    this.el = el; this.scene = scene; this.ctx = el.getContext('2d'); this.orb = null;
    this.mq = matchMedia('(prefers-reduced-motion: reduce)');
    this.ro = new ResizeObserver(() => { this.size(); this.draw(performance.now()); }); this.ro.observe(el.parentElement);
    this.size(); this.last = 0; this.seen = true; this.io = new IntersectionObserver((e) => { this.seen = e[e.length - 1].isIntersecting; }); this.io.observe(el);
    const loop = (t) => { this.raf = requestAnimationFrame(loop); if (t - this.last < 32 || document.hidden || !this.seen) return; this.last = t; if (!this.mq.matches || this.kick > 0) { this.kick--; this.draw(t); } };
    this.kick = 2; this.raf = requestAnimationFrame(loop);
  }
  stop() { cancelAnimationFrame(this.raf); this.ro.disconnect(); }
  size() { const p = this.el.parentElement; this.gw = Math.max(20, Math.ceil(p.clientWidth / CELL)); this.gh = Math.max(20, Math.ceil(p.clientHeight / CELL));
    this.w = this.gw * CELL; this.h = this.gh * CELL; this.el.width = this.w * SC; this.el.height = this.h * SC; this.el.style.width = this.w + 'px'; this.el.style.height = this.h + 'px';
    const n = this.gw * this.gh; this.a = new Float32Array(n); this.g = new Float32Array(n); this.b = new Float32Array(n); this.c = new Float32Array(n);
    this.img = this.ctx.createImageData(this.el.width, this.el.height); this.u = new Uint32Array(this.img.data.buffer); }
  add(x, y, v, m) { const i = Math.floor(x / CELL), j = Math.floor(y / CELL); if (i < 0 || j < 0 || i >= this.gw || j >= this.gh) return; const k = j * this.gw + i; if (v > this.a[k]) this.a[k] = v; if (m) this.g[k] = Math.max(this.g[k], m); }
  line(x0, y0, x1, y1, v) { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (CELL * 2)); for (let i = 0; i <= n; i++) this.add(mix(x0, x1, i / n), mix(y0, y1, i / n), v * Math.min(1, 4 * Math.min(i, n - i) / n + 0.1)); }
  blur() { const { gw, gh, a, b, c } = this, R = 3; b.set(a);
    for (let p = 0; p < 2; p++) {
      for (let y = 0; y < gh; y++) { let s = 0; for (let x = -R; x < gw; x++) { if (x + R < gw) s += b[y * gw + x + R]; if (x - R - 1 >= 0) s -= b[y * gw + x - R - 1]; if (x >= 0) c[y * gw + x] = s / 7; } }
      for (let x = 0; x < gw; x++) { let s = 0; for (let y = -R; y < gh; y++) { if (y + R < gh) s += c[(y + R) * gw + x]; if (y - R - 1 >= 0) s -= c[(y - R - 1) * gw + x]; if (y >= 0) b[y * gw + x] = s / 7; } }
    } }
  draw(now) {
    const t = this.mq.matches ? 4 : now / 1000, { gw, gh, a, b, g, u } = this, W = this.el.width;
    a.fill(0); g.fill(0); this.scene(this, t); this.blur(); u.fill(0xff080808);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const i = y * gw + x, amb = Math.max(0, noise(x / 16, y / 16, t * 0.15) - 0.58) * 0.45;
      const v = Math.min(1, a[i] + b[i] * 0.45 + amb), base = Math.min(46, b[i] * 62); if (v < 0.03 && base < 2) continue;
      const K = KER[Math.round(Math.sqrt(v) * 16)], o = y * PX * W + x * PX, m = Math.min(1, g[i]), c = 25 + v * 230;
      if (base > 2) { const q = 8 + base | 0, z = 0xff000000 | q << 16 | q << 8 | q; for (let yy = 0; yy < PX; yy++) u.fill(z, o + yy * W, o + yy * W + PX); }
      for (let k = 0; k < K.length; k += 3) { const s = 8 + base + (c - 8 - base) * K[k + 2] | 0, r = s * (1 - m * 0.62) | 0, bl = s * (1 - m * 0.25) | 0; u[o + K[k + 1] * W + K[k]] = 0xff000000 | bl << 16 | s << 8 | r; }
    }
    if (this.orb) this.lens(t); else this.ctx.putImageData(this.img, 0, 0);
  }
  lens(t) {
    const { x, y, r, label } = this.orb, d = this.img.data, W = this.el.width, H = this.el.height, R = r * SC, cx = Math.round(x * SC), cy = Math.round(y * SC), Q = Math.ceil(R * 1.6), S = Q * 2 + 1;
    const src = new Uint8Array(S * S); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const X = cx - Q + i, Y = cy - Q + j; src[j * S + i] = X < 0 || Y < 0 || X >= W || Y >= H ? 8 : d[(Y * W + X) * 4 + 1]; }
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const q = Math.hypot(i, j) / R; if (q >= 1) continue; const X = cx + i | 0, Y = cy + j | 0; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const q2 = q * q, q6 = q2 * q2 * q2, f = 0.6 + 0.85 * q6, e = 0.11 * q2, o = (Y * W + X) * 4, rim = Math.pow(q, 14) * 60 + Math.max(0, -j / R - 0.3) * q6 * 46;
      for (let c = 0; c < 3; c++) { const k = f + (c - 1) * e; d[o + c] = Math.min(255, src[(Q + Math.round(j * k)) * S + Q + Math.round(i * k)] * 1.2 + rim); } }
    const c = this.ctx; c.putImageData(this.img, 0, 0); c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
    c.font = '500 ' + 13 * SC + 'px Onest, system-ui, sans-serif'; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const rr = R + 15 * SC; for (const [s, off] of [[label[0], -0.9], [label[1], 2.25]]) { let an = off + Math.sin(t * 0.25) * 0.35; for (const ch of s) { const w = c.measureText(ch).width / rr; an += w / 2; c.save(); c.translate(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); c.rotate(an + Math.PI / 2); c.fillText(ch, 0, 0); c.restore(); an += w / 2 + 0.012; } }
  }
}
