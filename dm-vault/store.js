// Storage. Every record is one document { t: type, ... } in the "vault" collection.
// On claude.ai it lives in the page's private database; opened as a plain file it lives in this browser.
const Store = (() => {
  const docs = new Map();      // id -> record
  const dirty = new Map();     // id -> true while an edit is waiting or being saved
  const timers = new Map();
  const KEY = 'dm-vault';
  let db = null, local = false, onChange = () => {}, onStatus = () => {};

  const same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
  function sortKeys(v) {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])]));
    return v;
  }
  const clean = v => JSON.parse(JSON.stringify(v));

  function saveLocal() {
    try {
      localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(docs)));
      onStatus('');
    } catch { onStatus('This browser refused to save. Download a backup from Options before you close the page.'); }
  }

  async function push(id, tries = 0) {
    timers.delete(id);
    if (dirty.get(id) === 'saving') { timers.set(id, setTimeout(push, 300, id)); return; }
    dirty.set(id, 'saving');
    const ref = db.collection('vault').doc(id), sent = docs.has(id) ? clean(docs.get(id)) : null;
    try {
      if (sent) await ref.set(sent); else await ref.delete();
      if (timers.has(id)) dirty.set(id, 'waiting'); else dirty.delete(id);
      if (!dirty.size) onStatus('');
    } catch (e) {
      dirty.set(id, 'waiting');
      if (tries < 4 && !['quota_exceeded', 'invalid_argument', 'revoked', 'not_granted'].includes(e?.code)) {
        if (!timers.has(id)) timers.set(id, setTimeout(push, 800 * 2 ** tries, id, tries + 1));
        onStatus('Saving is slow. Still trying.');
      } else if (e?.code === 'quota_exceeded') onStatus('Not saved: the vault is full. Delete some old records, then edit again.');
      else onStatus('Your last change was not saved. Download a backup from Options, then reload the page.');
    }
  }

  function touch(id, wait) {
    if (local) return saveLocal();
    if (!dirty.has(id)) dirty.set(id, 'waiting');
    clearTimeout(timers.get(id));
    timers.set(id, setTimeout(push, wait, id));
  }

  async function open(change, status) {
    onChange = change; onStatus = status;
    if (!window.claude?.use) {
      local = true;
      try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(KEY) || '{}'))) docs.set(k, v); } catch {}
      addEventListener('storage', e => {
        if (e.key !== KEY) return;
        docs.clear();
        for (const [k, v] of Object.entries(JSON.parse(e.newValue || '{}'))) docs.set(k, v);
        onChange();
      });
      return true;
    }
    db = await window.claude.use('db');
    if (!db) return false;
    return new Promise(done => {
      const slow = setTimeout(() => onStatus('Your vault is taking a while to answer. Still trying.'), 10000);
      db.collection('vault').onSnapshot(snap => {
        // Wait for the confirmed copy, so that nothing is edited on top of an old one.
        if (snap.metadata.fromCache) return;
        clearTimeout(slow);
        let changed = false;
        const seen = new Set();
        for (const d of snap.docs) {
          seen.add(d.id);
          if (dirty.has(d.id)) continue;
          if (!docs.has(d.id) || !same(docs.get(d.id), d.data())) { docs.set(d.id, clean(d.data())); changed = true; }
        }
        for (const id of [...docs.keys()]) if (!seen.has(id) && !dirty.has(id)) { docs.delete(id); changed = true; }
        if (!dirty.size) onStatus('');
        done(true);
        if (changed) onChange();
      }, () => { clearTimeout(slow); onStatus('Lost the connection to your vault. Reload the page before you edit.'); done(false); });
    });
  }

  addEventListener('visibilitychange', () => {
    if (document.hidden) for (const [id, t] of [...timers]) { clearTimeout(t); push(id); }
  });

  return {
    open,
    get isLocal() { return local; },
    get: id => docs.get(id),
    all: t => [...docs].filter(([, d]) => d.t === t).map(([id, d]) => ({ id, ...d })),
    dump: () => Object.fromEntries(docs),
    // wait: how long to let typing settle before the write
    set(id, data, wait = 0) { docs.set(id, clean(data)); touch(id, wait); return id; },
    patch(id, data, wait = 0) { if (docs.has(id)) this.set(id, { ...docs.get(id), ...data }, wait); },
    del(id) { const old = docs.get(id); docs.delete(id); touch(id, 0); return old; },
    newId: () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => (b % 36).toString(36)).join(''),
  };
})();
