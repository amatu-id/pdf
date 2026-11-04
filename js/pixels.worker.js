// pixels.worker.js — peningkatan gambar tanpa AI: perbesar bikubik, bersihkan latar kertas, pertajam tanpa halo.
// Pesan: {id, bitmap, outW, outH, mode:'auto'|'doc'|'photo', q} → {id, blob, doc}
function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const o = y * w; let s = 0;
    for (let x = -r; x <= r; x++) s += src[o + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = s / n;
      s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / n;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

// latar kertas: ambil nilai terang per blok lalu haluskan → bayangan/kuning kertas hilang tanpa menyentuh huruf
function paperMap(Y, w, h) {
  const bs = Math.max(8, Math.round(Math.max(w, h) / 90)), gw = Math.ceil(w / bs), gh = Math.ceil(h / bs), g = new Float32Array(gw * gh);
  const hist = new Uint32Array(64);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    hist.fill(0);
    const x1 = Math.min(w, (i + 1) * bs), y1 = Math.min(h, (j + 1) * bs); let n = 0;
    for (let y = j * bs; y < y1; y += 2) for (let x = i * bs; x < x1; x += 2) { hist[Math.min(63, Y[y * w + x] / 4 | 0)]++; n++; }
    let c = 0, v = 63;
    for (let b = 63; b >= 0; b--) { c += hist[b]; if (c >= n * .12) { v = b; break; } }
    g[j * gw + i] = v * 4 + 2;
  }
  const s = boxBlur(boxBlur(g, gw, gh, 2), gw, gh, 2), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const gy = Math.min(gh - 1.001, Math.max(0, y / bs - .5)), j = gy | 0, fy = gy - j;
    for (let x = 0; x < w; x++) {
      const gx = Math.min(gw - 1.001, Math.max(0, x / bs - .5)), i = gx | 0, fx = gx - i;
      const a = s[j * gw + i], b = s[j * gw + i + 1], c = s[(j + 1) * gw + i], d = s[(j + 1) * gw + i + 1];
      out[y * w + x] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    }
  }
  return out;
}

function looksLikeDoc(d, w, h) {
  let bright = 0, color = 0, n = 0;
  const step = Math.max(1, Math.floor(Math.sqrt(w * h / 40000))) | 0;
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const o = (y * w + x) * 4, r = d[o], g = d[o + 1], b = d[o + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx > 165) bright++;
    if (mx - mn > 55) color++;
    n++;
  }
  return bright / n > .62 && color / n < .22;
}

function process(d, w, h, scale, mode) {
  const doc = mode === 'doc' || (mode !== 'photo' && looksLikeDoc(d, w, h));
  const N = w * h, Y = new Float32Array(N);
  for (let i = 0, o = 0; i < N; i++, o += 4) Y[i] = .299 * d[o] + .587 * d[o + 1] + .114 * d[o + 2];
  // pertajam pada kecerahan saja; dijepit ke min/maks 3×3 agar tak muncul halo di sekitar huruf
  const r = Math.max(1, Math.min(4, Math.round(scale * .75))), blur = boxBlur(boxBlur(Y, w, h, r), w, h, r);
  const amt = doc ? 1.35 : .85, S = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let mn = Y[i], mx = Y[i];
    for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let k = Math.max(0, x - 1); k <= Math.min(w - 1, x + 1); k++) {
      const v = Y[j * w + k]; if (v < mn) mn = v; if (v > mx) mx = v;
    }
    S[i] = Math.min(mx, Math.max(mn, Y[i] + amt * (Y[i] - blur[i])));
  }
  let P = null;
  if (doc) P = paperMap(Y, w, h);
  for (let i = 0, o = 0; i < N; i++, o += 4) {
    let t = S[i];
    if (P) {
      const paper = Math.max(90, P[i]), v = t / paper;           // 1 = kertas, 0 = tinta
      const k = Math.min(1, Math.max(0, (v - .10) / (.90 - .10)));
      t = 255 * (k * k * (3 - 2 * k) * .5 + k * .5);
    }
    const f = Y[i] > 1 ? t / Y[i] : 1;
    if (P) {
      // warna tinta dipertahankan, warna kertas hilang
      const paperW = Math.min(1, Math.max(0, (t - 170) / 70));
      for (let c = 0; c < 3; c++) {
        const v = Math.min(255, d[o + c] * f);
        d[o + c] = v + (t - v) * paperW;
      }
    } else {
      d[o] = Math.min(255, d[o] * f); d[o + 1] = Math.min(255, d[o + 1] * f); d[o + 2] = Math.min(255, d[o + 2] * f);
    }
  }
  return doc;
}

self.onmessage = async e => {
  const { id, bitmap, outW, outH, mode, q } = e.data;
  try {
    const c = new OffscreenCanvas(outW, outH), x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, outW, outH);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(bitmap, 0, 0, outW, outH);
    const scale = outW / bitmap.width;
    bitmap.close && bitmap.close();
    const im = x.getImageData(0, 0, outW, outH);
    const doc = process(im.data, outW, outH, Math.max(1, scale), mode || 'auto');
    x.putImageData(im, 0, 0);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: q || .88 });
    self.postMessage({ id, blob, doc });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
