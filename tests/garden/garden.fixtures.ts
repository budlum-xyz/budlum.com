import { test as base, type BrowserContext, type BrowserContextOptions } from '@playwright/test';
import { PeerServer } from 'peer';
import WebSocket from 'ws';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

type Signaling = { port: number };
/** The rendezvous the tests choose for the Gardens they create, served by a local discovery server. */
export const RENDEZVOUS = 'peerjs://rendezvous.garden.test/?key=garden';
/** What one device sent to the rendezvous: everything a server ever saw from it. */
export type RendezvousTraffic = { context: BrowserContext; message: string };
export type Gardens = { newContext: (options?: BrowserContextOptions) => Promise<BrowserContext>; rendezvous: RendezvousTraffic[] };

export const test = base.extend<{ gardens: Gardens }, { signaling: Signaling }>({
  signaling: [async ({}, use) => {
    const server = await new Promise<Server>((resolve) => {
      PeerServer({ host: '127.0.0.1', port: 0, path: '/', allow_discovery: false }, (running) => resolve(running));
    });
    try { await use({ port: (server.address() as AddressInfo).port }); }
    finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
  }, { scope: 'worker' }],
  gardens: async ({ browser, baseURL, viewport, isMobile, hasTouch, deviceScaleFactor, userAgent, signaling }, use) => {
    const contexts: BrowserContext[] = [];
    const sockets = new Set<WebSocket>();
    const rendezvous: RendezvousTraffic[] = [];
    await use({
      rendezvous,
      newContext: async (options = {}) => {
        const context = await browser.newContext({ baseURL, viewport, isMobile, hasTouch, deviceScaleFactor, userAgent, reducedMotion: 'reduce', ...options });
        contexts.push(context);
        if (process.env.GARDEN_DEBUG) context.on('console', (message) => console.log(`[${contexts.indexOf(context)}] ${message.type()}: ${message.text()}`));
        if (process.env.GARDEN_DEBUG) context.on('weberror', (error) => console.log(`[${contexts.indexOf(context)}] pageerror: ${error.error().stack}`));
        // Only discovery is local. Native WebRTC, application cryptography and IndexedDB remain real.
        if (process.env.GARDEN_DEBUG) await context.addInitScript(() => { try { localStorage.setItem('garden-debug', '1'); } catch { /* opaque origin */ } });
        await context.addInitScript(() => {
          const NativeConnection = window.RTCPeerConnection;
          window.RTCPeerConnection = class extends NativeConnection {
            constructor(configuration?: RTCConfiguration) { super({ ...configuration, iceServers: [] }); }
          };
        });
        // Garden compiles in no rendezvous: the test chooses one, as members do, and serves it locally.
        await context.addInitScript((relay) => { (window as unknown as { __gardenRendezvous?: string[] }).__gardenRendezvous = [relay]; }, RENDEZVOUS);
        await context.route(/^https:\/\/rendezvous\.garden\.test\//, async (route) => {
          const url = new URL(route.request().url());
          const response = await route.fetch({ url: `http://127.0.0.1:${signaling.port}${url.pathname}${url.search}` });
          await route.fulfill({ response });
        });
        await context.routeWebSocket(/^wss:\/\/rendezvous\.garden\.test\//, (route) => {
          const url = new URL(route.url());
          const socket = new WebSocket(`ws://127.0.0.1:${signaling.port}${url.pathname}${url.search}`);
          sockets.add(socket);
          const pending: (string | Buffer)[] = [];
          let closed = false;
          route.onMessage((message) => {
            rendezvous.push({ context, message: typeof message === 'string' ? message : message.toString('utf8') });
            if (socket.readyState === WebSocket.OPEN) socket.send(message);
            else if (socket.readyState === WebSocket.CONNECTING) pending.push(message);
          });
          socket.on('open', () => { for (const message of pending.splice(0)) socket.send(message); });
          socket.on('message', (message) => { if (!closed) route.send(message.toString()); });
          socket.on('error', () => { if (!closed) void route.close({ code: 1011, reason: 'Test discovery connection failed' }).catch(() => {}); });
          socket.on('close', () => { sockets.delete(socket); if (!closed) void route.close().catch(() => {}); });
          route.onClose(() => { closed = true; socket.terminate(); });
        });
        return context;
      },
    });
    await Promise.allSettled(contexts.map((context) => context.close()));
    for (const socket of sockets) socket.terminate();
  },
});
export { expect } from '@playwright/test';
