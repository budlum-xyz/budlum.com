# budlum.com

The Budlum website and Garden Web application, built with React, TypeScript and Vite.

## Garden Web

Open [budlum.com/garden](https://budlum.com/garden/) to create a local profile, host a private Garden or join a Web invitation. Members can exchange messages, posts and photos, and export or restore an encrypted backup.

Garden Web is a browser port of the native Budlum Garden: every Garden is its own temporary chain, and every member is a validator of it. There is no Garden server.

- A message, post or photo is a signed transaction. The leader of the round, which rotates between the active validators, proposes it in a block; the validators sign the block and the host signs last. A block is final with the host and more than two thirds of the validators, as in `src/garden` of the Budlum protocol.
- Each browser keeps the finalized chain in an encrypted vault and re-executes every block it receives. A late member syncs the chain from any member and verifies every vote.
- Content travels directly between browsers over WebRTC and is kept by the members chosen for it by rendezvous hashing, so it outlives any one device. Members fetch it from those holders when they need it.
- A validator that stays away is reported by the leader and suspended so the Garden keeps finalizing; it resumes when it returns. While the host is away the Garden is frozen: nothing new becomes final until the host returns. When the last member leaves, the Garden retires.
- Invitations carry the chain id, the genesis hash, the invite token and the members to reach first. Any member can invite; with host approval, newcomers wait until the host admits them.
- The public PeerJS rendezvous only introduces two browsers the first time. Introductions are signed end to end and are also relayed by connected members, and every channel is authenticated against the Garden's invite key and both DTLS fingerprints.

Use a current browser over HTTPS, keep your passphrase, and export backups before clearing browser data. Garden Web does not accept Android Garden invitations and does not connect to a public testnet.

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
