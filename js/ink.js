// ink.js — tanda tangan presisi tinggi: goresan disimpan sebagai garis vektor (tajam di zoom/cetak berapa pun),
// dihaluskan tanpa menggeser bentuk, dan ketebalan/warnanya bisa diubah kapan saja. Juga mengubah tebal & warna
// tanda tangan berbentuk gambar (foto/ketikan) lewat peta jarak.
const r2 = v => Math.round(v * 100) / 100;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/* ---------- penghalusan ---------- */
// Catmull-Rom sentripetal lewat semua titik asli, lalu titik baru tiap `step` px. Titik: [x, y, t, tekanan]
function resample(P, step) {
  const out = [P[0].slice()];
  let left = step;
  let prev = P[0];
  const n = P.length;
  for (let i = 0; i < n - 1; i++) {
    const p1 = P[i], p2 = P[i + 1], p0 = P[i - 1] || [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]], p3 = P[i + 2] || [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
    const d1 = Math.sqrt(Math.hypot(p1[0] - p0[0], p1[1] - p0[1])) || 1e-3, d2 = Math.sqrt(Math.hypot(p2[0] - p1[0], p2[1] - p1[1])) || 1e-3, d3 = Math.sqrt(Math.hypot(p3[0] - p2[0], p3[1] - p2[1])) || 1e-3;
    const m = k => {
      const a = (p1[k] - p0[k]) / d1 - (p2[k] - p0[k]) / (d1 + d2) + (p2[k] - p1[k]) / d2;
      const b = (p2[k] - p1[k]) / d2 - (p3[k] - p1[k]) / (d2 + d3) + (p3[k] - p2[k]) / d3;
      return [a * d2, b * d2];
    };
    const [ax, bx] = m(0), [ay, by] = m(1), len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), sub = Math.max(2, Math.ceil(len / step * 3));
    for (let s = 1; s <= sub; s++) {
      const u = s / sub, u2 = u * u, u3 = u2 * u, h1 = 2 * u3 - 3 * u2 + 1, h2 = u3 - 2 * u2 + u, h3 = -2 * u3 + 3 * u2, h4 = u3 - u2;
      const q = [h1 * p1[0] + h2 * ax + h3 * p2[0] + h4 * bx, h1 * p1[1] + h2 * ay + h3 * p2[1] + h4 * by, p1[2] + (p2[2] - p1[2]) * u, p1[3] + (p2[3] - p1[3]) * u];
      let d = Math.hypot(q[0] - prev[0], q[1] - prev[1]);
      while (d >= left && d > 0) {
        const f = left / d, z = [0, 1, 2, 3].map(k => prev[k] + (q[k] - prev[k]) * f);
        out.push(z); prev = z; d -= left; left = step;
      }
      left -= d; prev = q;
    }
  }
  const e = P[n - 1], l = out[out.length - 1];
  if (Math.hypot(e[0] - l[0], e[1] - l[1]) > step * .35) out.push(e.slice()); else if (out.length > 1) out[out.length - 1] = e.slice();
  return out;
}
// Gauss dua arah (tanpa keterlambatan); ujung dicerminkan sehingga titik awal & akhir tetap persis.
function gauss(a, sigma, mirror) {
  const n = a.length, R = Math.ceil(sigma * 3), k = [];
  let s = 0; for (let i = -R; i <= R; i++) { const v = Math.exp(-i * i / (2 * sigma * sigma)); k.push(v); s += v; }
  const at = i => (i < 0 ? (mirror ? 2 * a[0] - a[Math.min(n - 1, -i)] : a[0]) : i >= n ? (mirror ? 2 * a[n - 1] - a[Math.max(0, 2 * n - 2 - i)] : a[n - 1]) : a[i]);
  const out = new Array(n);
  for (let i = 0; i < n; i++) { let v = 0; for (let j = -R; j <= R; j++) v += at(i + j) * k[j + R]; out[i] = v / s; }
  return out;
}
// 2G − G²: membuang getaran tanpa menciutkan lengkungan kecil
function denoise(a, sigma) { const g = gauss(a, sigma, true), gg = gauss(g, sigma, true); return g.map((v, i) => 2 * v - gg[i]); }

/** Titik mentah → [x, y, lebar, …] yang halus. kind: mouse | pen | touch */
export function smoothStroke(raw, size, kind = 'mouse') {
  const P = [raw[0]];
  for (let i = 1; i < raw.length; i++) { const l = P[P.length - 1]; if (Math.hypot(raw[i][0] - l[0], raw[i][1] - l[1]) >= .4) P.push(raw[i]); }
  if (P.length < 2) return [r2(P[0][0]), r2(P[0][1]), r2(size * 1.35)];
  const S = resample(P, 1), n = S.length, sig = kind === 'pen' ? 1.6 : kind === 'touch' ? 2.4 : 2.8;
  if (n < 3) return [r2(S[0][0]), r2(S[0][1]), r2(size * 1.2), r2(S[n - 1][0]), r2(S[n - 1][1]), r2(size * 1.1)];
  const sg = Math.min(sig, Math.max(.6, n / 8)), X = denoise(S.map(p => p[0]), sg), Y = denoise(S.map(p => p[1]), sg);
  // lebar: tekanan stylus, atau kecepatan (cepat = tipis) bila tanpa tekanan
  const press = kind === 'pen' && S.some(p => p[3] > 0);
  let W = S.map((p, i) => {
    if (press) return .35 + 1.25 * Math.pow(clamp(p[3], 0, 1), .8);
    const a = S[Math.max(0, i - 6)], b = S[Math.min(n - 1, i + 6)], dt = Math.max(1, b[2] - a[2]), v = (Math.min(n - 1, i + 6) - Math.max(0, i - 6)) / dt;
    return 1.28 - .72 * smoothstep(v / 2.4);
  });
  W = gauss(W, Math.min(14, Math.max(1, n / 6)), false);
  // ujung meruncing seperti pena asli
  const tin = Math.min(n * .25, size * 3), tout = Math.min(n * .35, size * 6);
  const out = [];
  for (let i = 0; i < n; i++) {
    if (i % 2 && i !== n - 1) continue;
    const a = tin > 0 ? .55 + .45 * smoothstep(i / tin) : 1, b = tout > 0 ? .3 + .7 * smoothstep((n - 1 - i) / tout) : 1;
    out.push(r2(X[i]), r2(Y[i]), r2(Math.max(.25, W[i] * size * a * b)));
  }
  return out;
}

/* ---------- vektor → jalur isi ---------- */
export function makeVec(strokes) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, m = 0;
  for (const s of strokes) for (let i = 0; i < s.length; i += 3) {
    if (s[i] < x0) x0 = s[i]; if (s[i] > x1) x1 = s[i]; if (s[i + 1] < y0) y0 = s[i + 1]; if (s[i + 1] > y1) y1 = s[i + 1]; if (s[i + 2] > m) m = s[i + 2];
  }
  return { v: 1, s: strokes, b: [x0, y0, x1, y1], m };
}
const f = v => String(r2(v));
const KC = .5523;
// arah putar lingkaran disamakan dengan pita, jadi bagian yang bertumpuk selalu menyatu (aturan nonzero)
function circle(x, y, r) {
  const k = r * KC;
  return `M${f(x + r)} ${f(y)}C${f(x + r)} ${f(y - k)} ${f(x + k)} ${f(y - r)} ${f(x)} ${f(y - r)}C${f(x - k)} ${f(y - r)} ${f(x - r)} ${f(y - k)} ${f(x - r)} ${f(y)}C${f(x - r)} ${f(y + k)} ${f(x - k)} ${f(y + r)} ${f(x)} ${f(y + r)}C${f(x + k)} ${f(y + r)} ${f(x + r)} ${f(y + k)} ${f(x + r)} ${f(y)}Z`;
}
function edge(Q) {
  let d = '';
  for (let i = 1; i < Q.length - 1; i++) d += `Q${f(Q[i][0])} ${f(Q[i][1])} ${f((Q[i][0] + Q[i + 1][0]) / 2)} ${f((Q[i][1] + Q[i + 1][1]) / 2)}`;
  const l = Q[Q.length - 1];
  return d + `L${f(l[0])} ${f(l[1])}`;
}
function strokePath(s, k, ox, oy) {
  const n = s.length / 3, P = [];
  for (let i = 0; i < n; i++) P.push([s[i * 3] + ox, s[i * 3 + 1] + oy, Math.max(.12, s[i * 3 + 2] * k / 2)]);
  if (n === 1) return circle(...P[0]);
  const N = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; });
  const L = P.map((p, i) => [p[0] + N[i][0] * p[2], p[1] + N[i][1] * p[2]]), R = P.map((p, i) => [p[0] - N[i][0] * p[2], p[1] - N[i][1] * p[2]]);
  let d = circle(...P[0]) + circle(...P[n - 1]), from = 0;
  const ribbon = (a, b) => {
    if (b <= a) return;
    const l = L.slice(a, b + 1), r = R.slice(a, b + 1).reverse();
    d += `M${f(l[0][0])} ${f(l[0][1])}${edge(l)}L${f(r[0][0])} ${f(r[0][1])}${edge(r)}Z`;
  };
  for (let i = 0; i < n - 1; i++) {
    const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l = Math.hypot(dx, dy) || 1, lim = l * l * .08;
    const tight = (L[i + 1][0] - L[i][0]) * dx + (L[i + 1][1] - L[i][1]) * dy < lim || (R[i + 1][0] - R[i][0]) * dx + (R[i + 1][1] - R[i][1]) * dy < lim;
    if (!tight) continue;
    // tikungan lebih tajam dari lebar pena: pita diputus, diganti ruas lurus + sambungan bulat
    ribbon(from, i);
    const nx = -dy / l, ny = dx / l, a = P[i], b = P[i + 1];
    d += circle(...a) + circle(...b) + `M${f(a[0] + nx * a[2])} ${f(a[1] + ny * a[2])}L${f(b[0] + nx * b[2])} ${f(b[1] + ny * b[2])}L${f(b[0] - nx * b[2])} ${f(b[1] - ny * b[2])}L${f(a[0] - nx * a[2])} ${f(a[1] - ny * a[2])}Z`;
    from = i + 1;
  }
  ribbon(from, n - 1);
  return d;
}
const cache = new WeakMap();
/** → {d, w, h}: jalur dalam kotak w×h. Ruang tepinya simetris, jadi titik tengah tetap saat tebal berubah. */
export function vecPath(vec, k = 1) {
  let c = cache.get(vec); if (!c) cache.set(vec, c = new Map());
  const key = k.toFixed(3);
  if (c.has(key)) return c.get(key);
  const [x0, y0, x1, y1] = vec.b, pad = vec.m * k / 2 + .6, g = { d: vec.s.map(s => strokePath(s, k, pad - x0, pad - y0)).join(''), w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
  if (c.size > 12) c.clear();
  c.set(key, g);
  return g;
}
export function vecCanvas(vec, color, max = 1200, k = 1) {
  const g = vecPath(vec, k), z = max / Math.max(g.w, g.h), c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(g.w * z)); c.height = Math.max(1, Math.ceil(g.h * z));
  const x = c.getContext('2d'); x.scale(z, z); x.fillStyle = color; x.fill(new Path2D(g.d));
  return c;
}

/* ---------- papan gambar ---------- */
export class Pad {
  constructor(canvas, onChange) {
    this.c = canvas; this.x = canvas.getContext('2d'); this.base = document.createElement('canvas');
    this.color = '#111827'; this._size = 3; this.strokes = []; this.onChange = onChange || (() => { }); this.k = 2; this.sawPen = false;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, e => this.up(e));
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas);
  }
  resize() {
    const w = this.c.clientWidth, h = this.c.clientHeight, k = Math.max(2, Math.min(4, (devicePixelRatio || 1) * 1.5));
    if (!w || !h) return;
    this.k = k;
    for (const c of [this.c, this.base]) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
    this.redraw();
  }
  pos(e) { const r = this.c.getBoundingClientRect(); return [e.clientX - r.left - this.c.clientLeft, e.clientY - r.top - this.c.clientTop, e.timeStamp, e.pointerType === 'pen' ? e.pressure : 0]; }
  down(e) {
    if (e.button > 0 || this.cur) return;
    if (e.pointerType === 'pen') this.sawPen = true; else if (e.pointerType === 'touch' && this.sawPen) return;   // telapak tangan saat memakai stylus
    e.preventDefault();
    try { this.c.setPointerCapture(e.pointerId); } catch (x) { }
    this.cur = { id: e.pointerId, kind: e.pointerType || 'mouse', raw: [this.pos(e)] };
    this.frame();
  }
  move(e) {
    if (!this.cur || e.pointerId !== this.cur.id) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of (list.length ? list : [e])) this.cur.raw.push(this.pos(ev));
    this.frame();
  }
  up(e) {
    if (!this.cur || e.pointerId !== this.cur.id) return;
    const s = this.cur; this.cur = null;
    s.pts = smoothStroke(s.raw, this._size, s.kind);
    this.strokes.push(s); this.redraw(); this.onChange();
  }
  frame() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); }); }
  fill(x, pts) { x.setTransform(this.k, 0, 0, this.k, 0, 0); x.fillStyle = this.color; x.fill(new Path2D(strokePath(pts, 1, 0, 0))); x.setTransform(1, 0, 0, 1, 0, 0); }
  paint() {
    const x = this.x; x.clearRect(0, 0, this.c.width, this.c.height); x.drawImage(this.base, 0, 0);
    if (this.cur) this.fill(x, smoothStroke(this.cur.raw, this._size, this.cur.kind));
  }
  redraw() {
    const x = this.base.getContext('2d'); x.clearRect(0, 0, this.base.width, this.base.height);
    for (const s of this.strokes) this.fill(x, s.pts);
    this.paint();
  }
  get size() { return this._size; }
  set size(v) { this._size = v; for (const s of this.strokes) s.pts = smoothStroke(s.raw, v, s.kind); this.redraw(); }
  undo() { this.strokes.pop(); this.redraw(); this.onChange(); }
  clear() { this.strokes = []; this.redraw(); this.onChange(); }
  recolor(c) { this.color = c; this.redraw(); }
  get empty() { return !this.strokes.length; }
  vec() { return this.empty ? null : makeVec(this.strokes.map(s => s.pts)); }
}

/* ---------- tebal & warna tanda tangan berbentuk gambar ---------- */
// Jarak kuadrat ke piksel sumber terdekat + indeks piksel itu (Felzenszwalb–Huttenlocher)
function edt(g, w, h, src) {
  const m = Math.max(w, h), F = new Float64Array(m), V = new Int32Array(m), Z = new Float64Array(m + 1), I = new Int32Array(m), INF = 1e20;
  const pass = (o, st, n) => {
    for (let q = 0; q < n; q++) { F[q] = g[o + q * st]; I[q] = src[o + q * st]; }
    let k = -1;
    for (let q = 0; q < n; q++) {
      if (F[q] >= INF) continue;
      let s = -INF;
      while (k >= 0) { const r = V[k]; s = (F[q] - F[r] + q * q - r * r) / (2 * (q - r)); if (s > Z[k]) break; k--; }
      if (k < 0) s = -INF;
      k++; V[k] = q; Z[k] = s; Z[k + 1] = INF;
    }
    if (k < 0) return;
    for (let q = 0, j = 0; q < n; q++) { while (j < k && Z[j + 1] < q) j++; const r = V[j]; g[o + q * st] = F[r] + (q - r) * (q - r); src[o + q * st] = I[r]; }
  };
  for (let x = 0; x < w; x++) pass(x, w, h);
  for (let y = 0; y < h; y++) pass(y * w, 1, w);
}
export class RasterInk {
  constructor(canvas) {
    const cw = canvas.width, ch = canvas.height, d0 = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data;
    // lebar garis rata-rata ≈ 2 × luas ÷ keliling
    let area = 0, per = 0;
    for (let y = 0, i = 3; y < ch; y++) for (let x = 0; x < cw; x++, i += 4) { area += d0[i] / 255; const on = d0[i] > 127; if (x && on !== d0[i - 4] > 127) per++; if (y && on !== d0[i - cw * 4] > 127) per++; }
    this.line = clamp(2 * area / Math.max(1, per * .785), 1.5, Math.max(cw, ch) * .035);
    const P = this.pad = Math.ceil(this.line) + 2, w = this.w = cw + 2 * P, h = this.h = ch + 2 * P;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, P, P);
    this.d = x.getImageData(0, 0, w, h).data;
  }
  field(out) {
    const k = out ? 'fo' : 'fi';
    if (this[k]) return this[k];
    const n = this.w * this.h, g = new Float64Array(n), src = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const a = this.d[i * 4 + 3] / 255, v = out ? a : 1 - a;
      src[i] = i; g[i] = v >= .5 ? Math.pow(1 - v, 2) : 1e20;   // tepi setengah transparan menggeser jarak di bawah satu piksel
    }
    edt(g, this.w, this.h, src);
    const dist = new Float32Array(n); for (let i = 0; i < n; i++) dist[i] = Math.sqrt(g[i]);
    return (this[k] = { dist, src });
  }
  /** k = pengali tebal (1 = asli), color = '#rrggbb' atau null (warna asli) */
  render(k, color) {
    const { w, h, d } = this, n = w * h, im = new ImageData(w, h), o = im.data, t = (k - 1) * this.line / 2 * (k < 1 ? .8 : 1);
    const F = Math.abs(t) > .05 ? this.field(t > 0) : null, c = color ? [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)) : null;
    for (let i = 0; i < n; i++) {
      const q = i * 4; let a = d[q + 3], s = q;
      if (F) {
        if (t > 0) { const v = clamp(t + .5 - F.dist[i] + (a > 127 ? 1 : 0), 0, 1) * 255; if (v > a) { if (a < 128) s = F.src[i] * 4; a = v; } }
        else { const v = clamp(F.dist[i] + t, 0, 1) * 255; if (v < a) a = v; }
      }
      if (!a) continue;
      o[q + 3] = a;
      if (c) { o[q] = c[0]; o[q + 1] = c[1]; o[q + 2] = c[2]; } else { o[q] = d[s]; o[q + 1] = d[s + 1]; o[q + 2] = d[s + 2]; }
    }
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').putImageData(im, 0, 0);
    return cv;
  }
}
