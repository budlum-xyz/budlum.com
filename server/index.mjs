import http from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readSnapshot } from './state.mjs';

export function createApiServer({ stateFile = resolve(process.env.GARDEN_STATE_FILE || '.runtime/garden-state.json') } = {}) {
  return http.createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'same-origin');
    const send = (code, data) => { response.writeHead(code); response.end(JSON.stringify(data)); };
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD');
      return send(405, { error: 'This service is read-only.' });
    }
    let pathname;
    try { pathname = new URL(request.url, 'http://status.internal').pathname; }
    catch { return send(400, { error: 'Invalid request.' }); }
    if (pathname === '/api/health') return send(200, { service: 'budlum-status', healthy: true, readOnly: true });
    if (pathname !== '/api/garden') return send(404, { error: 'Not found.' });
    const snapshot = await readSnapshot(stateFile);
    return send(snapshot.available ? 200 : 503, snapshot);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.API_PORT || 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('API_PORT must be a valid port.');
  const server = createApiServer();
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  server.listen(port, '0.0.0.0', () => console.log(`Budlum read-only status service listening on ${port}`));
  const close = () => server.close(() => process.exit(0));
  process.on('SIGTERM', close); process.on('SIGINT', close);
}
