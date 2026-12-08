// Halaman di public/ dilayani sebagai aset statis; hanya /api/* yang masuk ke kode ini.
import { onRequest } from './api.js';
export { Hub } from './hub.js';

export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/ws') {
      if (request.headers.get('upgrade') !== 'websocket') return new Response('websocket saja', { status: 426 });
      return env.HUB.get(env.HUB.idFromName('hub')).fetch(request);
    }
    if (pathname.startsWith('/api/')) return onRequest({ request, env, ctx, params: { path: pathname.slice(5).split('/') } });
    return env.ASSETS.fetch(request);
  },
};
