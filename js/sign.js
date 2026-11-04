// sign.js — hapus latar otomatis untuk foto tanda tangan/stempel + perekam goresan tanda tangan.
const clamp = (v, a = 0, b = 255) => (v < a ? a : v > b ? b : v);

function otsu(hist, n) {
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sB = 0, wB = 0, best = 0, th = 40;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sB += i * hist[i];
    const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; th = i; }
  }
  return th;
}

// Peta warna kertas: tiap blok mengambil warna kertas (terang bila latar terang, gelap bila latar gelap), lalu dihaluskan.
function backgroundMap(d, w, h, light) {
  const bs = Math.max(6, Math.round(Math.max(w, h) / 40)), gw = Math.ceil(w / bs), gh = Math.ceil(h / bs), g = new Float32Array(gw * gh * 3);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const vals = [];
    const x1 = Math.min(w, (i + 1) * bs), y1 = Math.min(h, (j + 1) * bs);
    for (let y = j * bs; y < y1; y += 2) for (let x = i * bs; x < x1; x += 2) { const o = (y * w + x) * 4; vals.push([d[o] + d[o + 1] + d[o + 2], o]); }
    vals.sort((a, b) => a[0] - b[0]);
    const k = light ? Math.floor(vals.length * .8) : Math.floor(vals.length * .2), o = vals[Math.min(vals.length - 1, k)][1];
    for (let c = 0; c < 3; c++) g[(j * gw + i) * 3 + c] = d[o + c];
  }
  // haluskan beberapa kali, jaga agar blok yang tertutup tinta tak menodai latar
  for (let it = 0; it < 3; it++) {
    const t = g.slice();
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) for (let c = 0; c < 3; c++) {
      let s = 0, n = 0, m = light ? -1 : 1e9;
      for (let y = Math.max(0, j - 1); y <= Math.min(gh - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(gw - 1, i + 1); x++) {
        const v = t[(y * gw + x) * 3 + c]; s += v; n++;
        m = light ? Math.max(m, v) : Math.min(m, v);
      }
      g[(j * gw + i) * 3 + c] = it === 0 ? m : s / n;
    }
  }
  return (x, y, out) => {
    const gx = clamp(x / bs - .5, 0, gw - 1.001), gy = clamp(y / bs - .5, 0, gh - 1.001), i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j;
    for (let c = 0; c < 3; c++) {
      const a = g[(j * gw + i) * 3 + c], b = g[(j * gw + i + 1) * 3 + c], e = g[((j + 1) * gw + i) * 3 + c], f = g[((j + 1) * gw + i + 1) * 3 + c];
      out[c] = (a * (1 - fx) + b * fx) * (1 - fy) + (e * (1 - fx) + f * fx) * fy;
    }
  };
}

/**
 * Tanda tangan/stempel dari foto → PNG transparan. Hanya menghitung dari piksel, jalan di perangkat.
 * opt: {strength: -40..40, specks: 0..100, color: null|'#rrggbb'}
 * → {canvas, x, y, w, h, inkShare} sudah dipangkas.
 */
export function removeBackground(src, opt = {}) {
  const w = src.width, h = src.height, sx = src.getContext('2d', { willReadFrequently: true }), im = sx.getImageData(0, 0, w, h), d = im.data;
  let transp = 0;
  for (let i = 3; i < d.length; i += 28) if (d[i] < 200) transp++;
  const hasAlpha = transp > d.length / 28 * .02;
  const out = new ImageData(w, h), o = out.data, A = new Uint8ClampedArray(w * h);
  if (hasAlpha) {
    o.set(d);
    for (let i = 0; i < w * h; i++) A[i] = d[i * 4 + 3];
  } else {
    // latar terang atau gelap? lihat tepi gambar
    let edge = 0, en = 0;
    for (let x = 0; x < w; x += 3) for (const y of [0, h - 1]) { const q = (y * w + x) * 4; edge += d[q] + d[q + 1] + d[q + 2]; en++; }
    for (let y = 0; y < h; y += 3) for (const x of [0, w - 1]) { const q = (y * w + x) * 4; edge += d[q] + d[q + 1] + d[q + 2]; en++; }
    const light = edge / en / 3 > 110;
    const bg = backgroundMap(d, w, h, light), b = [0, 0, 0], raw = new Float32Array(w * h), hist = new Uint32Array(256);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      bg(x, y, b);
      const q = i * 4;
      // seberapa jauh dari kertas: kanal paling berbeda (tinta biru/merah menonjol di kanal lawannya)
      let m = 0;
      for (let c = 0; c < 3; c++) {
        const v = light ? (b[c] - d[q + c]) / Math.max(30, b[c]) : (d[q + c] - b[c]) / Math.max(30, 255 - b[c]);
        if (v > m) m = v;
      }
      raw[i] = m; hist[Math.round(clamp(m * 255))]++;
    }
    const th = otsu(hist, w * h) / 255, adj = (opt.strength || 0) / 100;
    // lo = batas derau kertas, hi = sudah tinta penuh
    const lo = clamp(th * .55 - adj * .5, .035, .6), hi = clamp(th * 1.35 - adj * .3, lo + .06, .95);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      let a = clamp((raw[i] - lo) / (hi - lo), 0, 1); a = a * a * (3 - 2 * a);
      A[i] = a * 255;
      if (a > 0) {
        bg(x, y, b);
        const q = i * 4, inv = 1 / Math.max(.25, a);
        // warna tinta murni: buang campuran kertas dari tepi yang setengah transparan
        for (let c = 0; c < 3; c++) o[q + c] = clamp(b[c] + (d[q + c] - b[c]) * inv);
      }
    }
  }
  // buang bintik & bayangan tepi: komponen terhubung
  const lab = new Int32Array(w * h), comps = [], st = [];
  for (let s = 0; s < w * h; s++) {
    if (lab[s] || A[s] < 64) continue;
    const id = comps.length + 1, c = { id, n: 0, sum: 0, x0: w, y0: h, x1: 0, y1: 0, edge: 0 };
    lab[s] = id; st.push(s);
    while (st.length) {
      const i = st.pop(), x = i % w, y = i / w | 0;
      c.n++; c.sum += A[i];
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      if (!x || !y || x === w - 1 || y === h - 1) c.edge++;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (!lab[k] && A[k] >= 64) { lab[k] = id; st.push(k); }
      }
    }
    comps.push(c);
  }
  const total = comps.reduce((s, c) => s + c.n, 0) || 1, sp = opt.specks == null ? 50 : opt.specks;
  const minArea = Math.max(2, total * .0012 * sp / 50), keep = new Uint8Array(comps.length + 1);
  const maxN = Math.max(0, ...comps.map(c => c.n));
  for (const c of comps) {
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1, fill = c.n / (bw * bh);
    const shadow = c.edge > 8 && (c.edge > (bw + bh) * .3 || fill > .55) && c.n !== maxN;     // bayangan/pinggir kertas menempel tepi foto
    keep[c.id] = (c.n >= minArea && !shadow) ? 1 : 0;
  }
  let x0 = w, y0 = h, x1 = -1, y1 = -1, ink = 0;
  const fix = opt.color ? [parseInt(opt.color.slice(1, 3), 16), parseInt(opt.color.slice(3, 5), 16), parseInt(opt.color.slice(5, 7), 16)] : null;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    let a = A[i];
    if (a) {
      // tepi halus (alpha < 64) ikut komponen tetangganya
      let on = lab[i] ? keep[lab[i]] : 0;
      if (!lab[i]) for (let dy = -2; dy <= 2 && !on; dy++) for (let dx = -2; dx <= 2 && !on; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && lab[ny * w + nx] && keep[lab[ny * w + nx]]) on = 1;
      }
      if (!on) a = 0;
    }
    const q = i * 4;
    o[q + 3] = a;
    if (a) {
      if (fix) { o[q] = fix[0]; o[q + 1] = fix[1]; o[q + 2] = fix[2]; }
      if (a > 30) { ink++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  if (x1 < 0) { x0 = y0 = 0; x1 = w - 1; y1 = h - 1; }
  const pad = Math.round(Math.max(w, h) * .012) + 1;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const c = document.createElement('canvas'); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
  c.getContext('2d').putImageData(out, -x0, -y0);
  return { canvas: c, inkShare: ink / (w * h), hasAlpha };
}

export async function fileToCanvas(file, max = 1800) {
  const bmp = await createImageBitmap(file), k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close && bmp.close();
  return c;
}

export function trimCanvas(src, pad = 6) {
  const w = src.width, h = src.height, d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const c = document.createElement('canvas'); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
  c.getContext('2d').drawImage(src, -x0, -y0);
  return c;
}

// Goresan alami: lebar mengikuti kecepatan (atau tekanan stylus), dihaluskan kurva.
export class Pad {
  constructor(canvas, onChange) {
    this.c = canvas; this.x = canvas.getContext('2d'); this.color = '#111827'; this.size = 3; this.strokes = []; this.onChange = onChange || (() => { });
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => this.up(e));
  }
  resize() {
    const r = this.c.getBoundingClientRect(), k = Math.max(2, devicePixelRatio || 1);
    this.k = k; this.c.width = Math.round(r.width * k); this.c.height = Math.round(r.height * k);
    this.redraw();
  }
  pos(e) { const r = this.c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp, p: e.pointerType === 'pen' ? e.pressure : 0 }; }
  down(e) { e.preventDefault(); this.c.setPointerCapture(e.pointerId); const p = this.pos(e); p.w = this.size; this.cur = { color: this.color, pts: [p] }; this.strokes.push(this.cur); this.dot(p); }
  move(e) {
    if (!this.cur) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (list.length ? list : [e])) {
      const p = this.pos(ev), a = this.cur.pts[this.cur.pts.length - 1], dist = Math.hypot(p.x - a.x, p.y - a.y);
      if (dist < 1) continue;
      const v = dist / Math.max(1, p.t - a.t), target = p.p ? this.size * (.4 + p.p * 1.2) : this.size * clamp(1.5 - v * .55, .45, 1.5);
      p.w = a.w + (target - a.w) * .35;
      this.cur.pts.push(p); this.seg(this.cur, this.cur.pts.length - 1);
    }
  }
  up() { if (this.cur) { this.cur = null; this.onChange(); } }
  dot(p) { const x = this.x, k = this.k || 2; x.fillStyle = this.color; x.beginPath(); x.arc(p.x * k, p.y * k, p.w * k / 2, 0, 7); x.fill(); }
  seg(s, i) {
    const x = this.x, k = this.k || 2, P = s.pts, a = P[Math.max(0, i - 2)], b = P[i - 1], c = P[i];
    const m1 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, m2 = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
    x.strokeStyle = s.color; x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = (b.w + c.w) / 2 * k;
    x.beginPath(); x.moveTo(m1.x * k, m1.y * k); x.quadraticCurveTo(b.x * k, b.y * k, m2.x * k, m2.y * k); x.stroke();
  }
  redraw() {
    this.x.clearRect(0, 0, this.c.width, this.c.height);
    for (const s of this.strokes) {
      const keep = this.color; this.color = s.color; this.dot(s.pts[0]); this.color = keep;
      for (let i = 1; i < s.pts.length; i++) this.seg(s, i);
    }
  }
  undo() { this.strokes.pop(); this.redraw(); this.onChange(); }
  clear() { this.strokes = []; this.redraw(); this.onChange(); }
  recolor(c) { this.color = c; for (const s of this.strokes) s.color = c; this.redraw(); this.onChange(); }
  get empty() { return !this.strokes.length; }
  output() { return trimCanvas(this.c, 8); }
}
