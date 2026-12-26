# budlum.com

The Budlum website, and Garden: its page on the site and its Android app. The site is built with React, TypeScript and Vite.

## Garden

Garden is an Android app and a page. The app is one screen with one button: a touch starts a whole Budlum node on the phone, another one ends it, and the lines under it say in which gardens this phone validates. Everything else happens at [budlum.com/garden](https://budlum.com/garden/), the app's window in the browser of the same phone.

A garden is a network of its own. One phone is enough to make blocks. Anyone with an invite joins, any member invites, every member is a validator and holds a part of everything that is shared, and nobody can remove, mute or freeze anyone. Whoever founded it has no power the others lack.

Phones need not be in one place. On one Wi-Fi they find each other by themselves; anywhere else they meet in the open network that libp2p programs share, under a name only the garden's members can work out and that is another one every three hours, and make their way through both routers or over relays. What they say to each other is encrypted from end to end. Nobody of this repository keeps a server for it.

While its garden is open a phone is also a validator of the Budlum testnet. The phones carry that chain themselves: whoever finds nobody begins it, everyone who comes lets themselves in, and it begins anew with every month.

### Where things live

| Path | What it is |
| --- | --- |
| `protocol/` | [budlum-xyz/budlum](https://github.com/budlum-xyz/budlum) at the commit `protocol/SOURCE` names. Never edited here; the gate `garden_protocol_pin` compares it file for file. |
| `garden/patches/` | What a garden needs beyond that commit, one patch for each reason, meant to go upstream. `garden/protocol.sh` puts the two together as `garden/.protocol`, which the app is built from. |
| `garden/ffi/` | The native half in Rust: the node in process, the wallet, the way to phones elsewhere (`src/wide/`), the testnet of the phones (`src/commons.rs`) and the door the page talks to on `127.0.0.1:47613`. It holds no chain rule, encoding or cryptography of its own. |
| `garden/qrv/` | B.U.D. QR video: content as a video of QR scenes, each kept as its difference from the ones before it. |
| `garden/android/` | The app: one activity, a foreground service, the pairing and confirmation activities, a boot receiver and a Keystore wrapper. `assets/meeting.json` names the computers of the open network a phone asks first, and `assets/testnet.json` a testnet with servers of its own, if there ever is one. |
| `src/garden/` | The page, which is interface alone. Its Turkish is in `src/garden/l10n/tr-TR/`. |
| `docs/garden/` | [AUDIT.md](docs/garden/AUDIT.md) maps what an attacker can reach and names the test for each boundary. `figma-map.json` and the pictures beside it tie every screen to its frame in the Figma file. |

Everything goes through B.U.D., the Broad Universal Database, and as QR codes: a text, a picture, a voice message, a file, a name and every piece of a call become the scenes of a QR video on the sender's phone and are read back out of them on the other. A post is such an object with an NFT over it, and each picture and file it carries is an object of its own, all of them sealed before they go anywhere. Messages and calls travel as party sessions between their parties alone. Lists are vault folders: a member's own posts by their records, the others' by a note that names them. One wallet signs in every garden and on the testnet; each signature covers its chain id, and a garden's chain id starts with `0x4741`.

What its writer takes back is deleted on every phone: posts, words under them, messages, voice messages and files, with their videos and with what was opened of them. A phone that is away does it when it is back. A picture of a screen is beyond anybody's reach.

### How the page reaches the app

The page opens the app with an intent named for its package. The app answers by opening the page with a secret in the address fragment, which no server receives and which the page removes at once. From then on the page talks only to `127.0.0.1:47613`. Chrome asks before a public page may reach this phone's own address; the page never tries before a tap, and says what to do when the answer was no.

The page keeps nothing in the browser: no cookie, no storage, no key. Its colours, its language, pinned chats and names given to people are the app's to remember. A page that was closed or loaded again is opened from the app once more. It loads no third-party script, font or analytics, and its content policy allows connections to the site and the loopback address alone.

### Design

The page `garden 1.2` of the Budlum Figma file is the design, and it is made of the brand's own drawings: the petals that stand in every cube of the grid, the washes of colour under it, the painted soil, the flowers, the signs cut from the letters, and the letters themselves. Nothing on the screens is drawn by anybody else. The code draws from the same outlines: `src/own/` has the ground, the flowers, the land and the signs, `src/look/` the colours and the parts, and `scripts/garden-drawing.mjs` writes them out for the app, whose Kotlin draws the same picture. `garden_drawing_is_one_drawing` holds the two together.

- The ground is a grid. Where something stands, whole cubes of it are missing: no border, no shadow, no panel.
- Three grounds, white, black and a colour, are three modes of the same variables. The colour is any of thirty places on the painted ring; the grass never changes with it.
- At most two tabs are seen, one on a phone. What is opened out of a tab stands beside it, and the button it came from closes all of them.
- What somebody shared has their picture on its upper left corner and its sparkle on the upper right one; the name and what others said lie along the edge between them, and what can be done with it comes out of three dots.
- A sign shows its own state: lines at rest, a soft body when it is on. In a garden everybody is a flower of the land, open while their phone is here.
- The docs are a map: a sparkle in the middle, a heading at the end of each line, and round a heading that is opened its own documents. `src/lib/docs.ts` says what is on it and where it stands. The documents are those of `protocol/docs/`, and open where the protocol keeps them. What they speak of is read out of them when the site is built (`src/lib/docs-words.ts`), and the page asks for it when somebody searches: a word that nothing is called leads to the documents that say it, at the heading where they do.
- What moves was made to move in the file first. `docs/garden/figma-map.json` names the timeline of each movement, and ties every frame to the address that shows it; `garden_screens_match_figma` compares the page with the frames.

### Building and testing it

```bash
garden/protocol.sh                                   # protocol/ with the patches on top
(cd garden/ffi && cargo test -- --test-threads=1)    # the native half
(cd garden/qrv && cargo test --release)              # the QR videos
sudo python3 garden/tests/phones.py <garden-dev>     # three phones on one Wi-Fi
sudo python3 garden/tests/far.py <garden-dev> <garden-public> [direct|relay|apart|leave|three|outage|crowd]
sudo python3 garden/tests/update.py <garden-dev of the version before> <garden-dev>
sudo python3 garden/tests/far.py <garden-dev> garden/android/app/src/main/assets/meeting.json world
garden/build-native.sh                               # the libraries and their Kotlin bindings
(cd garden/android && ./gradlew assembleRelease testDebugUnitTest lintRelease)
npm run test:garden                                  # the page against a stand-in app
```

`garden-dev` is the native half on a computer and `garden-public` a peer of the open network: `cargo build --release --features dev-origins --bins` in `garden/ffi`, since without `--release` they are ten times slower than a phone. `far.py` puts two phones into two homes behind a router each, with a small internet of its own between them, or with the real one; with `leave` one of them walks out of the Wi-Fi they share and comes back, with `three` a third one joins that knows nobody out there and has only its invite, with `outage` the internet itself goes and comes back, and with `crowd` it is as full as the real one: three hundred peers, and as good as two hundred more that are gone, until most of the others go too. The release APK carries `arm64-v8a` alone; debug builds add `x86_64` for the emulator, where the workflow opens the app, founds a garden and joins the garden of `garden-dev` on the computer beside it (`garden/tests/neighbour.py`). A debug build knows nobody in the open network, so that no test becomes a validator of the testnet people are in.

### Releasing it

`garden/release/` holds the signed APK beside its SHA-256, and what lies there on `main` is what the site serves. The build of the site puts it beside the page after checking its digest, its signature and the certificate named in `garden/certificate.sha256`.

For a new version, raise `gardenVersion` in `garden/android/gradle.properties` and start the Garden APK workflow with `release` on. It builds the app twice and compares the two, tests it on an emulator and signs that same file. With the key in the repository secrets (`GARDEN_KEYSTORE_BASE64`, `GARDEN_KEYSTORE_PASSWORD`, `GARDEN_KEY_ALIAS`, `GARDEN_KEY_PASSWORD`) it commits the signed APK and builds the site again.

Without them the APK waits unsigned on the branch `garden-unsigned`. Put the four secrets in and start the workflow once more with `sign` on: it checks that this workflow built the file, signs it as it is and puts it on the site, which takes minutes. On a computer with Android's build tools `garden/sign.sh` does the same into `garden/release/`, to be committed. Until then the page says that the new version is on its way and offers no older one.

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
