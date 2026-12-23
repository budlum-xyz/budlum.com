# budlum.com

The Budlum website, and Garden: its page on the site and its Android app. The site is built with React, TypeScript and Vite.

## Garden

Garden is an Android app and a page. The app is one screen with a garden drawn on it: tap the garden and it grows, which starts a whole Budlum node on the phone; tap it again and it rests. Everything else happens at [budlum.com/garden](https://budlum.com/garden/), the app's window in the browser of the same phone.

A garden is a network of its own. One phone is enough to make blocks. Anyone with an invite joins, any member invites, every member is a validator and holds a part of everything that is shared, and nobody can remove, mute or freeze anyone. Whoever founded it has no power the others lack. It needs neither the testnet nor a server: phones on one Wi-Fi find each other by themselves, and phones elsewhere by the addresses an invite carries.

### Where things live

| Path | What it is |
| --- | --- |
| `protocol/` | [budlum-xyz/budlum](https://github.com/budlum-xyz/budlum) at the commit `protocol/SOURCE` names. Never edited here; the gate `garden_protocol_pin` compares it file for file. |
| `garden/patches/` | What a garden needs beyond that commit, one patch for each reason, meant to go upstream. `garden/protocol.sh` puts the two together as `garden/.protocol`, which the app is built from. |
| `garden/ffi/` | The native half in Rust: the node in process, the wallet, and the door the page talks to on `127.0.0.1:47613`. It holds no chain rule, encoding or cryptography of its own. |
| `garden/android/` | The app: one activity, a foreground service, the pairing and confirmation activities, a boot receiver and a Keystore wrapper. `assets/testnet.json` is the testnet as the app knows it, empty until the testnet opens. |
| `src/garden/` | The page, which is interface alone. Its Turkish is in `src/garden/l10n/tr-TR/`. |
| `docs/garden/` | [AUDIT.md](docs/garden/AUDIT.md) maps what an attacker can reach and names the test for each boundary. `figma-map.json` and the pictures beside it tie every screen to its frame in the Figma file. |

A post is a B.U.D. object with an NFT over it, and each picture and file it carries is an object of its own, all of them sealed on the phone before they go anywhere. What a member is called is such a record too. Messages, voice messages and calls travel as party sessions between their parties alone. Lists are vault folders: a member's own posts by their records, the others' by a note that names them. Pins and blocks stay on the phone. One wallet signs in every garden and on the testnet; each signature covers its chain id, and a garden's chain id starts with `0x4741`.

### How the page reaches the app

The page opens the app with an intent named for its package. The app answers by opening the page with a secret in the address fragment, which no server receives and which the page removes at once. From then on the page talks only to `127.0.0.1:47613`. A browser keeps one P-256 key that nothing can read out of it, and signs the app's challenge with it the next time, so the app is asked once and not every day. Chrome asks before a public page may reach this phone's own address; the page never tries before a tap, and says what to do when the answer was no.

Beyond that key, the page remembers its colours and its language and nothing else. It loads no third-party script, font or analytics, and its content policy allows connections to the site and the loopback address alone.

### Design

The page `garden` of the Figma file holds the components, the variables in three modes (dark, colored, light) and a frame for every screen on a computer and on a phone, with the app's four moments beside them. The drawing of the garden is Budlum's own artwork, layer by layer, and it carries meaning: the app grows it when the node starts, and in a garden every member is a flower, open while their phone is here. `garden_screens_match_figma` compares the page with those frames.

### Building and testing it

```bash
garden/protocol.sh                                   # protocol/ with the patches on top
(cd garden/ffi && cargo test -- --test-threads=1)    # the native half
sudo python3 garden/tests/phones.py <garden-dev>     # three phones on one bridge
garden/build-native.sh                               # the libraries and their Kotlin bindings
(cd garden/android && ./gradlew assembleRelease testDebugUnitTest lintRelease)
npm run test:garden                                  # the page against a stand-in app
```

`garden-dev` is the native half on a computer: `cargo build --features dev-origins --bin garden-dev` in `garden/ffi`. The release APK carries `arm64-v8a` alone; debug builds add `x86_64` for the emulator, where the workflow opens the app, founds a garden and joins the garden of `garden-dev` on the computer beside it (`garden/tests/neighbour.py`).

### Releasing it

`garden/release/` holds the signed APK beside its SHA-256, and what lies there on `main` is what the site serves. The build of the site puts it beside the page after checking its digest, its signature and the certificate named in `garden/certificate.sha256`.

For a new version, raise `gardenVersion` in `garden/android/gradle.properties` and start the Garden APK workflow with `release` on. It builds the app twice and compares the two, tests it on an emulator and signs that same file. With the key in the repository secrets (`GARDEN_KEYSTORE_BASE64`, `GARDEN_KEYSTORE_PASSWORD`, `GARDEN_KEY_ALIAS`, `GARDEN_KEY_PASSWORD`) it commits the signed APK and builds the site again. Without them the APK waits unsigned on the branch `garden-unsigned`: `garden/sign.sh` signs it into `garden/release/`, to be committed.

A phone accepts an update only with the same key, so that key is the one thing here that cannot be made again.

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
