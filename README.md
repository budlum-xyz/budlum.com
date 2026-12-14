# budlum.com

The Budlum website and Garden Web application, built with React, TypeScript and Vite.

## Garden Web

Open [budlum.com/garden](https://budlum.com/garden/). The browser tests itself, starts a Garden and shows its invitation; whoever opens the invitation joins. A device belongs to one Garden at a time, and nothing has to be typed: no account, no passphrase, no backup file.

Garden Web is a browser port of the native Budlum Garden: every Garden is its own temporary chain, every member is a full validator of it, and the data lives with the members, never on a server.

- **Keys.** Each device makes its validator key (Ed25519) and its storage key (AES-GCM) with Web Crypto as non-extractable keys and keeps them in IndexedDB. Every stored record is sealed with the storage key and bound to its name. Ending a Garden deletes its records and then its keys.
- **Chain.** A message, post or photo is a signed transaction that names only its content id. The leader of the round, which rotates between the active validators, proposes a block; the validators execute and sign it, and the host signs last. A block is final with the host and more than two thirds of the validators. A late member syncs from any member and verifies every vote.
- **Storage (B.U.D. Garden profile).** Content is sealed into a B.U.D. object with the Garden's content key (deflate when it helps, Padme padding, HKDF keys, chunked AES-GCM, HMAC digest), cut into segments of up to 32 symbols of 1 KiB, and coded with a systematic Cauchy Reed-Solomon code. Every symbol is a Merkle leaf; the recipe of the segment roots is the content id. Every active validator holds the symbols the placement gives it, ranked by rendezvous hashing, so the sudden loss of up to a third of the validators loses nothing. When the validator set changes, every validator repairs its share from the others, checking each symbol against the recipe. Validators audit each other's symbols.
- **QR video and text.** Any object plays as a QR video, one symbol per frame, and saves as a canonical text form; both read back into the object and are checked against the chain.
- **Invitations.** Any validator signs an invitation for a number of people and a time. One binary record of at most 512 bytes travels as a link, a QR code and shared text; the chain counts its uses and checks its owner, expiry and protocol, and the joiner sees why a refused invitation was refused.
- **No central service.** A PeerJS rendezvous only introduces two browsers, any relay can be named in the invitation, connected members relay introductions, and two devices can pair directly by exchanging QR codes. The rendezvous can be turned off in Status: then nothing leaves the device for any server, and its invitations list no relay. Every channel is authenticated against the Garden's invite key and both DTLS fingerprints.
- **Read back anywhere.** Any content can leave as a QR video or its B.U.D. text form and be rebuilt on another device, checked against the chain.
- **Budlum.** A Garden is a sovereign PoA domain of Budlum with the bridge off. The status screen exports its domain record and the finality packet of each block, and reads a Budlum node's view of the domain over RPC.

The status screen shows the device self-test, the three validator counters (symbols held, blocks executed, symbols served), the storage share (a tenth of the free space, at most 512 MiB) and the B.U.D. part counters. Garden installs as an app and opens offline after its first visit.

Browser integration tests in `tests/garden` run every member in its own browser context with real WebRTC data channels, Web Crypto and IndexedDB, and a local discovery server. `node scripts/garden-gates.mjs` runs the repository gates (`tree_is_english`, `no_unicode_dashes`, the Garden gates and the workflow and supply chain gates). The Security workflow adds actionlint, zizmor, CodeQL, dependency review, npm audit and typos. [docs/garden/AUDIT.md](docs/garden/AUDIT.md) maps the attack surface and names the test that proves each finding fixed.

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
node scripts/garden-gates.mjs
npm test
npm run test:built
npx playwright install --with-deps chromium
npm run test:e2e
```

The production site is generated in `dist/`. The preview runs on port 8787.

## Deployment

The Website workflow runs the gates, tests the application on every pull request and every night, and publishes `dist/` to GitHub Pages when changes reach `main`. It can also be run manually from Actions.

The site domain is `budlum.com`. `PAGES_BASE_PATH` supports project-path deployments. Brand and metadata settings are in `site.config.json`.

Protocol documentation and source: [budlum-xyz/budlum](https://github.com/budlum-xyz/budlum).
