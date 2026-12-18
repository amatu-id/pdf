// engine.js — sumber PDF (pdf.js untuk tampil, pdf-lib untuk tulis), model dokumen, dan pembuatan file hasil.
import * as pdfjs from './lib/pdf.min.mjs';
import * as PL from './lib/pdf-lib.esm.min.js';
import { vecPath } from './ink.js?v=2026121801';
export { pdfjs, PL };

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./lib/pdf.worker.min.mjs', import.meta.url).href;
const LIB = new URL('./lib/', import.meta.url).href;
export const PDFJS_OPTS = { cMapUrl: LIB + 'cmaps/', cMapPacked: true, standardFontDataUrl: LIB + 'standard_fonts/', isEvalSupported: false };

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const tick = () => new Promise(r => setTimeout(r));

/* ---------- sumber ---------- */
export const sources = new Map();   // id → {id,name,size,blob,fileId,pdf,pw,encrypted}
export const assets = new Map();    // id → {id,blob,url,w,h,type}

export async function openPdfjs(blob, askPassword, pw) {
  const data = new Uint8Array(await blob.arrayBuffer());
  let tries = 0;
  for (;;) {
    const task = pdfjs.getDocument({ ...PDFJS_OPTS, data: data.slice(), password: pw });
    try {
      const pdf = await task.promise;
      return { pdf, pw };
    } catch (e) {
      if (e && e.name === 'PasswordException') {
        if (!askPassword) throw new Error('PDF ini dilindungi kata sandi');
        pw = await askPassword(tries++ > 0);
        if (pw == null) throw new Error('Dibatalkan');
        continue;
      }
      throw new Error('File ini tidak bisa dibaca sebagai PDF' + (e && e.name === 'InvalidPDFException' ? ' (rusak atau bukan PDF)' : ''));
    }
  }
}

export async function addSource(blob, name, askPassword, id) {
  const { pdf, pw } = await openPdfjs(blob, askPassword);
  const s = { id: id || uid(), name, size: blob.size, blob, pdf, pw, pages: pdf.numPages, encrypted: !!pw };
  sources.set(s.id, s);
  return s;
}

export async function sourcePages(s, from = 0, to = s.pages) {
  const out = [];
  for (let b = from; b < to; b += 24) {
    const part = await Promise.all(Array.from({ length: Math.min(24, to - b) }, (_, k) => s.pdf.getPage(b + k + 1)));
    for (const pg of part) {
      const [x0, y0, x1, y1] = pg.view;
      out.push({ id: uid(), src: s.id, idx: pg.pageNumber - 1, w: x1 - x0, h: y1 - y0, base: pg.rotate || 0, rot: 0, objs: [] });
    }
  }
  return out;
}

export function dims(p) { const r = (p.base + p.rot) % 360; return r % 180 ? [p.h, p.w] : [p.w, p.h]; }

export async function renderTo(p, canvas, scale, opt = {}) {
  const s = sources.get(p.src);
  if (!s) throw new Error('Sumber halaman tidak ditemukan');
  const pg = await s.pdf.getPage(p.idx + 1);
  const vp = pg.getViewport({ scale, rotation: (p.base + p.rot) % 360 });
  canvas.width = Math.max(1, Math.floor(vp.width)); canvas.height = Math.max(1, Math.floor(vp.height));
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const task = pg.render({ canvasContext: ctx, viewport: vp });
  if (opt.onTask) opt.onTask(task);
  await task.promise;
  return { pg, vp };
}

const canvasBlob = (c, type, q) => new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Memori tidak cukup untuk gambar ini'))), type, q));

/* ---------- gambar → halaman / kosong ---------- */
export async function imageToPdf(file) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
  const png = /png|webp|gif/.test(file.type) && hasAlpha(x, c.width, c.height);
  const blob = await canvasBlob(c, png ? 'image/png' : 'image/jpeg', .94);
  const d = await PL.PDFDocument.create(), bytes = new Uint8Array(await blob.arrayBuffer());
  const im = png ? await d.embedPng(bytes) : await d.embedJpg(bytes);
  const k = 842 / Math.max(bmp.width, bmp.height), W = bmp.width * k, H = bmp.height * k;
  d.addPage([W, H]).drawImage(im, { x: 0, y: 0, width: W, height: H });
  return new Blob([await d.save()], { type: 'application/pdf' });
}
function hasAlpha(x, w, h) {
  const d = x.getImageData(0, 0, w, h).data;
  for (let i = 3; i < d.length; i += 4 * 7) if (d[i] < 250) return true;
  return false;
}
export async function blankPdf(w = 595.28, h = 841.89) {
  const d = await PL.PDFDocument.create(); d.addPage([w, h]);
  return new Blob([await d.save()], { type: 'application/pdf' });
}

/* ---------- font ---------- */
// pl = font bawaan PDF; files = [biasa, tebal, miring, tebal miring] di js/lib/fonts (ditanam ke PDF, sama persis dengan tampilan)
export const FONTS = {
  helv: { label: 'Arial / Helvetica', css: 'Arial, "Liberation Sans", Helvetica, sans-serif', base: .9465, pl: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'] },
  times: { label: 'Times New Roman', css: '"Times New Roman", "Liberation Serif", Times, serif', base: .9375, pl: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'] },
  cour: { label: 'Courier New', css: '"Courier New", "Liberation Mono", Courier, monospace', base: .8665, pl: ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'] },
  carlito: { label: 'Calibri (Carlito)', css: '"AP Carlito", Calibri, sans-serif', files: ['Carlito-400', 'Carlito-700', 'Carlito-400i', 'Carlito-700i'] },
  garamond: { label: 'Garamond', css: '"AP Garamond", Garamond, serif', files: ['EBGaramond-400', 'EBGaramond-600', 'EBGaramond-400i'] },
  inter: { label: 'Inter', css: '"AP Inter", Inter, sans-serif', files: ['Inter-400', 'Inter-700', 'Inter-400i'] },
  lato: { label: 'Lato', css: '"AP Lato", Lato, sans-serif', files: ['Lato-400', 'Lato-700', 'Lato-400i'] },
  plex: { label: 'IBM Plex Sans', css: '"AP Plex", sans-serif', files: ['IBMPlexSans-400', 'IBMPlexSans-700', 'IBMPlexSans-400i'] },
  playfair: { label: 'Playfair Display', css: '"AP Playfair", serif', files: ['PlayfairDisplay-500', 'PlayfairDisplay-700'] },
  sserif: { label: 'Source Serif', css: '"AP Source Serif", serif', files: ['SourceSerif4-400', 'SourceSerif4-700', 'SourceSerif4-400i'] },
};
// @font-face untuk tampilan: berkas yang sama dengan yang ditanam ke PDF
{
  const st = document.createElement('style'), face = (n, fl, w, i) => `@font-face{font-family:${n};src:url("${LIB}fonts/${fl}.woff") format("woff");font-weight:${w};font-style:${i};font-display:swap}`;
  st.textContent = Object.values(FONTS).filter(x => x.files).map(x => { const n = x.css.split(',')[0], [r, b, i, bi] = x.files; return face(n, r, 400, 'normal') + face(n, b, 700, 'normal') + (i ? face(n, i, 400, 'italic') : '') + (bi ? face(n, bi, 700, 'italic') : ''); }).join('');
  document.head.append(st);
}
const fontOf = o => FONTS[o.font] || FONTS.helv;
const fontKey = o => {
  const x = fontOf(o), i = (o.bold ? 1 : 0) + (o.italic ? 2 : 0);
  return x.pl ? x.pl[i] : 'f:' + (x.files[i] || (o.italic && x.files[2]) || x.files[o.bold ? 1 : 0]);
};
let fkit = null;
async function embedFile(out, name) {
  if (!fkit) fkit = import('./lib/fontkit.umd.min.js').then(() => self.fontkit).catch(e => { fkit = null; throw e; });
  out.registerFontkit(await fkit);
  const r = await fetch(LIB + 'fonts/' + name + '.woff');
  if (!r.ok) throw new Error('Font tidak bisa dimuat, periksa koneksi lalu coba lagi');
  const fnt = await out.embedFont(await r.arrayBuffer(), { subset: true, customName: name }), has = new Set(fnt.getCharacterSet());
  fnt._has = t => [...t].every(c => has.has(c.codePointAt(0)));
  return fnt;
}
// bisa ditulis sebagai teks dengan font ini?
const canEncode = (font, t) => { if (font._has) return font._has(t); try { font.encodeText(t); return true; } catch (e) { return false; } };
const hex = c => {
  const m = /^#?([0-9a-f]{6})$/i.exec(c || '') || [0, '000000'];
  const n = parseInt(m[1], 16);
  return PL.rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255);
};
const cssFont = o => `${o.italic ? 'italic ' : ''}${o.bold ? '700 ' : ''}${o.size}px ${fontOf(o).css}`;
export { cssFont };
export const loadFont = o => document.fonts.load(cssFont(o), o.text || 'A').catch(() => { });
// jarak garis dasar dari atas baris (tinggi baris 1,2)
export function fontBase(o) {
  const x = fontOf(o);
  if (x.base) return x.base;
  mctx.font = cssFont({ ...o, size: 100 });
  const m = mctx.measureText('A'), a = m.fontBoundingBoxAscent / 100, d = m.fontBoundingBoxDescent / 100;
  return (1.2 - a - d) / 2 + a;
}

// baris teks dibungkus menurut lebar kotak (bila kotak berlebar tetap)
export function wrapLines(text, width, measure) {
  const out = [];
  for (const para of String(text).replace(/\t/g, '    ').split('\n')) {
    if (!width) { out.push(para); continue; }
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      const test = line + word;
      if (!line || measure(test) <= width + .5) { line = test; continue; }
      out.push(line.replace(/\s+$/, '')); line = word.replace(/^\s+/, '');
    }
    out.push(line);
  }
  return out;
}

/* ---------- watermark: geometri dipakai pratinjau dan hasil ---------- */
export function wmPlaces(wm, W, H, tw, th) {
  const m = 36, rad = (wm.rot || 0) * Math.PI / 180, bw = Math.abs(tw * Math.cos(rad)) + Math.abs(th * Math.sin(rad)), bh = Math.abs(tw * Math.sin(rad)) + Math.abs(th * Math.cos(rad));
  if (wm.pos === 'tile') {
    const gx = Math.max(bw * 1.15, 90) + (wm.gap || 0), gy = Math.max(bh * 1.25, 70) + (wm.gap || 0), out = [];
    const nx = Math.ceil(W / gx) + 1, ny = Math.ceil(H / gy) + 1;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = W / 2 + (i - (nx - 1) / 2) * gx + (j % 2 ? gx / 2 : 0), y = H / 2 + (j - (ny - 1) / 2) * gy;
      if (x + bw / 2 > 0 && x - bw / 2 < W && y + bh / 2 > 0 && y - bh / 2 < H) out.push([x, y]);
    }
    return out;
  }
  const [v, h] = (wm.pos || 'mc').split('');
  const x = h === 'l' ? m + bw / 2 : h === 'r' ? W - m - bw / 2 : W / 2, y = v === 't' ? m + bh / 2 : v === 'b' ? H - m - bh / 2 : H / 2;
  return [[x, y]];
}

export function rangeList(spec, n) {
  // "1-3,5,8-" → indeks 0-based; kosong = semua; urutan tulisan dipertahankan
  const s = String(spec || '').replace(/\s/g, '');
  if (!s) return Array.from({ length: n }, (_, i) => i);
  const out = [];
  for (const part of s.split(/[,;]/)) {
    const m = /^(\d+)?(-)?(\d+)?$/.exec(part);
    if (!m || (!m[1] && !m[3])) continue;
    const a = m[1] ? +m[1] : 1, b = m[2] ? (m[3] ? +m[3] : n) : a;
    if (a <= b) for (let i = a; i <= b; i++) { if (i >= 1 && i <= n) out.push(i - 1); }
    else for (let i = a; i >= b; i--) { if (i >= 1 && i <= n) out.push(i - 1); }
  }
  return out;
}
export const wmApplies = (wm, i, n) => {
  if (!wm) return false;
  if (wm.pages === 'odd') return i % 2 === 0;
  if (wm.pages === 'even') return i % 2 === 1;
  if (wm.pages === 'custom') return rangeList(wm.range, n).includes(i);
  return true;
};

/* ---------- pembuatan PDF ---------- */
export async function plLoad(s) {
  const bytes = new Uint8Array(await s.blob.arrayBuffer());
  const o = { updateMetadata: false, throwOnInvalidObject: false };
  try {
    return await PL.PDFDocument.load(bytes, s.pw != null ? { ...o, password: s.pw } : o);
  } catch (e) {
    if (e && /encrypt/i.test(String(e.message || e.name))) {
      // kata sandi pemilik saja (bisa dibuka tanpa sandi)
      try { return await PL.PDFDocument.load(bytes, { ...o, password: '' }); } catch (e2) { }
    }
    return rasterDoc(s);
  }
}

// cadangan terakhir: struktur file tak terbaca oleh penulis PDF → halaman dibuat ulang dari tampilan
async function rasterDoc(s) {
  const d = await PL.PDFDocument.create(), c = document.createElement('canvas');
  for (let i = 0; i < s.pages; i++) {
    const pg = await s.pdf.getPage(i + 1), [x0, y0, x1, y1] = pg.view;
    await renderTo({ src: s.id, idx: i, base: 0, rot: 0 }, c, 200 / 72);
    const im = await d.embedJpg(new Uint8Array(await (await canvasBlob(c, 'image/jpeg', .9)).arrayBuffer()));
    d.addPage([x1 - x0, y1 - y0]).drawImage(im, { x: 0, y: 0, width: x1 - x0, height: y1 - y0 });
    await tick();
  }
  return d;
}

function pinInherited(node) {
  for (const [k, f] of [['Resources', 'Resources'], ['MediaBox', 'MediaBox'], ['CropBox', 'CropBox'], ['Rotate', 'Rotate']]) {
    const nm = PL.PDFName.of(k);
    if (!node.has(nm)) {
      const v = node[f] && node[f]();
      if (v) node.set(nm, v);
    }
  }
}

async function collectPages(pages, on) {
  const ids = [...new Set(pages.map(p => p.src))];
  if (ids.length === 1) {
    const out = await plLoad(sources.get(ids[0])), all = out.getPages();
    const inOrder = pages.length === all.length && pages.every((p, i) => p.idx === i);
    if (inOrder) return { out, list: all };
    all.forEach(pg => pinInherited(pg.node));
    const seen = new Set(), dup = [], list = new Array(pages.length);
    pages.forEach((p, i) => { if (seen.has(p.idx)) dup.push(i); else { seen.add(p.idx); list[i] = all[p.idx]; } });
    if (dup.length) {
      const copies = await out.copyPages(out, dup.map(i => pages[i].idx));
      dup.forEach((i, k) => { list[i] = copies[k]; });
    }
    for (let i = all.length - 1; i >= 0; i--) out.removePage(i);
    list.forEach(pg => out.addPage(pg));
    // halaman yang dihapus benar-benar dikosongkan: daftar isi lama bisa masih menunjuk ke sana
    all.forEach((pg, i) => {
      if (seen.has(i)) return;
      for (const k of ['Contents', 'Resources', 'Annots', 'Thumb']) pg.node.delete(PL.PDFName.of(k));
    });
    return { out, list };
  }
  const out = await PL.PDFDocument.create(), list = new Array(pages.length);
  let done = 0;
  for (const id of ids) {
    const src = await plLoad(sources.get(id)), at = [];
    pages.forEach((p, i) => { if (p.src === id) at.push(i); });
    const copies = await out.copyPages(src, at.map(i => pages[i].idx));
    at.forEach((i, k) => { list[i] = copies[k]; });
    on(.5 * ++done / ids.length, 'Menggabungkan “' + sources.get(id).name + '”');
    await tick();
  }
  list.forEach(pg => out.addPage(pg));
  return { out, list };
}

function addOutline(out, items) {
  const ctx = out.context, root = ctx.nextRef(), refs = items.map(() => ctx.nextRef());
  items.forEach((it, i) => {
    const e = ctx.obj({});
    e.set(PL.PDFName.of('Title'), PL.PDFHexString.fromText(it.title));
    e.set(PL.PDFName.of('Parent'), root);
    if (i) e.set(PL.PDFName.of('Prev'), refs[i - 1]);
    if (i < items.length - 1) e.set(PL.PDFName.of('Next'), refs[i + 1]);
    const dest = ctx.obj([it.page.ref, PL.PDFName.of('Fit')]);
    e.set(PL.PDFName.of('Dest'), dest);
    ctx.assign(refs[i], e);
  });
  const r = ctx.obj({});
  r.set(PL.PDFName.of('Type'), PL.PDFName.of('Outlines'));
  r.set(PL.PDFName.of('First'), refs[0]); r.set(PL.PDFName.of('Last'), refs[refs.length - 1]);
  r.set(PL.PDFName.of('Count'), PL.PDFNumber.of(items.length));
  ctx.assign(root, r);
  out.catalog.set(PL.PDFName.of('Outlines'), root);
}

function textPng(o, lines, W, H) {
  const k = 4, c = document.createElement('canvas'); c.width = Math.ceil(W * k); c.height = Math.ceil(H * k);
  const x = c.getContext('2d'); x.scale(k, k); x.font = cssFont(o); x.fillStyle = o.color || '#000'; x.textBaseline = 'alphabetic';
  const b = fontBase(o) * o.size, lh = o.size * 1.2;
  lines.forEach((l, i) => {
    const w = x.measureText(l).width, tx = o.align === 'center' ? (W - w) / 2 : o.align === 'right' ? W - w : 0;
    x.fillText(l, tx, b + i * lh);
  });
  return canvasBlob(c, 'image/png');
}

/* ---------- kotak teks melayang ---------- */
export const boxPad = o => [o.pad == null ? 4 : o.pad, Math.round((o.pad == null ? 4 : o.pad) * 1.6)];
export function boxStyles(o) {
  const [pv, ph] = boxPad(o);
  return {
    outer: `width:${o.w}px;min-height:${o.hmin || 0}px;background:${o.fill || 'transparent'};border:${o.sw ? `${o.sw}px solid ${o.stroke || '#000000'}` : '0'};`,
    inner: `padding:${pv}px ${ph}px;font:${cssFont(o).replace(/px /, 'px/1.2 ')};color:${o.color};text-align:${o.align || 'left'};${o.underline ? 'text-decoration:underline;' : ''}`,
  };
}
// Letak tiap baris dibaca langsung dari tata letak browser, jadi hasil PDF sama dengan yang terlihat.
function boxLines(o) {
  const s = boxStyles(o), b = document.createElement('div'); b.className = 'obj tbox'; b.style.cssText = `position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;${s.outer}`;
  const t = document.createElement('div'); t.className = 'tbi'; t.style.cssText = s.inner; t.textContent = o.text;
  b.append(t); document.body.append(b);
  const R = b.getBoundingClientRect(), node = t.firstChild, txt = o.text, out = [], rg = document.createRange();
  let cur = null;
  for (let i = 0; node && i < txt.length;) {
    const n = txt.codePointAt(i) > 0xffff ? 2 : 1, ch = txt.substr(i, n);
    if (ch === '\n') { cur = null; i += n; continue; }
    rg.setStart(node, i); rg.setEnd(node, i + n); i += n;
    const r = rg.getClientRects()[0]; if (!r) continue;
    if (!cur || Math.abs(r.top - cur.top) > o.size * .4) { if (!ch.trim() && cur) continue; cur = { top: r.top, x: r.left - R.left, r: r.right, h: r.height, text: '' }; out.push(cur); }
    cur.text += ch; if (ch.trim()) cur.r = r.right;
  }
  // garis dasar di dalam kotak huruf
  const p = document.createElement('div'); p.style.cssText = `position:fixed;left:0;top:0;visibility:hidden;white-space:nowrap;font:${cssFont({ ...o, size: 100 })};line-height:normal`;
  p.innerHTML = '<span>Hg</span><span style="display:inline-block;width:0;height:0"></span>'; document.body.append(p);
  const asc = (p.children[1].getBoundingClientRect().bottom - p.children[0].getBoundingClientRect().top) / 100; p.remove();
  const res = out.map(l => ({ text: l.text.replace(/\s+$/, ''), x: l.x, w: l.r - R.left - l.x, y: l.top - R.top + asc * o.size })).filter(l => l.text);
  b.remove();
  return res;
}
async function drawBox(out, plp, o, L, T, op, cache) {
  const w = o.w, h = o.h, sw = o.sw || 0;
  if (o.fill || sw) plp.drawRectangle({ x: L + sw / 2, y: T - h + sw / 2, width: w - sw, height: h - sw, color: o.fill ? hex(o.fill) : undefined, borderColor: sw ? hex(o.stroke) : undefined, borderWidth: sw, opacity: op, borderOpacity: op });
  if (!(o.text || '').trim()) return;
  await loadFont(o);
  const font = await cache.font(fontKey(o)), lines = boxLines(o);
  if (lines.every(l => canEncode(font, l.text))) {
    for (const l of lines) {
      const tw = font.widthOfTextAtSize(l.text, o.size), tx = L + l.x + (o.align === 'center' ? (l.w - tw) / 2 : o.align === 'right' ? l.w - tw : 0);
      plp.drawText(l.text, { x: tx, y: T - l.y, size: o.size, font, color: hex(o.color), opacity: op });
      if (o.underline) plp.drawRectangle({ x: tx, y: T - l.y - o.size * .155, width: tw, height: o.size * .055, color: hex(o.color), opacity: op });
    }
    return;
  }
  // huruf di luar font (mis. Mandarin/emoji): ditulis sebagai gambar tajam
  const k = 4, c = document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
  const x = c.getContext('2d'); x.scale(k, k); x.font = cssFont(o); x.fillStyle = o.color || '#000';
  for (const l of lines) { x.fillText(l.text, l.x, l.y); if (o.underline) x.fillRect(l.x, l.y + o.size * .1, l.w, o.size * .055); }
  const im = await out.embedPng(new Uint8Array(await (await canvasBlob(c, 'image/png')).arrayBuffer()));
  plp.drawImage(im, { x: L, y: T - h, width: w, height: h, opacity: op });
}

async function drawObject(out, plp, o, H, cache) {
  const { pushGraphicsState: push, popGraphicsState: pop, concatTransformationMatrix: cm } = PL;
  if (o.cover) plp.drawRectangle({ x: o.cover.x, y: H - o.cover.y - o.cover.h, width: o.cover.w, height: o.cover.h, color: hex(o.cover.color) });
  const w = o.w || 0, h = o.h || 0, cx = o.x + w / 2, cy = H - o.y - h / 2, a = -(o.rot || 0) * Math.PI / 180;
  plp.pushOperators(push(), cm(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), cx, cy));
  const L = -w / 2, T = h / 2;
  const op = o.opacity == null ? 1 : o.opacity;
  switch (o.type) {
    case 'text': {
      const f = cache.font(fontKey(o)), font = await f;
      const fixedW = o.fixed ? w : 0, lines = wrapLines(o.text || '', fixedW, s => { try { return font.widthOfTextAtSize(s, o.size); } catch (e) { return s.length * o.size * .5; } });
      await loadFont(o);
      const ok = lines.every(l => canEncode(font, l));
      if (ok) {
        const lh = o.size * 1.2, base = fontBase(o) * o.size;
        lines.forEach((l, i) => {
          if (!l) return;
          const tw = font.widthOfTextAtSize(l, o.size), tx = o.align === 'center' ? L + (w - tw) / 2 : o.align === 'right' ? L + w - tw : L;
          plp.drawText(l, { x: tx, y: T - base - i * lh, size: o.size, font, color: hex(o.color), opacity: op });
        });
      } else if (w && h) {
        // huruf di luar set standar (mis. Mandarin/emoji): ditulis sebagai gambar tajam
        const im = await out.embedPng(new Uint8Array(await (await textPng(o, lines, w, h)).arrayBuffer()));
        plp.drawImage(im, { x: L, y: T - h, width: w, height: h, opacity: op });
      }
      break;
    }
    case 'tbox': await drawBox(out, plp, o, L, T, op, cache); break;
    case 'image': {
      const A = assets.get(o.asset);
      if (A && A.vec) {   // tanda tangan vektor: tetap garis, tajam di ukuran cetak berapa pun
        const g = vecPath(A.vec, o.thick || 1);
        plp.drawSvgPath(g.d, { x: L, y: T, scale: w / g.w, color: hex(o.color || '#111827'), opacity: op });
        break;
      }
      const im = await cache.image(o.asset);
      if (im) plp.drawImage(im, { x: L, y: T - h, width: w, height: h, opacity: op });
      break;
    }
    case 'rect': case 'white': case 'hl': {
      const hl = o.type === 'hl', fill = o.type === 'white' ? (o.fill || '#ffffff') : o.fill;
      plp.drawRectangle({
        x: L, y: T - h, width: w, height: h, opacity: op, borderOpacity: op,
        color: fill ? hex(fill) : undefined,
        borderColor: o.type === 'rect' && o.sw ? hex(o.stroke) : undefined, borderWidth: o.type === 'rect' ? o.sw || 0 : 0,
        blendMode: hl ? PL.BlendMode.Multiply : undefined,
      });
      break;
    }
    case 'ellipse':
      plp.drawEllipse({
        x: 0, y: 0, xScale: w / 2, yScale: h / 2, opacity: op, borderOpacity: op,
        color: o.fill ? hex(o.fill) : undefined, borderColor: o.sw ? hex(o.stroke) : undefined, borderWidth: o.sw || 0,
      });
      break;
    case 'line': case 'arrow': {
      // titik dalam satuan kotak: (ax,ay)→(bx,by), 0..1
      const X = v => L + v * w, Y = v => T - v * h, A = { x: X(o.ax), y: Y(o.ay) }, B = { x: X(o.bx), y: Y(o.by) }, sw = o.sw || 2;
      plp.drawLine({ start: A, end: B, thickness: sw, color: hex(o.stroke), opacity: op, lineCap: PL.LineCapStyle.Round });
      if (o.type === 'arrow') {
        const ang = Math.atan2(B.y - A.y, B.x - A.x), s = Math.max(8, sw * 4);
        for (const d of [.5, -.5]) plp.drawLine({ start: B, end: { x: B.x - s * Math.cos(ang + d), y: B.y - s * Math.sin(ang + d) }, thickness: sw, color: hex(o.stroke), opacity: op, lineCap: PL.LineCapStyle.Round });
      }
      break;
    }
    case 'pen':
      plp.drawSvgPath(penPath((o.pts || []).map(([a, b]) => [a * w, b * h])), { x: L, y: T, borderColor: hex(o.stroke), borderWidth: o.sw || 2, borderOpacity: op, borderLineCap: PL.LineCapStyle.Round });
      break;
    case 'mark': {
      const k = w / 24;
      plp.drawSvgPath(MARKS[o.mark] || MARKS.check, { x: L, y: T, scale: k, borderColor: hex(o.stroke), borderWidth: 3, borderOpacity: op, borderLineCap: PL.LineCapStyle.Round });
      break;
    }
  }
  plp.pushOperators(pop());
}

export const MARKS = { check: 'M4 12.5 L9.5 18 L20 6', cross: 'M6 6 L18 18 M18 6 L6 18', dot: 'M12 11 L12 13' };
export function penPath(pts) {
  // pts = daftar [x,y] 0..1 dalam kotak; dihaluskan dengan kurva kuadrat
  if (!pts.length) return '';
  const f = v => +v.toFixed(5);
  if (pts.length < 3) return 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]) + ' L' + f((pts[1] || pts[0])[0]) + ' ' + f((pts[1] || pts[0])[1]);
  let d = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += ' Q' + f(pts[i][0]) + ' ' + f(pts[i][1]) + ' ' + f(mx) + ' ' + f(my);
  }
  const l = pts[pts.length - 1];
  return d + ' L' + f(l[0]) + ' ' + f(l[1]);
}

async function drawWatermark(out, plp, wm, W, H, cache) {
  const { pushGraphicsState: push, popGraphicsState: pop, concatTransformationMatrix: cm } = PL;
  const rad = (wm.rot || 0) * Math.PI / 180, c = Math.cos(rad), s = Math.sin(rad), op = wm.opacity == null ? .2 : wm.opacity;
  if (wm.kind === 'image') {
    const im = await cache.image(wm.asset), A = assets.get(wm.asset);
    if (!im || !A) return;
    const tw = W * (wm.scale || 40) / 100, th = tw * A.h / A.w;
    for (const [x, y] of wmPlaces(wm, W, H, tw, th)) {
      plp.pushOperators(push(), cm(c, s, -s, c, x, H - y));
      plp.drawImage(im, { x: -tw / 2, y: -th / 2, width: tw, height: th, opacity: op });
      plp.pushOperators(pop());
    }
    return;
  }
  const o = { font: wm.font || 'helv', bold: wm.bold, italic: wm.italic, size: wm.size || 60, color: wm.color || '#888888' };
  const font = await cache.font(fontKey(o)), text = (wm.text || '').replace(/\s*\n\s*/g, ' ');
  if (!text) return;
  const ok = canEncode(font, text);
  if (!ok) await loadFont({ ...o, text });
  const tw = ok ? font.widthOfTextAtSize(text, o.size) : measureCss(text, o), th = o.size;
  const png = ok ? null : await cache.textImage(text, o, tw, th * 1.2);
  for (const [x, y] of wmPlaces(wm, W, H, tw, th)) {
    plp.pushOperators(push(), cm(c, s, -s, c, x, H - y));
    if (ok) plp.drawText(text, { x: -tw / 2, y: -th * .36, size: o.size, font, color: hex(o.color), opacity: op });
    else plp.drawImage(png, { x: -tw / 2, y: -th * .6, width: tw, height: th * 1.2, opacity: op });
    plp.pushOperators(pop());
  }
}
const mctx = document.createElement('canvas').getContext('2d');
export function measureCss(t, o) { mctx.font = cssFont(o); return mctx.measureText(t).width; }

export const isCovering = o => o.cover || o.type === 'white';

// halaman dijadikan gambar (isi lama tak bisa dipulihkan); penutup dibakar ke piksel
async function burnPage(out, plp, p, dpi) {
  const c = document.createElement('canvas'), k = dpi / 72;
  await renderTo(p, c, k);
  const x = c.getContext('2d');
  for (const o of p.objs) {
    const r = o.cover || (o.type === 'white' ? { ...o, color: o.fill || '#ffffff' } : null);
    if (r) { x.fillStyle = r.color; x.fillRect(r.x * k, r.y * k, r.w * k, r.h * k); }
  }
  const im = await out.embedJpg(new Uint8Array(await (await canvasBlob(c, 'image/jpeg', .9)).arrayBuffer()));
  const [W, H] = dims(p);
  replaceWithImage(out, plp, im, W, H);
}
export function replaceWithImage(out, plp, im, W, H) {
  const n = plp.node, N = PL.PDFName.of;
  for (const k of ['Contents', 'Annots', 'Thumb', 'CropBox', 'TrimBox', 'BleedBox', 'ArtBox', 'Group']) n.delete(N(k));
  n.set(N('Resources'), out.context.obj({}));
  n.set(N('MediaBox'), out.context.obj([0, 0, W, H]));
  n.set(N('Rotate'), PL.PDFNumber.of(0));
  plp.drawImage(im, { x: 0, y: 0, width: W, height: H });
}

function drawCache(out) {
  const fonts = {}, images = {}, texts = {};
  return {
    font: k => fonts[k] || (fonts[k] = k.startsWith('f:') ? embedFile(out, k.slice(2)) : out.embedFont(PL.StandardFonts[k])),
    image: id => images[id] || (images[id] = (async () => {
      const a = assets.get(id);
      if (!a) return null;
      const b = new Uint8Array(await a.blob.arrayBuffer());
      return /png/.test(a.blob.type) ? out.embedPng(b) : out.embedJpg(b);
    })()),
    textImage: (t, o, w, h) => texts[t] || (texts[t] = (async () => out.embedPng(new Uint8Array(await (await textPng(o, [t], w, h)).arrayBuffer())))()),
  };
}

export async function buildPdf(doc, opt = {}) {
  const on = opt.onProgress || (() => { });
  const pages = opt.pages || doc.pages;
  if (!pages.length) throw new Error('Dokumen tidak punya halaman');
  on(.05, 'Menyiapkan halaman');
  const { out, list } = await collectPages(pages, on);
  const cache = drawCache(out), total = pages.length;
  for (let i = 0; i < total; i++) {
    const p = pages[i], plp = list[i], wmOn = wmApplies(doc.wm, doc.pages.indexOf(p) < 0 ? i : doc.pages.indexOf(p), doc.pages.length);
    const burn = opt.burnCovers && p.objs.some(isCovering);
    if (p.rot) plp.setRotation(PL.degrees(p.base + p.rot));
    if (burn) await burnPage(out, plp, p, 200);
    if (p.objs.length || wmOn) {
      const [W, H] = dims(p);
      const r = burn ? 0 : (((p.base + p.rot) % 360) + 360) % 360, b = plp.getCropBox(), x0 = b.x, y0 = b.y, w = b.width, h = b.height;
      const mat = r === 90 ? [0, 1, -1, 0, x0 + w, y0] : r === 180 ? [-1, 0, 0, -1, x0 + w, y0 + h] : r === 270 ? [0, -1, 1, 0, x0, y0 + h] : [1, 0, 0, 1, x0, y0];
      plp.pushOperators(PL.pushGraphicsState(), PL.concatTransformationMatrix(...mat));
      for (const o of p.objs) await drawObject(out, plp, o, H, cache);
      if (wmOn) await drawWatermark(out, plp, doc.wm, W, H, cache);
      plp.pushOperators(PL.popGraphicsState());
    }
    if (i % 8 === 0) { on(.5 + .35 * i / total, 'Menulis halaman ' + (i + 1) + ' dari ' + total); await tick(); }
  }
  if (opt.bookmarks && opt.bookmarks.length > 1) addOutline(out, opt.bookmarks.map(b => ({ title: b.title, page: list[b.at] })));
  on(.9, 'Menyimpan file');
  try { out.setProducer('Amatu PDF'); out.setModificationDate(new Date()); } catch (e) { }
  prune(out);
  await tick();
  return out.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
}

/* ---------- buang objek yang tak terjangkau agar halaman terhapus benar-benar hilang dari file ---------- */
export function prune(out) {
  const ctx = out.context, seen = new Set(), stack = [];
  const visit = v => {
    if (!v) return;
    if (v instanceof PL.PDFRef) {
      const t = v.tag;
      if (seen.has(t)) return;
      seen.add(t);
      const o = ctx.lookup(v);
      if (o) stack.push(o);
    } else stack.push(v);
  };
  const tr = ctx.trailerInfo;
  [tr.Root, tr.Info, tr.Encrypt, tr.ID].forEach(visit);
  while (stack.length) {
    const o = stack.pop();
    if (o instanceof PL.PDFDict) { for (const [, val] of o.entries()) visit(val); }
    else if (o instanceof PL.PDFArray) { for (let i = 0; i < o.size(); i++) visit(o.get(i)); }
    else if (o && o.dict instanceof PL.PDFDict) visit(o.dict);
  }
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!seen.has(ref.tag)) ctx.delete(ref);
}

export const fmtSize = n => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(n < 1048576 * 100 ? 2 : 1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB').replace('.', ',');
export { canvasBlob };
