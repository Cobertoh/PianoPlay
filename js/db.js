// PianoPlay - IndexedDB storage for things too big for localStorage: recordings and attached scores.
// Falls back to memory when IndexedDB is unavailable (private mode on some browsers).
const NAME = 'pianoplay', VER = 1;
let dbp = null;
const mem = { recordings: new Map(), scores: new Map() };

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res) => {
    if (typeof indexedDB === 'undefined') return res(null);
    const rq = indexedDB.open(NAME, VER);
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains('recordings')) { const s = db.createObjectStore('recordings', { keyPath: 'id' }); s.createIndex('profile', 'profile'); }
      if (!db.objectStoreNames.contains('scores')) db.createObjectStore('scores', { keyPath: 'id' });
    };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => res(null);
    rq.onblocked = () => res(null);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const db = await open();
  if (!db) return fn(null);
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode); const s = t.objectStore(store);
    let out; Promise.resolve(fn(s)).then((v) => { out = v; });
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const DB = {
  async putRecording(rec) { return tx('recordings', 'readwrite', (s) => (s ? req(s.put(rec)) : mem.recordings.set(rec.id, rec))); },
  async getRecording(id) { return tx('recordings', 'readonly', (s) => (s ? req(s.get(id)) : mem.recordings.get(id))); },
  async deleteRecording(id) { return tx('recordings', 'readwrite', (s) => (s ? req(s.delete(id)) : mem.recordings.delete(id))); },
  async listRecordings(profile) {
    const all = await tx('recordings', 'readonly', (s) => (s ? req(s.getAll()) : [...mem.recordings.values()]));
    return (all || []).filter((r) => !profile || r.profile === profile).sort((a, b) => b.at - a.at);
  },
  /** Attached scores (user MIDI/MusicXML for catalog pieces or lessons): {id, name, kind, data:ArrayBuffer} */
  async putScore(rec) { return tx('scores', 'readwrite', (s) => (s ? req(s.put(rec)) : mem.scores.set(rec.id, rec))); },
  async getScore(id) { return tx('scores', 'readonly', (s) => (s ? req(s.get(id)) : mem.scores.get(id))); },
  async deleteScore(id) { return tx('scores', 'readwrite', (s) => (s ? req(s.delete(id)) : mem.scores.delete(id))); },
  async listScores() { return (await tx('scores', 'readonly', (s) => (s ? req(s.getAllKeys()) : [...mem.scores.keys()]))) || []; },
};
