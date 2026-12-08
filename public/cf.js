/* Pengganti window.claude di Cloudflare: API-nya sama (db, user, downloads).
   Perubahan didorong server lewat WebSocket; sync berbasis nomor urut hanya untuk
   muatan awal, setelah tersambung ulang, dan sebagai cadangan. */
(function () {
  'use strict';
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { return null; } };
  const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
  let device = store('bm-device');
  if (!/^[a-f0-9]{64}$/.test(device || '')) { device = hex(32); store('bm-device', device); }

  function authHeaders(withBody) {
    const headers = { 'x-device': device };
    const key = store('bm-bank-key');
    if (key) headers['x-bank-key'] = encodeURIComponent(key);
    if (withBody) headers['content-type'] = 'application/json';
    return headers;
  }
  async function api(route, body) {
    const headers = authHeaders(!!body);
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
  let live = false, skew = 0; // skew = selisih jam perangkat dengan server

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
        if (r.now) skew = r.now - Date.now();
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
    schedule(again ? 0 : offline ? 4000 : live ? (document.hidden ? 120000 : 45000) : 2500);
    again = false;
  }
  function schedule(ms) { clearTimeout(timer); if (cols.size) timer = setTimeout(sync, ms); }
  /* ---------- dorongan realtime ---------- */
  let ws = null, retry = 1000, pinger = null;
  function connect() {
    if (ws) return;
    try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/ws'); }
    catch (e) { return; }
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', device, key: store('bm-bank-key') || '' }));
      pinger = setInterval(() => ws && ws.readyState === 1 && ws.send('ping'), 25000);
    };
    ws.onmessage = e => {
      if (e.data === 'pong') return;
      const m = JSON.parse(e.data);
      if (m.ready) { live = true; retry = 1000; schedule(0); return; } // ambil yang terlewat saat putus
      const touched = new Set();
      (m.docs || []).forEach(d => { const c = apply(d); if (c) touched.add(c); });
      touched.forEach(notify);
    };
    ws.onclose = () => {
      clearInterval(pinger); ws = null; live = false;
      schedule(0);
      setTimeout(connect, retry); retry = Math.min(retry * 2, 15000);
    };
  }
  const wake = () => { if (!document.hidden) { connect(); schedule(0); } };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);

  function subscribe(path, sub) {
    connect();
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
      release: async holder => { try { await fetch('/api/release', { method: 'POST', keepalive: true, headers: authHeaders(true), body: JSON.stringify({ path, holder }) }); } catch (e) {} },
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
    now: () => Date.now() + skew,
    /* periksa PIN pemain di server dan ikat slot ke perangkat ini */
    async claim(rid, pid, h) {
      const r = await api('claim', { rid, pid, h });
      const c = apply(r.doc);
      if (c) notify(c);
      return r.ok ? null : r.msg;
    },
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
