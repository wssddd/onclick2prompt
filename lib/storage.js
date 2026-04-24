// IndexedDB wrapper for onclick2prompt.
// Two stores: `prompts` (metadata + body) and `thumbs` (Blob PNGs).
// `chrome.storage.local` holds settings only (see getSettings / setSettings).

const DB_NAME = "onclick2prompt";
const DB_VERSION = 1;

let _dbPromise = null;

function openDb() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      if (!db.objectStoreNames.contains("prompts")) {
        const s = db.createObjectStore("prompts", { keyPath: "id" });
        s.createIndex("createdAt", "createdAt");
        s.createIndex("tags", "tags", { multiEntry: true });
        s.createIndex("sourceUrl", "sourceUrl");
      }
      if (!db.objectStoreNames.contains("thumbs")) {
        db.createObjectStore("thumbs", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return _dbPromise;
}

// Wrap a single IDB request as a promise. IMPORTANT: do not cross `await`
// boundaries with a shared transaction object — IDB auto-commits between
// microtask turns and will throw TransactionInactiveError. Every exported
// helper below opens its own transaction and finishes inside one turn.
function reqAsPromise(req) {
  return new Promise((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

function txAsPromise(tx) {
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onabort = () => rej(tx.error);
    tx.onerror = () => rej(tx.error);
  });
}

async function withStore(storeNames, mode, fn) {
  const db = await openDb();
  const tx = db.transaction(storeNames, mode);
  const stores = Array.isArray(storeNames)
    ? Object.fromEntries(storeNames.map((n) => [n, tx.objectStore(n)]))
    : tx.objectStore(storeNames);
  const result = await fn(stores);
  await txAsPromise(tx);
  return result;
}

// ---- Prompts ------------------------------------------------------------

export async function putPrompt(prompt) {
  await withStore("prompts", "readwrite", (s) => reqAsPromise(s.put(prompt)));
  return prompt;
}

export async function getPrompt(id) {
  return withStore("prompts", "readonly", (s) => reqAsPromise(s.get(id)));
}

export async function deletePrompt(id) {
  return withStore(["prompts", "thumbs"], "readwrite", async (s) => {
    const prompt = await reqAsPromise(s.prompts.get(id));
    await reqAsPromise(s.prompts.delete(id));
    if (prompt && prompt.thumbId) {
      await reqAsPromise(s.thumbs.delete(prompt.thumbId));
    }
  });
}

export async function listPrompts({ limit = 500 } = {}) {
  return withStore("prompts", "readonly", (s) => {
    const idx = s.index("createdAt");
    return new Promise((resolve, reject) => {
      const out = [];
      const req = idx.openCursor(null, "prev");
      req.onsuccess = () => {
        const c = req.result;
        if (!c || out.length >= limit) return resolve(out);
        out.push(c.value);
        c.continue();
      };
      req.onerror = () => reject(req.error);
    });
  });
}

export async function countPrompts() {
  return withStore("prompts", "readonly", (s) => reqAsPromise(s.count()));
}

// ---- Thumbs -------------------------------------------------------------

export async function putThumb(thumb) {
  await withStore("thumbs", "readwrite", (s) => reqAsPromise(s.put(thumb)));
  return thumb;
}

export async function getThumb(id) {
  if (!id) return null;
  return withStore("thumbs", "readonly", (s) => reqAsPromise(s.get(id)));
}

// ---- Settings (chrome.storage.local) ------------------------------------

export const DEFAULT_SETTINGS = {
  defaultPlatform: "claude",
  lastPlatform: null,          // last platform actually sent to (any surface)
  saveOnSend: false,
  captureThumb: "auto",
  shortcutName: "Onclick2Prompt",
  notesMode: "auto",           // "auto" | "shortcut" | "clipboard"
  theme: "claude",
};

export async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get({ settings: DEFAULT_SETTINGS }, (r) => {
      resolve({ ...DEFAULT_SETTINGS, ...(r.settings || {}) });
    });
  });
}

export async function setSettings(patch) {
  const cur = await getSettings();
  const next = { ...cur, ...patch };
  return new Promise((resolve) => {
    chrome.storage.local.set({ settings: next }, () => resolve(next));
  });
}
