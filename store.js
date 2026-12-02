// Saved analyses live in IndexedDB on this device (screenshots make them too big for localStorage).
const DB = "mazen-tool", STORE = "reports";
let dbp;
function db() {
  return (dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: "id" });
      if (!d.objectStoreNames.contains("state")) d.createObjectStore("state"); // last result of each tool
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
const tx = async (mode, fn) => {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
  });
};
export async function saveReport(r) {
  await tx("readwrite", (s) => s.put(r));
  // keep only the 15 most recent reports on this device
  const all = (await tx("readonly", (s) => s.getAll())) || [];
  const old = all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(15);
  if (old.length) await tx("readwrite", (s) => old.forEach((o) => s.delete(o.id)));
}
export const getReport = (id) => tx("readonly", (s) => s.get(id));
export const deleteReport = (id) => tx("readwrite", (s) => s.delete(id));
export async function listReports() {
  const all = await tx("readonly", (s) => s.getAll());
  return (all || []).map((r) => ({ id: r.id, domain: r.domain, createdAt: r.createdAt, overall: r.overall, pages: r.pages.length, counts: r.counts }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// last result of each tool (CRO, compare, insights, last audit) so switching tabs or reloading keeps it
async function stx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction("state", mode);
    const out = fn(t.objectStore("state"));
    t.oncomplete = () => res(out?.result);
    t.onerror = () => rej(t.error);
  });
}
export const saveState = (key, value) => stx("readwrite", (s) => s.put(value, key)).catch(() => {});
export const loadState = (key) => stx("readonly", (s) => s.get(key)).catch(() => null);
