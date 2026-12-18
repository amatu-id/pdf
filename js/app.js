// app.js — antarmuka Amatu PDF: beranda & riwayat, penampil + editor, susun halaman, gabung, tanda tangan, watermark, kompres, resolusi.
import { pdfjs, PL, sources, assets, addSource, sourcePages, dims, renderTo, imageToPdf, blankPdf, buildPdf, uid, tick, fmtSize, FONTS, MARKS, penPath, wmPlaces, wmApplies, measureCss, isCovering, rangeList, openPdfjs, boxStyles, loadFont } from './engine.js?v=2026121801';
import * as DB from './store.js?v=2026121801';
import { analyze, compress, enhance, LEVELS, probeGpu } from './optimize.js?v=2026121801';
import { removeBackground, fileToCanvas, trimCanvas } from './sign.js?v=2026121801';
import { Pad, vecPath, vecCanvas, RasterInk } from './ink.js?v=2026121801';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const isPhone = () => innerWidth <= 820;

const ICONS = {
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  pages: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="9" rx="1"/><rect x="3" y="15" width="7" height="6" rx="1"/><rect x="14" y="15" width="7" height="6" rx="1"/>',
  sign: '<path d="M3 17c3-1 4-9 6-9s1 8 3 8 2-4 4-4 1 3 5 3"/><path d="M3 21h18"/>',
  wm: '<path d="M12 3s6.5 6.8 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 9.8 12 3 12 3z"/>',
  merge: '<path d="M8 3v5a4 4 0 0 0 4 4 4 4 0 0 1 4 4v5"/><path d="M16 3v5a4 4 0 0 1-4 4 4 4 0 0 0-4 4v5"/>',
  compress: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  enhance: '<path d="M12 3l1.9 5.100L19 10l-5.1 1.900L12 17l-1.9-5.100L5 10l5.1-1.900zM19 16l.8 2.200L22 19l-2.2.8L19 22l-.8-2.200L16 19l2.2-.8z"/>',
  hist: '<path d="M3 12a9 9 0 1 0 3-6.700L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  up: '<path d="M12 16V4m0 0L7 9m5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  down: '<path d="M12 4v12m0 0-5-5m5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.500a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.500a5.5 5.5 0 0 0 0 11H13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2m3 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
  rotL: '<path d="M3 7v5h5"/><path d="M3.5 12A9 9 0 1 0 6 5.700L3 8"/>',
  rotR: '<path d="M21 7v5h-5"/><path d="M20.5 12A9 9 0 1 1 18 5.700L21 8"/>',
  dup: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  select: '<path d="m4 4 7 16 2.5-6.500L20 11z"/>', text: '<path d="M4 7V5h16v2M12 5v14M9 19h6"/>',
  textedit: '<path d="M4 7V5h11v2M9.5 5v14M7 19h5"/><path d="m16 19 5-5-2-2-5 5v2z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5L5 20"/>',
  pen: '<path d="M3 21c2-6 4-9 7-9s1 4 3 4 3-5 8-9"/>', hl: '<path d="m9 11-5 5v4h4l5-5M9 11l6-7 5 5-7 6z"/>',
  rect: '<rect x="4" y="5" width="16" height="14" rx="1"/>', ellipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/>', line: '<path d="M5 19 19 5"/>', arrow: '<path d="M5 19 19 5M9 5h10v10"/>',
  white: '<path d="m20 20-9 0-7-7a2 2 0 0 1 0-3l6-6a2 2 0 0 1 3 0l7 7a2 2 0 0 1 0 3l-5 6M8 7l9 9"/>',
  check: '<path d="M4 12.5 9.5 18 20 6"/>', cross: '<path d="M6 6l12 12M18 6 6 18"/>', date: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  bold: '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" stroke-width="2.4"/>', italic: '<path d="M10 5h7M7 19h7M14 5l-4 14"/>',
  left: '<path d="M4 6h16M4 12h10M4 18h13"/>', center: '<path d="M4 6h16M7 12h10M5 18h14"/>', right: '<path d="M4 6h16M10 12h10M7 18h13"/>',
  find: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.900l1.4 1.400m11.4 11.4 1.4 1.400M2 12h2m16 0h2M4.9 19.100l1.4-1.400M17.7 6.300l1.4-1.4"/>',
  moon: '<path d="M21 12.800A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.800z"/>', grip: '<path d="M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01" stroke-width="2.6"/>',
  ok: '<path d="M20 6 9 17l-5-5"/>', share: '<path d="M12 15V3m0 0L8 7m4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>', open: '<path d="M4 20V6a2 2 0 0 1 2-2h4l2 3h6a2 2 0 0 1 2 2v2M4 20l3-8h15l-3 8z"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M5.500 8h1M5.500 11h1M5.500 14h1"/>', chev: '<path d="m6 9 6 6 6-6"/>', underline: '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"/>', tbox: '<rect x="3" y="5" width="18" height="14" rx="1" stroke-dasharray="3 2.500"/><path d="M8.500 9.500h7M12 9.500V15"/>', copy: '<rect x="9" y="9" width="11" height="12" rx="2"/><path d="M5 15H4V4a1 1 0 0 1 1-1h9v2"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.900M14.5 14.5 20 20M8.1 8.1 12 12"/>', swap: '<path d="M7 4v16m0 0-4-4m4 4 4-4M17 20V4m0 0-4 4m4-4 4 4"/>', front: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 4H5a1 1 0 0 0-1 1v11"/>', back: '<rect x="3" y="3" width="13" height="13" rx="2" opacity=".45"/><path d="M20 8v11a1 1 0 0 1-1 1H8"/>', copies: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="9" rx="1"/><rect x="8.5" y="13" width="7" height="8" rx="1"/>',
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ---------- utilitas tampilan ---------- */
let toastT = 0;
function toast(msg, ms = 3200) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms);
}
function busy(title) { $('#busy').hidden = false; $('#busyT').textContent = title; $('#busyB').style.width = '0'; $('#busyS').textContent = ''; }
function busyP(p, s) { $('#busyB').style.width = Math.round(clamp(p, 0, 1) * 100) + '%'; if (s != null) $('#busyS').textContent = s; }
function done() { $('#busy').hidden = true; }

function modal(html, cls = '') {
  const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="dlg ${cls}">${html}</div>`;
  $('#modals').append(m);
  m.close = () => m.remove();
  return m;
}
function ask(title, body, okLabel = 'Ya', danger) {
  return new Promise(res => {
    const m = modal(`<div class="dlg-h"><h3>${esc(title)}</h3></div><p class="mut">${esc(body)}</p><div class="dlg-f"><button class="btn" data-a="0">Batal</button><button class="btn ${danger ? 'primary' : 'primary'}" data-a="1">${esc(okLabel)}</button></div>`);
    m.addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (a) { m.close(); res(a.dataset.a === '1'); } });
  });
}
function askPassword(wrong) {
  return new Promise(res => {
    const m = modal(`<div class="dlg-h"><h3>PDF dilindungi kata sandi</h3></div><p class="mut">${wrong ? 'Kata sandi salah, coba lagi.' : 'Masukkan kata sandi untuk membuka file ini. Kata sandi tidak disimpan.'}</p><input class="inp" type="password" id="pwI" style="width:100%;margin-top:12px" autocomplete="off"><div class="dlg-f"><button class="btn" data-a="0">Batal</button><button class="btn primary" data-a="1">Buka</button></div>`);
    const i = $('#pwI', m); setTimeout(() => i.focus(), 30);
    const end = v => { m.close(); res(v); };
    m.addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (a) end(a.dataset.a === '1' ? i.value : null); });
    i.addEventListener('keydown', e => { if (e.key === 'Enter') end(i.value); });
  });
}
function popMenu(x, y, items) {
  const m = document.createElement('div'); m.className = 'menu';
  m.innerHTML = items.map((it, i) => `<button data-i="${i}">${ic(it.icon)}${esc(it.label)}</button>`).join('');
  document.body.append(m);
  m.style.left = clamp(x, 8, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = clamp(y, 8, innerHeight - m.offsetHeight - 8) + 'px';
  const close = () => { m.remove(); removeEventListener('pointerdown', out, true); };
  const out = e => { if (!m.contains(e.target)) close(); };
  addEventListener('pointerdown', out, true);
  m.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { close(); items[+b.dataset.i].run(); } });
}
// jendela kecil mengambang; box = kotak layar yang tidak boleh tertutup (jendela diletakkan di bawah/atasnya)
let popEl = null;
function closePop() { if (popEl) { popEl.remove(); popEl = null; removeEventListener('pointerdown', popOut, true); } }
function popOut(e) { if (popEl && !popEl.contains(e.target)) closePop(); }
function popPanel(box, html, cls = '') {
  closePop();
  const m = popEl = document.createElement('div'); m.className = 'pop ' + cls; m.innerHTML = html;
  document.body.append(m);
  const w = m.offsetWidth, h = m.offsetHeight, below = box.bottom + 10;
  m.style.left = clamp(box.left, 8, Math.max(8, innerWidth - w - 8)) + 'px';
  m.style.top = (below + h < innerHeight - 8 ? below : box.top - h - 10 > 8 ? box.top - h - 10 : Math.max(8, innerHeight - h - 8)) + 'px';
  setTimeout(() => { if (popEl === m) addEventListener('pointerdown', popOut, true); });
  return m;
}
function pickFiles(accept = 'application/pdf,.pdf,image/*', multiple = true, capture) {
  return new Promise(res => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept; inp.multiple = multiple; if (capture) inp.capture = capture;
    inp.onchange = () => res([...inp.files]);
    inp.oncancel = () => res([]);
    inp.click();
  });
}
function saveBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
const pdfName = n => (String(n || 'dokumen').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'dokumen') + '.pdf';
const baseName = n => String(n || 'dokumen').replace(/\.(pdf|jpe?g|png|webp|gif|heic)$/i, '');
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
const isImg = f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif)$/i.test(f.name || '');
const fmtDate = t => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(t));

/* ---------- tema ---------- */
function theme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('pdf.theme', t); } catch (e) { }
  const m = $('meta[name=theme-color]'); if (m) m.content = t === 'dark' ? '#191b20' : '#ffffff';
}
theme((() => { try { return localStorage.getItem('pdf.theme') || 'light'; } catch (e) { return 'light'; } })());
const toggleTheme = () => { theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); renderTop(); renderHomeHead(); };

/* ---------- status ---------- */
let doc = null, view = 'edit', tool = 'select', zoom = 1, fitMode = true, sel = null, editingEl = null;
let undoStack = [], redoStack = [], curSnap = '';
let thumbCache = new Map(), curPage = 0;
let merge = { items: [], bookmarks: true };
let lastResult = null;   // hasil kompres/resolusi di panel
const defaults = { text: { font: 'helv', size: 14, color: '#111827', bold: false, italic: false, underline: false, align: 'left' }, shape: { stroke: '#d92d20', fill: '', sw: 2 }, pen: { stroke: '#1d4ed8', sw: 2.5 }, hl: { fill: '#fde047' } };

/* ---------- file sumber ---------- */
async function registerFile(file, name) {
  const blob = file.type === 'application/pdf' ? file : new Blob([file], { type: 'application/pdf' });
  const s = await addSource(blob, name, askPassword);
  await DB.putFile(s.id, blob).catch(() => toast('Penyimpanan perangkat penuh: file hanya tersedia sampai halaman ditutup'));
  return s;
}
async function fileToSource(f) {
  const name = f.name || 'dokumen';
  if (isPdf(f)) return registerFile(f, name);
  if (isImg(f)) return registerFile(await imageToPdf(f), baseName(name) + '.pdf');
  throw new Error('“' + name + '” bukan PDF atau gambar');
}
function newDoc(name, pages) { return { id: uid(), name: baseName(name), pages, wm: null, at: Date.now() }; }
async function thumbFor(p, w = 240) {
  const k = p.src + ':' + p.idx + ':' + ((p.base + p.rot) % 360) + ':' + w;
  if (thumbCache.has(k)) return thumbCache.get(k);
  const pr = (async () => {
    await thumbQueue();
    try {
      const [W] = dims(p), c = document.createElement('canvas');
      await renderTo(p, c, w / W);
      return await new Promise(r => c.toBlob(b => r(URL.createObjectURL(b)), 'image/jpeg', .82));
    } finally { thumbDone(); }
  })();
  thumbCache.set(k, pr);
  return pr;
}
let thumbActive = 0; const thumbWait = [];
function thumbQueue() { if (thumbActive < 2) { thumbActive++; return Promise.resolve(); } return new Promise(r => thumbWait.push(r)); }
function thumbDone() { const n = thumbWait.pop(); if (n) n(); else thumbActive--; }
async function miniThumb(p) {
  const c = document.createElement('canvas'), [W] = dims(p);
  await renderTo(p, c, 96 / W);
  return c.toDataURL('image/jpeg', .7);
}

/* ---------- riwayat ---------- */
async function addHistory(row) {
  const r = { id: uid(), at: Date.now(), ...row };
  await DB.put('history', r).catch(() => { });
  renderHistoryEverywhere();
  return r;
}
async function saveResultHistory(op, name, blob, note, pages, docId) {
  const id = 'r' + uid();
  let loc = 'sync';
  try { loc = await DB.putFile(id, blob); } catch (e) { loc = 'none'; }
  let thumb = '';
  try {
    const { pdf } = await openPdfjs(blob);
    const pg = await pdf.getPage(1), vp0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 96 / vp0.width });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: x, viewport: vp }).promise;
    thumb = c.toDataURL('image/jpeg', .7);
    pdf.destroy();
  } catch (e) { }
  return addHistory({ op, name, fileId: loc === 'none' ? null : id, size: blob.size, pages, note, thumb, loc, ...(docId ? { docId } : {}) });
}
const OP_LABEL = { open: 'Dibuka', edit: 'Diedit', sign: 'Tanda tangan', watermark: 'Watermark', merge: 'Digabung', compress: 'Dikompres', enhance: 'Resolusi', extract: 'Ekstrak' };
let histQuery = '', histOp = '';

function historyRow(r) {
  const canUse = !!r.fileId || !!r.docId;
  return `<div class="hrow" data-id="${esc(r.id)}">
    ${r.thumb ? `<img src="${esc(r.thumb)}" alt="" loading="lazy">` : '<div class="noth"></div>'}
    <div style="min-width:0"><div class="hname" title="${esc(r.name)}">${esc(r.name)}</div>
      <div class="hsub"><em class="badge ${esc(r.op)}" style="font-style:normal">${esc(OP_LABEL[r.op] || r.op)}</em><span>${esc(r.note || '')}</span></div></div>
    <div class="hcol">${fmtDate(r.at)}</div>
    <div class="hcol">${r.size ? fmtSize(r.size) : '–'}</div>
    <div class="hcol">${r.pages ? r.pages + ' hlm' : ''}</div>
    <div class="hact">
      <button class="ib" data-h="open" title="Buka" ${canUse ? '' : 'disabled'}>${ic('open')}</button>
      <button class="ib" data-h="down" title="Unduh" ${r.fileId ? '' : 'disabled'}>${ic('down')}</button>
      <button class="ib" data-h="del" title="Hapus">${ic('trash')}</button>
    </div></div>`;
}
async function renderHistory(el) {
  let rows = await DB.getAll('history').catch(() => []);
  rows.sort((a, b) => b.at - a.at);
  const q = histQuery.trim().toLowerCase(), total = rows.length;
  if (q) rows = rows.filter(r => r.name.toLowerCase().includes(q));
  if (histOp) rows = rows.filter(r => r.op === histOp);
  el.innerHTML = rows.length ? rows.map(historyRow).join('') : `<div class="empty">${total ? 'Tidak ada yang cocok.' : 'Belum ada riwayat. Setiap file yang dibuka dan hasil yang dibuat akan tercatat di sini.'}</div>`;
}
function historyHeadHtml() {
  const ops = [['', 'Semua'], ['open', 'Dibuka'], ['edit', 'Diedit'], ['sign', 'Tanda tangan'], ['watermark', 'Watermark'], ['merge', 'Digabung'], ['compress', 'Dikompres'], ['enhance', 'Resolusi']];
  return `<div class="sec"><h2>Riwayat</h2><div class="sp"></div>
    <input class="inp hq" placeholder="Cari nama file…" style="width:190px;height:32px" value="${esc(histQuery)}">
    <select class="inp hop" style="height:32px">${ops.map(o => `<option value="${o[0]}" ${histOp === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>
    <button class="btn sm ghost hclear">Hapus semua</button></div><div class="hist hlist"></div>`;
}
function bindHistory(root) {
  const list = $('.hlist', root);
  $('.hq', root).addEventListener('input', e => { histQuery = e.target.value; renderHistory(list); });
  $('.hop', root).addEventListener('change', e => { histOp = e.target.value; renderHistory(list); });
  $('.hclear', root).addEventListener('click', async () => {
    if (!await ask('Hapus semua riwayat?', 'Daftar dan semua file hasil di riwayat akan dihapus dari akun ini. Tidak bisa dibatalkan.', 'Hapus semua', true)) return;
    const rows = await DB.getAll('history');
    for (const r of rows) await removeHistory(r);
    renderHistoryEverywhere();
  });
  list.addEventListener('click', async e => {
    const b = e.target.closest('[data-h]'); if (!b) return;
    const id = b.closest('.hrow').dataset.id, r = await DB.get('history', id);
    if (!r) return;
    if (b.dataset.h === 'del') {
      if (!await ask('Hapus dari riwayat?', '“' + r.name + '” akan dihapus dari daftar beserta file simpanannya.', 'Hapus', true)) return;
      await removeHistory(r); renderHistoryEverywhere();
    } else if (b.dataset.h === 'down') {
      const f = await DB.getFile(r.fileId);
      if (!f) return toast('File hanya tersimpan di perangkat lain');
      saveBlob(f, pdfName(r.name));
    } else openHistory(r).catch(err => { done(); toast(err.message || 'Gagal membuka'); });
  });
  renderHistory(list);
}
function renderHistoryEverywhere() { $$('.hlist').forEach(renderHistory); }
async function removeHistory(r) {
  await DB.del('history', r.id);
  const rest = await DB.getAll('history'), projects = await DB.getAll('projects');
  if (r.docId && !rest.some(x => x.docId === r.docId)) {
    const pj = await DB.get('projects', r.docId);
    await DB.del('projects', r.docId);
    if (pj) {
      const others = projects.filter(p => p.id !== r.docId), used = new Set();
      others.forEach(p => { (p.srcs || []).forEach(s => used.add(s.id)); (p.assets || []).forEach(a => used.add('a:' + a)); });
      rest.forEach(x => { if (x.fileId) used.add(x.fileId); });
      for (const s of pj.srcs || []) if (!used.has(s.id)) await DB.delFile(s.id);
      for (const a of pj.assets || []) if (!used.has('a:' + a)) await DB.delFile('a:' + a);
    }
    if (doc && doc.id === r.docId) closeDoc();
  }
  if (r.fileId && !rest.some(x => x.fileId === r.fileId) && !projects.some(p => p.id !== r.docId && (p.srcs || []).some(s => s.id === r.fileId))) await DB.delFile(r.fileId);
}
async function openHistory(r) {
  if (doc && doc.id === r.docId) return show(view === 'hist' ? 'edit' : view);
  busy('Membuka “' + r.name + '”');
  if (r.docId) {
    const pj = await DB.get('projects', r.docId);
    if (pj) { await restoreProject(pj); done(); return; }
  }
  const f = await DB.getFile(r.fileId);
  if (!f) { done(); return toast('File hanya tersimpan di perangkat lain'); }
  const s = await registerFile(f, pdfName(r.name));
  const d = newDoc(r.name, await sourcePages(s));
  await addHistory({ op: 'open', name: pdfName(r.name), docId: d.id, fileId: s.id, size: f.size, pages: d.pages.length, thumb: r.thumb, note: 'Dari riwayat' });
  setDoc(d); done(); show('edit');
}

/* ---------- proyek (simpan otomatis) ---------- */
let saveT = 0;
function projectData() {
  const usedSrc = new Set(doc.pages.map(p => p.src)), usedA = new Set();
  doc.pages.forEach(p => p.objs.forEach(o => { if (o.asset) usedA.add(o.asset); if (o.base) usedA.add(o.base); }));
  if (doc.wm && doc.wm.asset) usedA.add(doc.wm.asset);
  return {
    id: doc.id, name: doc.name, at: Date.now(), pages: doc.pages, wm: doc.wm,
    srcs: [...usedSrc].map(id => { const s = sources.get(id); return { id, name: s.name, size: s.size, pages: s.pages }; }),
    assets: [...usedA],
  };
}
let savePending = false;
async function saveProject() {
  clearTimeout(saveT); savePending = false;
  if (!doc) return;
  try { const pj = projectData(); await saveStyled(pj); await DB.put('projects', pj); localStorage.setItem('pdf.last', doc.id); setSaved('Tersimpan'); } catch (e) { setSaved('Gagal menyimpan'); }
}
// Tanda tangan gambar yang diubah tebal/warnanya = berkas turunan; hanya yang sedang dipakai yang disimpan.
const styledSaved = new Set();
async function saveStyled(pj) {
  const used = new Set(pj.assets);
  for (const id of used) { const a = assets.get(id); if (a && a.dirty) { await DB.putFile('a:' + id, a.blob); a.dirty = false; styledSaved.add(id); } }
  const old = [...styledSaved].filter(id => !used.has(id) && id.includes('~' + pj.id + '~'));
  if (!old.length) return;
  const others = new Set((await DB.getAll('projects')).filter(q => q.id !== pj.id).flatMap(q => q.assets || []));
  for (const id of old) { styledSaved.delete(id); if (others.has(id)) continue; const a = assets.get(id); if (a) a.dirty = true; await DB.delFile('a:' + id).catch(() => { }); }
}
function autosave() {
  if (!doc) return;
  clearTimeout(saveT);
  setSaved('Menyimpan…');
  savePending = true;
  saveT = setTimeout(saveProject, 700);
}
// a waiting autosave is written right away when the page is hidden or closed (nothing is written otherwise)
const flushSave = () => { if (savePending) saveProject(); };
addEventListener('pagehide', flushSave);
addEventListener('beforeunload', flushSave);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSave(); });
function setSaved(t) { const s = $('#saved'); if (s) s.textContent = t; }
async function restoreProject(pj) {
  for (const sm of pj.srcs || []) {
    if (sources.has(sm.id)) continue;
    const f = await DB.getFile(sm.id);
    if (!f) throw new Error('File sumber “' + sm.name + '” hanya tersimpan di perangkat lain');
    await addSource(f, sm.name, askPassword, sm.id);
  }
  for (const a of pj.assets || []) await loadAsset(a);
  const d = { id: pj.id, name: pj.name, pages: pj.pages, wm: pj.wm, at: pj.at };
  setDoc(d); show('edit');
}
async function loadAsset(id) {
  if (assets.has(id)) return assets.get(id);
  const b = await DB.getFile('a:' + id);
  if (!b) return null;
  return registerAsset(id, b);
}
async function registerAsset(id, blob) {
  if (blob.type === 'application/json' || (blob.size > 2 && await blob.slice(0, 1).text() === '{')) {   // tanda tangan vektor
    const a = { id, blob, vec: JSON.parse(await blob.text()) }, g = vecPath(a.vec);
    a.w = g.w; a.h = g.h; assets.set(id, a);
    return a;
  }
  const bmp = await createImageBitmap(blob), a = { id, blob, url: URL.createObjectURL(blob), w: bmp.width, h: bmp.height };
  bmp.close && bmp.close();
  assets.set(id, a);
  return a;
}
async function newAsset(blob, id) {
  id = id || uid();
  if (assets.has(id)) return assets.get(id);
  // simpan sebagai JPEG/PNG (PDF hanya menerima dua format ini)
  if (!/png|jpe?g|json/.test(blob.type)) {
    const c = await fileToCanvas(blob, 3000);
    blob = await new Promise(r => c.toBlob(r, 'image/png'));
  }
  const a = await registerAsset(id, blob);
  DB.putFile('a:' + id, blob).catch(() => { });
  return a;
}

function setDoc(d) {
  doc = d; undoStack = []; redoStack = []; curSnap = snap(); sel = null; tool = 'select'; lastResult = null; runsCache.clear(); fitMode = true; curPage = 0;
  try { localStorage.setItem('pdf.last', d.id); } catch (e) { }
}
function closeDoc() { doc = null; try { localStorage.removeItem('pdf.last'); } catch (e) { } goHome(); }
const snap = () => JSON.stringify({ pages: doc.pages, wm: doc.wm, name: doc.name });
function commit() {
  const s = snap();
  if (s === curSnap) return;
  undoStack.push(curSnap); if (undoStack.length > 80) undoStack.shift();
  redoStack = []; curSnap = s; lastResult = null;
  renderTop(); autosave();
}
function restoreSnap(s) {
  const o = JSON.parse(s); doc.pages = o.pages; doc.wm = o.wm; doc.name = o.name; curSnap = s; sel = null; lastResult = null;
  const sc = $('#scroll'); keepScroll = sc ? sc.scrollTop : null;
  renderAll(); keepScroll = null; autosave();
}
function undo() { commitText(); closePop(); if (!undoStack.length) return; redoStack.push(curSnap); restoreSnap(undoStack.pop()); }
function redo() { if (!redoStack.length) return; undoStack.push(curSnap); restoreSnap(redoStack.pop()); }

/* ---------- buka file ---------- */
async function openFiles(files, intent) {
  files = files.filter(f => isPdf(f) || isImg(f));
  if (!files.length) return toast('Pilih file PDF atau gambar');
  if (intent === 'merge') { await addToMerge(files); show('merge'); return; }
  busy(files.length > 1 ? 'Membuka ' + files.length + ' file' : 'Membuka “' + files[0].name + '”');
  try {
    const list = [], failed = [];
    for (let i = 0; i < files.length; i++) {
      busyP(i / files.length, files[i].name);
      try { list.push(await fileToSource(files[i])); } catch (e) { if (files.length === 1) throw e; failed.push(files[i].name); }
    }
    if (!list.length) throw new Error('Tidak ada file yang bisa dibuka');
    const pages = [];
    for (const s of list) pages.push(...await sourcePages(s));
    const many = list.length > 1, name = many ? list.length + ' file - ' + baseName(list[0].name) : list[0].name, d = newDoc(name, pages);
    let thumb = ''; try { thumb = await miniThumb(pages[0]); } catch (e) { }
    await addHistory({ op: 'open', name: pdfName(name), docId: d.id, fileId: many ? null : list[0].id, size: list.reduce((n, s) => n + s.size, 0), pages: pages.length, thumb, note: many ? list.length + ' file' : 'Asli' });
    setDoc(d); autosave();
    done(); show(intent || 'edit');
    if (failed.length) toast('Tidak bisa dibaca: ' + failed.join(', '), 6000);
  } catch (e) { done(); if (e.message !== 'Dibatalkan') toast(e.message || 'Gagal membuka file'); }
}
window.addEventListener('dragover', e => { if ([...(e.dataTransfer && e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); $('#dropveil').hidden = false; } });
window.addEventListener('dragleave', e => { if (!e.relatedTarget) $('#dropveil').hidden = true; });
window.addEventListener('drop', e => {
  if (!e.dataTransfer || !e.dataTransfer.files.length) return;
  e.preventDefault(); $('#dropveil').hidden = true;
  handleIncoming([...e.dataTransfer.files], e);
});
function handleIncoming(files, e) {
  const wsOpen = !$('#ws').hidden;
  if (wsOpen && view === 'merge') return addToMerge(files);
  if (wsOpen && doc && view === 'pages') return insertFiles(files, doc.pages.length);
  const onPanel = e && e.target && e.target.closest && e.target.closest('#thumbs');
  if (wsOpen && doc && !onPanel && ['edit', 'sign', 'wm'].includes(view) && files.every(isImg)) return files.reduce((q, f, i) => q.then(() => addImageObject(f, e && { clientX: e.clientX + i * 18, clientY: e.clientY + i * 18 })), Promise.resolve());
  if (wsOpen && doc) return insertFiles(files, doc.pages.length);
  openFiles(files);
}
window.addEventListener('paste', e => {
  const t = e.target;
  if (t && (t.isContentEditable || /INPUT|TEXTAREA/.test(t.tagName))) return;
  const files = [...(e.clipboardData && e.clipboardData.files || [])];
  if (files.length) { e.preventDefault(); handleIncoming(files); }
});

/* ---------- beranda ---------- */
const TOOLS = [
  ['edit', 'edit', 'Buka & Edit', 'Ubah teks, tambah teks, gambar, coretan'],
  ['merge', 'merge', 'Gabungkan PDF', 'Banyak file sekaligus, atur urutannya'],
  ['pages', 'pages', 'Susun Halaman', 'Pindah, putar, hapus, sisipkan halaman'],
  ['sign', 'sign', 'Tanda Tangan', 'Gambar, ketik, atau unggah jadi stempel'],
  ['wm', 'wm', 'Watermark', 'Teks atau logo di semua halaman'],
  ['compress', 'compress', 'Kompres', 'Perkecil ukuran file secara otomatis'],
  ['enhance', 'enhance', 'Tingkatkan Resolusi', 'Pertajam scan dan gambar buram'],
];
function renderHomeHead() {
  const h = $('.h-theme'); if (h) h.innerHTML = ic(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon');
}
async function renderHome() {
  const home = $('#home');
  let resume = '';
  const last = (() => { try { return localStorage.getItem('pdf.last'); } catch (e) { return null; } })();
  const pj = doc ? null : last ? await DB.get('projects', last).catch(() => null) : null;
  const cur = doc ? { name: doc.name, pages: doc.pages.length } : pj ? { name: pj.name, pages: pj.pages.length } : null;
  if (cur) resume = `<div class="resume"><div style="flex:1;min-width:0"><b style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(cur.name)}</b><span class="mut sm">Terakhir dikerjakan · ${cur.pages} halaman</span></div><button class="btn primary" id="resumeBtn">Lanjutkan</button></div>`;
  home.innerHTML = `<div class="h-wrap">
    <div class="h-head"><div class="logo">${ic('file')}</div><div class="brand"><b>Amatu PDF</b><small>Semua diproses di perangkat Anda</small></div><div class="sp"></div>
      <button class="ib h-theme" title="Ganti tema"></button></div>
    <div class="drop" id="drop"><h1>Letakkan file PDF di sini</h1><p>Bisa banyak file sekaligus. Semua langsung tampil, dengan daftar file dan halaman di panel kiri.</p><button class="btn primary">${ic('up')}Pilih file</button></div>
    ${resume}
    <div class="sec"><h2>Alat</h2></div>
    <div class="tools">${TOOLS.map(t => `<button class="tool" data-t="${t[0]}"><i>${ic(t[1])}</i><div><b>${t[2]}</b><span>${t[3]}</span></div></button>`).join('')}</div>
    <div class="homehist">${historyHeadHtml()}</div>
  </div>`;
  renderHomeHead();
  $('.h-theme', home).onclick = toggleTheme;
  $('#drop').onclick = async () => openFiles(await pickFiles());
  $('.tools', home).addEventListener('click', async e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const t = b.dataset.t;
    if (t === 'merge') { show('merge'); return; }
    const files = await pickFiles('application/pdf,.pdf,image/*', t !== 'edit' && t !== 'compress' && t !== 'enhance');
    if (files.length) openFiles(files, t);
  });
  const rb = $('#resumeBtn');
  if (rb) rb.onclick = async () => {
    if (doc) return show('edit');
    busy('Membuka'); try { await restoreProject(pj); } catch (e) { toast(e.message); } done();
  };
  bindHistory($('.homehist', home));
}
function goHome() { commitText(); cleanupViewer(); $('#ws').hidden = true; $('#ws').innerHTML = ''; $('#home').hidden = false; renderHome(); }

/* ---------- ruang kerja ---------- */
const RAIL = [['edit', 'edit', 'Edit'], ['pages', 'pages', 'Halaman'], ['sign', 'sign', 'Tanda tangan'], ['wm', 'wm', 'Watermark'], ['merge', 'merge', 'Gabung'], ['compress', 'compress', 'Kompres'], ['enhance', 'enhance', 'Resolusi'], ['hist', 'hist', 'Riwayat']];
function show(v) {
  commitText();
  if (!doc && !['merge', 'hist'].includes(v)) v = 'merge';
  view = v; sel = null;
  if (v !== 'edit') tool = 'select';
  $('#home').hidden = true; $('#home').innerHTML = ''; $('#ws').hidden = false;
  renderWs();
}
function renderWs() {
  const ws = $('#ws');
  ws.innerHTML = `<header class="top" id="top"></header>
    <nav class="rail">${RAIL.map(r => `${r[0] === 'hist' ? '<hr>' : ''}<button data-v="${r[0]}" class="${view === r[0] ? 'on' : ''}" ${!doc && !['merge', 'hist'].includes(r[0]) ? 'disabled' : ''}>${ic(r[1])}${r[2]}</button>`).join('')}</nav>
    <div class="main"><div class="center" id="center"></div><aside class="panel" id="panel" hidden></aside></div>`;
  $('.rail', ws).addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) show(b.dataset.v); });
  const onb = $('.rail .on', ws); if (onb && isPhone()) onb.scrollIntoView({ inline: 'center', block: 'nearest' });
  renderTop(); renderAll();
}
function renderTop() {
  const t = $('#top'); if (!t) return;
  const dark = document.documentElement.dataset.theme === 'dark', showZoom = doc && ['edit', 'sign', 'wm'].includes(view);
  t.innerHTML = `<button class="logo" id="tHome" title="Beranda">${ic('file')}</button>
    ${doc ? `<input id="docName" value="${esc(doc.name)}" spellcheck="false" aria-label="Nama dokumen"><span class="saved" id="saved">Tersimpan</span>
    <div class="sp"></div>
    <button class="ib" id="tUndo" title="Urungkan (Ctrl+Z)" ${undoStack.length ? '' : 'disabled'}>${ic('undo')}</button>
    <button class="ib" id="tRedo" title="Ulangi (Ctrl+Y)" ${redoStack.length ? '' : 'disabled'}>${ic('redo')}</button>
    ${showZoom ? `<div class="zoom"><button class="ib" id="zOut" title="Perkecil">${ic('minus')}</button><button class="val" id="zVal" title="Pas lebar">${Math.round(zoom * 100)}%</button><button class="ib" id="zIn" title="Perbesar">${ic('plus')}</button></div><button class="ib" id="tFind" title="Cari (Ctrl+F)">${ic('find')}</button>` : ''}
    <button class="ib" id="tTheme" title="Ganti tema">${ic(dark ? 'sun' : 'moon')}</button>
    <button class="btn primary" id="tSave">${ic('share')}<span id="docHide">Ekspor</span></button>`
    : `<b style="margin-left:4px">Amatu PDF</b><div class="sp"></div><button class="ib" id="tTheme" title="Ganti tema">${ic(dark ? 'sun' : 'moon')}</button>`}`;
  $('#tHome').onclick = goHome;
  $('#tTheme').onclick = toggleTheme;
  if (!doc) return;
  $('#docName').onchange = e => { doc.name = e.target.value.trim() || 'dokumen'; commit(); };
  $('#tUndo').onclick = undo; $('#tRedo').onclick = redo;
  $('#tSave').onclick = () => openSave();
  if (showZoom) {
    $('#zOut').onclick = () => setZoom(zoom / 1.2); $('#zIn').onclick = () => setZoom(zoom * 1.2);
    $('#zVal').onclick = () => { fitMode = true; applyFit(); };
    $('#tFind').onclick = openFind;
  }
}
function renderAll() {
  renderTop();
  const c = $('#center'), panel = $('#panel');
  if (!c) return;
  cleanupViewer();
  panel.hidden = true; panel.innerHTML = '';
  c.innerHTML = '';
  switch (view) {
    case 'edit': mountEditor(c); break;
    case 'sign': c.innerHTML = '<div class="props" id="props" hidden></div>'; mountViewer(c); renderSignPanel(panel); break;
    case 'wm': c.innerHTML = '<div class="props" id="props" hidden></div>'; mountViewer(c); renderWmPanel(panel); break;
    case 'pages': mountPages(c); break;
    case 'merge': mountMerge(c); break;
    case 'compress': mountOptimize(c, panel, 'compress'); break;
    case 'enhance': mountOptimize(c, panel, 'enhance'); break;
    case 'hist': mountHist(c); break;
  }
}
function mountHist(c) {
  c.innerHTML = `<div class="mg"><div class="mg-in" style="max-width:1040px">${historyHeadHtml()}</div></div>`;
  bindHistory(c);
}

/* ---------- penampil ---------- */
let keepScroll = null;   // urungkan/ulangi: posisi gulir dipertahankan
let io = null, pgEls = new Map(), renderSeq = 0, zoomT = 0;
function cleanupViewer() { cancelPlace(); closePop(); if (io) io.disconnect(); io = null; pgEls = new Map(); closeFind(); }
function mountViewer(c, withThumbs = true) {
  c.insertAdjacentHTML('beforeend', `<div class="vw" id="vw">${withThumbs ? `<aside class="side" id="side" ${panelOpen() ? '' : 'hidden'}><div class="side-h"><div id="sideNow"></div><button class="ib" id="sideX" title="Sembunyikan panel">${ic('x')}</button></div><div class="thumbs" id="thumbs"></div><button class="side-add" id="sideAdd">${ic('plus')}Tambah file</button></aside><button class="sidebtn" id="sideBtn" title="Tampilkan panel file dan halaman" ${panelOpen() ? 'hidden' : ''}>${ic('panel')}<span></span></button>` : ''}<div id="scroll"><div id="pagesWrap"></div></div></div>`);
  const wrap = $('#pagesWrap'), scroll = $('#scroll');
  io = new IntersectionObserver(es => {
    for (const e of es) {
      const el = e.target, p = doc.pages.find(x => x.id === el.dataset.pid);
      if (!p) continue;
      el._vis = e.isIntersecting;
      if (e.isIntersecting) paintPage(el, p); else dropPage(el);
    }
  }, { root: scroll, rootMargin: '900px 0px' });
  doc.pages.forEach((p, i) => {
    const el = document.createElement('div');
    el.className = 'pg'; el.dataset.pid = p.id;
    el.innerHTML = `<div class="ovHl"></div><div class="ov"></div><span class="pgnum">${i + 1}</span>`;
    wrap.append(el); pgEls.set(p.id, el);
    io.observe(el);
  });
  if (fitMode) zoom = computeFit(); else zoom = clamp(zoom, .2, 6);
  layoutPages();
  doc.pages.forEach(p => drawOverlay(p));
  bindViewer(scroll);
  if (withThumbs) {
    renderThumbs();
    $('#sideX').onclick = () => setPanel(false); $('#sideBtn').onclick = () => setPanel(true);
    $('#sideAdd').onclick = async () => { const fs = await pickFiles(); if (fs.length) insertFiles(fs, doc.pages.length); };
  }
  scroll.addEventListener('scroll', onScroll, { passive: true });
  if (withThumbs) renderProps();   // bilah selalu tampil, halaman tidak bergeser saat objek dipilih
  if (keepScroll != null) { scroll.scrollTop = keepScroll; keepScroll = null; }
  else if (curPage) requestAnimationFrame(() => gotoPage(curPage, true));
  renderTop();
}
function computeFit() {
  const s = $('#scroll'); if (!s || !doc.pages.length) return 1;
  const W = Math.max(...doc.pages.slice(0, 30).map(p => dims(p)[0]));
  return clamp((s.clientWidth - (isPhone() ? 20 : 44)) / W, .25, isPhone() ? 2 : 1.25);
}
function applyFit() { zoom = computeFit(); layoutPages(); renderTop(); }
function layoutPages() {
  for (const p of doc.pages) {
    const el = pgEls.get(p.id); if (!el) continue;
    const [W, H] = dims(p);
    el.style.width = Math.round(W * zoom) + 'px'; el.style.height = Math.round(H * zoom) + 'px';
    el.style.setProperty('--z', zoom); el.style.setProperty('--scale-factor', zoom); el.style.setProperty('--total-scale-factor', zoom);
    const ov = $('.ov', el), hl = $('.ovHl', el);
    for (const x of [ov, hl]) { x.style.width = W + 'px'; x.style.height = H + 'px'; x.style.transform = `scale(${zoom})`; }
  }
  clearTimeout(zoomT);
  zoomT = setTimeout(() => { for (const p of doc.pages) { const el = pgEls.get(p.id); if (el && el._vis) paintPage(el, p); } }, 140);
}
function setZoom(z, keep = true) {
  const s = $('#scroll'); if (!s) return;
  z = clamp(z, .2, 6); fitMode = false;
  const cx = (s.scrollLeft + s.clientWidth / 2) / (zoom || 1), cy = (s.scrollTop + s.clientHeight / 2) / (zoom || 1);
  zoom = z; layoutPages();
  if (keep) { s.scrollLeft = cx * z - s.clientWidth / 2; s.scrollTop = cy * z - s.clientHeight / 2; }
  const v = $('#zVal'); if (v) v.textContent = Math.round(z * 100) + '%';
}
function paintPage(el, p) {
  const dpr = Math.min(devicePixelRatio || 1, 2.5), [W, H] = dims(p);
  const scale = Math.min(zoom * dpr, Math.sqrt(14e6 / (W * H)));
  const key = p.src + ':' + p.idx + ':' + p.rot + ':' + scale.toFixed(3);
  if (el._key === key) { ensureTextLayer(el, p); return; }
  el._key = key;
  if (el._task) { try { el._task.cancel(); } catch (e) { } el._task = null; }
  const c = document.createElement('canvas');
  renderTo(p, c, scale, { onTask: t => { el._task = t; } }).then(() => {
    if (el._key !== key) return;
    el._task = null;
    const old = el.querySelector(':scope > canvas');
    if (old) old.replaceWith(c); else el.prepend(c);
    ensureTextLayer(el, p);
  }).catch(() => { });
}
function dropPage(el) {
  if (el._task) { try { el._task.cancel(); } catch (e) { } el._task = null; }
  const c = el.querySelector(':scope > canvas'); if (c) c.remove();
  el._key = null;
}
async function ensureTextLayer(el, p) {
  const want = view === 'edit' && tool === 'select';
  let tl = el.querySelector(':scope > .textLayer');
  if (!want) { if (tl) tl.hidden = true; return; }
  const k = p.src + ':' + p.idx + ':' + p.rot;
  if (tl && tl._k === k) { tl.hidden = false; return; }
  if (tl) tl.remove();
  if (el._tlBusy === k) return;
  el._tlBusy = k;
  try {
    const pg = await sources.get(p.src).pdf.getPage(p.idx + 1), vp = pg.getViewport({ scale: 1, rotation: (p.base + p.rot) % 360 });
    const d = document.createElement('div'); d.className = 'textLayer'; d._k = k;
    const t = new pdfjs.TextLayer({ textContentSource: pg.streamTextContent(), container: d, viewport: vp });
    await t.render();
    if (el._tlBusy !== k) return;
    d.style.width = '100%'; d.style.height = '100%';
    const old = el.querySelector(':scope > .textLayer'); if (old) old.remove();
    el.querySelector('.ovHl').after(d);
  } catch (e) { }
  el._tlBusy = null;
}
function onScroll() {
  const s = $('#scroll'); if (!s) return;
  const mid = s.scrollTop + s.clientHeight / 2;
  let best = 0, bd = 1e12;
  for (let i = 0; i < doc.pages.length; i++) {
    const el = pgEls.get(doc.pages[i].id); if (!el) continue;
    const c = el.offsetTop + el.offsetHeight / 2, d = Math.abs(c - mid);
    if (d < bd) { bd = d; best = i; }
    if (el.offsetTop > mid + 3000) break;
  }
  if (best !== curPage) { curPage = best; markThumb(); }
}
function gotoPage(i, instant) {
  const p = doc.pages[i], el = p && pgEls.get(p.id), s = $('#scroll');
  if (!el || !s) return;
  curPage = i;
  s.scrollTo({ top: el.offsetTop - 12, behavior: instant ? 'auto' : 'smooth' });
  markThumb();
}
// Panel kiri: file → halaman. Grup = halaman berurutan yang berasal dari file yang sama.
let panelPref = null;
const foldedFiles = new Set();
function panelOpen() {
  if (panelPref == null) { let v = null; try { v = localStorage.getItem('pdf.side'); } catch (e) { } panelPref = v == null ? !isPhone() : v === '1'; }
  return panelPref;
}
function setPanel(on) {
  panelPref = on; if (!isPhone()) try { localStorage.setItem('pdf.side', on ? '1' : '0'); } catch (e) { }
  const s = $('#side'), b = $('#sideBtn'); if (!s) return;
  s.hidden = !on; b.hidden = on;
  if (on) markThumb();
  if (fitMode) applyFit();
}
function fileGroups() {
  const out = [];
  doc.pages.forEach((p, i) => { const l = out[out.length - 1]; if (l && l.src === p.src) l.n++; else out.push({ src: p.src, at: i, n: 1, name: (sources.get(p.src) || {}).name || 'Dokumen' }); });
  return out;
}
function renderThumbs() {
  const t = $('#thumbs'); if (!t) return;
  const gs = fileGroups();
  t.innerHTML = gs.map((g, k) => `<section class="fg ${foldedFiles.has(g.src) ? 'fold' : ''}" data-g="${k}"><div class="fh"><button class="fold-b" data-fold="${esc(g.src)}" title="Lipat / buka">${ic('chev')}</button><button class="fn" data-i="${g.at}" title="${esc(g.name)}"><b>${esc(g.name)}</b><small>${g.n} halaman</small></button></div>
    <div class="fp">${doc.pages.slice(g.at, g.at + g.n).map((p, j) => `<a data-i="${g.at + j}"><div class="ph" style="aspect-ratio:${dims(p)[0]}/${dims(p)[1]}"></div>${j + 1}</a>`).join('')}</div></section>`).join('');
  t.onclick = e => {
    const fb = e.target.closest('[data-fold]');
    if (fb) { const id = fb.dataset.fold; if (foldedFiles.has(id)) foldedFiles.delete(id); else foldedFiles.add(id); $$('.fg', t).forEach((s, k) => s.classList.toggle('fold', foldedFiles.has(gs[k].src))); return; }
    const a = e.target.closest('[data-i]'); if (!a) return;
    gotoPage(+a.dataset.i);
    if (isPhone()) setPanel(false);
  };
  const tio = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) {
      tio.unobserve(e.target);
      const p = doc.pages[+e.target.dataset.i]; if (!p) continue;
      thumbFor(p, 260).then(u => { const ph = e.target.querySelector('.ph'); if (ph) { const im = new Image(); im.src = u; im.alt = ''; ph.replaceWith(im); } }).catch(() => { });
    }
  }, { root: t, rootMargin: '300px' });
  $$('a', t).forEach(a => tio.observe(a));
  markThumb();
}
function markThumb() {
  const t = $('#thumbs'); if (!t) return;
  const gs = fileGroups(), k = gs.findIndex(g => curPage >= g.at && curPage < g.at + g.n), g = gs[k];
  if (!g) return;
  $$('a.on, .fg.on', t).forEach(a => a.classList.remove('on'));
  const sec = t.children[k], a = t.querySelector(`a[data-i="${curPage}"]`);
  if (sec) sec.classList.add('on');
  $('#sideNow').innerHTML = `<b title="${esc(g.name)}">${esc(g.name)}</b><small>Hal. ${curPage - g.at + 1}/${g.n}${gs.length > 1 ? ` · file ${k + 1}/${gs.length}` : ''}</small>`;
  const sb = $('#sideBtn span'); if (sb) sb.textContent = (curPage + 1) + ' / ' + doc.pages.length;
  if (!a || $('#side').hidden) return;
  a.classList.add('on');
  const el = sec && sec.classList.contains('fold') ? sec : a, r = el.getBoundingClientRect(), q = t.getBoundingClientRect();
  if (r.top < q.top + 44) t.scrollTop += r.top - q.top - 52; else if (r.bottom > q.bottom) t.scrollTop += r.bottom - q.bottom + 12;
}

/* ---------- objek di halaman ---------- */
function pageById(id) { return doc.pages.find(p => p.id === id); }
function objEl(o) {
  const st = `left:${o.x}px;top:${o.y}px;${o.w != null && (o.type !== 'text' || o.fixed) ? `width:${o.w}px;` : ''}${o.h != null && o.type !== 'text' && o.type !== 'tbox' ? `height:${o.h}px;` : ''}${o.rot ? `transform:rotate(${o.rot}deg);` : ''}${o.opacity != null && o.opacity < 1 ? `opacity:${o.opacity};` : ''}`;
  const d = document.createElement('div');
  d.className = 'obj ' + o.type; d.dataset.oid = o.id; d.style.cssText = st;
  const w = o.w || 0, h = o.h || 0;
  switch (o.type) {
    case 'text':
      if (o.fixed) d.classList.add('fixed');
      d.style.font = `${o.italic ? 'italic ' : ''}${o.bold ? '700 ' : ''}${o.size}px/1.2 ${FONTS[o.font || 'helv'].css}`;
      d.style.color = o.color; d.style.textAlign = o.align || 'left'; if (o.underline) d.style.textDecoration = 'underline';
      d.textContent = o.text || '';
      break;
    case 'tbox': {
      const st2 = boxStyles(o), t = document.createElement('div');
      d.style.cssText += st2.outer; t.className = 'tbi'; t.style.cssText = st2.inner; t.dataset.ph = 'Ketik di sini'; t.textContent = o.text || '';
      d.append(t);
      break;
    }
    case 'image': { const a = assets.get(o.asset); if (a && a.vec) { const g = vecPath(a.vec, o.thick || 1); d.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${g.w} ${g.h}" preserveAspectRatio="none"><path d="${g.d}" fill="${esc(o.color || '#111827')}"/></svg>`; } else if (a) d.innerHTML = `<img src="${a.url}" alt="">`; break; }
    case 'white': d.style.background = o.fill || '#fff'; break;
    case 'hl': break;
    case 'rect': d.innerHTML = `<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${o.fill || 'none'}" stroke="${o.sw ? o.stroke : 'none'}" stroke-width="${o.sw || 0}"/></svg>`; break;
    case 'ellipse': d.innerHTML = `<svg width="${w}" height="${h}"><ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${o.fill || 'none'}" stroke="${o.sw ? o.stroke : 'none'}" stroke-width="${o.sw || 0}"/></svg>`; break;
    case 'line': case 'arrow': {
      const ax = o.ax * w, ay = o.ay * h, bx = o.bx * w, by = o.by * h, s = Math.max(8, (o.sw || 2) * 4), ang = Math.atan2(by - ay, bx - ax);
      const head = o.type === 'arrow' ? `<path d="M${bx - s * Math.cos(ang + .5)} ${by - s * Math.sin(ang + .5)} L${bx} ${by} L${bx - s * Math.cos(ang - .5)} ${by - s * Math.sin(ang - .5)}" fill="none"/>` : '';
      d.innerHTML = `<svg width="${Math.max(w, 1)}" height="${Math.max(h, 1)}" stroke="${o.stroke}" stroke-width="${o.sw || 2}" stroke-linecap="round" stroke-linejoin="round"><line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}"/>${head}</svg>`;
      break;
    }
    case 'pen': d.innerHTML = `<svg width="${Math.max(w, 1)}" height="${Math.max(h, 1)}"><path d="${penPath((o.pts || []).map(([a, b]) => [a * w, b * h]))}" fill="none" stroke="${o.stroke}" stroke-width="${o.sw || 2}" stroke-linecap="round" stroke-linejoin="round"/></svg>`; break;
    case 'mark': d.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 24 24"><path d="${MARKS[o.mark]}" fill="none" stroke="${o.stroke}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`; break;
  }
  return d;
}
function drawOverlay(p) {
  const el = pgEls.get(p.id); if (!el) return;
  if (editingEl && editingEl.p.id === p.id) return;   // jangan membongkar kotak yang sedang diketik
  const ov = $('.ov', el), hl = $('.ovHl', el);
  ov.innerHTML = ''; hl.innerHTML = '';
  ov.className = 'ov' + (view === 'edit' && DRAW_TOOLS.has(tool) ? ' draw' : '') + (view === 'edit' && tool === 'textedit' ? ' edit' : '');
  for (const o of p.objs) {
    if (o.cover) { const c = document.createElement('div'); c.className = 'cov'; c.style.cssText = `left:${o.cover.x}px;top:${o.cover.y}px;width:${o.cover.w}px;height:${o.cover.h}px;background:${o.cover.color}`; ov.append(c); }
    if (o.type === 'hl') { const v = document.createElement('div'); v.style.cssText = `left:${o.x}px;top:${o.y}px;width:${o.w}px;height:${o.h}px;background:${o.fill};opacity:${o.opacity == null ? 1 : o.opacity}${o.rot ? `;transform:rotate(${o.rot}deg)` : ''}`; hl.append(v); }
    ov.append(objEl(o));
  }
  if (doc.wm && wmApplies(doc.wm, doc.pages.indexOf(p), doc.pages.length)) drawWmPreview(ov, p);
  if (view === 'edit' && tool === 'textedit') drawRuns(ov, p);
  if (findState) drawHits(ov, p);
  if (sel && sel.pid === p.id) {
    const o = p.objs.find(x => x.id === sel.oid);
    if (o) ov.append(selectionBox(o));
  }
}
function selectionBox(o) {
  const b = document.createElement('div'); b.className = 'selbox';
  const w = Math.max(o.w || 0, 2), h = Math.max(o.h || 0, 2);
  b.style.cssText = `left:${o.x}px;top:${o.y}px;width:${w}px;height:${h}px;${o.rot ? `transform:rotate(${o.rot}deg);` : ''}`;
  const hs = [['nw', -1, -1, 0, 0], ['n', 0, -1, 50, 0], ['ne', 1, -1, 100, 0], ['e', 1, 0, 100, 50], ['se', 1, 1, 100, 100], ['s', 0, 1, 50, 100], ['sw', -1, 1, 0, 100], ['w', -1, 0, 0, 50]];
  const text = o.type === 'text', lock = o.type === 'image' || o.type === 'mark';
  let html = '';
  for (const [n, hx, hy, l, t] of hs) {
    if (lock && (!hx || !hy)) continue;
    if (text && !hx) continue;
    html += `<div class="hd" data-hd="${n}" data-hx="${hx}" data-hy="${hy}" style="left:${l}%;top:${t}%;cursor:${n}-resize"></div>`;
  }
  html += '<div class="selline"></div><div class="hd rot" data-hd="rot" style="left:50%;top:calc(-22px / var(--z))"></div>';
  b.innerHTML = html;
  return b;
}
const refreshAllOverlays = () => doc.pages.forEach(drawOverlay);
// kotak teks kosong yang ditinggalkan tidak disisakan di halaman
function dropEmpty(keepId) {
  const s = selected(); if (!s || s.o.type !== 'tbox' || s.o.id === keepId || (s.o.text || '').trim() || s.o.fill || s.o.sw) return;
  s.p.objs = s.p.objs.filter(x => x !== s.o); commit();
}
function selectObj(pid, oid) {
  if (sel) dropEmpty(oid);
  const prev = sel && sel.pid;
  sel = oid ? { pid, oid } : null;
  if (prev && prev !== pid) { const q = pageById(prev); if (q) drawOverlay(q); }
  const p = pageById(pid); if (p) drawOverlay(p);
  renderProps();
}
const selected = () => { if (!sel) return null; const p = pageById(sel.pid), o = p && p.objs.find(x => x.id === sel.oid); return o ? { p, o } : null; };
function measureText(o) {
  const probe = objEl(o); probe.style.visibility = 'hidden'; probe.style.left = '0'; probe.style.top = '0'; probe.style.transform = 'none';
  (document.querySelector('.ov') || document.body).append(probe);
  o.h = Math.ceil(probe.offsetHeight) || Math.ceil(o.size * 1.2);
  if (o.type !== 'tbox' && !o.fixed) o.w = Math.ceil(probe.offsetWidth) + 1;
  probe.remove();
}
function addObject(p, o, opts = {}) {
  o.id = uid(); p.objs.push(o);
  if (o.type === 'text' || o.type === 'tbox') measureText(o);
  drawOverlay(p);
  if (opts.select !== false) selectObj(p.id, o.id);
  if (!opts.noCommit) commit();
  return o;
}

/* ---------- alat editor ---------- */
const DRAW_TOOLS = new Set(['text', 'pen', 'hl', 'rect', 'ellipse', 'line', 'arrow', 'white', 'check', 'cross', 'date']);
const TOOLBAR = [['select', 'select', 'Pilih'], ['textedit', 'textedit', 'Ubah teks'], ['text', 'tbox', 'Kotak teks'], ['sig', 'sign', 'Tanda tangan'], ['image', 'image', 'Gambar'], ['-'], ['pen', 'pen', 'Coret'], ['hl', 'hl', 'Stabilo'], ['rect', 'rect', 'Kotak'], ['ellipse', 'ellipse', 'Lingkaran'], ['line', 'line', 'Garis'], ['arrow', 'arrow', 'Panah'], ['-'], ['white', 'white', 'Tutup'], ['check', 'check', 'Centang'], ['cross', 'cross', 'Silang'], ['date', 'date', 'Tanggal']];
function mountEditor(c) {
  c.innerHTML = `<div class="strip" id="strip">${TOOLBAR.map(t => t[0] === '-' ? '<span class="sepv"></span>' : `<button class="tb ${tool === t[0] ? 'on' : ''}" data-tool="${t[0]}">${ic(t[1])}${t[2]}</button>`).join('')}</div><div class="props" id="props" hidden></div>`;
  $('#strip').addEventListener('click', e => {
    const b = e.target.closest('[data-tool]'); if (!b) return;
    const t = b.dataset.tool;
    if (t === 'image') { pickFiles('image/*', false).then(fs => { if (fs[0]) addImageObject(fs[0]); }); return; }
    if (t === 'sig') return openSigMenu(b);
    setTool(t);
  });
  mountViewer(c);
  renderProps();
}
function setTool(t) {
  commitText(); cancelPlace(); dropEmpty();
  tool = t; sel = null;
  $$('#strip .tb').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  refreshAllOverlays();
  doc.pages.forEach(p => { const el = pgEls.get(p.id); if (el && el._vis) ensureTextLayer(el, p); });
  renderProps();
}
function bindViewer(scroll) {
  scroll.addEventListener('pointerdown', onPointerDown);
  // tanpa ini klik di halaman merebut fokus dari kotak teks yang baru dibuka
  scroll.addEventListener('mousedown', e => { if (noMouseDown && (e.target.closest('.ov') || e.target.closest('.obj'))) e.preventDefault(); });
  scroll.addEventListener('contextmenu', e => {
    const oe = e.target.closest('.obj'), pg = oe && oe.closest('.pg');
    if (placing) { e.preventDefault(); return cancelPlace(); }
    if (!pg || (editingEl && e.target.closest('[contenteditable]'))) return;
    e.preventDefault();
    const p = pageById(pg.dataset.pid), o = p.objs.find(x => x.id === oe.dataset.oid); if (!o) return;
    if (editingEl) commitText(true);
    selectObj(p.id, o.id); objMenu(p, o, e.clientX, e.clientY);
  });
  scroll.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom(zoom * Math.exp(-e.deltaY * .0035));
    renderTop();
  }, { passive: false });
  // cubit dua jari untuk zoom
  let pinch = null;
  scroll.addEventListener('touchstart', e => { if (e.touches.length === 2) { pinch = { d: dist2(e.touches), z: zoom }; } }, { passive: true });
  scroll.addEventListener('touchmove', e => { if (pinch && e.touches.length === 2) { e.preventDefault(); setZoom(pinch.z * dist2(e.touches) / pinch.d); } }, { passive: false });
  scroll.addEventListener('touchend', e => { if (e.touches.length < 2) pinch = null; }, { passive: true });
}
const dist2 = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
function ptAt(pgEl, e) { const r = pgEl.getBoundingClientRect(); return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom }; }
function track(move, up) {
  const m = e => move(e), u = e => { removeEventListener('pointermove', m); removeEventListener('pointerup', u); removeEventListener('pointercancel', u); up(e); };
  addEventListener('pointermove', m); addEventListener('pointerup', u); addEventListener('pointercancel', u);
}
let noMouseDown = false;
function onPointerDown(e) {
  if (e.button > 0) return;
  noMouseDown = !e.target.closest('.textLayer') && !e.target.closest('[contenteditable]');
  const pgEl = e.target.closest('.pg');
  if (placing) { noMouseDown = true; return dropSignature(e, pgEl); }
  if (editingEl && !e.target.closest('[contenteditable]')) commitText(!!(e.target.closest('.obj') || e.target.closest('.hd')));
  if (e.target.closest('[contenteditable]')) return;
  const hd = e.target.closest('.hd');
  if (hd) return startHandle(e, hd, pgEl);
  const runEl = e.target.closest('.run');
  if (runEl) { e.preventDefault(); const pr = pageById(pgEl.dataset.pid), ri = +runEl.dataset.run; track(() => { }, () => startRunEdit(pr, ri, runEl._run)); return; }
  const drawing = view === 'edit' && DRAW_TOOLS.has(tool);
  if (drawing && pgEl) { e.preventDefault(); return startDraw(e, pgEl); }
  const oe = e.target.closest('.obj');
  if (oe && pgEl) { e.preventDefault(); return startMove(e, oe, pgEl); }
  if (sel) selectObj(sel.pid, null);
}
let lastTap = { id: '', t: 0 };
const pageAt = (x, y) => { const el = document.elementsFromPoint(x, y).find(n => n.classList && n.classList.contains('pg')); return el ? pageById(el.dataset.pid) : null; };
function startMove(e, oe, pgEl) {
  let p = pageById(pgEl.dataset.pid);
  const o = p.objs.find(x => x.id === oe.dataset.oid);
  if (!o) return;
  const inText = o.type === 'tbox' && !!e.target.closest('.tbi'), start = { x: e.clientX, y: e.clientY };
  selectObj(p.id, o.id);
  const s = ptAt(pgEl, e), off = { x: s.x - o.x, y: s.y - o.y }, sc = $('#scroll');
  let moved = false, last = e, vy = 0, raf = 0;
  const apply = () => {
    const q = o.cover ? null : pageAt(last.clientX, last.clientY);
    if (q && q !== p) {   // pindah ke halaman (atau file) lain
      const old = p; old.objs = old.objs.filter(x => x !== o); p = q; p.objs.push(o); sel = { pid: p.id, oid: o.id }; drawOverlay(old);
    }
    const m = ptAt(pgEls.get(p.id), last), [W, H] = dims(p), box = o.type === 'tbox';
    let x = m.x - off.x, y = m.y - off.y;
    if (box) {
      const sn = 5 / zoom;
      if (Math.abs(x + o.w / 2 - W / 2) < sn) x = (W - o.w) / 2;
      if (Math.abs(y + o.h / 2 - H / 2) < sn) y = (H - o.h) / 2;
      o.x = clamp(x, 0, Math.max(0, W - o.w)); o.y = clamp(y, 0, Math.max(0, H - o.h));
    } else { o.x = clamp(x, -(o.w || 0) * .8, W - 4); o.y = clamp(y, -(o.h || 0) * .8, H - 4); }
    drawOverlay(p);
  };
  // pointer ditahan di tepi atas/bawah: gulir terus agar objek bisa dibawa ke halaman mana pun
  const roll = () => { raf = 0; if (!vy) return; sc.scrollTop += vy; apply(); raf = requestAnimationFrame(roll); };
  track(ev => {
    if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 3) return;
    moved = true; last = ev; closePop();
    const r = sc.getBoundingClientRect();
    vy = ev.clientY < r.top + 30 ? -12 : ev.clientY > r.bottom - 30 ? 12 : 0;
    if (vy && !raf) raf = requestAnimationFrame(roll);
    apply();
  }, ev => {
    vy = 0; cancelAnimationFrame(raf);
    if (moved) { lastTap.id = ''; commit(); return; }
    if (ev.type === 'pointercancel') return;
    if (inText) return startTextEdit(p, o.id, { at: start });
    const now = performance.now(), dbl = lastTap.id === o.id && now - lastTap.t < 450;
    lastTap = dbl ? { id: '', t: 0 } : { id: o.id, t: now };
    if (!dbl) return;
    if (o.type === 'text' || o.type === 'tbox') startTextEdit(p, o.id);
    else if (o.isSig) sigStylePop(p, o);
  });
}
// klik kanan pada objek
function objMenu(p, o, x, y) {
  if (o.isSig) return sigStylePop(p, o);
  if (o.type === 'tbox') return boxPop(p, o);
  popMenu(x, y, [
    ...(o.type === 'text' ? [{ icon: 'edit', label: 'Edit teks', run: () => startTextEdit(p, o.id) }] : []),
    { icon: 'dup', label: 'Duplikat', run: () => objAction('dup') },
    { icon: 'front', label: 'Ke depan', run: () => objAction('front') },
    { icon: 'back', label: 'Ke belakang', run: () => objAction('back') },
    { icon: 'trash', label: 'Hapus', run: () => objAction('del') },
  ]);
}
function objBox(p, o) {
  const el = pgEls.get(p.id), oe = el && $(`.obj[data-oid="${o.id}"]`, el);
  return oe ? oe.getBoundingClientRect() : { left: innerWidth / 2 - 120, top: 120, bottom: 140 };
}
function boxPop(p, o) {
  const sw = o.sw || 0, pad = o.pad == null ? 4 : o.pad, chip = (k, v, l, on) => `<button class="chip ${on ? 'on' : ''}" data-k="${k}" data-v="${v}">${l}</button>`;
  const fills = ['#ffffff', '#fef9c3', '#dcfce7', '#dbeafe', '#fee2e2'];
  const m = popPanel(objBox(p, o), `<button class="popx" data-a="edit">${ic('edit')}Edit teks</button>
    <label class="lbl">Warna isian</label><div class="row">${chip('fill', '', 'Transparan', !o.fill)}${fills.map(c => `<button class="swatch ${o.fill === c ? 'on' : ''}" data-k="fill" data-v="${c}" style="background:${c}"></button>`).join('')}<input type="color" data-c="fill" value="${o.fill || '#ffffff'}" title="Warna lain"></div>
    <label class="lbl">Garis tepi</label><div class="row">${chip('sw', 0, 'Tanpa garis', !sw)}${[1, 2, 3].map(n => chip('sw', n, n + ' px', sw === n)).join('')}<input type="color" data-c="stroke" value="${o.stroke || '#000000'}" title="Warna garis"></div>
    <label class="lbl">Jarak tepi dalam</label><div class="row">${chip('pad', 1, 'Rapat', pad === 1)}${chip('pad', 4, 'Normal', pad === 4)}${chip('pad', 10, 'Lega', pad === 10)}</div>
    <label class="lbl">Posisi di halaman</label><div class="row"><button class="chip" data-a="cx">Tengah mendatar</button><button class="chip" data-a="cy">Tengah tegak</button></div>
    <div class="pop-f"><button class="btn sm" data-a="dup">${ic('dup')}Duplikat</button><button class="btn sm" data-a="front" title="Ke depan">${ic('front')}</button><button class="btn sm" data-a="back" title="Ke belakang">${ic('back')}</button><button class="btn sm danger" data-a="del">${ic('trash')}Hapus</button></div>`, 'w300');
  const set = (k, v, fin) => { o[k] = v; if (k === 'stroke' && !o.sw) o.sw = 1; measureText(o); drawOverlay(p); if (fin) commit(); };
  m.oninput = e => { if (e.target.dataset.c) set(e.target.dataset.c, e.target.value); };
  m.onchange = e => { if (e.target.dataset.c) { set(e.target.dataset.c, e.target.value, true); boxPop(p, o); renderProps(); } };
  m.onclick = e => {
    const k = e.target.closest('[data-k]'), a = e.target.closest('[data-a]'), [W, H] = dims(p);
    if (k) { set(k.dataset.k, k.dataset.k === 'fill' ? k.dataset.v : +k.dataset.v, true); boxPop(p, o); renderProps(); return; }
    if (!a) return;
    if (a.dataset.a === 'cx' || a.dataset.a === 'cy') { if (a.dataset.a === 'cx') o.x = (W - o.w) / 2; else o.y = (H - o.h) / 2; drawOverlay(p); commit(); return; }
    closePop();
    if (a.dataset.a === 'edit') startTextEdit(p, o.id); else objAction(a.dataset.a);
  };
}
function startHandle(e, hd, pgEl) {
  e.preventDefault(); e.stopPropagation();
  const p = pageById(pgEl.dataset.pid), o = p.objs.find(x => x.id === sel.oid);
  if (!o) return;
  const s = ptAt(pgEl, e), st = { x: o.x, y: o.y, w: o.w, h: o.h, rot: o.rot || 0, size: o.size, hmin: o.hmin || 0 };
  closePop();
  if (hd.dataset.hd === 'rot') {
    const cx = st.x + st.w / 2, cy = st.y + st.h / 2;
    track(ev => {
      const q = ptAt(pgEl, ev); let a = Math.atan2(q.x - cx, cy - q.y) * 180 / Math.PI;
      if (!ev.shiftKey) { const n = Math.round(a / 15) * 15; if (Math.abs(n - a) < 3) a = n; }
      o.rot = Math.round((a + 360) % 360); drawOverlay(p);
    }, () => { commit(); renderProps(); });
    return;
  }
  const hx = +hd.dataset.hx, hy = +hd.dataset.hy, a = st.rot * Math.PI / 180, c = Math.cos(a), si = Math.sin(a);
  const keep = o.type === 'image' || o.type === 'mark' || (o.type === 'text' && hx && hy);
  track(ev => {
    const q = ptAt(pgEl, ev), wx = q.x - s.x, wy = q.y - s.y;
    const dx = wx * c + wy * si, dy = -wx * si + wy * c;
    let w = Math.max(6, st.w + hx * dx), h = Math.max(o.type === 'text' ? 4 : (o.type === 'line' || o.type === 'arrow' ? 0 : 4), st.h + hy * dy);
    if (keep) { const k = Math.max(.05, hx && hy ? Math.max(w / st.w, h / st.h) : w / st.w); w = st.w * k; h = st.h * k; }
    if (o.type === 'text') {
      if (hx && hy) { o.size = clamp(st.size * (w / st.w), 4, 400); o.fixed = o.fixed || false; }
      else { o.fixed = true; }
    }
    if (o.type === 'tbox') {   // lebar kotak bebas, tinggi mengikuti isi
      o.w = w = hx ? Math.max(o.size * 1.5 + 14, w) : st.w; o.hmin = hy ? h : st.hmin; measureText(o); h = o.h;
    }
    const cxL = hx * (w - st.w) / 2, cyL = hy * (h - st.h) / 2;
    const cx = st.x + st.w / 2 + cxL * c - cyL * si, cy = st.y + st.h / 2 + cxL * si + cyL * c;
    o.w = w; o.h = h; o.x = cx - w / 2; o.y = cy - h / 2;
    if (o.type === 'text') { measureText(o); }
    drawOverlay(p);
  }, () => { commit(); renderProps(); });
}
function startDraw(e, pgEl) {
  const p = pageById(pgEl.dataset.pid), s = ptAt(pgEl, e), t = tool;
  if (t === 'text') {
    // klik = kotak ukuran standar; seret = lebar kotak sesuai tarikan
    const band = document.createElement('div'), [W, H] = dims(p), d = defaults.text; band.className = 'band';
    let q = s;
    track(ev => { q = ptAt(pgEl, ev); band.style.cssText = `left:${Math.min(s.x, q.x)}px;top:${Math.min(s.y, q.y)}px;width:${Math.abs(q.x - s.x)}px;height:${Math.abs(q.y - s.y)}px`; if (!band.isConnected) $('.ov', pgEl).append(band); }, ev => {
      band.remove(); if (ev.type === 'pointercancel') return;
      const drag = Math.abs(q.x - s.x) > 24, w = Math.min(W - 8, drag ? Math.abs(q.x - s.x) : 200), hmin = drag ? Math.abs(q.y - s.y) : 0;
      setToolQuiet();
      const o = addObject(p, { type: 'tbox', x: clamp(drag ? Math.min(s.x, q.x) : s.x - 6, 0, W - w), y: clamp(drag ? Math.min(s.y, q.y) : s.y - d.size * .6 - 4, 0, H - d.size * 2), w, hmin, text: '', ...d, fill: '', sw: 0, stroke: '#000000', pad: 4 }, { noCommit: true });
      startTextEdit(p, o.id);
    });
    return;
  }
  if (t === 'check' || t === 'cross') {
    addObject(p, { type: 'mark', mark: t, x: s.x - 9, y: s.y - 9, w: 18, h: 18, stroke: t === 'check' ? '#067647' : '#d92d20' });
    return;
  }
  if (t === 'date') {
    const txt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
    const d = defaults.text;
    addObject(p, { type: 'text', x: s.x, y: s.y - d.size * .6, text: txt, ...d });
    setToolQuiet();
    return;
  }
  if (t === 'pen') {
    const raw = [[s.x, s.y]], o = { type: 'pen', id: uid(), x: s.x, y: s.y, w: 1, h: 1, pts: [[0, 0]], ...defaults.pen };
    p.objs.push(o);
    track(ev => {
      const list = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
      for (const c of (list.length ? list : [ev])) {
        const q = ptAt(pgEl, c), l = raw[raw.length - 1];
        if (Math.hypot(q.x - l[0], q.y - l[1]) * zoom > 1.2) raw.push([q.x, q.y]);
      }
      fitPen(o, raw); drawOverlay(p);
    }, () => { if (raw.length < 2) { raw.push([s.x + .5, s.y + .5]); } fitPen(o, raw); drawOverlay(p); commit(); });
    return;
  }
  // kotak/garis ditarik
  const isLine = t === 'line' || t === 'arrow';
  const base = t === 'hl' ? { type: 'hl', ...defaults.hl } : t === 'white' ? { type: 'white', fill: '#ffffff' } : { type: t, stroke: defaults.shape.stroke, fill: isLine ? undefined : defaults.shape.fill, sw: defaults.shape.sw };
  const o = { ...base, id: uid(), x: s.x, y: s.y, w: 0, h: 0, ...(isLine ? { ax: 0, ay: 0, bx: 1, by: 1 } : {}) };
  p.objs.push(o);
  track(ev => {
    const q = ptAt(pgEl, ev);
    o.x = Math.min(s.x, q.x); o.y = Math.min(s.y, q.y); o.w = Math.abs(q.x - s.x); o.h = Math.abs(q.y - s.y);
    if (isLine) { o.ax = q.x >= s.x ? 0 : 1; o.bx = 1 - o.ax; o.ay = q.y >= s.y ? 0 : 1; o.by = 1 - o.ay; }
    drawOverlay(p);
  }, () => {
    if (o.w < 3 && o.h < 3) {
      if (isLine) { o.w = 80; o.h = 0; o.ax = 0; o.ay = 0; o.bx = 1; o.by = 0; }
      else if (t === 'hl') { o.w = 120; o.h = 16; o.y -= 8; }
      else { o.w = 100; o.h = 60; o.x -= 50; o.y -= 30; }
    }
    sel = { pid: p.id, oid: o.id };
    drawOverlay(p); commit(); setToolQuiet();
    renderProps();
  });
}
function setToolQuiet() {
  tool = 'select';
  $$('#strip .tb').forEach(b => b.classList.toggle('on', b.dataset.tool === 'select'));
  const s = sel; refreshAllOverlays(); sel = s;
  doc.pages.forEach(p => { const el = pgEls.get(p.id); if (el && el._vis) ensureTextLayer(el, p); });
}
function fitPen(o, raw) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of raw) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  o.x = x0; o.y = y0; o.w = Math.max(x1 - x0, .5); o.h = Math.max(y1 - y0, .5);
  o.pts = raw.map(([x, y]) => [+((x - x0) / o.w).toFixed(4), +((y - y0) / o.h).toFixed(4)]);
}
function startTextEdit(p, oid, opt = {}) {
  const el = pgEls.get(p.id); if (!el) return;
  if (editingEl) { if (editingEl.oid === oid) return; commitText(); }
  sel = { pid: p.id, oid }; drawOverlay(p);
  const wrap = $(`.obj[data-oid="${oid}"]`, el); if (!wrap) return;
  const oe = $('.tbi', wrap) || wrap;
  const box = $('.selbox', el); if (box) box.remove();
  oe.setAttribute('contenteditable', 'plaintext-only');
  if (oe.contentEditable !== 'plaintext-only') oe.setAttribute('contenteditable', 'true');
  oe.spellcheck = false;
  wrap.classList.add('typing');
  editingEl = { oe, wrap, p, oid };
  oe.focus({ preventScroll: true });
  let r = null;
  if (opt.at) {   // kursor tepat di huruf yang diklik
    try { if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(opt.at.x, opt.at.y); else { const c = document.caretPositionFromPoint(opt.at.x, opt.at.y); r = document.createRange(); r.setStart(c.offsetNode, c.offset); } } catch (e) { r = null; }
    if (r && !oe.contains(r.startContainer)) r = null;
  }
  if (!r) { r = document.createRange(); r.selectNodeContents(oe); r.collapse(false); }
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  oe.addEventListener('input', () => { if (!oe.innerText.replace(/\n/g, '') && oe.innerText.length < 2) oe.textContent = ''; });
  oe.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Escape') { ev.preventDefault(); commitText(); } if ((ev.ctrlKey || ev.metaKey) && 'biu'.includes(ev.key.toLowerCase())) { ev.preventDefault(); const k = { b: 'bold', i: 'italic', u: 'underline' }[ev.key.toLowerCase()], c = selected(); if (c) { applyProp(k, !c.o[k], true); renderProps(); } } });
  renderProps();
}
const typedText = oe => oe.innerText.replace(/\u00a0/g, ' ').replace(/\t/g, '    ').replace(/\n$/, '');
function commitText(keepEmpty) {
  if (!editingEl) return;
  const { oe, p, oid } = editingEl; editingEl = null;
  const o = p.objs.find(x => x.id === oid);
  if (!o) return;
  o.text = typedText(oe);
  oe.removeAttribute('contenteditable');
  const keep = o.cover || (o.type === 'tbox' && (keepEmpty || o.fill || o.sw));
  if (!o.text.trim() && !keep) { p.objs = p.objs.filter(x => x.id !== oid); sel = null; }
  else measureText(o);
  if (pgEls.has(p.id)) drawOverlay(p);
  commit();
  renderProps();
}
async function addImageObject(file, e) {
  try {
    const a = await newAsset(file), p = pageUnder(e) || doc.pages[curPage] || doc.pages[0], [W, H] = dims(p);
    const k = Math.min(W * .5 / a.w, H * .4 / a.h, 1), w = a.w * k, h = a.h * k;
    let x = (W - w) / 2, y = (H - h) / 2;
    if (e && e.clientX != null) { const el = pgEls.get(p.id), r = el.getBoundingClientRect(); x = (e.clientX - r.left) / zoom - w / 2; y = (e.clientY - r.top) / zoom - h / 2; }
    addObject(p, { type: 'image', asset: a.id, x, y, w, h });
  } catch (err) { toast('Gambar tidak bisa dibaca'); }
}
function pageUnder(e) {
  if (!e || e.clientX == null) return null;
  const el = document.elementFromPoint(e.clientX, e.clientY), pg = el && el.closest('.pg');
  return pg ? pageById(pg.dataset.pid) : null;
}

/* ---------- ubah teks yang sudah ada ---------- */
const runsCache = new Map(), inkCache = new Map();
async function getRuns(p) {
  const key = p.src + ':' + p.idx + ':' + p.rot;
  if (runsCache.has(key)) return runsCache.get(key);
  const pr = (async () => {
    const pg = await sources.get(p.src).pdf.getPage(p.idx + 1), vp = pg.getViewport({ scale: 1, rotation: (p.base + p.rot) % 360 });
    await pg.getOperatorList();
    const tc = await pg.getTextContent(), runs = [];
    let cur = null;
    for (const it of tc.items) {
      if (typeof it.str !== 'string') continue;
      const t = pdfjs.Util.transform(vp.transform, it.transform), size = Math.hypot(t[2], t[3]);
      if (!size || Math.abs(t[1]) > .02 * size || t[0] <= 0) { cur = null; continue; }
      const x = t[4], y = t[5], w = it.width || 0;
      if (!it.str.trim()) { if (cur && Math.abs(y - cur.y) < size * .3) { cur.ws = (cur.ws || 0) + w; } continue; }
      const gap = cur ? x - (cur.x + cur.w) : 0;
      if (cur && Math.abs(y - cur.y) < size * .25 && Math.abs(size - cur.size) < size * .15 && gap > -size * .4 && gap < size * 1.1) {
        cur.str += (gap > size * .14 || cur.ws > size * .1 ? ' ' : '') + it.str; cur.w = x + w - cur.x; cur.ws = 0;
      } else {
        cur = { str: it.str, x, y, w, size, fontName: it.fontName, ws: 0 };
        runs.push(cur);
      }
    }
    for (const r of runs) {
      let name = '', f = null;
      try { if (pg.commonObjs.has(r.fontName)) f = pg.commonObjs.get(r.fontName); } catch (e) { }
      if (f) name = f.name || '';
      const st = tc.styles[r.fontName] || {}, fam = st.fontFamily || '';
      r.bold = /bold|black|heavy|semibold|demi/i.test(name) || !!(f && (f.bold || f.black));
      r.italic = /italic|oblique/i.test(name) || !!(f && f.italic);
      r.font = /cour|mono|consol|menlo/i.test(name) || (f && f.isMonospace) || /monospace/.test(fam) ? 'cour'
        : (/times|serif|georgia|garamond|cambria|minion|palatino|book/i.test(name) && !/sans/i.test(name)) || (f && f.isSerifFont) || (/^serif/.test(fam)) ? 'times' : 'helv';
      r.key = Math.round(r.x) + '_' + Math.round(r.y);
    }
    return runs;
  })();
  runsCache.set(key, pr);
  return pr;
}
function drawRuns(ov, p) {
  getRuns(p).then(runs => {
    if (tool !== 'textedit' || view !== 'edit') return;
    $$('.run', ov).forEach(x => x.remove());
    const done = new Set(p.objs.filter(o => o.runKey).map(o => o.runKey));
    runs.forEach((r, i) => {
      if (done.has(r.key)) return;
      const d = document.createElement('div'); d.className = 'run'; d.dataset.run = i; d.title = 'Klik untuk mengubah';
      d.style.cssText = `left:${r.x - 1}px;top:${r.y - r.size * .86}px;width:${r.w + 2}px;height:${r.size * 1.14}px`;
      d._run = r;
      ov.append(d);
    });
  }).catch(() => { });
}
async function pageInkCanvas(p) {
  const key = p.src + ':' + p.idx + ':' + p.rot;
  if (inkCache.has(key)) return inkCache.get(key);
  const c = document.createElement('canvas');
  const pr = renderTo(p, c, 3).then(() => c);
  inkCache.set(key, pr);
  if (inkCache.size > 6) inkCache.delete(inkCache.keys().next().value);
  return pr;
}
function sampleInk(c, r, k) {
  // warna latar = tersering di tepi kotak; warna tinta = piksel paling jauh dari latar
  const x0 = Math.max(0, Math.floor((r.x - 1) * k)), y0 = Math.max(0, Math.floor((r.y - r.size * .86) * k)), w = Math.min(c.width - x0, Math.ceil((r.w + 2) * k)), h = Math.min(c.height - y0, Math.ceil(r.size * 1.14 * k));
  if (w <= 0 || h <= 0) return { bg: '#ffffff', ink: '#000000' };
  const d = c.getContext('2d').getImageData(x0, y0, w, h).data, hist = new Map();
  const add = o => { const q = (d[o] >> 3) << 10 | (d[o + 1] >> 3) << 5 | (d[o + 2] >> 3); const e = hist.get(q) || { n: 0, r: 0, g: 0, b: 0 }; e.n++; e.r += d[o]; e.g += d[o + 1]; e.b += d[o + 2]; hist.set(q, e); };
  for (let i = 0; i < w; i++) { add(i * 4); add(((h - 1) * w + i) * 4); }
  for (let j = 0; j < h; j++) { add(j * w * 4); add((j * w + w - 1) * 4); }
  let best = null; for (const e of hist.values()) if (!best || e.n > best.n) best = e;
  const bg = [best.r / best.n, best.g / best.n, best.b / best.n];
  let far = 0, ink = [0, 0, 0];
  for (let o = 0; o < d.length; o += 4) {
    const dv = Math.abs(d[o] - bg[0]) + Math.abs(d[o + 1] - bg[1]) + Math.abs(d[o + 2] - bg[2]);
    if (dv > far) { far = dv; ink = [d[o], d[o + 1], d[o + 2]]; }
  }
  const hx = a => '#' + a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  return { bg: hx(bg), ink: hx(ink) };
}
function startRunEdit(p, i, run) {
  const go = r => {
    const f = FONTS[r.font], size = +r.size.toFixed(2), el = pgEls.get(p.id), vis = el && el.querySelector(':scope > canvas');
    const q = vis ? sampleInk(vis, r, vis.width / dims(p)[0]) : { bg: '#ffffff', ink: '#000000' };
    const o = addObject(p, {
      type: 'text', text: r.str, font: r.font, bold: r.bold, italic: r.italic, size, color: q.ink, align: 'left', runKey: r.key,
      x: r.x, y: r.y - f.base * size,
      cover: { x: r.x - 1, y: r.y - size * .88, w: r.w + 2, h: size * 1.16, color: q.bg },
    }, { noCommit: true });
    startTextEdit(p, o.id);
    // warna dipastikan dari gambar beresolusi tinggi (huruf tipis tampak pudar saat zoom kecil)
    pageInkCanvas(p).then(c => {
      const z = sampleInk(c, r, 3);
      o.color = z.ink; o.cover.color = z.bg;
      const pg = pgEls.get(p.id); if (!pg) return;
      if (editingEl && editingEl.oid === o.id) {
        editingEl.oe.style.color = z.ink;
        const cov = [...pg.querySelectorAll('.cov')].pop(); if (cov) cov.style.background = z.bg;
      } else { drawOverlay(p); commit(); }
    }).catch(() => { });
  };
  if (run) return go(run);
  getRuns(p).then(rs => { if (rs[i]) go(rs[i]); });
}

/* ---------- bilah properti ---------- */
function renderProps() {
  const bar = $('#props'); if (!bar) return;
  const s = selected();
  let o = s && s.o, t = o ? o.type : tool;
  if (!o && !['text', 'pen', 'hl', 'rect', 'ellipse', 'line', 'arrow', 'date'].includes(tool)) { bar.hidden = false; bar.innerHTML = `<span class="pl">${tool === 'textedit' ? 'Klik baris teks pada halaman untuk mengubahnya. Huruf dicocokkan otomatis.' : 'Pilih objek di halaman untuk mengatur gayanya.'}</span>`; return; }
  const src = o || (t === 'text' || t === 'date' ? defaults.text : t === 'pen' ? defaults.pen : t === 'hl' ? defaults.hl : defaults.shape);
  let h = '';
  if (o && o.isSig) h += sigStyleHtml(o);
  else if (t === 'text' || t === 'date' || t === 'tbox') {
    h += `<select class="inp" data-p="font">${Object.entries(FONTS).map(([k, f]) => `<option value="${k}" ${src.font === k ? 'selected' : ''}>${f.label}</option>`).join('')}</select>
      <input class="inp" type="number" data-p="size" min="4" max="400" step="0.5" value="${+src.size}" style="width:66px" aria-label="Ukuran huruf">
      <button class="ib ${src.bold ? 'on' : ''}" data-tog="bold" title="Tebal">${ic('bold')}</button><button class="ib ${src.italic ? 'on' : ''}" data-tog="italic" title="Miring">${ic('italic')}</button><button class="ib ${src.underline ? 'on' : ''}" data-tog="underline" title="Garis bawah">${ic('underline')}</button>
      <span class="sepv"></span><button class="ib ${(src.align || 'left') === 'left' ? 'on' : ''}" data-al="left">${ic('left')}</button><button class="ib ${src.align === 'center' ? 'on' : ''}" data-al="center">${ic('center')}</button><button class="ib ${src.align === 'right' ? 'on' : ''}" data-al="right">${ic('right')}</button>
      <span class="sepv"></span><input type="color" data-p="color" value="${src.color || '#000000'}" title="Warna huruf">`;
    if (t === 'tbox') h += `<button class="btn sm ghost" data-a="boxpop">${ic('tbox')}Kotak</button>`;
  } else if (t === 'hl') {
    h += `<span class="pl">Warna</span>${['#fde047', '#86efac', '#7dd3fc', '#fda4af'].map(c => `<button class="swatch ${src.fill === c ? 'on' : ''}" data-col="fill" data-v="${c}" style="background:${c}"></button>`).join('')}`;
  } else if (t === 'white') {
    h += `<span class="pl">Warna penutup</span><input type="color" data-p="fill" value="${src.fill || '#ffffff'}">`;
  } else if (['rect', 'ellipse', 'line', 'arrow', 'pen', 'mark'].includes(t)) {
    h += `<span class="pl">Garis</span><input type="color" data-p="stroke" value="${src.stroke || '#000000'}">`;
    if (t !== 'mark') h += `<input class="inp" type="number" data-p="sw" min="0" max="40" step="0.5" value="${src.sw == null ? 2 : src.sw}" style="width:60px" aria-label="Tebal garis">`;
    if (t === 'rect' || t === 'ellipse') h += `<span class="sepv"></span><span class="pl">Isi</span><input type="color" data-p="fill" value="${src.fill || '#ffffff'}"><button class="btn sm ghost" data-nofill>${src.fill ? 'Tanpa isi' : 'Beri isi'}</button>`;
  }
  if (o) {
    if (t !== 'white' && t !== 'hl') h += `<span class="sepv"></span><span class="pl">Transparansi</span><input type="range" data-p="opacity" min="0.1" max="1" step="0.05" value="${o.opacity == null ? 1 : o.opacity}">`;
    h += `<div class="sp"></div>`;
    if (t === 'text' || t === 'tbox') h += `<button class="btn sm ghost" data-a="retype">${ic('edit')}Ketik</button>`;
    if (t === 'image') h += `<button class="btn sm ghost" data-a="allpages">${ic('copies')}Semua halaman</button>`;
    h += `<button class="ib" data-a="back" title="Ke belakang">${ic('back')}</button><button class="ib" data-a="front" title="Ke depan">${ic('front')}</button><button class="ib" data-a="dup" title="Duplikat">${ic('dup')}</button><button class="ib" data-a="del" title="Hapus">${ic('trash')}</button>`;
  }
  bar.hidden = false; bar.innerHTML = h;
  bar.onmousedown = e => { if (e.target.closest('button')) e.preventDefault(); };   // kursor ketik tidak hilang saat menekan tombol
  bar.oninput = bar.onchange = e => {
    const k = e.target.dataset.p; if (!k) return;
    if (k === 'thick') { const v = $('.tv', bar); if (v) v.textContent = thickLabel(+e.target.value); }
    const v = e.target.type === 'number' || e.target.type === 'range' ? +e.target.value : e.target.value;
    applyProp(k, v, e.type === 'change');
  };
  bar.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tog) { applyProp(b.dataset.tog, !src[b.dataset.tog], true); renderProps(); }
    else if (b.dataset.al) { applyProp('align', b.dataset.al, true); renderProps(); }
    else if ('ink' in b.dataset) { applyProp('color', b.dataset.ink || null, true); renderProps(); }
    else if (b.dataset.col) { applyProp(b.dataset.col, b.dataset.v, true); renderProps(); }
    else if ('nofill' in b.dataset) { applyProp('fill', src.fill ? '' : '#ffffff', true); renderProps(); }
    else if (b.dataset.a) objAction(b.dataset.a);
  };
}
function applyProp(k, v, final) {
  const s = selected();
  if (s) {
    if (s.o.isSig && (k === 'thick' || k === 'color')) return styleSig(s.p, s.o, { [k]: v }, final);
    if (k === 'size') { if (!(v >= 4)) return; v = Math.min(400, v); }
    s.o[k] = v;
    if (editingEl && editingEl.oid === s.o.id) {   // sedang diketik: gaya diganti di tempat, kursor tidak berpindah
      s.o.text = typedText(editingEl.oe);
      const f = objEl(s.o); editingEl.wrap.style.cssText = f.style.cssText;
      if (editingEl.oe !== editingEl.wrap) editingEl.oe.style.cssText = f.firstElementChild.style.cssText;
    } else {
      if (s.o.type === 'text' || s.o.type === 'tbox') measureText(s.o);
      drawOverlay(s.p);
    }
    if (k === 'font' || k === 'bold' || k === 'italic') loadFont(s.o).then(() => { if (!editingEl && s.p.objs.includes(s.o)) { measureText(s.o); drawOverlay(s.p); } });
    if (final) commit();
  } else {
    const d = tool === 'text' || tool === 'date' ? defaults.text : tool === 'pen' ? defaults.pen : tool === 'hl' ? defaults.hl : defaults.shape;
    d[k] = v;
  }
}
function objAction(a) {
  const s = selected(); if (!s) return;
  const { p, o } = s;
  if (a === 'boxpop') { if (editingEl) commitText(true); selectObj(p.id, o.id); return boxPop(p, o); }
  closePop();
  if (a === 'retype') return startTextEdit(p, o.id);
  if (a === 'del') { p.objs = p.objs.filter(x => x !== o); sel = null; drawOverlay(p); commit(); renderProps(); }
  else if (a === 'dup') { const c = JSON.parse(JSON.stringify(o)); c.x += 14; c.y += 14; delete c.cover; delete c.runKey; addObject(p, c); }
  else if (a === 'front') { p.objs = p.objs.filter(x => x !== o).concat(o); drawOverlay(p); commit(); }
  else if (a === 'back') { p.objs = [o].concat(p.objs.filter(x => x !== o)); drawOverlay(p); commit(); }
  else if (a === 'allpages') {
    const [W0, H0] = dims(p);
    for (const q of doc.pages) {
      if (q === p) continue;
      const c = JSON.parse(JSON.stringify(o)), [W, H] = dims(q);
      c.id = uid(); c.x = o.x / W0 * W; c.y = o.y / H0 * H;
      q.objs.push(c); drawOverlay(q);
    }
    commit(); toast('Disalin ke ' + (doc.pages.length - 1) + ' halaman lain');
  }
}

/* ---------- cari ---------- */
let findState = null;
function openFind() {
  if (view !== 'edit' && view !== 'sign' && view !== 'wm') return;
  let bar = $('#findbar');
  if (bar) { $('input', bar).focus(); return; }
  $('#vw').insertAdjacentHTML('beforeend', `<div class="findbar" id="findbar"><input class="inp" placeholder="Cari di dokumen…" aria-label="Cari"><span class="sm mut" id="fCount" style="min-width:48px;text-align:center"></span><button class="ib" id="fPrev" title="Sebelumnya">‹</button><button class="ib" id="fNext" title="Berikutnya">›</button><button class="ib" id="fX">${ic('x')}</button></div>`);
  bar = $('#findbar');
  const i = $('input', bar); i.focus();
  let t = 0;
  i.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => runFind(i.value), 250); });
  i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') stepFind(e.shiftKey ? -1 : 1); if (e.key === 'Escape') closeFind(); });
  $('#fNext').onclick = () => stepFind(1); $('#fPrev').onclick = () => stepFind(-1); $('#fX').onclick = closeFind;
}
function closeFind() { const b = $('#findbar'); if (b) b.remove(); if (findState) { findState = null; if (doc && pgEls.size) refreshAllOverlays(); } }
async function runFind(q) {
  q = q.trim().toLowerCase();
  findState = { q, hits: [], cur: 0 };
  if (q) {
    for (let i = 0; i < doc.pages.length; i++) {
      const p = doc.pages[i], runs = await getRuns(p);
      if (!findState || findState.q !== q) return;
      for (const r of runs) {
        const s = r.str.toLowerCase(); let at = s.indexOf(q);
        while (at >= 0) {
          const k = r.w / Math.max(1, s.length);
          findState.hits.push({ pid: p.id, i, x: r.x + at * k, y: r.y - r.size * .86, w: q.length * k, h: r.size * 1.14 });
          at = s.indexOf(q, at + q.length);
        }
      }
      if (i % 8 === 0) await tick();
    }
  }
  $('#fCount').textContent = findState.hits.length ? '1/' + findState.hits.length : q ? '0' : '';
  refreshAllOverlays();
  if (findState.hits.length) gotoHit();
}
function stepFind(d) { if (!findState || !findState.hits.length) return; findState.cur = (findState.cur + d + findState.hits.length) % findState.hits.length; $('#fCount').textContent = (findState.cur + 1) + '/' + findState.hits.length; refreshAllOverlays(); gotoHit(); }
function gotoHit() {
  const h = findState.hits[findState.cur], el = pgEls.get(h.pid), s = $('#scroll'); if (!el || !s) return;
  s.scrollTo({ top: el.offsetTop + h.y * zoom - s.clientHeight / 3, behavior: 'smooth' });
}
function drawHits(ov, p) {
  findState.hits.forEach((h, i) => {
    if (h.pid !== p.id) return;
    const d = document.createElement('div'); d.className = 'hit' + (i === findState.cur ? ' cur' : '');
    d.style.cssText = `left:${h.x}px;top:${h.y}px;width:${h.w}px;height:${h.h}px`;
    ov.append(d);
  });
}

/* ---------- halaman: susun, putar, hapus, sisipkan ---------- */
let pageSel = new Set(), lastPick = -1;
function mountPages(c) {
  c.innerHTML = `<div class="strip" id="pgbar"></div><div class="gridwrap" id="gw"><div class="grid" id="grid"></div></div>`;
  renderPgBar(); renderGrid();
}
function renderPgBar() {
  const b = $('#pgbar'); if (!b) return;
  const n = pageSel.size, off = n ? '' : 'disabled';
  b.innerHTML = `<button class="tb" data-a="ins">${ic('plus')}Sisipkan PDF / gambar</button><button class="tb" data-a="blank">${ic('file')}Halaman kosong</button><span class="sepv"></span>
    <button class="tb" data-a="all">${n === doc.pages.length ? 'Batal pilih' : 'Pilih semua'}</button><button class="tb" data-a="rev" title="Balik urutan">${ic('swap')}Balik urutan</button><span class="sepv"></span>
    <button class="tb" data-a="rl" ${off}>${ic('rotL')}Putar kiri</button><button class="tb" data-a="rr" ${off}>${ic('rotR')}Putar kanan</button><button class="tb" data-a="dup" ${off}>${ic('dup')}Duplikat</button><button class="tb" data-a="ext" ${off}>${ic('scissors')}Ekstrak</button><button class="tb" data-a="del" ${off} style="color:var(--acc)">${ic('trash')}Hapus${n ? ' (' + n + ')' : ''}</button>
    <div class="sp"></div><span class="sm mut" style="white-space:nowrap;padding:0 6px">${doc.pages.length} halaman</span>`;
  b.onclick = e => { const x = e.target.closest('[data-a]'); if (x && !x.disabled) pageAction(x.dataset.a, x); };
}
function renderGrid() {
  const g = $('#grid'); if (!g) return;
  const multi = new Set(doc.pages.map(p => p.src)).size > 1;
  g.innerHTML = doc.pages.map((p, i) => `<div class="th ${pageSel.has(p.id) ? 'sel' : ''}" data-i="${i}" data-pid="${p.id}"><div class="box"><div class="ph" style="aspect-ratio:${dims(p)[0]}/${dims(p)[1]}"></div>
      <div class="qa"><button data-q="rr" title="Putar">${ic('rotR')}</button><button data-q="del" title="Hapus">${ic('trash')}</button></div></div>
      ${i + 1}${p.objs.length ? ' •' : ''}${multi ? `<span class="srcTag">${esc((sources.get(p.src) || {}).name || '')}</span>` : ''}
      <div class="gap"><button data-gap="${i + 1}" title="Sisipkan di sini">${ic('plus')}</button></div></div>`).join('');
  const tio = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) {
      tio.unobserve(e.target);
      const p = doc.pages[+e.target.dataset.i]; if (!p) continue;
      thumbFor(p).then(u => { const ph = e.target.querySelector('.ph'); if (ph) { const im = new Image(); im.src = u; im.alt = ''; ph.replaceWith(im); } }).catch(() => { });
    }
  }, { root: $('#gw'), rootMargin: '400px' });
  $$('.th', g).forEach(t => tio.observe(t));
  bindGrid(g);
}
function bindGrid(g) {
  g.onpointerdown = e => {
    const gapB = e.target.closest('[data-gap]');
    if (gapB) return;
    const qb = e.target.closest('[data-q]');
    if (qb) return;
    const th = e.target.closest('.th'); if (!th || e.button > 0) return;
    const i = +th.dataset.i, p = doc.pages[i];
    const sx = e.clientX, sy = e.clientY, touch = e.pointerType === 'touch', t0 = Date.now();
    let dragging = false, ghost = null, mark = null, drop = -1, canceled = false;
    const start = () => {
      dragging = true;
      if (!pageSel.has(p.id)) { pageSel = new Set([p.id]); markSel(); renderPgBar(); }
      $$('.th', g).forEach(t => { if (pageSel.has(t.dataset.pid)) t.classList.add('drag'); });
      ghost = document.createElement('div'); ghost.className = 'dragghost';
      const im = th.querySelector('img');
      ghost.innerHTML = (im ? `<img src="${im.src}" alt="">` : '') + (pageSel.size > 1 ? `<b>${pageSel.size}</b>` : '');
      document.body.append(ghost);
      mark = document.createElement('div'); mark.className = 'dropmark'; $('#gw').append(mark);
      if (navigator.vibrate && touch) navigator.vibrate(12);
    };
    const hold = touch ? setTimeout(() => { if (!canceled) start(); }, 260) : 0;
    const blockScroll = ev => { if (dragging) ev.preventDefault(); };
    th.addEventListener('touchmove', blockScroll, { passive: false });
    const onMove = ev => {
      const d = Math.hypot(ev.clientX - sx, ev.clientY - sy);
      if (!dragging) {
        if (touch) { if (d > 8 && Date.now() - t0 < 260) { canceled = true; clearTimeout(hold); } return; }
        if (d < 6) return;
        start();
      }
      ghost.style.left = ev.clientX + 10 + 'px'; ghost.style.top = ev.clientY + 10 + 'px';
      const gw = $('#gw'), gr = gw.getBoundingClientRect();
      if (ev.clientY < gr.top + 50) gw.scrollTop -= 14; else if (ev.clientY > gr.bottom - 50) gw.scrollTop += 14;
      const ths = $$('.th', g); let best = doc.pages.length, bd = 1e12, mx = 0, my = 0, mh = 0;
      for (let k = 0; k < ths.length; k++) {
        const r = ths[k].getBoundingClientRect();
        if (ev.clientY < r.top - 20 || ev.clientY > r.bottom + 20) continue;
        const dl = Math.abs(ev.clientX - r.left), dr = Math.abs(ev.clientX - r.right);
        if (dl < bd) { bd = dl; best = k; mx = r.left - 8; my = r.top; mh = r.height; }
        if (dr < bd) { bd = dr; best = k + 1; mx = r.right + 6; my = r.top; mh = r.height; }
      }
      drop = best;
      if (mh) { mark.style.display = ''; mark.style.left = mx - gr.left + gw.scrollLeft + 'px'; mark.style.top = my - gr.top + gw.scrollTop + 'px'; mark.style.height = mh + 'px'; }
    };
    const onUp = ev => {
      clearTimeout(hold); canceled = true;
      th.removeEventListener('touchmove', blockScroll);
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp);
      if (ghost) ghost.remove(); if (mark) mark.remove();
      if (dragging) {
        $$('.th.drag', g).forEach(t => t.classList.remove('drag'));
        if (drop >= 0) movePages(drop);
        return;
      }
      if (ev.type === 'pointercancel' || Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) return;
      // klik biasa: pilih
      if (ev.shiftKey && lastPick >= 0) {
        const a = Math.min(lastPick, i), b = Math.max(lastPick, i);
        for (let k = a; k <= b; k++) pageSel.add(doc.pages[k].id);
      } else if (ev.ctrlKey || ev.metaKey || touch) {
        if (pageSel.has(p.id)) pageSel.delete(p.id); else pageSel.add(p.id);
      } else if (pageSel.size === 1 && pageSel.has(p.id)) pageSel.clear();
      else pageSel = new Set([p.id]);
      lastPick = i; markSel(); renderPgBar();
    };
    addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onUp);
  };
  g.onclick = e => {
    const gapB = e.target.closest('[data-gap]');
    if (gapB) {
      const at = +gapB.dataset.gap, r = gapB.getBoundingClientRect();
      popMenu(r.left, r.bottom + 4, [
        { icon: 'up', label: 'Sisipkan PDF / gambar di sini', run: async () => { const fs = await pickFiles(); if (fs.length) insertFiles(fs, at); } },
        { icon: 'file', label: 'Halaman kosong di sini', run: () => insertBlank(at) },
      ]);
      return;
    }
    const qb = e.target.closest('[data-q]');
    if (qb) {
      const p = doc.pages[+qb.closest('.th').dataset.i];
      if (qb.dataset.q === 'rr') { rotatePage(p, true); commit(); renderGrid(); }
      else removePages([p.id]);
    }
  };
  g.ondblclick = e => { const th = e.target.closest('.th'); if (th && !e.target.closest('button')) { curPage = +th.dataset.i; show('edit'); } };
}
// objek ikut berputar bersama halaman
function rotatePage(p, cw) {
  const [W, H] = dims(p), rect = r => (cw ? { x: H - (r.y + r.h), y: r.x, w: r.h, h: r.w } : { x: r.y, y: W - (r.x + r.w), w: r.h, h: r.w });
  for (const o of p.objs) {
    const w = o.w || 0, h = o.h || 0, cx = o.x + w / 2, cy = o.y + h / 2, nx = cw ? H - cy : cy, ny = cw ? cx : W - cx;
    o.x = nx - w / 2; o.y = ny - h / 2; o.rot = ((o.rot || 0) + (cw ? 90 : 270)) % 360;
    if (o.cover) Object.assign(o.cover, rect(o.cover));
  }
  p.rot = (p.rot + (cw ? 90 : 270)) % 360;
}
function markSel() { $$('#grid .th').forEach(t => t.classList.toggle('sel', pageSel.has(t.dataset.pid))); }
function movePages(at) {
  const moving = doc.pages.filter(p => pageSel.has(p.id));
  if (!moving.length) return;
  const before = doc.pages.slice(0, at).filter(p => !pageSel.has(p.id)), after = doc.pages.slice(at).filter(p => !pageSel.has(p.id));
  doc.pages = [...before, ...moving, ...after];
  commit(); renderGrid();
}
async function removePages(ids) {
  if (ids.length >= doc.pages.length) return toast('Dokumen harus punya minimal satu halaman');
  const s = new Set(ids); doc.pages = doc.pages.filter(p => !s.has(p.id));
  ids.forEach(i => pageSel.delete(i));
  commit(); renderGrid(); renderPgBar();
}
async function pageAction(a, btn) {
  const chosen = doc.pages.filter(p => pageSel.has(p.id));
  if (a === 'all') { pageSel = pageSel.size === doc.pages.length ? new Set() : new Set(doc.pages.map(p => p.id)); markSel(); renderPgBar(); }
  else if (a === 'rev') { doc.pages.reverse(); commit(); renderGrid(); }
  else if (a === 'rl' || a === 'rr') { for (const p of chosen) rotatePage(p, a === 'rr'); commit(); renderGrid(); }
  else if (a === 'dup') {
    const out = [];
    for (const p of doc.pages) { out.push(p); if (pageSel.has(p.id)) { const c = JSON.parse(JSON.stringify(p)); c.id = uid(); c.objs.forEach(o => { o.id = uid(); }); out.push(c); } }
    doc.pages = out; commit(); renderGrid(); renderPgBar();
  }
  else if (a === 'del') removePages(chosen.map(p => p.id));
  else if (a === 'ext') {
    busy('Mengekstrak halaman');
    try {
      const bytes = await buildPdf(doc, { pages: chosen, onProgress: busyP }), blob = new Blob([bytes], { type: 'application/pdf' }), name = doc.name + ' (halaman terpilih).pdf';
      await saveResultHistory('extract', name, blob, chosen.length + ' dari ' + doc.pages.length + ' halaman', chosen.length);
      done(); resultDialog({ title: 'Halaman diekstrak', name, blob, pages: chosen.length });
    } catch (e) { done(); toast(e.message); }
  }
  else if (a === 'ins') { const fs = await pickFiles(); if (fs.length) insertFiles(fs, lastInsertAt()); }
  else if (a === 'blank') insertBlank(lastInsertAt());
  void btn;
}
function lastInsertAt() {
  if (!pageSel.size) return doc.pages.length;
  let last = -1; doc.pages.forEach((p, i) => { if (pageSel.has(p.id)) last = i; });
  return last + 1;
}
async function insertFiles(files, at) {
  files = files.filter(f => isPdf(f) || isImg(f));
  if (!files.length) return toast('Pilih file PDF atau gambar');
  busy('Menyisipkan');
  try {
    const add = [];
    for (let i = 0; i < files.length; i++) {
      busyP(i / files.length, files[i].name);
      try { add.push(...await sourcePages(await fileToSource(files[i]))); } catch (e) { if (files.length === 1) throw e; toast('Tidak bisa dibaca: ' + files[i].name); }
    }
    if (!add.length) throw new Error('Tidak ada file yang bisa dibuka');
    doc.pages.splice(at, 0, ...add);
    pageSel = new Set(add.map(p => p.id));
    commit();
    if (view === 'pages') { renderGrid(); renderPgBar(); } else { curPage = at; renderAll(); }
    toast(add.length + ' halaman disisipkan');
  } catch (e) { if (e.message !== 'Dibatalkan') toast(e.message); }
  done();
}
async function insertBlank(at) {
  const ref = doc.pages[Math.max(0, at - 1)] || doc.pages[0], [w, h] = ref ? dims(ref) : [595.28, 841.89];
  const s = await registerFile(await blankPdf(w, h), 'Halaman kosong.pdf'), add = await sourcePages(s);
  doc.pages.splice(at, 0, ...add); commit(); renderGrid(); renderPgBar();
}

/* ---------- gabung ---------- */
async function addToMerge(files) {
  files = files.filter(f => isPdf(f) || isImg(f));
  if (!files.length) return;
  busy('Membaca file');
  for (let i = 0; i < files.length; i++) {
    busyP(i / files.length, files[i].name);
    try {
      const s = await fileToSource(files[i]), pages = await sourcePages(s);
      const it = { id: uid(), name: files[i].name, size: files[i].size, pages, range: '', at: files[i].lastModified || Date.now(), thumb: '' };
      merge.items.push(it);
      miniThumb(pages[0]).then(u => { it.thumb = u; const im = $(`.mitem[data-id="${it.id}"] .noth`); if (im) { const n = new Image(); n.src = u; n.alt = ''; im.replaceWith(n); } }).catch(() => { });
    } catch (e) { if (e.message !== 'Dibatalkan') toast(e.message); }
    await tick();
  }
  done();
  if (view === 'merge' && !$('#ws').hidden) renderMerge();
}
function mountMerge(c) {
  if (doc && !merge.items.some(i => i.docId === doc.id)) {
    const it = { id: uid(), docId: doc.id, name: doc.name + ' (dokumen ini)', size: 0, pages: doc.pages, range: '', at: Date.now(), thumb: '' };
    merge.items.unshift(it);
    miniThumb(doc.pages[0]).then(u => { it.thumb = u; const im = $(`.mitem[data-id="${it.id}"] .noth`); if (im) { const n = new Image(); n.src = u; n.alt = ''; im.replaceWith(n); } }).catch(() => { });
  }
  c.innerHTML = '<div class="mg" id="mg"><div class="mg-in" id="mgIn"></div></div>';
  renderMerge();
}
async function dropMergeItem(it) {
  if (it.docId) return;
  const ids = new Set(it.pages.map(p => p.src)), hist = await DB.getAll('history'), pjs = await DB.getAll('projects');
  for (const id of ids) {
    if (doc && doc.pages.some(p => p.src === id)) continue;
    if (merge.items.some(m => m.pages.some(p => p.src === id))) continue;
    if (hist.some(h => h.fileId === id) || pjs.some(q => (q.srcs || []).some(z => z.id === id))) continue;
    await DB.delFile(id).catch(() => { });
  }
}
function mergeCount(it) { return rangeList(it.range, it.pages.length).length; }
function renderMerge() {
  const el = $('#mgIn'); if (!el) return;
  const tot = merge.items.reduce((n, i) => n + mergeCount(i), 0);
  el.innerHTML = `<div class="sec" style="margin-top:0"><div><h2 style="font-size:18px">Gabungkan PDF</h2><span class="mut sm">Seret untuk mengatur urutan. Isi rentang bila hanya perlu sebagian halaman.</span></div><div class="sp"></div>
      <button class="btn sm ghost" data-m="az">Nama A–Z</button><button class="btn sm ghost" data-m="za">Z–A</button><button class="btn sm ghost" data-m="date">Tanggal</button>${merge.items.length ? '<button class="btn sm ghost" data-m="clear">Kosongkan</button>' : ''}</div>
    <div id="mlist">${merge.items.map((it, i) => `<div class="mitem" data-id="${it.id}" data-i="${i}">
        <div class="grip">${ic('grip')}</div><div class="no">${i + 1}</div>
        ${it.thumb ? `<img src="${it.thumb}" alt="">` : '<div class="noth"></div>'}
        <div style="min-width:0"><div class="nm" title="${esc(it.name)}">${esc(it.name)}</div><div class="mut sm">${it.pages.length} halaman${it.size ? ' · ' + fmtSize(it.size) : ''}</div></div>
        <input class="inp rng" placeholder="Semua · mis. 1-3, 5" value="${esc(it.range)}" aria-label="Rentang halaman">
        <div style="display:flex"><button class="ib" data-mv="-1" title="Naik" ${i ? '' : 'disabled'}>↑</button><button class="ib" data-mv="1" title="Turun" ${i < merge.items.length - 1 ? '' : 'disabled'}>↓</button><button class="ib" data-rm title="Keluarkan">${ic('x')}</button></div>
      </div>`).join('')}</div>
    <button class="mdrop" id="mAdd">${ic('plus').replace('class="ic"', 'class="ic" style="display:inline-block;vertical-align:-4px;margin-right:6px"')}Tambah file — bisa pilih banyak sekaligus</button>
    <div class="mbar"><label class="tgl" style="margin:0"><input type="checkbox" id="mBm" ${merge.bookmarks ? 'checked' : ''}><span>Buat penanda per file</span></label><div class="sp"></div>
      <span class="mut sm">${merge.items.length} file · ${tot} halaman</span><button class="btn primary" id="mGo" ${merge.items.length < 1 || !tot ? 'disabled' : ''}>${ic('merge')}Gabungkan</button></div>`;
  el.onclick = async e => {
    const m = e.target.closest('[data-m]');
    if (m) {
      const k = m.dataset.m;
      if (k === 'clear') { const old = merge.items; merge.items = []; old.forEach(dropMergeItem); }
      else if (k === 'az') merge.items.sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }));
      else if (k === 'za') merge.items.sort((a, b) => b.name.localeCompare(a.name, 'id', { numeric: true }));
      else merge.items.sort((a, b) => a.at - b.at);
      return renderMerge();
    }
    const row = e.target.closest('.mitem');
    if (row) {
      const i = +row.dataset.i, mv = e.target.closest('[data-mv]');
      if (mv) { const j = i + +mv.dataset.mv, [x] = merge.items.splice(i, 1); merge.items.splice(j, 0, x); return renderMerge(); }
      if (e.target.closest('[data-rm]')) { const [x] = merge.items.splice(i, 1); dropMergeItem(x); return renderMerge(); }
    }
    if (e.target.closest('#mAdd')) { const fs = await pickFiles(); if (fs.length) addToMerge(fs); }
    if (e.target.closest('#mGo')) doMerge();
  };
  el.oninput = e => {
    if (e.target.classList.contains('rng')) { merge.items[+e.target.closest('.mitem').dataset.i].range = e.target.value; const t = merge.items.reduce((n, i) => n + mergeCount(i), 0); const go = $('#mGo'); if (go) { go.disabled = !t; go.previousElementSibling.textContent = merge.items.length + ' file · ' + t + ' halaman'; } }
    if (e.target.id === 'mBm') merge.bookmarks = e.target.checked;
  };
  el.onchange = e => { if (e.target.id === 'mBm') merge.bookmarks = e.target.checked; };
  bindMergeDrag();
}
function bindMergeDrag() {
  const list = $('#mlist'); if (!list) return;
  list.onpointerdown = e => {
    const grip = e.target.closest('.grip'); if (!grip || e.button > 0) return;
    e.preventDefault();
    const row = grip.closest('.mitem'), from = +row.dataset.i;
    let to = from;
    row.classList.add('drag');
    track(ev => {
      const rows = $$('.mitem', list);
      to = rows.length - 1;
      for (let i = 0; i < rows.length; i++) { const r = rows[i].getBoundingClientRect(); if (ev.clientY < r.top + r.height / 2) { to = i > from ? i - 1 : i; break; } }
      rows.forEach((r, i) => { r.style.borderTop = i === to && to < from ? '2px solid var(--acc)' : ''; r.style.borderBottom = i === to && to > from ? '2px solid var(--acc)' : ''; });
    }, () => {
      if (to !== from) { const [x] = merge.items.splice(from, 1); merge.items.splice(to, 0, x); }
      renderMerge();
    });
  };
}
async function doMerge() {
  const pages = [], bookmarks = [];
  for (const it of merge.items) {
    const idx = rangeList(it.range, it.pages.length);
    if (!idx.length) continue;
    bookmarks.push({ title: baseName(it.name.replace(' (dokumen ini)', '')), at: pages.length });
    for (const i of idx) { const c = JSON.parse(JSON.stringify(it.pages[i])); c.id = uid(); pages.push(c); }
  }
  if (!pages.length) return;
  const name = merge.items.length === 1 ? baseName(merge.items[0].name) : 'Gabungan ' + merge.items.length + ' file';
  const d = newDoc(name, pages);
  busy('Menggabungkan ' + merge.items.length + ' file');
  try {
    const bytes = await buildPdf(d, { bookmarks: merge.bookmarks ? bookmarks : null, onProgress: busyP });
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const note = merge.items.length + ' file digabung';
    await saveResultHistory('merge', name + '.pdf', blob, note, pages.length, d.id);
    merge.items = [];
    setDoc(d); autosave();
    done();
    show('pages');
    resultDialog({ title: 'PDF berhasil digabung', name: name + '.pdf', blob, pages: pages.length });
  } catch (e) { done(); toast(e.message || 'Gagal menggabungkan'); }
}

/* ---------- hasil & simpan ---------- */
const asPdfFile = (blob, name) => new File([blob], name, { type: 'application/pdf' });
const canShareFiles = (() => { try { return !!navigator.canShare && navigator.canShare({ files: [asPdfFile(new Blob(['x']), 'a.pdf')] }); } catch (e) { return false; } })();
const canCopyPdf = (() => { try { return !!(window.ClipboardItem && ClipboardItem.supports && ClipboardItem.supports('application/pdf')); } catch (e) { return false; } })();
// seret keluar ke Finder/folder/aplikasi lain: hanya browser Chromium di komputer
const canDragOut = !matchMedia('(pointer: coarse)').matches && !!window.chrome;
async function shareFiles(files) {
  try { await navigator.share({ files }); return true; } catch (e) {
    if (e.name === 'AbortError') return false;
    toast(e.name === 'NotAllowedError' ? 'File sudah siap. Klik Bagikan sekali lagi.' : 'Browser ini tidak bisa membagikan file, pakai Unduh');
    return false;
  }
}
function dragChips(files) {
  if (!canDragOut) return '';
  return `<div class="dragout">${files.map((f, i) => `<div class="dragfile" draggable="true" data-df="${i}" title="Seret ke folder, Finder, atau aplikasi lain">${ic('file')}<div><b>${esc(f.name)}</b><small>${fmtSize(f.size)} · tahan lalu seret ke folder atau aplikasi</small></div>${ic('grip')}</div>`).join('')}</div>`;
}
function bindDragChips(root, files) {
  const urls = new Map();
  root.ondragstart = e => {
    const c = e.target.closest('[data-df]'); if (!c) return;
    const f = files[+c.dataset.df]; let u = urls.get(f); if (!u) urls.set(f, u = URL.createObjectURL(f));
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('DownloadURL', `application/pdf:${f.name.replace(/:/g, '-')}:${u}`);
  };
}
function resultDialog({ title, name, blob, pages, before, onEdit }) {
  const pct = before ? Math.round((1 - blob.size / before) * 100) : null;
  const m = modal(`<div class="reshead"><i>${ic('ok')}</i><div><h3 style="font-size:17px">${esc(title)}</h3><span class="mut sm">${fmtSize(blob.size)}${pages ? ' · ' + pages + ' halaman' : ''}${pct != null && pct > 0 ? ' · lebih kecil ' + pct + '%' : ''} · tercatat di Riwayat</span></div></div>
    <label class="lbl">Nama file</label><input class="inp" id="rName" style="width:100%" value="${esc(baseName(name))}"><div id="rDrag"></div>
    <div class="dlg-f"><button class="btn" data-a="close">Tutup</button>${canShareFiles ? `<button class="btn" data-a="share">${ic('share')}Bagikan</button>` : ''}${onEdit ? `<button class="btn" data-a="edit">${ic('edit')}Edit</button>` : ''}<button class="btn primary" data-a="down">${ic('down')}Unduh</button></div>`);
  const chips = () => { const fs = [asPdfFile(blob, pdfName($('#rName', m).value))]; $('#rDrag', m).innerHTML = dragChips(fs); bindDragChips($('#rDrag', m), fs); };
  chips(); $('#rName', m).onchange = chips;
  m.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    const nm = pdfName($('#rName', m).value);
    if (a.dataset.a === 'close') m.close();
    else if (a.dataset.a === 'edit') { m.close(); onEdit(); }
    else if (a.dataset.a === 'down') { saveBlob(blob, nm); }
    else if (a.dataset.a === 'share') shareFiles([asPdfFile(blob, nm)]);
  });
  return m;
}
function docOp() {
  const has = t => doc.pages.some(p => p.objs.some(t));
  const sig = has(o => o.type === 'image' && o.isSig);
  if (sig) return 'sign';
  if (doc.wm) return 'watermark';
  return 'edit';
}
function docNote() {
  const parts = [], n = doc.pages.reduce((s, p) => s + p.objs.length, 0);
  const sigs = doc.pages.reduce((s, p) => s + p.objs.filter(o => o.isSig).length, 0);
  if (sigs) parts.push(sigs + ' tanda tangan');
  if (doc.wm) parts.push('watermark');
  if (n - sigs) parts.push((n - sigs) + ' suntingan');
  return parts.join(' · ') || 'Disimpan';
}
// Satu berkas per file sumber (urutan halaman seperti di dokumen)
function splitDocs() {
  const by = new Map();
  for (const p of doc.pages) { if (!by.has(p.src)) by.set(p.src, []); by.get(p.src).push(p); }
  return [...by].map(([id, pages]) => ({ name: baseName((sources.get(id) || {}).name || 'dokumen'), pages }));
}
// Halaman jadi gambar PNG, lengkap dengan semua suntingan: lewat PDF hasil agar persis sama
async function pagePng(blob, n) {
  const { pdf } = await openPdfjs(blob);
  try {
    const pg = await pdf.getPage(n), v0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(3, 2400 / Math.max(v0.width, v0.height)) });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const x = c.getContext('2d', { alpha: false }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: x, viewport: vp }).promise;
    return await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Gambar tidak bisa dibuat'))), 'image/png'));
  } finally { pdf.destroy(); }
}
// Ekspor: PDF disiapkan begitu jendela terbuka, sehingga Bagikan/Salin/seret langsung bisa dipakai (browser menuntut aksi segera setelah klik)
function openSave() {
  if (!doc || $('#sName')) return;
  commitText(); cancelPlace(); closePop(); dropEmpty();
  const hasCover = doc.pages.some(p => p.objs.some(isCovering)), parts = splitDocs(), multi = parts.length > 1, total = doc.pages.length;
  const card = (a, i, t, d, cls = '') => `<button class="excard ${cls}" data-a="${a}"><i>${ic(i)}</i><div><b>${t}</b><span>${d}</span></div></button>`;
  const m = modal(`<div class="dlg-h"><h3>Ekspor</h3><button class="ib" data-a="0" title="Tutup">${ic('x')}</button></div>
    <label class="lbl" style="margin-top:0">Nama file</label><input class="inp" id="sName" style="width:100%" value="${esc(doc.name)}">
    ${multi ? `<div class="seg" id="sMode" style="margin-top:10px"><button data-mode="one" class="on">Satu PDF gabungan</button><button data-mode="each">Terpisah, ${parts.length} file</button></div>` : ''}
    ${hasCover ? `<label class="tgl"><input type="checkbox" id="sBurn"><span>Hapus permanen isi yang ditutup<small>Teks yang diubah atau ditutup masih bisa disalin dari lapisan bawah. Centang untuk dokumen rahasia: halaman yang disunting dijadikan gambar 200 dpi sehingga isi lamanya benar-benar hilang.</small></span></label>` : ''}
    <div class="excards">${card('down', 'down', 'Unduh PDF', 'Simpan ke folder unduhan', 'main')}
      ${canShareFiles ? card('share', 'share', 'Bagikan file', 'WhatsApp, AirDrop, email, atau Salin dari menu berbagi') : ''}
      ${canCopyPdf ? card('copypdf', 'copy', 'Salin file', 'Lalu tempel di folder atau aplikasi lain') : ''}
      ${window.ClipboardItem ? `<div class="excard"><i>${ic('copy')}</i><div><b>Salin sebagai gambar</b><span>Lalu tempel (Ctrl/⌘+V) di WhatsApp, email, atau dokumen</span><div class="row" style="margin-top:8px">${total > 1 ? `<span class="sm mut">Halaman</span><input class="inp" id="sPg" type="number" min="1" max="${total}" value="${curPage + 1}" style="width:64px;height:30px"><span class="sm mut">dari ${total}</span>` : ''}<button class="btn sm" data-a="img">${ic('copy')}Salin</button></div></div></div>` : ''}</div>
    <div id="sDrag"></div><div class="mut sm" id="sStat" style="margin-top:10px">Menyiapkan PDF…</div>`);
  let each = false, job = null, logged = null;
  const key = () => JSON.stringify([each, !!($('#sBurn', m) && $('#sBurn', m).checked)]);
  const nameNow = () => $('#sName', m).value.trim() || doc.name;
  const named = r => r.blobs.map((b, i) => asPdfFile(b, pdfName(r.each ? parts[i].name : nameNow())));
  const prepare = () => {
    const k = key(); if (job && job.key === k) return job.run;
    const burnCovers = JSON.parse(k)[1], on = (p, t) => { const st = $('#sStat', m); if (st && job && job.key === k) st.textContent = (t || 'Menyiapkan PDF') + '…'; };
    const j = job = { key: k };
    j.run = (async () => {
      const blobs = [], list = each ? parts : [{ pages: null }];
      for (const q of list) blobs.push(new Blob([await buildPdf(doc, { burnCovers, onProgress: on, ...(q.pages ? { pages: q.pages } : {}) })], { type: 'application/pdf' }));
      const r = { blobs, each: list === parts, key: k };
      if (job === j) ready(r);
      return r;
    })();
    j.run.catch(err => { if (job === j) { job = null; const st = $('#sStat', m); if (st) st.textContent = err.message || 'Gagal membuat PDF'; } });
    return j.run;
  };
  const ready = r => {
    const fs = named(r), box = $('#sDrag', m); if (!box) return;
    box.innerHTML = dragChips(fs); bindDragChips(box, fs);
    $('#sStat', m).textContent = `Siap · ${r.blobs.length > 1 ? r.blobs.length + ' file · ' : ''}${fmtSize(r.blobs.reduce((n, b) => n + b.size, 0))}`;
  };
  const log = async r => {   // satu catatan riwayat per hasil
    if (logged === r) return; logged = r;
    if (!r.each) await saveResultHistory(docOp(), pdfName(nameNow()), r.blobs[0], docNote(), total);
    else for (let i = 0; i < parts.length; i++) await saveResultHistory(docOp(), pdfName(parts[i].name), r.blobs[i], docNote(), parts[i].pages.length);
  };
  m.addEventListener('dragend', e => { if (e.dataTransfer.dropEffect !== 'none' && job) job.run.then(log).catch(() => { }); });
  m.addEventListener('change', e => {
    if (e.target.id === 'sBurn') prepare();
    if (e.target.id === 'sName') { const nm = nameNow(); if (nm !== doc.name) { doc.name = nm; commit(); } if (job) job.run.then(r => { if (r.key === key()) ready(r); }).catch(() => { }); }
  });
  m.addEventListener('click', async e => {
    const md = e.target.closest('[data-mode]');
    if (md) { each = md.dataset.mode === 'each'; $$('[data-mode]', m).forEach(b => b.classList.toggle('on', b === md)); prepare(); return; }
    const a = e.target.closest('[data-a]'); if (!a) return;
    const act = a.dataset.a;
    if (act === '0') return m.close();
    if (act === 'img') {
      const n = clamp(Math.round(+($('#sPg', m) || {}).value || 1), 1, total);
      // Safari mewajibkan ClipboardItem dibuat langsung saat klik, isinya boleh menyusul
      const png = prepare().then(r => { if (!r.each) return pagePng(r.blobs[0], n); const i = parts.findIndex(q => q.pages.includes(doc.pages[n - 1])); return pagePng(r.blobs[i], parts[i].pages.indexOf(doc.pages[n - 1]) + 1); });
      a.disabled = true;
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); toast(`Halaman ${n} tersalin sebagai gambar. Tempel di WhatsApp dengan Ctrl/⌘+V.`, 4500); } catch (err) { toast(err && err.name === 'NotAllowedError' ? 'Browser menolak akses papan klip. Klik Salin sekali lagi.' : 'Gambar tidak bisa disalin di browser ini'); }
      a.disabled = false;
      return;
    }
    if (act === 'copypdf') {
      try { await navigator.clipboard.write([new ClipboardItem({ 'application/pdf': prepare().then(r => r.blobs[0]) })]); toast('File tersalin, silakan tempel'); prepare().then(log); } catch (err) { toast('File tidak bisa disalin di browser ini'); }
      return;
    }
    try {
      const r = await prepare(), fs = named(r);
      if (act === 'share') { if (await shareFiles(fs)) { log(r); m.close(); } return; }
      m.close();
      for (const f of fs) { saveBlob(f, f.name); if (fs.length > 1) await new Promise(q => setTimeout(q, 350)); }
      toast(fs.length > 1 ? fs.length + ' file diunduh' : 'Tersimpan: ' + fs[0].name + ' · ' + fmtSize(fs[0].size));
      log(r);
    } catch (err) { toast(err.message || 'Gagal membuat PDF'); }
  });
  prepare();
}

/* ---------- tanda tangan: daftar, tempel sekali klik, tebal & warna ---------- */
const sigRows = async () => (await DB.getAll('sigs').catch(() => [])).sort((a, b) => b.at - a.at);
const sigListHtml = rows => `<div class="sigs">${rows.map(r => `<div class="sig" data-id="${esc(r.id)}" title="${esc(r.name)}"><img src="${URL.createObjectURL(r.blob)}" alt="${esc(r.name)}"><button data-del title="Hapus">${ic('trash')}</button></div>`).join('')}</div>`;
async function sigListClick(e, refresh) {
  const s = e.target.closest('.sig'); if (!s) return;
  if (e.target.closest('[data-del]')) {
    if (await ask('Hapus tanda tangan?', 'Yang sudah ditaruh di dokumen tetap ada.', 'Hapus', true)) { await DB.del('sigs', s.dataset.id); refresh(); }
    return;
  }
  const r = await DB.get('sigs', s.dataset.id);
  if (r) beginPlace(r, e);
}
async function renderSignPanel(panel) {
  panel.hidden = false;
  const rows = await sigRows();
  if (!panel.isConnected) return;
  panel.innerHTML = `<h3>Tanda tangan & stempel</h3><p class="hint">Pilih salah satu, lalu klik sekali di halaman untuk menempelkannya. Klik dua kali atau klik kanan pada tanda tangan untuk mengatur tebal dan warna.</p>
    <div class="acts"><button class="btn primary" id="sigNew">${ic('plus')}Buat baru</button><button class="btn" id="sigUp">${ic('up')}Unggah foto</button></div>
    ${rows.length ? `<label class="lbl">Tersimpan</label>${sigListHtml(rows)}` : '<div class="empty" style="padding:22px 6px">Belum ada tanda tangan tersimpan.</div>'}`;
  $('#sigNew', panel).onclick = () => signDialog('draw');
  $('#sigUp', panel).onclick = () => signDialog('upload');
  panel.onclick = e => sigListClick(e, () => renderSignPanel(panel));
}
async function openSigMenu(btn) {
  commitText(); cancelPlace();
  const rows = await sigRows();
  if (!rows.length) return signDialog('draw');
  const m = popPanel(btn.getBoundingClientRect(), `<b>Pilih tanda tangan</b><p class="mut sm">Lalu klik sekali di halaman untuk menempelkan.</p>${sigListHtml(rows)}<div class="pop-f"><button class="btn sm primary" data-n="draw">${ic('plus')}Buat baru</button><button class="btn sm" data-n="upload">${ic('up')}Unggah foto</button></div>`, 'w300');
  m.onclick = e => {
    const n = e.target.closest('[data-n]'); if (n) { closePop(); return signDialog(n.dataset.n); }
    const del = e.target.closest('[data-del]'); if (e.target.closest('.sig') && !del) closePop();
    sigListClick(e, () => openSigMenu(btn));
  };
}
const sigAsset = r => (r.vec ? newAsset(new Blob([JSON.stringify(r.vec)], { type: 'application/json' }), 'v' + r.id) : newAsset(r.blob, 's' + r.id));
let placing = null;
async function beginPlace(r, ev) {
  cancelPlace(); commitText();
  if (!$('#scroll')) show('sign');
  const a = await sigAsset(r), stamp = r.kind === 'stamp', k = Math.min((stamp ? 120 : 150) / a.w, 80 / a.h * (stamp ? 1.6 : 1));
  if (!$('#scroll')) return;
  if (tool !== 'select') setToolQuiet();
  if (sel) selectObj(sel.pid, null);
  const o = { type: 'image', isSig: true, asset: a.id, w: a.w * k, h: a.h * k, ...(a.vec ? { color: r.color || '#111827', thick: 1 } : {}) };
  const ghost = document.createElement('div'); ghost.className = 'sigghost'; ghost.hidden = true;
  const el = objEl({ ...o, id: 'ghost', x: 0, y: 0 }); ghost.append(el); document.body.append(ghost);
  const hint = document.createElement('div'); hint.className = 'pending-hint'; hint.innerHTML = `<span>${matchMedia('(hover: none)').matches ? 'Ketuk' : 'Klik'} sekali di halaman untuk menempelkan</span><button>Batal</button>`;
  hint.querySelector('button').onclick = cancelPlace; $('#vw').append(hint);
  $('#scroll').classList.add('placing');
  const mv = e => {
    if (e.pointerType === 'touch') return;
    const t = document.elementFromPoint(e.clientX, e.clientY);
    ghost.hidden = !(t && t.closest('#scroll'));
    ghost.style.transform = `translate(${e.clientX}px,${e.clientY}px) scale(${zoom}) translate(-50%,-50%)`;
  };
  addEventListener('pointermove', mv);
  placing = { o, ghost, hint, mv };
  if (ev && ev.clientX != null) mv(ev);
}
function cancelPlace() {
  if (!placing) return;
  removeEventListener('pointermove', placing.mv); placing.ghost.remove(); placing.hint.remove(); placing = null;
  const s = $('#scroll'); if (s) s.classList.remove('placing');
}
function dropSignature(e, pgEl) {
  if (!pgEl) return;
  if (e.pointerType !== 'touch') e.preventDefault();
  const sx = e.clientX, sy = e.clientY;
  track(() => { }, ev => {
    if (!placing || ev.type === 'pointercancel' || Math.hypot(ev.clientX - sx, ev.clientY - sy) > 12) return;   // sedang menggulir
    const p = pageById(pgEl.dataset.pid), q = ptAt(pgEl, ev), [W, H] = dims(p), o = placing.o;
    cancelPlace();
    addObject(p, { ...o, x: clamp(q.x - o.w / 2, 0, Math.max(0, W - o.w)), y: clamp(q.y - o.h / 2, 0, Math.max(0, H - o.h)) });
    if (!tipShown) { tipShown = true; toast('Seret untuk menggeser. Klik dua kali atau klik kanan untuk tebal dan warna.', 5000); }
  });
}
let tipShown = false;

const thickLabel = v => v.toFixed(2).replace('.', ',') + '×';
const isVecSig = o => { const a = assets.get(o.asset); return !!(a && a.vec); };
function sigStyleHtml(o) {
  const t = o.thick || 1, raster = !isVecSig(o), c = o.color || '';
  return `<span class="pl">Ketebalan</span><input type="range" data-p="thick" min="0.3" max="3" step="0.05" value="${t}" aria-label="Ketebalan"><span class="pl tv" style="width:38px">${thickLabel(t)}</span><span class="sepv"></span><span class="pl">Warna</span>${raster ? `<button class="chip ${c ? '' : 'on'}" data-ink="">Asli</button>` : ''}${INK.map(k => `<button class="swatch ${c === k[0] ? 'on' : ''}" data-ink="${k[0]}" style="background:${k[0]}" title="${k[1]}"></button>`).join('')}<input type="color" data-p="color" value="${c || '#111827'}" title="Warna lain">`;
}
function sigStylePop(p, o) {
  const t = o.thick || 1, c = o.color || '', raster = !isVecSig(o);
  const m = popPanel(objBox(p, o), `<label class="lbl" style="margin-top:0">Ketebalan · <span class="tv">${thickLabel(t)}</span></label><input type="range" data-p="thick" min="0.3" max="3" step="0.05" value="${t}">
    <div class="row thk">${[['Tipis', .6], ['Asli', 1], ['Tebal', 1.6], ['Sangat tebal', 2.4]].map(q => `<button class="chip ${Math.abs(t - q[1]) < .01 ? 'on' : ''}" data-th="${q[1]}">${q[0]}</button>`).join('')}</div>
    <label class="lbl">Warna</label><div class="row">${raster ? `<button class="chip ${c ? '' : 'on'}" data-ink="">Asli</button>` : ''}${[...INK, ['#067647', 'Hijau'], ['#6941c6', 'Ungu']].map(k => `<button class="swatch ${c === k[0] ? 'on' : ''}" data-ink="${k[0]}" style="background:${k[0]}" title="${k[1]}"></button>`).join('')}<input type="color" data-p="color" value="${c || '#111827'}" title="Warna lain"></div>
    <div class="pop-f"><button class="btn sm" data-a="dup">${ic('dup')}Duplikat</button>${doc.pages.length > 1 ? `<button class="btn sm" data-a="allpages">${ic('copies')}Semua halaman</button>` : ''}<button class="btn sm danger" data-a="del">${ic('trash')}Hapus</button></div>`, 'w300');
  const set = (ch, fin) => {
    if (ch.thick) { $('.tv', m).textContent = thickLabel(ch.thick); $('[data-p=thick]', m).value = ch.thick; $$('[data-th]', m).forEach(b => b.classList.toggle('on', +b.dataset.th === ch.thick)); }
    if ('color' in ch) { $$('[data-ink]', m).forEach(b => b.classList.toggle('on', b.dataset.ink === (ch.color || ''))); if (ch.color) $('[data-p=color]', m).value = ch.color; }
    styleSig(p, o, ch, fin); if (fin) renderProps();
  };
  m.oninput = m.onchange = e => { const k = e.target.dataset.p; if (k) set({ [k]: k === 'thick' ? +e.target.value : e.target.value }, e.type === 'change'); };
  m.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.th) set({ thick: +b.dataset.th }, true);
    else if ('ink' in b.dataset) set({ color: b.dataset.ink || null }, true);
    else if (b.dataset.a) { closePop(); objAction(b.dataset.a); }
  };
}
// kotak menyesuaikan tebal baru; titik tengah dan ukuran goresan di halaman tidak berubah
function refit(o, w0, w1, h1) { const s = o.w / w0, cx = o.x + o.w / 2, cy = o.y + o.h / 2; o.w = w1 * s; o.h = h1 * s; o.x = cx - o.w / 2; o.y = cy - o.h / 2; }
let styleSeq = 0; const inkOf = new WeakMap(), styleTemp = new Set();
async function styleSig(p, o, ch, final) {
  const a = assets.get(o.asset); if (!a) return;
  const at = () => doc.pages.find(q => q.objs.includes(o));
  if (a.vec) {
    const g0 = vecPath(a.vec, o.thick || 1); Object.assign(o, ch);
    const g = vecPath(a.vec, o.thick || 1); refit(o, g0.w, g.w, g.h);
    drawOverlay(p); if (final) commit();
    return;
  }
  const base = assets.get(o.base || o.asset); if (!base) return;
  o.base = base.id; Object.assign(o, ch);
  const seq = ++styleSeq, k = o.thick || 1, plain = k === 1 && !o.color, id = plain ? base.id : `${base.id}~${doc.id}~${k}~${o.color || ''}`;
  try {
    if (!assets.has(id)) {
      let ink = inkOf.get(base); if (!ink) inkOf.set(base, ink = new RasterInk(await fileToCanvas(base.blob, 1800)));
      const c = ink.render(k, o.color), blob = await new Promise(r => c.toBlob(r, 'image/png'));
      if (seq !== styleSeq) return;
      const n = await registerAsset(id, blob); n.dirty = true; styleTemp.add(id);
    }
  } catch (e) { return toast('Tanda tangan ini tidak bisa diubah'); }
  if (seq !== styleSeq) return;
  const q = at(); if (!q) return;
  const n = assets.get(id); refit(o, assets.get(o.asset).w, n.w, n.h); o.asset = id;
  drawOverlay(q);
  if (!final) return;
  for (const t of styleTemp) if (t !== id) { const x = assets.get(t); if (x) { URL.revokeObjectURL(x.url); assets.delete(t); } }
  styleTemp.clear(); commit();
}
async function placeSignature(r, p = doc.pages[curPage] || doc.pages[0], x, y) {
  await beginPlace(r); const o = placing.o, [W, H] = dims(p); cancelPlace();
  return addObject(p, { ...o, x: x == null ? W - o.w - 54 : x, y: y == null ? H - o.h - 72 : y });
}

const SIG_FONTS = ['Dancing Script', 'Great Vibes', 'Sacramento', 'Allura', 'Alex Brush', 'Mr Dafoe', 'Yellowtail', 'Satisfy', 'Kaushan Script', 'Caveat'];
const INK = [['#111827', 'Hitam'], ['#1d4ed8', 'Biru'], ['#b91c1c', 'Merah']];
let sigFontsLoaded = false;
function loadSigFonts() {
  if (sigFontsLoaded) return; sigFontsLoaded = true;
  const l = document.createElement('link'); l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?' + SIG_FONTS.map(f => 'family=' + f.replace(/ /g, '+')).join('&') + '&display=swap';
  document.head.append(l);
}
function signDialog(tab0) {
  const m = modal(`<div class="dlg-h"><h3>Buat tanda tangan</h3><button class="ib" data-x>${ic('x')}</button></div>
    <div class="seg" id="sgTabs"><button data-tab="draw">Gambar</button><button data-tab="type">Ketik</button><button data-tab="upload">Unggah & hapus latar</button></div>
    <div id="sgBody" style="margin-top:12px"></div>
    <div class="dlg-f"><label class="tgl" style="margin:0 auto 0 0"><input type="checkbox" id="sgStamp"><span>Simpan sebagai stempel</span></label><button class="btn" data-x>Batal</button><button class="btn primary" id="sgSave" disabled>Simpan & pakai</button></div>`, 'xl');
  let tab = tab0, getCanvas = () => null;
  const setReady = ok => { $('#sgSave', m).disabled = !ok; };
  const go = t => {
    tab = t; $$('#sgTabs button', m).forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    const body = $('#sgBody', m); body.innerHTML = ''; setReady(false);
    if (t === 'draw') tabDraw(body); else if (t === 'type') tabType(body); else tabUpload(body);
  };
  function inkRow(cur) {
    return INK.map(c => `<button class="swatch ${cur === c[0] ? 'on' : ''}" data-ink="${c[0]}" style="background:${c[0]}" title="${c[1]}"></button>`).join('');
  }
  function tabDraw(body) {
    body.innerHTML = `<div class="padwrap"><canvas class="sigpad" id="sgPad"></canvas><span class="padhint" id="sgHint">Tanda tangan di sini dengan mouse, trackpad, jari, atau stylus</span></div><div class="row" style="margin-top:10px">${inkRow(INK[0][0])}<input type="color" id="sgCol" value="${INK[0][0]}" title="Warna lain"><span class="sp"></span><span class="sm mut">Tebal</span><input type="range" id="sgSize" min="1" max="9" step=".25" value="3.5" style="width:130px"><button class="btn sm" id="sgUndo">${ic('undo')}Urungkan</button><button class="btn sm" id="sgClear">Hapus</button></div>`;
    const pad = new Pad($('#sgPad', body), () => { setReady(!pad.empty); $('#sgHint', body).hidden = !pad.empty; });
    pad._size = 3.5;
    $('#sgPad', body).addEventListener('pointerdown', () => { $('#sgHint', body).hidden = true; });
    getCanvas = () => { const v = pad.vec(); return v && { vec: v, color: pad.color, canvas: vecCanvas(v, pad.color, 1000) }; };
    const ink = c => { pad.recolor(c); $('#sgCol', body).value = c; $$('[data-ink]', body).forEach(b => b.classList.toggle('on', b.dataset.ink === c)); };
    body.onclick = e => {
      const i = e.target.closest('[data-ink]');
      if (i) ink(i.dataset.ink);
      if (e.target.closest('#sgUndo')) pad.undo();
      if (e.target.closest('#sgClear')) pad.clear();
    };
    body.oninput = e => { if (e.target.id === 'sgSize') pad.size = +e.target.value; if (e.target.id === 'sgCol') ink(e.target.value); };
    m._pad = pad;
  }
  function tabType(body) {
    loadSigFonts();
    let font = SIG_FONTS[0], color = INK[0][0];
    body.innerHTML = `<input class="inp" id="sgName" placeholder="Ketik nama Anda" style="width:100%"><div class="row" style="margin-top:10px">${inkRow(color)}</div><div class="fontgrid" id="sgFonts"></div>`;
    const name = $('#sgName', body), grid = $('#sgFonts', body);
    const paint = () => {
      const t = name.value.trim() || 'Nama Anda';
      grid.innerHTML = SIG_FONTS.map(f => `<button data-f="${f}" class="${f === font ? 'on' : ''}" style="font-family:'${f}',cursive;color:${color}">${esc(t)}</button>`).join('');
      setReady(!!name.value.trim());
    };
    paint();
    body.oninput = paint;
    body.onclick = e => {
      const f = e.target.closest('[data-f]'); if (f) { font = f.dataset.f; paint(); }
      const i = e.target.closest('[data-ink]'); if (i) { color = i.dataset.ink; $$('[data-ink]', body).forEach(b => b.classList.toggle('on', b === i)); paint(); }
    };
    setTimeout(() => name.focus(), 30);
    getCanvas = async () => {
      const t = name.value.trim(), px = 260;
      await document.fonts.load(`${px}px "${font}"`, t).catch(() => { });
      const c = document.createElement('canvas'), x = c.getContext('2d');
      x.font = `${px}px "${font}", cursive`;
      c.width = Math.ceil(x.measureText(t).width + px); c.height = Math.ceil(px * 1.9);
      const y = c.getContext('2d'); y.font = `${px}px "${font}", cursive`; y.fillStyle = color; y.textBaseline = 'middle'; y.fillText(t, px / 2, c.height / 2);
      return trimCanvas(c, 6);
    };
  }
  function tabUpload(body) {
    let src = null, out = null, strength = 0, specks = 50, color = null, srcUrl = '';
    body.innerHTML = `<div id="sgUpZone"><button class="mdrop" id="sgPick" style="padding:42px 18px;margin:0">${ic('up').replace('class="ic"', 'class="ic" style="display:inline-block;vertical-align:-4px;margin-right:6px"')}Pilih foto tanda tangan atau stempel (kertas putih, boleh dari kamera HP)</button></div>
      <div id="sgUpRes" hidden><div class="sigpreview chk" id="sgPrev"></div>
        <div class="row" style="margin-top:10px"><span class="sm mut">Warna</span><button class="chip on" data-c="">Asli</button>${INK.map(c => `<button class="chip" data-c="${c[0]}">${c[1]}</button>`).join('')}<span class="sp"></span><button class="btn sm" id="sgRepick">Ganti foto</button></div>
        <div class="row" style="margin-top:8px;flex-wrap:nowrap"><span class="sm mut" style="width:64px;flex:none">Kekuatan</span><input type="range" id="sgStr" min="-40" max="40" value="0"><span class="sm mut" style="width:64px;flex:none;text-align:right">Bintik</span><input type="range" id="sgSpk" min="0" max="100" value="50"></div>
      </div>`;
    const prev = $('#sgPrev', body);
    const run = () => {
      if (!src) return;
      const r = removeBackground(src, { strength, specks, color });
      out = r.canvas;
      prev.innerHTML = ''; prev.append(out);
      const im = new Image(); im.src = srcUrl; im.className = 'sigbefore'; im.alt = 'Foto asli'; prev.append(im);
      setReady(r.inkShare > 0);
      if (!r.inkShare) toast('Tinta tidak terdeteksi, naikkan Kekuatan');
    };
    const pick = async () => {
      const fs = await pickFiles('image/*', false);
      if (!fs[0]) return;
      try {
        src = await fileToCanvas(fs[0], 1800);
        srcUrl = URL.createObjectURL(fs[0]);
        $('#sgUpZone', body).hidden = true; $('#sgUpRes', body).hidden = false;
        run();
      } catch (e) { toast('Gambar tidak bisa dibaca'); }
    };
    $('#sgPick', body).onclick = pick;
    $('#sgRepick', body).onclick = pick;
    let t = 0;
    body.oninput = e => {
      if (e.target.id === 'sgStr') strength = +e.target.value;
      if (e.target.id === 'sgSpk') specks = +e.target.value;
      clearTimeout(t); t = setTimeout(run, 120);
    };
    body.onclick = e => {
      const c = e.target.closest('[data-c]');
      if (c) { color = c.dataset.c || null; $$('[data-c]', body).forEach(b => b.classList.toggle('on', b === c)); run(); }
    };
    getCanvas = () => out;
    m._loadFile = async f => { src = await fileToCanvas(f, 1800); srcUrl = URL.createObjectURL(f); $('#sgUpZone', body).hidden = true; $('#sgUpRes', body).hidden = false; run(); };
    m._set = (a, b, c) => { if (a != null) strength = a; if (b != null) specks = b; if (c !== undefined) color = c; run(); };
  }
  m.addEventListener('click', async e => {
    if (e.target.closest('[data-x]')) return m.close();
    const tb = e.target.closest('[data-tab]');
    if (tb) return go(tb.dataset.tab);
    if (e.target.id === 'sgSave') {
      const got = await getCanvas(); if (!got) return;
      const vec = got.vec || null, c0 = vec ? got.canvas : got;
      // batasi ukuran simpanan
      let c = c0;
      if (Math.max(c.width, c.height) > 1400) {
        const k = 1400 / Math.max(c.width, c.height), t = document.createElement('canvas'); t.width = Math.round(c.width * k); t.height = Math.round(c.height * k);
        const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, t.width, t.height); c = t;
      }
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      const stamp = $('#sgStamp', m).checked;
      const r = { id: uid(), name: stamp ? 'Stempel' : 'Tanda tangan', kind: stamp ? 'stamp' : 'sig', blob, at: Date.now(), ...(vec ? { vec, color: got.color } : {}) };
      await DB.put('sigs', r);
      m.close();
      if (doc && view === 'sign' && $('#panel')) await renderSignPanel($('#panel'));
      if (doc && $('#scroll')) await beginPlace(r);
    }
  });
  go(tab);
}

/* ---------- panel watermark ---------- */
const WM_DEFAULT = { kind: 'text', text: 'RAHASIA', font: 'helv', bold: true, size: 60, color: '#d92d20', opacity: .18, rot: 45, pos: 'mc', pages: 'all', range: '', scale: 40 };
function drawWmPreview(ov, p) {
  const wm = doc.wm, [W, H] = dims(p);
  if (wm.kind === 'image') {
    const a = assets.get(wm.asset); if (!a) return;
    const tw = W * (wm.scale || 40) / 100, th = tw * a.h / a.w;
    for (const [x, y] of wmPlaces(wm, W, H, tw, th)) {
      const i = document.createElement('img'); i.src = a.url; i.alt = ''; i.className = 'wmk';
      i.style.cssText = `left:${x}px;top:${y}px;width:${tw}px;height:${th}px;opacity:${wm.opacity};transform:translate(-50%,-50%) rotate(${-wm.rot}deg)`;
      ov.append(i);
    }
    return;
  }
  const t = (wm.text || '').replace(/\s*\n\s*/g, ' ');
  if (!t) return;
  const o = { font: wm.font, bold: wm.bold, italic: wm.italic, size: wm.size }, tw = measureCss(t, o);
  for (const [x, y] of wmPlaces(wm, W, H, tw, wm.size)) {
    const s = document.createElement('div'); s.className = 'wmk'; s.textContent = t;
    s.style.cssText = `left:${x}px;top:${y}px;font:${wm.italic ? 'italic ' : ''}${wm.bold ? '700 ' : ''}${wm.size}px/1 ${FONTS[wm.font].css};color:${wm.color};opacity:${wm.opacity};transform:translate(-50%,-50%) rotate(${-wm.rot}deg)`;
    ov.append(s);
  }
}
function renderWmPanel(panel) {
  panel.hidden = false;
  if (!doc.wm) { doc.wm = { ...WM_DEFAULT, ...(wmLast || {}) }; refreshAllOverlays(); commit(); }
  paintWmPanel(panel);
}
let wmLast = null;
function paintWmPanel(panel) {
  const w = doc.wm;
  if (!w) {
    panel.innerHTML = `<h3>Watermark</h3><p class="hint">Watermark dilepas dari dokumen.</p><div class="acts"><button class="btn primary" id="wmOn">${ic('plus')}Tambah watermark</button></div>`;
    $('#wmOn').onclick = () => { doc.wm = { ...WM_DEFAULT, ...(wmLast || {}) }; refreshAllOverlays(); commit(); paintWmPanel(panel); };
    return;
  }
  const a = w.asset && assets.get(w.asset);
  panel.innerHTML = `<h3>Watermark</h3><p class="hint">Pratinjau langsung di halaman. Ikut tersimpan saat diunduh.</p>
    <div class="seg" style="margin-top:12px"><button data-k="text" class="${w.kind === 'text' ? 'on' : ''}">Teks</button><button data-k="image" class="${w.kind === 'image' ? 'on' : ''}">Gambar / logo</button></div>
    ${w.kind === 'text' ? `<label class="lbl">Teks</label><input class="inp" data-w="text" style="width:100%" value="${esc(w.text)}">
      <div class="chips" style="margin-top:6px">${['RAHASIA', 'DRAFT', 'SALINAN', 'CONTOH', 'LUNAS'].map(t => `<button class="chip" data-tx="${t}">${t}</button>`).join('')}</div>
      <label class="lbl">Huruf</label><div class="row" style="flex-wrap:nowrap"><select class="inp" data-w="font" style="flex:1">${Object.entries(FONTS).map(([k, f]) => `<option value="${k}" ${w.font === k ? 'selected' : ''}>${f.label}</option>`).join('')}</select><button class="ib ${w.bold ? 'on' : ''}" data-t="bold">${ic('bold')}</button><button class="ib ${w.italic ? 'on' : ''}" data-t="italic">${ic('italic')}</button><input type="color" data-w="color" value="${w.color}"></div>
      <label class="lbl">Ukuran · <span id="wv-size">${w.size}</span> pt</label><input type="range" data-w="size" min="10" max="160" value="${w.size}">`
    : `<label class="lbl">Gambar</label><div class="row">${a ? `<img src="${a.url}" alt="" style="max-width:90px;max-height:60px;border:1px solid var(--line);border-radius:6px;background:#fff">` : ''}<button class="btn sm" id="wmPick">${ic('up')}${a ? 'Ganti' : 'Pilih gambar'}</button><label class="tgl" style="margin:0"><input type="checkbox" id="wmCut"><span class="sm">Hapus latar</span></label></div>
      <label class="lbl">Ukuran · <span id="wv-scale">${w.scale}</span>% lebar halaman</label><input type="range" data-w="scale" min="5" max="100" value="${w.scale}">`}
    <label class="lbl">Transparansi · <span id="wv-opacity">${Math.round(w.opacity * 100)}</span>%</label><input type="range" data-w="opacity" min="0.03" max="1" step="0.01" value="${w.opacity}">
    <label class="lbl">Kemiringan · <span id="wv-rot">${w.rot}</span>°</label><input type="range" data-w="rot" min="-90" max="90" step="5" value="${w.rot}">
    <label class="lbl">Posisi</label><div class="row" style="align-items:flex-start;gap:14px"><div class="posgrid">${['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'].map(q => `<button data-pos="${q}" class="${w.pos === q ? 'on' : ''}"><i></i></button>`).join('')}</div><button class="chip ${w.pos === 'tile' ? 'on' : ''}" data-pos="tile">Ulang penuh</button></div>
    <label class="lbl">Halaman</label><div class="chips">${[['all', 'Semua'], ['odd', 'Ganjil'], ['even', 'Genap'], ['custom', 'Pilih']].map(q => `<button class="chip ${w.pages === q[0] ? 'on' : ''}" data-pg="${q[0]}">${q[1]}</button>`).join('')}</div>
    ${w.pages === 'custom' ? `<input class="inp" data-w="range" placeholder="mis. 1-3, 5" style="width:100%;margin-top:6px" value="${esc(w.range)}">` : ''}
    <div class="acts"><button class="btn" id="wmDel">${ic('trash')}Lepas</button><button class="btn primary" id="wmSave">${ic('down')}Unduh PDF</button></div>`;
  const redraw = () => { doc.pages.forEach(drawOverlay); };
  panel.oninput = e => {
    const k = e.target.dataset.w; if (!k) return;
    w[k] = e.target.type === 'range' ? +e.target.value : e.target.value;
    const lab = $('#wv-' + k); if (lab) lab.textContent = k === 'opacity' ? Math.round(w[k] * 100) : w[k];
    wmLast = { ...w }; redraw();
  };
  panel.onchange = e => { if (e.target.dataset.w) commit(); };
  panel.onclick = async e => {
    const q = (s) => e.target.closest(s);
    let b;
    if ((b = q('[data-k]'))) { w.kind = b.dataset.k; commit(); redraw(); paintWmPanel(panel); }
    else if ((b = q('[data-tx]'))) { w.text = b.dataset.tx; commit(); redraw(); paintWmPanel(panel); }
    else if ((b = q('[data-t]'))) { w[b.dataset.t] = !w[b.dataset.t]; commit(); redraw(); paintWmPanel(panel); }
    else if ((b = q('[data-pos]'))) { w.pos = b.dataset.pos; commit(); redraw(); paintWmPanel(panel); }
    else if ((b = q('[data-pg]'))) { w.pages = b.dataset.pg; commit(); redraw(); paintWmPanel(panel); }
    else if (q('#wmDel')) { wmLast = { ...w }; doc.wm = null; commit(); redraw(); paintWmPanel(panel); }
    else if (q('#wmSave')) openSave();
    else if (q('#wmPick')) {
      const fs = await pickFiles('image/*', false); if (!fs[0]) return;
      let blob = fs[0];
      if ($('#wmCut') && $('#wmCut').checked) { const c = await fileToCanvas(fs[0], 1600); blob = await new Promise(r => removeBackground(c, {}).canvas.toBlob(r, 'image/png')); }
      const asset = await newAsset(blob); w.asset = asset.id; commit(); redraw(); paintWmPanel(panel);
    }
  };
}

/* ---------- kompres & resolusi ---------- */
let optState = { level: 'seimbang', target: 1, stripMeta: true, flatten: false, dpi: 300, ai: null, mode: 'auto', clean: true };
let optRun = 0, gpuProbe = null, built = null;
async function currentBytes(onP) {
  if (built && built.key === curSnap) return built.bytes;
  const bytes = await buildPdf(doc, { onProgress: onP });
  built = { key: curSnap, bytes };
  return bytes;
}
function mountOptimize(c, panel, kind) {
  panel.hidden = false;
  c.innerHTML = '<div class="cmp" id="cmpWrap"></div>';
  mountViewerInCmp();
  if (kind === 'compress') paintCompress(panel); else paintEnhance(panel);
}
function mountViewerInCmp() {
  const w = $('#cmpWrap');
  if (lastResult) return renderCompare();
  w.innerHTML = '';
  mountViewer(w, false);
}
function statRows(a, bytes) {
  return `<div class="stat"><span>Ukuran sekarang</span><b>${fmtSize(bytes)}</b>
    <span>Halaman</span><b>${a.pages}</b>
    <span>Gambar di dalam</span><b>${a.images}${a.imgBytes && a.total ? ' · ' + Math.round(100 * Math.min(1, a.imgBytes / a.total)) + '% ukuran' : ''}</b>
    ${a.scan ? `<span>Halaman hasil scan</span><b>${a.scan}${a.dpi ? ' · ±' + a.dpi + ' dpi' : ''}</b>` : ''}
    ${a.vector ? `<span>Halaman teks/vektor</span><b>${a.vector}</b>` : ''}</div>`;
}
async function paintCompress(panel) {
  panel.innerHTML = `<h3>Kompres PDF</h3><p class="hint">Gambar diperkecil, teks tetap tajam dan bisa dipilih. Berjalan otomatis.</p><div id="cStat" class="stat"><span>Menganalisis…</span><b></b></div>
    <label class="lbl">Tingkat</label><div id="cLv">${Object.entries(LEVELS).map(([k, l]) => `<button class="lvl ${optState.level === k ? 'on' : ''}" data-l="${k}"><b>${l.label}</b><span>${l.hint}</span></button>`).join('')}
      <button class="lvl ${optState.level === 'target' ? 'on' : ''}" data-l="target"><b>Target ukuran</b><span>Untuk batas unggah, mis. maksimal 2 MB</span></button></div>
    <div id="cTarget" ${optState.level === 'target' ? '' : 'hidden'}><div class="row" style="margin-top:8px;flex-wrap:nowrap"><input class="inp" id="cMb" type="number" min="0.05" step="0.1" value="${optState.target}" style="width:90px"><span class="sm mut">MB</span><div class="chips">${[.5, 1, 2, 5].map(v => `<button class="chip" data-mb="${v}">${String(v).replace('.', ',')}</button>`).join('')}</div></div></div>
    <label class="tgl"><input type="checkbox" id="cFlat" ${optState.flatten ? 'checked' : ''}><span>Ratakan seluruh halaman<small>Paling kecil untuk file penuh grafik, tetapi teks tak lagi bisa dipilih.</small></span></label>
    <div id="cRes"></div>`;
  let bytes;
  try { bytes = await currentBytes(() => { }); } catch (e) { $('#cStat').innerHTML = `<span>${esc(e.message)}</span><b></b>`; return; }
  analyze(bytes).then(a => { const s = $('#cStat'); if (s) s.outerHTML = statRows(a, bytes.length).replace('class="stat"', 'class="stat" id="cStat"'); }).catch(() => { });
  const rerun = () => runCompress(panel);
  panel.onclick = e => {
    const l = e.target.closest('[data-l]');
    if (l) { optState.level = l.dataset.l; $$('#cLv .lvl').forEach(b => b.classList.toggle('on', b === l)); $('#cTarget').hidden = optState.level !== 'target'; rerun(); return; }
    const mb = e.target.closest('[data-mb]');
    if (mb) { optState.target = +mb.dataset.mb; $('#cMb').value = optState.target; rerun(); return; }
    handleResActions(e, panel, 'compress');
  };
  panel.onchange = e => {
    if (e.target.id === 'cMb') { optState.target = Math.max(.05, +e.target.value || 1); rerun(); }
    if (e.target.id === 'cFlat') { optState.flatten = e.target.checked; rerun(); }
  };
  if (lastResult && lastResult.kind === 'compress') paintResult(); else rerun();
}
async function runCompress() {
  const id = ++optRun, res = $('#cRes');
  res.innerHTML = `<div class="res"><b id="optT">Mengompres…</b><div class="prog"><i id="optP"></i></div></div>`;
  const on = (p, s) => { if (id !== optRun) return; const P = $('#optP'), T = $('#optT'); if (P) P.style.width = Math.round(clamp(p, 0, 1) * 100) + '%'; if (T && s) T.textContent = s; };
  try {
    const bytes = await currentBytes(() => { });
    const L = LEVELS[optState.level];
    const o = optState.level === 'target' ? { target: optState.target * 1048576, allowFlatten: optState.flatten } : { ...L, flatten: optState.flatten, stripMeta: true };
    const r = await compress(bytes, o, on);
    if (id !== optRun) return;
    const better = r.bytes.length < bytes.length;
    lastResult = { kind: 'compress', input: bytes, output: better ? r.bytes : bytes, better, hit: r.hit, dpi: r.dpi, flat: r.flat, target: o.target, key: curSnap };
    paintResult();
    renderCompare();
  } catch (e) {
    if (id === optRun) res.innerHTML = `<div class="res"><b>Gagal mengompres</b><p>${esc(e.message || e)}</p></div>`;
  }
}
function paintResult() {
  const r = lastResult, box = $('#cRes') || $('#eRes'); if (!box || !r) return;
  const a = r.input.length, b = r.output.length, pct = Math.round((1 - b / a) * 100);
  let html = '';
  if (r.kind === 'compress') {
    if (!r.better) html = `<div class="res"><b>Sudah optimal</b><p>File ini tidak bisa diperkecil lagi tanpa merusaknya (${fmtSize(a)}). Coba “Sekecil mungkin” atau “Ratakan seluruh halaman”.</p></div>`;
    else html = `<div class="res good"><div class="big">${fmtSize(b)} <span class="pct">−${pct}%</span></div><p>Dari ${fmtSize(a)}${r.dpi ? ' · gambar ' + r.dpi + ' dpi' : ''}${r.flat ? ' · halaman diratakan' : ''}${r.target && !r.hit ? ' · target belum tercapai, ini ukuran terkecil tanpa meratakan halaman' : ''}</p></div>`;
  } else {
    const q = r.report;
    if (!q.images && !q.raster) html = `<div class="res"><b>Tidak ada yang perlu ditingkatkan</b><p>${q.vector ? 'Halaman berisi teks dan garis vektor yang sudah tajam di resolusi berapa pun.' : 'Gambar di dalam PDF sudah mencapai resolusi target atau formatnya tidak didukung.'}${q.skipped ? ' ' + q.skipped + ' gambar dilewati.' : ''}</p></div>`;
    else html = `<div class="res good"><div class="big">±${Math.round(q.from)} → ${Math.round(q.to)} dpi</div><p>${q.images + q.raster} gambar ditingkatkan${q.ai ? ' · ' + q.ai + ' dengan AI' : ''}${q.vector ? ' · ' + q.vector + ' halaman vektor tetap asli' : ''} · ukuran ${fmtSize(a)} → ${fmtSize(b)}${q.aiError ? ' · AI tidak tersedia, memakai mode cepat' : ''}</p></div>`;
  }
  const useful = r.kind === 'compress' ? r.better : (r.report.images || r.report.raster);
  box.innerHTML = html + (useful ? `<div class="acts"><button class="btn primary" data-res="down">${ic('down')}Unduh</button><button class="btn" data-res="apply">Pakai di editor</button></div>` : '');
}
async function handleResActions(e, panel, kind) {
  const b = e.target.closest('[data-res]'); if (!b || !lastResult) return;
  const r = lastResult, blob = new Blob([r.output], { type: 'application/pdf' });
  const name = doc.name + (kind === 'compress' ? ' (kompres)' : ' (HD)') + '.pdf';
  if (b.dataset.res === 'down') {
    if (!r.saved) {
      r.saved = true;
      const note = kind === 'compress' ? fmtSize(r.input.length) + ' → ' + fmtSize(r.output.length) : '±' + Math.round(r.report.from) + ' → ' + Math.round(r.report.to) + ' dpi';
      await saveResultHistory(kind, name, blob, note, doc.pages.length);
    }
    saveBlob(blob, name);
  } else if (b.dataset.res === 'apply') {
    busy('Memakai hasil');
    try {
      const s = await registerFile(blob, name), pages = await sourcePages(s);
      doc.pages = pages; doc.wm = null;
      lastResult = null; commit();
      thumbCache.clear(); runsCache.clear();
      done(); toast('Dokumen memakai hasil ini. Bisa diurungkan.'); show('edit');
    } catch (err) { done(); toast(err.message); }
  }
}
async function paintEnhance(panel) {
  if (optState.ai == null) optState.ai = false;
  panel.innerHTML = `<h3>Tingkatkan resolusi</h3><p class="hint">Gambar dan halaman scan diperbesar dan dipertajam di tempatnya. Teks vektor tidak disentuh karena sudah tajam.</p><div id="eStat" class="stat"><span>Menganalisis…</span><b></b></div>
    <label class="lbl">Target resolusi</label><div class="chips">${[200, 300, 400, 600].map(d => `<button class="chip ${optState.dpi === d ? 'on' : ''}" data-d="${d}">${d} dpi</button>`).join('')}</div>
    <label class="lbl">Jenis isi</label><div class="seg">${[['auto', 'Otomatis'], ['doc', 'Dokumen'], ['photo', 'Foto']].map(m => `<button data-mode="${m[0]}" class="${optState.mode === m[0] ? 'on' : ''}">${m[1]}</button>`).join('')}</div>
    <label class="tgl"><input type="checkbox" id="eAI" ${optState.ai ? 'checked' : ''}><span>Pakai AI (lebih detail)<small id="eAiHint">Memeriksa perangkat…</small></span></label>
    <label class="tgl"><input type="checkbox" id="eClean" ${optState.clean ? 'checked' : ''}><span>Bersihkan & pertajam scan<small>Bayangan dan kertas kusam dibuat putih, meski resolusinya sudah cukup.</small></span></label>
    <div class="acts"><button class="btn primary" id="eGo">${ic('enhance')}Tingkatkan</button></div>
    <div id="eRes"></div>`;
  if (gpuProbe == null) gpuProbe = probeGpu();
  gpuProbe.then(g => {
    const h = $('#eAiHint'); if (!h) return;
    h.textContent = g ? 'Sekitar 1 menit per halaman. Model ±34 MB diunduh sekali, lalu berjalan di perangkat.' : 'Tanpa GPU: berjalan di prosesor, bisa beberapa menit per halaman.';
    // otomatis menyala hanya bila ada GPU dan dokumennya pendek; dokumen panjang memakai mode cepat
    if (g && optState.aiAuto == null && doc && doc.pages.length <= 10) { optState.aiAuto = true; optState.ai = true; const c = $('#eAI'); if (c) c.checked = true; }
  });
  let bytes;
  try { bytes = await currentBytes(() => { }); } catch (e) { $('#eStat').innerHTML = `<span>${esc(e.message)}</span><b></b>`; return; }
  analyze(bytes).then(a => { const s = $('#eStat'); if (s) s.outerHTML = statRows(a, bytes.length).replace('class="stat"', 'class="stat" id="eStat"'); }).catch(() => { });
  panel.onclick = e => {
    const d = e.target.closest('[data-d]');
    if (d) { optState.dpi = +d.dataset.d; $$('[data-d]', panel).forEach(x => x.classList.toggle('on', x === d)); return; }
    const m = e.target.closest('[data-mode]');
    if (m) { optState.mode = m.dataset.mode; $$('[data-mode]', panel).forEach(x => x.classList.toggle('on', x === m)); return; }
    if (e.target.closest('#eGo')) return runEnhance();
    handleResActions(e, panel, 'enhance');
  };
  panel.onchange = e => {
    if (e.target.id === 'eAI') optState.ai = e.target.checked;
    if (e.target.id === 'eClean') optState.clean = e.target.checked;
  };
  if (lastResult && lastResult.kind === 'enhance') paintResult();
}
async function runEnhance() {
  const id = ++optRun, res = $('#eRes'), go = $('#eGo');
  go.disabled = true;
  res.innerHTML = `<div class="res"><b id="optT">Memproses…</b><div class="prog"><i id="optP"></i></div></div>`;
  const on = (p, s) => { if (id !== optRun) return; const P = $('#optP'), T = $('#optT'); if (P) P.style.width = Math.round(clamp(p, 0, 1) * 100) + '%'; if (T && s) T.textContent = s; };
  try {
    const bytes = await currentBytes(() => { });
    const r = await enhance(bytes, { dpi: optState.dpi, ai: optState.ai, mode: optState.mode, clean: optState.clean }, on);
    if (id !== optRun) return;
    lastResult = { kind: 'enhance', input: bytes, output: r.bytes, report: r.report, key: curSnap };
    paintResult();
    if (r.report.images || r.report.raster) renderCompare();
  } catch (e) {
    if (id === optRun) res.innerHTML = `<div class="res"><b>Gagal</b><p>${esc(e.message || e)}</p></div>`;
  }
  const g = $('#eGo'); if (g) g.disabled = false;
}

/* ---------- banding sebelum/sesudah ---------- */
let cmp = { page: 0, zoom: 1, a: null, b: null };
async function renderCompare() {
  const w = $('#cmpWrap'), r = lastResult; if (!w || !r) return;
  cleanupViewer();
  if (cmp.a) { cmp.a.destroy(); cmp.b.destroy(); cmp.a = cmp.b = null; }
  const seq = ++renderSeq;
  const A = (await openPdfjs(new Blob([r.input]))).pdf, B = (await openPdfjs(new Blob([r.output]))).pdf;
  if (seq !== renderSeq || !w.isConnected) { A.destroy(); B.destroy(); return; }
  cmp.a = A; cmp.b = B; cmp.page = clamp(cmp.page, 0, A.numPages - 1);
  w.innerHTML = `<div class="cmpbar"><button class="ib" id="cpPrev">‹</button><span class="sm" id="cpN"></span><button class="ib" id="cpNext">›</button><span class="sp"></span><span class="sm mut">Perbesar</span><div class="chips">${[1, 1.5, 2, 3].map(z => `<button class="chip ${cmp.zoom === z ? 'on' : ''}" data-z="${z}">${z * 100}%</button>`).join('')}</div></div>
    <div class="cmpview" id="cpV"><div class="cmpbox" id="cpB" style="--cut:50%"><canvas class="a"></canvas><canvas class="b"></canvas><div class="cmpline" id="cpL"></div><span class="cmptag" style="left:8px">Asli</span><span class="cmptag" style="right:8px">Hasil</span></div></div>`;
  $('#cpPrev').onclick = () => { if (cmp.page > 0) { cmp.page--; paintCompare(); } };
  $('#cpNext').onclick = () => { if (cmp.page < cmp.a.numPages - 1) { cmp.page++; paintCompare(); } };
  $('.cmpbar', w).addEventListener('click', e => { const z = e.target.closest('[data-z]'); if (z) { cmp.zoom = +z.dataset.z; $$('[data-z]', w).forEach(x => x.classList.toggle('on', x === z)); paintCompare(); } });
  const box = $('#cpB');
  const line = $('#cpL');
  line.onpointerdown = e => {
    e.preventDefault();
    track(ev => { const q = box.getBoundingClientRect(); box.style.setProperty('--cut', clamp((ev.clientX - q.left) / q.width * 100, 0, 100) + '%'); }, () => { });
  };
  paintCompare();
}
async function paintCompare() {
  const box = $('#cpB'); if (!box) return;
  $('#cpN').textContent = 'Halaman ' + (cmp.page + 1) + ' dari ' + cmp.a.numPages;
  const seq = ++cmp.seq || (cmp.seq = 1);
  const pa = await cmp.a.getPage(cmp.page + 1), pb = await cmp.b.getPage(cmp.page + 1);
  const dpr = Math.min(devicePixelRatio || 1, 2), v = $('#cpV');
  const fit = Math.min((v.clientWidth - 36) / pa.getViewport({ scale: 1 }).width, 1.4), z = fit * cmp.zoom;
  const va = pa.getViewport({ scale: z * dpr }), vb = pb.getViewport({ scale: z * dpr });
  box.style.width = va.width / dpr + 'px'; box.style.height = va.height / dpr + 'px';
  const draw = async (pg, vp, c) => {
    const t = document.createElement('canvas'); t.width = Math.floor(vp.width); t.height = Math.floor(vp.height);
    const x = t.getContext('2d', { alpha: false }); x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height);
    await pg.render({ canvasContext: x, viewport: vp }).promise;
    if (seq !== cmp.seq) return;
    c.width = t.width; c.height = t.height; c.getContext('2d').drawImage(t, 0, 0);
  };
  await Promise.all([draw(pa, va, $('canvas.a', box)), draw(pb, vb, $('canvas.b', box))]);
}

/* ---------- papan ketik ---------- */
addEventListener('keydown', e => {
  const t = e.target, typing = t && (t.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(t.tagName));
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if ($('#ws').hidden || !doc) return;
  if (mod && k === 's') { e.preventDefault(); openSave(); return; }
  if (mod && k === 'f' && ['edit', 'sign', 'wm'].includes(view)) { e.preventDefault(); openFind(); return; }
  if (typing) return;
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (view === 'pages') {
    if ((k === 'delete' || k === 'backspace') && pageSel.size) { e.preventDefault(); removePages([...pageSel]); }
    if (mod && k === 'a') { e.preventDefault(); pageSel = new Set(doc.pages.map(p => p.id)); markSel(); renderPgBar(); }
    return;
  }
  if (k === 'escape' && placing) return cancelPlace();
  if (k === 'escape' && popEl) return closePop();
  const s = selected();
  if (s) {
    if ((s.o.type === 'tbox' || s.o.type === 'text') && !mod && !e.altKey && (k === 'enter' || e.key.length === 1)) { if (k === 'enter') e.preventDefault(); return startTextEdit(s.p, s.o.id); }
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); objAction('del'); }
    else if (k === 'escape') selectObj(s.p.id, null);
    else if (k.startsWith('arrow')) {
      e.preventDefault();
      const n = e.shiftKey ? 10 : 1;
      if (k === 'arrowleft') s.o.x -= n; if (k === 'arrowright') s.o.x += n; if (k === 'arrowup') s.o.y -= n; if (k === 'arrowdown') s.o.y += n;
      drawOverlay(s.p); clearTimeout(nudgeT); nudgeT = setTimeout(commit, 400);
    }
    else if (mod && k === 'd') { e.preventDefault(); objAction('dup'); }
  } else if (k === 'escape' && tool !== 'select') setTool('select');
});
// font tampilan selesai dimuat: watermark/teks digambar ulang dengan ukuran yang benar
document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => { if (doc && pgEls.size && !editingEl) refreshAllOverlays(); });
let nudgeT = 0;
// klik di luar kotak teks yang sedang diketik (selain bilah properti) menyelesaikan pengetikan
addEventListener('pointerdown', e => {
  if (editingEl && !e.target.closest('[contenteditable], #props, #scroll, .pop')) commitText();
}, true);
addEventListener('resize', () => { if (fitMode && $('#scroll') && doc && pgEls.size) applyFit(); });

/* ---------- mulai ---------- */
renderHome();
$('#home').hidden = false;

window.PDFAPP = {
  get doc() { return doc; }, get view() { return view; }, get zoom() { return zoom; }, get lastResult() { return lastResult; }, get merge() { return merge; }, get sel() { return sel; },
  openFiles, show, buildPdf, setTool, addToMerge, doMerge, openSave, undo, redo, commit, drawOverlay, selectObj, signDialog, DB, placeSignature, beginPlace, styleSig, get placing() { return placing; }, removeBackground, fileToCanvas, runCompress, runEnhance, get optState() { return optState; }, goHome, getRuns, startRunEdit, commitText, movePages, setPageSel: s => { pageSel = new Set(s); }, insertFiles, sources, assets,
};
