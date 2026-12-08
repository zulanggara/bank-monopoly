/* Pengganti window.claude untuk Cloudflare Pages: API-nya sama (db, user, downloads),
   jadi logika permainan tidak perlu diubah. Realtime memakai polling berbasis nomor urut. */
(function () {
  'use strict';
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { return null; } };
  const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
  let device = store('bm-device');
  if (!/^[a-f0-9]{64}$/.test(device || '')) { device = hex(32); store('bm-device', device); }

  async function api(route, body) {
    const headers = { 'x-device': device };
    const key = store('bm-bank-key');
    if (key) headers['x-bank-key'] = encodeURIComponent(key);
    if (body) headers['content-type'] = 'application/json';
    let res, data;
    try {
      res = await fetch('/api/' + route, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined });
      data = await res.json();
    } catch (e) { throw { code: 'unavailable' }; }
    if (!res.ok) throw { code: data.code || 'unavailable' };
    return data;
  }

  /* ---------- cache per koleksi + polling ---------- */
  const cols = new Map(); // path -> {docs: Map(id -> {seq,data}), since, ready, subs:Set}
  let timer = null, busy = false, again = false, offline = false;

  const snapDoc = (id, data) => ({ id, exists: data != null, data: () => data == null ? undefined : structuredClone(data), metadata: { fromCache: false } });

  function emit(c, sub) {
    if (sub.docId != null) {
      const d = c.docs.get(sub.docId), seq = d ? d.seq : 0;
      if (sub.last === seq) return;
      sub.last = seq;
      return sub.next(snapDoc(sub.docId, d ? d.data : null));
    }
    const now = new Map();
    [...c.docs].filter(([, d]) => d.data != null && (!sub.where || d.data[sub.where[0]] === sub.where[1]))
      .sort((a, b) => a[0] < b[0] ? -1 : 1).forEach(([id, d]) => now.set(id, d));
    const changes = [];
    for (const [id, d] of now) {
      const old = sub.last && sub.last.get(id);
      if (!old) changes.push({ type: 'added', doc: snapDoc(id, d.data) });
      else if (old.seq !== d.seq) changes.push({ type: 'modified', doc: snapDoc(id, d.data) });
    }
    if (sub.last) for (const [id, d] of sub.last) if (!now.has(id)) changes.push({ type: 'removed', doc: snapDoc(id, d.data) });
    if (sub.last && !changes.length) return;
    sub.last = now;
    sub.next({ docs: [...now].map(([id, d]) => snapDoc(id, d.data)), size: now.size, empty: !now.size, docChanges: () => changes, metadata: { fromCache: false } });
  }
  function notify(c) {
    if (!c.ready) return;
    for (const sub of [...c.subs]) { try { emit(c, sub); } catch (e) { console.error(e); } }
  }
  function apply(doc) {
    const c = doc && cols.get(doc.col);
    if (!c) return null;
    const old = c.docs.get(doc.id);
    if (old && old.seq >= doc.seq) return null;
    c.docs.set(doc.id, { seq: doc.seq, data: doc.data });
    return c;
  }

  async function sync() {
    if (busy) { again = true; return; }
    busy = true; clearTimeout(timer);
    try {
      const asked = [...cols];
      for (let i = 0; i < asked.length; i += 32) {
        const part = asked.slice(i, i + 32);
        const r = await api('sync', { q: part.map(([col, c]) => ({ col, since: c.since })) });
        const touched = new Set();
        r.docs.forEach(d => { const c = apply(d); if (c) touched.add(c); });
        for (const [path, c] of part) {
          if (cols.get(path) !== c) continue;
          c.since = r.seq;
          if (!c.ready) { c.ready = true; touched.add(c); }
        }
        touched.forEach(notify);
      }
      offline = false;
    } catch (e) { offline = true; }
    busy = false;
    schedule(again ? 0 : offline ? 4000 : document.hidden ? 8000 : 1500);
    again = false;
  }
  function schedule(ms) { clearTimeout(timer); if (cols.size) timer = setTimeout(sync, ms); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(0); });
  window.addEventListener('online', () => schedule(0));

  function subscribe(path, sub) {
    let c = cols.get(path);
    if (!c) cols.set(path, c = { docs: new Map(), since: 0, ready: false, subs: new Set() });
    c.subs.add(sub);
    if (c.ready) queueMicrotask(() => { if (c.subs.has(sub)) emit(c, sub); });
    else if (busy) again = true;
    else schedule(0);
    return () => { c.subs.delete(sub); if (!c.subs.size && cols.get(path) === c) cols.delete(path); };
  }

  /* ---------- referensi dokumen & koleksi ---------- */
  async function write(route, body) {
    const r = await api(route, body);
    const c = apply(r.doc);
    if (c) notify(c);
    return r;
  }
  const newId = () => hex(10);
  function docRef(path) {
    const i = path.lastIndexOf('/'), col = path.slice(0, i), id = path.slice(i + 1);
    return {
      id, path,
      get: async () => { const r = await api('doc?path=' + encodeURIComponent(path)); return snapDoc(id, r.doc ? r.doc.data : null); },
      set: async data => { await write('set', { path, data }); },
      update: async data => { await write('update', { path, data }); },
      delete: async () => { await write('delete', { path }); },
      acquire: async o => ({ acquired: !!(await write('acquire', Object.assign({ path }, o))).acquired }),
      onSnapshot: next => subscribe(col, { docId: id, next }),
    };
  }
  function colRef(path, where) {
    return {
      path,
      doc: id => docRef(path + '/' + (id || newId())),
      where: (field, op, value) => colRef(path, [field, value]), // hanya '==' yang dipakai
      onSnapshot: next => subscribe(path, { where, next }),
    };
  }

  const db = { doc: docRef, collection: p => colRef(p) };
  let me = null;
  const whoami = () => me || (me = api('me').catch(e => { me = null; throw e; }));
  const user = { id: async () => (await whoami()).uid, canEdit: async () => (await whoami()).admin };
  const downloads = {
    save: async ({ filename, data }) => {
      const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'text/csv;charset=utf-8' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: filename });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    },
  };

  window.claude = { use: async name => ({ db, user, downloads })[name] || null };

  window.BMCloud = {
    /* simpan kode bank di perangkat ini; true jika diterima server */
    async bankLogin(key) {
      store('bm-bank-key', key); me = null;
      const ok = (await whoami()).admin;
      if (!ok) { store('bm-bank-key', null); me = null; }
      return ok;
    },
    bankLogout() { store('bm-bank-key', null); me = null; },
  };
})();
