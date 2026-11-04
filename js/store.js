// store.js — IndexedDB `amatu-pdf` (ikut tersinkron lewat amatu.js) + Cache API untuk file besar (hanya di perangkat ini).
const DB = 'amatu-pdf', BIG = 'amatu-pdf-big-v1', BIG_MIN = 18e6;
let dbp = null;

const STORES = { history: { keyPath: 'id' }, projects: { keyPath: 'id' }, sigs: { keyPath: 'id' }, files: undefined };
function open() {
  if (dbp) return dbp;
  // tanpa nomor versi: basis data bisa saja sudah dibuat ulang oleh sinkronisasi portal dengan versi lain
  const once = version => new Promise((res, rej) => {
    const r = version ? indexedDB.open(DB, version) : indexedDB.open(DB);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const [n, o] of Object.entries(STORES)) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, o);
    };
    r.onsuccess = () => {
      const d = r.result;
      if (Object.keys(STORES).some(n => !d.objectStoreNames.contains(n))) { const v = d.version + 1; d.close(); return once(v).then(res, rej); }
      d.onversionchange = () => { d.close(); dbp = null; };
      res(d);
    };
    r.onerror = () => rej(r.error);
  });
  dbp = once();
  return dbp;
}

function tx(store, mode, fn) {
  return open().then(d => new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    let out;
    const q = fn(s);
    if (q) q.onsuccess = () => { out = q.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Penyimpanan perangkat penuh'));
  }));
}

export const getAll = store => tx(store, 'readonly', s => s.getAll()).then(a => a || []);
export const get = (store, k) => tx(store, 'readonly', s => s.get(k));
export const put = (store, v, k) => tx(store, 'readwrite', s => (k === undefined ? s.put(v) : s.put(v, k)));
export const del = (store, k) => tx(store, 'readwrite', s => s.delete(k));

const bigUrl = id => location.origin + '/pdf/_big/' + encodeURIComponent(id);

// File ≤ 18 MB tersimpan di IndexedDB (ikut akun). Lebih besar: Cache API, hanya di perangkat ini.
export async function putFile(id, blob) {
  if (blob.size >= BIG_MIN && self.caches) {
    const c = await caches.open(BIG);
    await c.put(bigUrl(id), new Response(blob, { headers: { 'content-type': blob.type || 'application/pdf', 'content-length': String(blob.size) } }));
    return 'device';
  }
  await put('files', blob, id);
  return 'sync';
}

export async function getFile(id) {
  const v = await get('files', id).catch(() => null);
  if (v) return v;
  if (!self.caches) return null;
  const c = await caches.open(BIG), r = await c.match(bigUrl(id));
  return r ? r.blob() : null;
}

export async function delFile(id) {
  await del('files', id).catch(() => { });
  if (self.caches) { const c = await caches.open(BIG); await c.delete(bigUrl(id)); }
}
