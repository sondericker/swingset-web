// The song library on this device (IndexedDB): {name, json, title, composer, style, info, updated} per song.
const DB = "swingset", STORE = "songs", SETTINGS = "settings";

function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "name" });
      if (!db.objectStoreNames.contains(SETTINGS)) db.createObjectStore(SETTINGS);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

let dbp = null;
const db = () => (dbp ||= open());

function req(r) {
  return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}

async function tx(store, mode, fn) {
  const d = await db();
  const t = d.transaction(store, mode);
  const out = await fn(t.objectStore(store));
  await new Promise((resolve, reject) => { t.oncomplete = resolve; t.onerror = () => reject(t.error); t.onabort = () => reject(t.error); });
  return out;
}

export const songs = {
  all: () => tx(STORE, "readonly", (s) => req(s.getAll())),
  get: (name) => tx(STORE, "readonly", (s) => req(s.get(name))),
  put: (song) => tx(STORE, "readwrite", (s) => req(s.put({ ...song, updated: Date.now() }))),
  putMany: (list) => tx(STORE, "readwrite", async (s) => { for (const x of list) s.put({ ...x, updated: Date.now() }); }),
  remove: (name) => tx(STORE, "readwrite", (s) => req(s.delete(name))),
};

export const settings = {
  get: (key, dflt) => tx(SETTINGS, "readonly", (s) => req(s.get(key))).then((v) => (v === undefined ? dflt : v)),
  set: (key, value) => tx(SETTINGS, "readwrite", (s) => req(s.put(value, key))),
};

/** Ask the browser to keep the library even when storage runs low (home-screen apps usually get this). */
export async function persist() {
  try { return navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; } catch { return false; }
}
