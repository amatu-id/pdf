// optimize.js — analisis gambar di dalam PDF, kompres (turunkan DPI + kodekan ulang JPEG) dan tingkatkan resolusi.
// Gambar diganti di tempatnya (teks & vektor tetap asli, tetap bisa dipilih). Halaman hanya dijadikan gambar bila diminta.
import { PL, pdfjs, PDFJS_OPTS, prune, tick, canvasBlob, replaceWithImage } from './engine.js?v=2026121801';
const N = s => PL.PDFName.of(s);
const isStream = o => o && o.dict instanceof PL.PDFDict && o.contents instanceof Uint8Array;

/* ---------- pemindai isi halaman: posisi & ukuran tampil tiap gambar ---------- */
function streamBytes(s) { try { return PL.decodePDFRawStream(s).decode(); } catch (e) { return null; } }
function contentBytes(ctx, node) {
  const c = node.Contents ? node.Contents() : null, list = [];
  if (!c) return list;
  if (c instanceof PL.PDFArray) { for (let i = 0; i < c.size(); i++) { const s = ctx.lookup(c.get(i)); if (isStream(s)) list.push(streamBytes(s)); } }
  else if (isStream(c)) list.push(streamBytes(c));
  return list.filter(Boolean);
}
const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const WS = new Uint8Array(256); [0, 9, 10, 12, 13, 32].forEach(c => { WS[c] = 1; });
const DELIM = new Uint8Array(256); for (const c of '()<>[]{}/%') DELIM[c.charCodeAt(0)] = 1;

function walk(bytes, ctm, res, ctx, out, depth) {
  const stack = []; let args = [], i = 0;
  const n = bytes.length;
  while (i < n) {
    const c = bytes[i];
    if (WS[c]) { i++; continue; }
    if (c === 0x25) { while (i < n && bytes[i] !== 10 && bytes[i] !== 13) i++; continue; }
    if (c === 0x28) { let d = 1; i++; while (i < n && d) { const b = bytes[i++]; if (b === 0x5c) i++; else if (b === 0x28) d++; else if (b === 0x29) d--; } args.push(null); continue; }
    if (c === 0x3c) {
      if (bytes[i + 1] === 0x3c) { i += 2; continue; }
      i++; while (i < n && bytes[i] !== 0x3e) i++; i++; args.push(null); continue;
    }
    if (c === 0x3e || c === 0x5b || c === 0x5d || c === 0x7b || c === 0x7d || c === 0x29) { i++; continue; }
    if (c === 0x2f) {
      let j = i + 1; while (j < n && !WS[bytes[j]] && !DELIM[bytes[j]]) j++;
      let s = ''; for (let k = i + 1; k < j; k++) s += String.fromCharCode(bytes[k]);
      args.push(s.replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))); i = j; continue;
    }
    let j = i; while (j < n && !WS[bytes[j]] && !DELIM[bytes[j]]) j++;
    let s = ''; for (let k = i; k < j; k++) s += String.fromCharCode(bytes[k]);
    i = j === i ? i + 1 : j;
    const num = (c >= 0x30 && c <= 0x39) || c === 0x2b || c === 0x2d || c === 0x2e;
    if (num && !isNaN(+s)) { args.push(+s); if (args.length > 64) args.shift(); continue; }
    switch (s) {
      case 'q': stack.push(ctm); break;
      case 'Q': if (stack.length) ctm = stack.pop(); break;
      case 'cm': { const m = args.slice(-6); if (m.length === 6 && m.every(v => typeof v === 'number')) ctm = mul(m, ctm); break; }
      case 'Tj': case 'TJ': case '\'': case '"': out.text++; break;
      case 'f': case 'F': case 'f*': case 'S': case 's': case 'B': case 'B*': case 'b': case 'b*': out.vec++; break;
      case 'sh': out.vec++; break;
      case 'BI': {
        // lompati gambar sebaris: cari ID, lalu EI yang diapit pemisah
        while (i < n - 1 && !(bytes[i] === 0x49 && bytes[i + 1] === 0x44 && WS[bytes[i + 2]])) i++;
        i += 3;
        while (i < n - 2 && !(WS[bytes[i]] && bytes[i + 1] === 0x45 && bytes[i + 2] === 0x49 && (i + 3 >= n || WS[bytes[i + 3]]))) i++;
        i += 3; out.inline++;
        break;
      }
      case 'Do': {
        const name = args[args.length - 1];
        if (typeof name !== 'string' || !res) break;
        const xo = res.lookup(N('XObject'));
        const ref = xo instanceof PL.PDFDict ? xo.get(N(name)) : null;
        const obj = ref ? ctx.lookup(ref) : null;
        if (!isStream(obj)) break;
        const sub = obj.dict.lookup(N('Subtype'));
        if (sub === N('Image')) {
          const w = Math.hypot(ctm[0], ctm[1]), h = Math.hypot(ctm[2], ctm[3]);
          out.images.push({ ref, w, h, ctm });
        } else if (sub === N('Form') && depth < 8) {
          const b = streamBytes(obj);
          if (b) {
            const mx = obj.dict.lookup(N('Matrix'));
            let m = [1, 0, 0, 1, 0, 0];
            if (mx instanceof PL.PDFArray && mx.size() === 6) m = Array.from({ length: 6 }, (_, k) => { const v = mx.lookup(k); return v && v.asNumber ? v.asNumber() : m[k]; });
            const r2 = obj.dict.lookup(N('Resources'));
            walk(b, mul(m, ctm), r2 instanceof PL.PDFDict ? r2 : res, ctx, out, depth + 1);
          }
        }
        break;
      }
    }
    args = [];
  }
}

const filtersOf = d => {
  const f = d.lookup(N('Filter'));
  if (!f) return [];
  if (f instanceof PL.PDFArray) { const a = []; for (let i = 0; i < f.size(); i++) a.push(String(f.lookup(i)).slice(1)); return a; }
  return [String(f).slice(1)];
};
const numOf = (d, k, def) => { const v = d.lookup(N(k)); return v && v.asNumber ? v.asNumber() : def; };

export function scan(doc) {
  const ctx = doc.context, pages = doc.getPages(), imgs = new Map(), masks = new Set(), info = [];
  pages.forEach((pg, pi) => {
    const out = { text: 0, vec: 0, inline: 0, images: [] };
    const res = pg.node.Resources ? pg.node.Resources() : null;
    for (const b of contentBytes(ctx, pg.node)) walk(b, [1, 0, 0, 1, 0, 0], res, ctx, out, 0);
    const { width: pw, height: ph } = pg.getSize(), area = pw * ph;
    let cover = 0, big = null;
    for (const im of out.images) {
      const o = ctx.lookup(im.ref), W = numOf(o.dict, 'Width', 0), H = numOf(o.dict, 'Height', 0), tag = im.ref.tag;
      const dpi = im.w > .5 && im.h > .5 ? Math.max(W / (im.w / 72), H / (im.h / 72)) : 0;
      const frac = Math.min(1, im.w * im.h / area);
      let e = imgs.get(tag);
      if (!e) { e = { ref: im.ref, W, H, minDpi: Infinity, frac: 0, pages: new Set() }; imgs.set(tag, e); }
      if (dpi) e.minDpi = Math.min(e.minDpi, dpi);
      e.frac = Math.max(e.frac, frac); e.pages.add(pi);
      cover += frac;
      if (!big || frac > big.frac) big = { frac, dpi, tag };
    }
    const isScan = big && (big.frac >= .72 || cover >= .85);
    info.push({ type: isScan ? (out.text > 40 ? 'scan+ocr' : 'scan') : out.images.length && cover > .05 ? 'mixed' : 'vector', dpi: big ? big.dpi : 0, text: out.text, vec: out.vec, images: out.images.length, big: big && big.tag, w: pw, h: ph });
  });
  // semua gambar dalam file, termasuk yang tak terlihat oleh pemindai (pola, anotasi)
  for (const [ref, o] of ctx.enumerateIndirectObjects()) {
    if (!isStream(o) || o.dict.lookup(N('Subtype')) !== N('Image')) continue;
    const sm = o.dict.get(N('SMask')); if (sm instanceof PL.PDFRef) masks.add(sm.tag);
    const mk = o.dict.get(N('Mask')); if (mk instanceof PL.PDFRef) masks.add(mk.tag);
    if (!imgs.has(ref.tag)) imgs.set(ref.tag, { ref, W: numOf(o.dict, 'Width', 0), H: numOf(o.dict, 'Height', 0), minDpi: Infinity, frac: 0, pages: new Set(), unplaced: true });
  }
  for (const t of masks) imgs.delete(t);
  return { imgs, masks, info };
}

export async function analyze(bytes) {
  const doc = await PL.PDFDocument.load(bytes.slice ? bytes.slice() : bytes, { updateMetadata: false, throwOnInvalidObject: false });
  const { imgs, info } = scan(doc);
  let imgBytes = 0;
  const dpis = [];
  for (const e of imgs.values()) { const o = doc.context.lookup(e.ref); imgBytes += o.contents.length; }
  info.forEach(p => { if (p.type !== 'vector' && p.dpi) dpis.push(p.dpi); });
  dpis.sort((a, b) => a - b);
  const c = t => info.filter(p => p.type.startsWith(t)).length;
  return { pages: info.length, scan: c('scan'), mixed: c('mixed'), vector: c('vector'), images: imgs.size, imgBytes, total: bytes.length, dpi: dpis.length ? Math.round(dpis[dpis.length >> 1]) : 0, lowDpi: dpis.length ? Math.round(dpis[0]) : 0, ocr: info.filter(p => p.type === 'scan+ocr').length };
}

/* ---------- baca piksel gambar PDF ---------- */
function unpredict(data, pred, colors, bpc, cols) {
  if (!pred || pred <= 1) return data;
  const row = Math.ceil(cols * colors * bpc / 8), bpp = Math.max(1, Math.ceil(colors * bpc / 8));
  if (pred === 2) {
    if (bpc !== 8) return null;
    const out = data.slice();
    for (let y = 0; y + row <= out.length; y += row) for (let x = bpp; x < row; x++) out[y + x] = (out[y + x] + out[y + x - bpp]) & 255;
    return out;
  }
  const rows = Math.floor((data.length + 1) / (row + 1)), out = new Uint8Array(rows * row);
  for (let y = 0; y < rows; y++) {
    const f = data[y * (row + 1)], si = y * (row + 1) + 1, di = y * row;
    for (let x = 0; x < row; x++) {
      const raw = data[si + x] || 0, a = x >= bpp ? out[di + x - bpp] : 0, b = y ? out[di - row + x] : 0, c = x >= bpp && y ? out[di - row + x - bpp] : 0;
      let v = raw;
      if (f === 1) v = raw + a;
      else if (f === 2) v = raw + b;
      else if (f === 3) v = raw + ((a + b) >> 1);
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = raw + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
      out[di + x] = v & 255;
    }
  }
  return out;
}

function colorInfo(ctx, cs) {
  // → {n, kind:'gray'|'rgb'|'indexed', lut?, baseN?} atau null bila warnanya tak aman dikonversi
  if (!cs) return null;
  if (cs instanceof PL.PDFName) {
    const s = String(cs).slice(1);
    if (s === 'DeviceGray' || s === 'G' || s === 'CalGray') return { n: 1, kind: 'gray' };
    if (s === 'DeviceRGB' || s === 'RGB' || s === 'CalRGB') return { n: 3, kind: 'rgb' };
    return null;
  }
  if (cs instanceof PL.PDFArray) {
    const s = String(cs.lookup(0)).slice(1);
    if (s === 'CalGray') return { n: 1, kind: 'gray' };
    if (s === 'CalRGB') return { n: 3, kind: 'rgb' };
    if (s === 'ICCBased') {
      const st = cs.lookup(1), n = isStream(st) ? numOf(st.dict, 'N', 0) : 0;
      return n === 1 ? { n: 1, kind: 'gray' } : n === 3 ? { n: 3, kind: 'rgb' } : null;
    }
    if (s === 'Indexed' || s === 'I') {
      const base = colorInfo(ctx, cs.lookup(1));
      if (!base || base.kind === 'indexed') return null;
      const l = cs.lookup(3);
      let lut = null;
      if (isStream(l)) lut = streamBytes(l);
      else if (l && l.asBytes) lut = l.asBytes();
      else if (l && l.decode) lut = l.decode();
      return lut ? { n: 1, kind: 'indexed', baseN: base.n, lut } : null;
    }
  }
  return null;
}

async function decodeToCanvas(o, ctx) {
  const d = o.dict, W = numOf(d, 'Width', 0), H = numOf(d, 'Height', 0), fl = filtersOf(d);
  if (!W || !H || d.lookup(N('ImageMask')) === PL.PDFBool.True) return null;
  if (d.lookup(N('Mask')) instanceof PL.PDFArray) return null;   // kunci warna: JPEG akan merusak transparansi
  const decode = d.lookup(N('Decode'));
  const last = fl[fl.length - 1];
  if (last === 'JBIG2Decode' || last === 'JPXDecode' || last === 'CCITTFaxDecode') return null;
  if (last === 'DCTDecode' || last === 'DCT') {
    if (decode) return null;
    const cs = colorInfo(ctx, d.lookup(N('ColorSpace')));
    if (!cs) return null;   // CMYK dll. dibiarkan apa adanya
    let jpg = o.contents;
    if (fl.length > 1) {
      // mis. ASCII85 + DCT: buka bungkus luarnya dulu
      jpg = streamBytes(PL.PDFRawStream.of(ctx.obj({ Filter: fl.slice(0, -1) }), o.contents));
      if (!jpg) return null;
    }
    const bmp = await createImageBitmap(new Blob([jpg], { type: 'image/jpeg' }));
    const c = new OffscreenCanvas(bmp.width, bmp.height); c.getContext('2d').drawImage(bmp, 0, 0); bmp.close();
    return { c, W: c.width, H: c.height, dct: true };
  }
  const bpc = numOf(d, 'BitsPerComponent', 8), cs = colorInfo(ctx, d.lookup(N('ColorSpace')));
  if (!cs || bpc === 16) return null;
  let raw = streamBytes(o);
  if (!raw) return null;
  let parms = d.lookup(N('DecodeParms'));
  if (parms instanceof PL.PDFArray) parms = parms.lookup(0);
  if (parms instanceof PL.PDFDict) {
    raw = unpredict(raw, numOf(parms, 'Predictor', 1), numOf(parms, 'Colors', 1), numOf(parms, 'BitsPerComponent', bpc), numOf(parms, 'Columns', W));
    if (!raw) return null;
  }
  const row = Math.ceil(W * cs.n * bpc / 8);
  if (raw.length < row * H) return null;
  let inv = false;
  if (decode instanceof PL.PDFArray) {
    const a = decode.lookup(0), b = decode.lookup(1);
    if (a && b && a.asNumber() === 1 && b.asNumber() === 0 && cs.kind === 'gray') inv = true;
    else if (!(a && b && a.asNumber() === 0)) return null;
  }
  const im = new ImageData(W, H), px = im.data, max = (1 << bpc) - 1, lut = cs.lut;
  let colorful = false;
  for (let y = 0; y < H; y++) {
    const r = y * row;
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      if (cs.kind === 'rgb' && bpc === 8) { const q = r + x * 3; px[p] = raw[q]; px[p + 1] = raw[q + 1]; px[p + 2] = raw[q + 2]; px[p + 3] = 255; continue; }
      let v;
      if (bpc === 8) v = raw[r + x];
      else { const bit = x * bpc, sh = 8 - bpc - (bit & 7); v = (raw[r + (bit >> 3)] >> sh) & max; }
      if (cs.kind === 'indexed') {
        const q = v * cs.baseN;
        if (cs.baseN === 1) px[p] = px[p + 1] = px[p + 2] = lut[q];
        else { px[p] = lut[q]; px[p + 1] = lut[q + 1]; px[p + 2] = lut[q + 2]; }
      } else {
        const g = Math.round(v * 255 / max);
        px[p] = px[p + 1] = px[p + 2] = inv ? 255 - g : g;
      }
      px[p + 3] = 255;
    }
  }
  const c = new OffscreenCanvas(W, H); c.getContext('2d').putImageData(im, 0, 0);
  return { c, W, H, dct: false, bits: bpc, indexed: cs.kind === 'indexed', colorful };
}

function fewColors(c) {
  // grafik/tangkapan layar: warnanya sedikit → JPEG malah merusak tepi
  const W = c.width, H = c.height, sx = Math.min(W, 256), sy = Math.min(H, 256), t = new OffscreenCanvas(sx, sy), x = t.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = false; x.drawImage(c, 0, 0, sx, sy);
  const d = x.getImageData(0, 0, sx, sy).data, seen = new Set();
  for (let i = 0; i < d.length; i += 4) { seen.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); if (seen.size > 1024) return false; }
  return true;
}

function scaled(c, W, H) {
  if (c.width === W && c.height === H) return c;
  let cur = c;
  // turun bertahap agar halus
  while (cur.width > W * 2 && cur.height > H * 2) {
    const n = new OffscreenCanvas(Math.ceil(cur.width / 2), Math.ceil(cur.height / 2)), x = n.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, n.width, n.height); cur = n;
  }
  const t = new OffscreenCanvas(W, H), x = t.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, W, H);
  return t;
}

function keepKeys(ctx, d, extra) {
  const nd = ctx.obj(extra);
  for (const k of ['SMask', 'Mask', 'OC', 'Metadata']) { const v = d.get(N(k)); if (v) nd.set(N(k), v); }
  return nd;
}

function putJpeg(ctx, ref, dict, bytes, W, H) {
  const nd = keepKeys(ctx, dict, { Type: 'XObject', Subtype: 'Image', Width: W, Height: H, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
  ctx.assign(ref, PL.PDFRawStream.of(nd, bytes));
}

function putFlateRGB(ctx, ref, dict, c, W, H) {
  const x = c.getContext('2d', { willReadFrequently: true }), d = x.getImageData(0, 0, W, H).data, rgb = new Uint8Array(W * H * 3);
  for (let i = 0, o = 0; i < d.length; i += 4) { rgb[o++] = d[i]; rgb[o++] = d[i + 1]; rgb[o++] = d[i + 2]; }
  const s = ctx.flateStream(rgb, { Type: 'XObject', Subtype: 'Image', Width: W, Height: H, ColorSpace: 'DeviceRGB', BitsPerComponent: 8 });
  for (const k of ['SMask', 'Mask', 'OC']) { const v = dict.get(N(k)); if (v) s.dict.set(N(k), v); }
  ctx.assign(ref, s);
  return s;
}

function shrinkMask(ctx, ref, s) {
  const o = ctx.lookup(ref);
  if (!isStream(o) || filtersOf(o.dict).some(f => /DCT|JPX|JBIG2|CCITT/.test(f)) || o.dict.lookup(N('Matte')) || o.dict.lookup(N('Decode'))) return;
  if (numOf(o.dict, 'BitsPerComponent', 8) !== 8 || o.dict.lookup(N('ImageMask')) === PL.PDFBool.True) return;
  const W = numOf(o.dict, 'Width', 0), H = numOf(o.dict, 'Height', 0);
  let raw = streamBytes(o);
  if (!raw) return;
  let parms = o.dict.lookup(N('DecodeParms'));
  if (parms instanceof PL.PDFArray) parms = parms.lookup(0);
  if (parms instanceof PL.PDFDict) raw = unpredict(raw, numOf(parms, 'Predictor', 1), 1, 8, numOf(parms, 'Columns', W));
  if (!raw || raw.length < W * H) return;
  const nW = Math.max(1, Math.round(W * s)), nH = Math.max(1, Math.round(H * s)), out = new Uint8Array(nW * nH);
  for (let y = 0; y < nH; y++) {
    const y0 = Math.floor(y / s), y1 = Math.min(H, Math.max(y0 + 1, Math.floor((y + 1) / s)));
    for (let x = 0; x < nW; x++) {
      const x0 = Math.floor(x / s), x1 = Math.min(W, Math.max(x0 + 1, Math.floor((x + 1) / s)));
      let t = 0, c = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { t += raw[j * W + i]; c++; }
      out[y * nW + x] = c ? Math.round(t / c) : 0;
    }
  }
  ctx.assign(ref, ctx.flateStream(out, { Type: 'XObject', Subtype: 'Image', Width: nW, Height: nH, ColorSpace: 'DeviceGray', BitsPerComponent: 8 }));
}

/* ---------- gabungkan isi yang sama persis (mis. logo & font hasil merge) ---------- */
function dedupe(doc) {
  const ctx = doc.context, by = new Map(), map = new Map();
  for (const [ref, o] of ctx.enumerateIndirectObjects()) {
    if (!isStream(o)) continue;
    const c = o.contents;
    if (c.length < 512) continue;
    let h = 2166136261;
    const st = Math.max(1, Math.floor(c.length / 4096));
    for (let i = 0; i < c.length; i += st) { h ^= c[i]; h = Math.imul(h, 16777619); }
    const key = c.length + ':' + h + ':' + o.dict.toString();
    const prev = by.get(key);
    if (prev && eq(ctx.lookup(prev).contents, c)) map.set(ref.tag, prev);
    else by.set(key, ref);
  }
  if (!map.size) return 0;
  const fix = v => {
    if (v instanceof PL.PDFDict) {
      for (const [k, val] of v.entries()) {
        if (val instanceof PL.PDFRef) { const r = map.get(val.tag); if (r) v.set(k, r); }
        else fix(val);
      }
    } else if (v instanceof PL.PDFArray) {
      for (let i = 0; i < v.size(); i++) {
        const val = v.get(i);
        if (val instanceof PL.PDFRef) { const r = map.get(val.tag); if (r) v.set(i, r); }
        else fix(val);
      }
    }
  };
  for (const [, o] of ctx.enumerateIndirectObjects()) fix(o instanceof PL.PDFDict || o instanceof PL.PDFArray ? o : o.dict);
  return map.size;
}
const eq = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

function stripExtras(doc, meta) {
  const ctx = doc.context;
  for (const pg of doc.getPages()) { pg.node.delete(N('Thumb')); pg.node.delete(N('PieceInfo')); }
  for (const [, o] of ctx.enumerateIndirectObjects()) {
    const d = o instanceof PL.PDFDict ? o : isStream(o) ? o.dict : null;
    if (!d) continue;
    d.delete(N('PieceInfo'));
    if (meta && d.lookup(N('Subtype')) === N('Image')) d.delete(N('Metadata'));
  }
  if (meta) doc.catalog.delete(N('Metadata'));
}

/* ---------- kompres ---------- */
export async function compressOnce(bytes, o, on = () => { }) {
  const doc = await PL.PDFDocument.load(bytes.slice(), { updateMetadata: false, throwOnInvalidObject: false }), ctx = doc.context;
  const { imgs } = scan(doc), list = [...imgs.values()];
  let i = 0;
  const maskScale = new Map();
  for (const e of list) {
    on(i++ / Math.max(1, list.length), 'Mengompres gambar ' + i + ' dari ' + list.length);
    const obj = ctx.lookup(e.ref);
    if (!isStream(obj)) continue;
    const eff = isFinite(e.minDpi) ? e.minDpi : e.W / (612 / 72);
    const s = eff > o.dpi * 1.05 ? o.dpi / eff : 1;
    if (e.W * e.H < 2500) continue;
    let dec = null;
    try { dec = await decodeToCanvas(obj, ctx); } catch (err) { continue; }
    if (!dec) continue;
    const nW = Math.max(1, Math.round(dec.W * s)), nH = Math.max(1, Math.round(dec.H * s)), c = scaled(dec.c, nW, nH);
    const few = !dec.dct && fewColors(dec.c);
    const old = obj.contents.length;
    let done = false;
    if (!few) {
      const jb = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: o.q })).arrayBuffer());
      if (jb.length < old * .97) { putJpeg(ctx, e.ref, obj.dict, jb, nW, nH); done = true; }
    } else if (s < 1) {
      const st = putFlateRGB(ctx, e.ref, obj.dict, c, nW, nH);
      st.computeContents && st.computeContents();
      if ((st.getContentsSize ? st.getContentsSize() : 0) > old) ctx.assign(e.ref, obj); else done = true;
    }
    if (done && s < 1) { const sm = obj.dict.get(N('SMask')); if (sm instanceof PL.PDFRef) maskScale.set(sm.tag, { ref: sm, s }); }
    await tick();
  }
  for (const { ref, s } of maskScale.values()) { try { shrinkMask(ctx, ref, s); } catch (e) { } }
  stripExtras(doc, o.stripMeta !== false);
  dedupe(doc);
  prune(doc);
  on(1, 'Menyimpan');
  await tick();
  return doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
}

async function rasterAll(bytes, o, on) {
  const task = pdfjs.getDocument({ ...PDFJS_OPTS, data: bytes.slice() }), pdf = await task.promise;
  const doc = await PL.PDFDocument.create(), c = document.createElement('canvas');
  for (let i = 1; i <= pdf.numPages; i++) {
    on((i - 1) / pdf.numPages, 'Meratakan halaman ' + i + ' dari ' + pdf.numPages);
    const pg = await pdf.getPage(i), vp = pg.getViewport({ scale: o.dpi / 72 }), v1 = pg.getViewport({ scale: 1 });
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const x = c.getContext('2d', { alpha: false }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: x, viewport: vp }).promise;
    const im = await doc.embedJpg(new Uint8Array(await (await canvasBlob(c, 'image/jpeg', o.q)).arrayBuffer()));
    doc.addPage([v1.width, v1.height]).drawImage(im, { x: 0, y: 0, width: v1.width, height: v1.height });
    pg.cleanup(); await tick();
  }
  pdf.destroy();
  return doc.save({ useObjectStreams: true, addDefaultPage: false });
}

export const LEVELS = {
  ringan: { dpi: 220, q: .85, label: 'Ringan', hint: 'Kualitas cetak · 220 dpi' },
  seimbang: { dpi: 150, q: .72, label: 'Seimbang', hint: 'Disarankan · 150 dpi' },
  kecil: { dpi: 100, q: .55, label: 'Sekecil mungkin', hint: 'Untuk kirim & unggah · 100 dpi' },
};
const LADDER = [[200, .8], [150, .72], [120, .62], [100, .55], [80, .45], [72, .35], [60, .28]];

export async function compress(bytes, o, on = () => { }) {
  if (o.target) {
    // target ukuran: naik tangga kualitas sampai cukup kecil; terakhir diratakan bila masih kurang
    let best = null;
    for (let i = 0; i < LADDER.length; i++) {
      const [dpi, q] = LADDER[i];
      const r = await compressOnce(bytes, { dpi, q }, p => on((i + p) / (LADDER.length + 2), 'Mencari ukuran ≤ target · ' + dpi + ' dpi'));
      if (!best || r.length < best.length) best = r;
      if (r.length <= o.target) return { bytes: r, dpi, q, hit: true };
      await tick();
    }
    if (o.allowFlatten) {
      for (const [dpi, q] of [[110, .5], [80, .4]]) {
        const r = await rasterAll(bytes, { dpi, q }, p => on(.9 + .1 * p, 'Meratakan halaman · ' + dpi + ' dpi'));
        if (r.length < best.length) best = r;
        if (r.length <= o.target) return { bytes: r, dpi, q, hit: true, flat: true };
      }
    }
    return { bytes: best, hit: false };
  }
  const r = o.flatten ? await rasterAll(bytes, o, on) : await compressOnce(bytes, o, on);
  return { bytes: r, dpi: o.dpi, q: o.q, hit: true, flat: !!o.flatten };
}

/* ---------- tingkatkan resolusi ---------- */
let pxw = null, pxSeq = 0;
function pixelsWorker() { if (!pxw) pxw = new Worker(new URL('./pixels.worker.js', import.meta.url)); return pxw; }
function classic(bitmap, outW, outH, mode) {
  return new Promise((res, rej) => {
    const w = pixelsWorker(), id = ++pxSeq;
    const fn = e => {
      if (e.data.id !== id) return;
      w.removeEventListener('message', fn);
      if (e.data.error) rej(new Error(e.data.error)); else res(e.data);
    };
    w.addEventListener('message', fn);
    w.postMessage({ id, bitmap, outW, outH, mode, q: .88 }, [bitmap]);
  });
}

// AI memakai mesin Enhance HD (asal yang sama): model tersimpan bersama, tidak diunduh dua kali
let aiw = null, aiSeq = 0;
function aiWorker() {
  if (!aiw) {
    aiw = new Worker(self.AMATU_PDF_AI || '/enhance/js/ai.worker.js', { type: 'module' });
    aiw.onerror = () => { aiBroken = true; };
  }
  return aiw;
}
let aiBroken = false;
export function probeGpu() {
  return new Promise(res => {
    if (!navigator.gpu) return res(false);
    let w;
    try { w = aiWorker(); } catch (e) { return res(false); }
    const t = setTimeout(() => res(false), 4000);
    const fn = e => { if (e.data.type === 'probe') { clearTimeout(t); w.removeEventListener('message', fn); res(!!e.data.gpu); } };
    w.addEventListener('message', fn);
    w.postMessage({ type: 'probe' });
  });
}
function aiUpscale(bitmap, outW, outH, model, onp) {
  return new Promise((res, rej) => {
    const w = aiWorker(), id = 'p' + (++aiSeq);
    const end = () => { w.removeEventListener('message', fn); w.removeEventListener('error', bad); };
    const bad = () => { end(); rej(new Error('Mesin AI gagal dimuat')); };
    const fn = e => {
      const m = e.data;
      if (m.id !== id) return;
      if (m.type === 'progress') { onp && onp(m); return; }
      end();
      if (m.type === 'done') res(m.bitmap); else rej(new Error(m.message || 'AI gagal'));
    };
    w.addEventListener('message', fn); w.addEventListener('error', bad);
    w.postMessage({ type: 'enhance', id, bitmap, outW, outH, opt: { model, denoise: 50, face: false, rebuild: 'auto', device: 'auto', light: /iPhone|iPad|Android/.test(navigator.userAgent) } }, [bitmap]);
  });
}

async function rasterForEnhance(pdf, pi, dpi) {
  const pg = await pdf.getPage(pi + 1), vp = pg.getViewport({ scale: dpi / 72, rotation: 0 });
  const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const x = c.getContext('2d', { alpha: false }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: x, viewport: vp }).promise;
  pg.cleanup();
  return c;
}

export async function enhance(bytes, o, on = () => { }) {
  const target = o.dpi || 300, MAXP = 42e6;
  const doc = await PL.PDFDocument.load(bytes.slice(), { updateMetadata: false, throwOnInvalidObject: false }), ctx = doc.context;
  const { imgs, info } = scan(doc), list = [];
  for (const e of imgs.values()) {
    if (!e.pages.size || !isFinite(e.minDpi)) continue;
    const big = e.frac >= .03 && e.W * e.H >= 10000, low = e.minDpi < target * .92;
    const scanPage = info.some((p, i) => e.pages.has(i) && p.type.startsWith('scan'));
    if (big && (low || (o.clean !== false && scanPage))) list.push(e);
  }
  const report = { images: 0, skipped: 0, ai: 0, classic: 0, raster: 0, from: Infinity, to: 0, vector: info.filter(p => p.type === 'vector').length };
  let useAI = o.ai && !aiBroken, i = 0;
  const handled = new Set();
  for (const e of list) {
    const label = 'Gambar ' + (++i) + ' dari ' + list.length;
    const frac = (i - 1) / list.length, obj = ctx.lookup(e.ref);
    on(frac, label);
    let dec = null;
    try { dec = await decodeToCanvas(obj, ctx); } catch (err) { dec = null; }
    if (!dec) { report.skipped++; continue; }
    let s = Math.min(o.maxScale || 4, Math.max(1, target / e.minDpi));
    if (dec.W * dec.H * s * s > MAXP) s = Math.sqrt(MAXP / (dec.W * dec.H));
    if (s < 1) s = 1;
    const W = Math.round(dec.W * s), H = Math.round(dec.H * s);
    let blob = null;
    if (useAI && s > 1.05) {
      try {
        const bmp = await createImageBitmap(dec.c);
        const out = await aiUpscale(bmp, W, H, /doc|auto/.test(o.mode || 'auto') && info.some((p, pi) => e.pages.has(pi) && p.type.startsWith('scan')) ? 'text' : 'pro', m => {
          if (m.stage === 'download') on(frac, 'Mengunduh model AI ' + Math.round(100 * m.loaded / (m.total || 1)) + '% (sekali saja)');
          else if (m.p != null) on(frac + m.p / list.length, label + ' · AI ' + Math.round(m.p * 100) + '%');
        });
        const bmp2 = out;
        const r = await classic(bmp2, W, H, o.mode || 'auto');   // bersihkan kertas setelah AI
        blob = r.blob; report.ai++;
      } catch (err) {
        useAI = false; report.aiError = String(err.message || err);
      }
    }
    if (!blob) {
      const bmp = await createImageBitmap(dec.c);
      const r = await classic(bmp, W, H, o.mode || 'auto');
      blob = r.blob; report.classic++;
    }
    putJpeg(ctx, e.ref, obj.dict, new Uint8Array(await blob.arrayBuffer()), W, H);
    report.images++; report.from = Math.min(report.from, e.minDpi); report.to = Math.max(report.to, e.minDpi * s);
    handled.add(e.ref.tag);
    await tick();
  }
  // scan yang kodeknya tak bisa dibaca (JBIG2/CCITT/JPX): halaman dirender lalu ditingkatkan utuh
  const rest = [];
  info.forEach((p, pi) => {
    if (p.type !== 'scan' || !p.big || handled.has(p.big)) return;
    if (p.dpi >= target * .92) return;
    const o2 = imgs.get(p.big);
    if (!o2) return;
    const fl = filtersOf(ctx.lookup(o2.ref).dict);
    if (fl.some(f => /JBIG2|CCITT|JPX/.test(f))) rest.push({ p, pi });
  });
  if (rest.length) {
    const task = pdfjs.getDocument({ ...PDFJS_OPTS, data: bytes.slice() }), pdf = await task.promise, pages = doc.getPages();
    for (let k = 0; k < rest.length; k++) {
      const { p, pi } = rest[k];
      on(k / rest.length, 'Halaman scan ' + (k + 1) + ' dari ' + rest.length);
      const dpiNow = Math.min(p.dpi || 150, 300), c = await rasterForEnhance(pdf, pi, dpiNow), s = Math.min(4, target / dpiNow);
      const W = Math.round(c.width * s), H = Math.round(c.height * s), bmp = await createImageBitmap(c);
      const r = await classic(bmp, W, H, 'doc');
      const im = await doc.embedJpg(new Uint8Array(await r.blob.arrayBuffer()));
      const pg = pages[pi], cb = pg.getCropBox(), rot = pg.getRotation().angle;
      replaceWithImage(doc, pg, im, cb.width, cb.height);
      if (rot) pg.setRotation(PL.degrees(rot));
      report.raster++; report.from = Math.min(report.from, p.dpi); report.to = Math.max(report.to, target);
      await tick();
    }
    pdf.destroy();
  }
  if (!report.images && !report.raster) return { bytes, report };
  prune(doc);
  on(1, 'Menyimpan');
  await tick();
  return { bytes: await doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false }), report };
}
