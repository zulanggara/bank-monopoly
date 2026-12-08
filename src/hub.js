// Hub realtime: menahan koneksi WebSocket dan meneruskan dokumen yang berubah.
// Memakai hibernasi, jadi tidak memakan kuota selama tidak ada perubahan.
import { DurableObject } from 'cloudflare:workers';
import { identity, canRead } from './api.js';

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  // pesan pertama berisi identitas perangkat; sebelum itu tidak ada data yang dikirim
  async webSocketMessage(ws, message) {
    let m;
    try { m = JSON.parse(message); } catch { return; }
    if (m.type !== 'auth') return;
    ws.serializeAttachment(await identity(String(m.device || ''), String(m.key || ''), this.env));
    ws.send(JSON.stringify({ ready: true }));
  }

  webSocketClose(ws) {
    try { ws.close(); } catch {}
  }

  publish(docs) {
    for (const ws of this.ctx.getWebSockets()) {
      const who = ws.deserializeAttachment();
      if (!who) continue;
      const visible = docs.filter(d => canRead(who, d.col, d.id));
      if (visible.length) try { ws.send(JSON.stringify({ docs: visible })); } catch {}
    }
  }
}
