// API Bank Monopoli: document store di atas D1, dengan aturan akses yang sama
// seperti versi claude.ai:
//   - semua data bisa dibaca, hanya bank yang bisa menulis
//   - secret/*      : hanya bank (hash PIN)
//   - req/<uid>     : kotak permintaan pemain; hanya pemilik perangkat itu (dan bank)

const MAX_BODY = 64 * 1024;
const MAX_PLAYER_DOC = 16 * 1024;
const MAX_QUERIES = 32;
const SEG = /^[A-Za-z0-9_\-.~:@+]{1,200}$/;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (code, status = 400) => json({ code }, status);

async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

export async function identity(device, key, env) {
  const uid = /^[a-f0-9]{64}$/.test(device) ? 'u_' + (await sha256(device)).slice(0, 24) : null;
  // bandingkan hash supaya lama pembandingan tidak membocorkan isi kunci
  const admin = !!env.BANK_KEY && !!key && (await sha256(key)) === (await sha256(env.BANK_KEY));
  return { uid, admin };
}

function identify(request, env) {
  let key = request.headers.get('x-bank-key') || '';
  try { key = decodeURIComponent(key); } catch { key = ''; }
  return identity(request.headers.get('x-device') || '', key, env);
}

function splitDoc(path) {
  const s = String(path || '').split('/');
  if (s.length % 2 !== 0 || s.length > 16 || !s.every(x => SEG.test(x) && x !== '.' && x !== '..')) return null;
  return { path: s.join('/'), col: s.slice(0, -1).join('/'), id: s[s.length - 1] };
}

export const canRead = (who, col, id) => {
  const root = col.split('/')[0];
  if (root === 'secret') return who.admin;
  if (root === 'req') return who.admin || (col === 'req' && id === who.uid);
  return true;
};
const canWrite = (who, d) => who.admin || (!!who.uid && d.path === 'req/' + who.uid);

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
// objek digabung rekursif; selain itu (termasuk array dan null) menggantikan nilai lama
function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v;
  return out;
}

const bump = db => db.prepare('UPDATE meta SET v = v + 1 WHERE k = ?').bind('seq');
const SEQ = "(SELECT v FROM meta WHERE k = 'seq')";
const row = (db, path) => db.prepare('SELECT path, col, id, data, seq, holder, until FROM docs WHERE path = ?').bind(path).first();
const out = r => ({ col: r.col, id: r.id, seq: r.seq, data: r.data == null ? null : JSON.parse(r.data) });

async function put(db, d, data) {
  const res = await db.batch([
    bump(db),
    db.prepare(`INSERT INTO docs (path, col, id, data, seq) VALUES (?, ?, ?, ?, ${SEQ})
      ON CONFLICT(path) DO UPDATE SET data = excluded.data, seq = excluded.seq RETURNING col, id, data, seq`)
      .bind(d.path, d.col, d.id, data == null ? null : JSON.stringify(data)),
  ]);
  return out(res[1].results[0]);
}

// tulis hanya jika dokumen belum berubah sejak dibaca; ulangi jika bentrok
async function mutate(db, d, change) {
  for (let i = 0; i < 6; i++) {
    const cur = await row(db, d.path);
    if (!cur || cur.data == null) return null;
    const next = change(JSON.parse(cur.data));
    if (next == null) return out(cur);
    const res = await db.batch([
      bump(db),
      db.prepare(`UPDATE docs SET data = ?, seq = ${SEQ} WHERE path = ? AND seq = ? RETURNING col, id, data, seq`)
        .bind(JSON.stringify(next), d.path, cur.seq),
    ]);
    if (res[1].results.length) return out(res[1].results[0]);
  }
  throw new Error('conflict');
}
const update = (db, d, patch) => mutate(db, d, cur => merge(cur, patch));

// Masuk sebagai pemain: PIN diperiksa di server, jadi meja bank tidak perlu aktif.
const read = async (db, path) => { const r = await row(db, path); return r && r.data != null ? JSON.parse(r.data) : null; };

async function claim(db, who, { rid, pid, h }) {
  if (!who.uid) return { ok: false, msg: 'Perangkat tidak dikenali. Muat ulang halaman.' };
  const roomRef = splitDoc('rooms/' + rid);
  const pinRef = splitDoc('secret/' + rid + '/pins/' + pid);
  if (!roomRef || !pinRef || typeof h !== 'string') return { ok: false, msg: 'Permintaan tidak valid.' };

  // batasi tebakan PIN: per perangkat dan per slot pemain
  const guards = [[splitDoc('secret/' + rid + '/guard/' + who.uid), 5, 60000], [splitDoc('secret/' + rid + '/guard/' + pid), 10, 300000]];
  const state = [];
  for (const [ref] of guards) state.push((await read(db, ref.path)) || { n: 0, until: 0 });
  const wait = Math.max(...state.map(g => g.until)) - Date.now();
  if (wait > 0) return { ok: false, msg: 'Terlalu banyak PIN salah. Coba lagi dalam ' + Math.ceil(wait / 1000) + ' detik.' };

  const pin = await read(db, pinRef.path);
  if (!pin || pin.h !== h) {
    for (const [i, [ref, max, lock]] of guards.entries()) {
      const g = state[i];
      g.n++;
      if (g.n >= max) { g.n = 0; g.until = Date.now() + lock; }
      await put(db, ref, g);
    }
    return { ok: false, msg: 'PIN salah.' };
  }
  for (const [i, [ref]] of guards.entries()) if (state[i].n) await put(db, ref, { n: 0, until: 0 });

  let msg = 'Pemain tidak ditemukan.';
  const doc = await mutate(db, roomRef, room => {
    const players = room.players || [];
    const p = players.find(x => x.id === pid);
    const other = players.find(x => x.uid === who.uid && x.id !== pid);
    if (!p) return null;
    if (p.uid && p.uid !== who.uid) { msg = 'Slot ' + p.name + ' sudah dipakai perangkat lain. Minta bank melepasnya.'; return null; }
    if (other) { msg = 'Perangkat ini sudah terikat ke ' + other.name + ' di room ini.'; return null; }
    msg = '';
    return { ...room, players: players.map(x => x.id === pid ? { ...x, uid: who.uid } : x) };
  });
  return msg || !doc ? { ok: false, msg } : { ok: true, doc };
}

async function acquire(db, d, { holder, ttlMs, data }) {
  const now = Date.now();
  const until = now + Math.min(600000, Math.max(1000, ttlMs || 30000));
  const init = JSON.stringify(data || {});
  const res = await db.batch([bump(db), db.prepare(`INSERT INTO docs (path, col, id, data, seq, holder, until) VALUES (?1, ?2, ?3, ?4, ${SEQ}, ?5, ?6)
      ON CONFLICT(path) DO UPDATE SET holder = ?5, until = ?6, seq = excluded.seq, data = COALESCE(docs.data, ?4)
      WHERE docs.holder IS NULL OR docs.holder = ?5 OR docs.until < ?7
      RETURNING col, id, data, seq`)
    .bind(d.path, d.col, d.id, init, String(holder), until, now)]);
  const got = res[1].results[0];
  if (!got) return { acquired: false };
  const doc = data ? await update(db, d, data) : out(got);
  return { acquired: true, doc };
}

async function sync(db, who, queries) {
  if (!Array.isArray(queries) || !queries.length || queries.length > MAX_QUERIES) return null;
  const where = [], args = [];
  for (const q of queries) {
    where.push('(col = ? AND seq > ?)');
    args.push(String(q.col), Number(q.since) || 0);
  }
  // head dibaca SEBELUM data: tulisan yang masuk di antaranya akan terambil lagi, tidak pernah terlewat
  const head = await db.prepare("SELECT v FROM meta WHERE k = 'seq'").first();
  const { results } = await db.prepare(`SELECT col, id, data, seq FROM docs WHERE ${where.join(' OR ')} ORDER BY seq`).bind(...args).all();
  const docs = results.filter(r => canRead(who, r.col, r.id)).map(out);
  return { seq: head ? head.v : 0, now: Date.now(), docs };
}

// kirim perubahan ke semua perangkat yang sedang membuka aplikasi
const hub = env => env.HUB.get(env.HUB.idFromName('hub'));

export async function onRequest({ request, env, params, ctx }) {
  if (!env.DB) return fail('unavailable', 500);
  const route = [].concat(params.path || []).join('/');
  const who = await identify(request, env);
  const push = doc => {
    if (doc && env.HUB) ctx.waitUntil(hub(env).publish([doc]).catch(e => console.error(e)));
    return doc;
  };
  try {
    if (route === 'me') return json(who);

    if (request.method === 'GET' && route === 'doc') {
      const d = splitDoc(new URL(request.url).searchParams.get('path'));
      if (!d) return fail('invalid_argument');
      const r = canRead(who, d.col, d.id) ? await row(env.DB, d.path) : null;
      return json({ doc: r ? out(r) : null });
    }

    if (request.method !== 'POST') return fail('invalid_argument', 405);
    const text = await request.text();
    if (text.length > MAX_BODY) return fail('invalid_argument', 413);
    const body = JSON.parse(text);

    if (route === 'sync') {
      const r = await sync(env.DB, who, body.q);
      return r ? json(r) : fail('invalid_argument');
    }

    if (route === 'claim') {
      const r = await claim(env.DB, who, body);
      push(r.doc);
      return json(r);
    }

    const d = splitDoc(body.path);
    if (!d) return fail('invalid_argument');
    if (!canWrite(who, d)) return fail('invalid_argument', 403);
    if (!['delete', 'acquire', 'release'].includes(route) && !isObj(body.data)) return fail('invalid_argument');
    if (!who.admin && (route !== 'set' || text.length > MAX_PLAYER_DOC)) return fail('invalid_argument', 403);

    if (route === 'set') return json({ doc: push(await put(env.DB, d, body.data)) });
    if (route === 'delete') return json({ doc: push(await put(env.DB, d, null)) });
    if (route === 'update') {
      const doc = await update(env.DB, d, body.data);
      return doc ? json({ doc: push(doc) }) : fail('invalid_argument');
    }
    if (route === 'acquire') {
      const r = await acquire(env.DB, d, body);
      push(r.doc);
      return json(r);
    }
    if (route === 'release') {
      // dipakai saat halaman bank ditutup/dimuat ulang supaya pemroses langsung bisa diambil lagi
      await env.DB.prepare('UPDATE docs SET holder = NULL, until = 0 WHERE path = ? AND holder = ?').bind(d.path, String(body.holder)).run();
      return json({});
    }
    return fail('invalid_argument', 404);
  } catch (e) {
    console.error(e);
    return fail('unavailable', 500);
  }
}
