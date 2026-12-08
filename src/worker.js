// Halaman di public/ dilayani sebagai aset statis; hanya /api/* yang masuk ke kode ini.
import { onRequest } from './api.js';

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) return onRequest({ request, env, params: { path: pathname.slice(5).split('/') } });
    return env.ASSETS.fetch(request);
  },
};
