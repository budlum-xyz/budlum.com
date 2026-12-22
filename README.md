# budlum.com

The Budlum website, the Garden page and the Garden Android app. The site is built with React, TypeScript and Vite.

## Garden

Budlum Garden is an Android app with one screen and one switch. Turning it on makes the phone a Budlum testnet validator and lets it found gardens: small chains of its own, where one phone is enough to make blocks. Anyone with an invite and a wallet joins; any member invites; nobody can remove, mute or freeze anyone, and the founder has no power the others lack. A member leaves only by leaving.

The app runs a whole Budlum node in its own process (`garden/ffi`, through UniFFI). The node is the protocol's code at one pinned commit of [budlum-xyz/budlum](https://github.com/budlum-xyz/budlum); the glue holds no chain rule, encoding or cryptography of its own. Messages, voice messages and calls travel as party sessions, posts are B.U.D. objects with an NFT over them and their tags are NFT records, lists are vault folders, pins and blocks stay on the phone, and names come from BNS. In a garden of fewer than four members every validator holds a share of every object. The same wallet signs on the testnet and in every garden; each signature covers its chain id, and garden chain ids start with `0x4741`.

[budlum.com/garden](https://budlum.com/garden/) is the app's window in a browser. The page talks only to the app on the same phone, on `127.0.0.1:47613`, after the app pairs it: the site opens the app with an intent named for its package, and the app opens the page again with a one-time secret in the address fragment, which the page removes and keeps in memory only. The page stores nothing but its theme and language, loads no third-party script, font or analytics, and may connect only to the site and the loopback address. The download button in a bottom corner serves the newest signed release, and only when its digest matches the published one.

The page follows the `garden` page of the Figma file, drawn in the look of the current budlum.com frames on the page `web`: a black ground with a fine 60 px grid and a white halo from the top, the floating garden in sage and lilac, Budlum lettering for every heading and Bricolage Grotesque for everything else. Every frame is built from one kit (`garden / kit / v3`): the floating garden, the grow and cultivate lettering, the sparkle mark and the wordmark taken from the page `web`, the ground, the top bars, the place pill, and button, chip, status and download corner variants. Colours are the `garden` variables in three modes: dark, colored and light. Every screen has a title in the Budlum face with one plain sentence under it, a main column and, on a wide screen, a side column. This phone's screens (gardens, wallet, testnet, node, settings) and, once a garden is open, its sections (feed, search, pinned, lists, share, chats, members) sit in a sidebar on a wide screen and in a tab bar on a phone; the place pill under the wordmark says where you are and leads back to the gardens. States the node reports are shown as status chips that claim nothing the chain has not shown. The download button stays in the bottom right corner. The frame `garden / kit / guide` sets out the colours in each mode, the type ramp, shapes, parts and motion; the ready dark frames are wired as a clickable prototype with one flow for a computer and one for a phone.

- `protocol`: budlum-xyz/budlum at the commit `protocol/SOURCE` names, the same tree as budlum-xyz/budlum#271. `garden/ffi` builds the node from it by path, so the Garden and its protocol change in one pull request; `garden_protocol_pin` checks the tree file for file against that commit.
- `garden/android`: the app (one activity, a foreground service, a Keystore wrapper, a boot receiver, the pairing activity and the confirmation activity that only opens Android's own window). `assets/testnet.json` is the testnet as the APK knows it.
- `garden/ffi`: the native half; `garden/build-native.sh` builds it for `arm64-v8a` and `x86_64` and writes its Kotlin bindings.
- `src/garden`: the page, UI only. Turkish strings live in `src/garden/l10n/tr-TR/`.
- `docs/garden/figma-map.json` and `docs/garden/figma/`: every screen and state, with its Figma frame on the `garden` page and its exported image, and every function the designs draw with its node source or none.

Tests live in their layer: the protocol's in budlum, the app's in `garden/ffi` and `garden/android`, the page's in `tests/garden`. `node scripts/garden-gates.mjs` runs the repository gates; the Garden APK workflow builds both ABIs twice and compares their digests, runs the JVM tests, lint and the emulator tests, and on a `garden-v<version>` tag signs `budlum-garden.apk` with the key kept in the repository's secrets and publishes it with its `.sha256` and provenance. [docs/garden/AUDIT.md](docs/garden/AUDIT.md) maps the attack surface and names the test for each boundary.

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
