// Two stores: finds (key id) and kv (settings, timer, draft, backup dates).
let db;
const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = (s, mode, fn) => new Promise((ok, no) => { const t = db.transaction(s, mode); fn(t.objectStore(s)); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
export async function open() {
  const r = indexedDB.open('leak-log', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('finds', { keyPath: 'id' }).createIndex('when', 'when'); r.result.createObjectStore('kv'); };
  db = await done(r);
  db.onversionchange = () => db.close();
}
export const all = () => done(db.transaction('finds').objectStore('finds').getAll());
export const put = (...f) => tx('finds', 'readwrite', s => f.forEach(x => s.put(x)));
export const del = (...ids) => tx('finds', 'readwrite', s => ids.forEach(i => s.delete(i)));
export const replaceAll = f => tx('finds', 'readwrite', s => { s.clear(); f.forEach(x => s.put(x)); }); // one transaction: all or nothing
export const get = k => done(db.transaction('kv').objectStore('kv').get(k));
export const set = (k, v) => tx('kv', 'readwrite', s => v === undefined ? s.delete(k) : s.put(v, k));
