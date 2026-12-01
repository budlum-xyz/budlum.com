# budlum.com

The Budlum website and Garden Web application, built with React, TypeScript and Vite.

## Garden Web

Open [budlum.com/garden](https://budlum.com/garden/) to create a local profile, host a private Garden or join a Web invitation. Members can exchange messages, posts and photos, and export or restore an encrypted backup.

The host keeps the Garden open for live sharing. Content is saved in an encrypted browser vault; PeerJS Cloud provides connection discovery. Use a current browser over HTTPS, keep your passphrase, and export backups before clearing browser data.

Garden Web uses its own browser protocol. It does not accept Android Garden invitations, validate the native Budlum chain, or connect to a public testnet.

Browser integration tests use a local discovery fixture with real WebRTC data channels, Web Crypto and IndexedDB. Test infrastructure is not included in the published site.

## Development

Use Node.js 22.

```bash
npm ci
npm run dev
```

## Build and test

```bash
npm run build
npm run preview
npm test
npm run test:built
npx playwright install --with-deps chromium
npm run test:e2e
```

The production site is generated in `dist/`. The preview runs on port 8787.

## Deployment

The Website workflow tests the application and publishes `dist/` to GitHub Pages when changes reach `main`. It can also be run manually from Actions.

The site domain is `budlum.com`. `PAGES_BASE_PATH` supports project-path deployments. Brand and metadata settings are in `site.config.json`.

Protocol documentation and source: [budlum-xyz/budlum](https://github.com/budlum-xyz/budlum).
