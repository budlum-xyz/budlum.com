<div align="center">

# budlum.com

The website of [Budlum](https://github.com/budlum-xyz/budlum), and **Garden**: a network of your own that runs on your group's own phones and computers.

[![Budlum.com](https://github.com/budlum-xyz/budlum.com/actions/workflows/all.yml/badge.svg?event=push)](https://github.com/budlum-xyz/budlum.com/actions/workflows/all.yml)

[Website](https://budlum.com) · [Open Garden](https://budlum.com/garden/) · [Protocol](https://github.com/budlum-xyz/budlum) · [Security audit map](docs/garden/AUDIT.md)

<img src="docs/garden/windows.webp" alt="The Garden app on a computer: switched on with its groups, asking to confirm a payment, and in the brand's green" width="760" />

</div>

## Contents

- [What Garden is](#what-garden-is)
- [Platforms](#platforms)
- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [Security and privacy](#security-and-privacy)
- [Repository layout](#repository-layout)
- [Development](#development)
- [Testing](#testing)
- [Releasing](#releasing)
- [Design](#design)
- [Contributing](#contributing)
- [License](#license)

## What Garden is

A garden is a blockchain network that belongs to the people in it. One device is enough to begin. Whoever has an invite joins, any member can invite, and every member is a validator who holds a part of what is shared.

- **One switch.** The app has a single control. It starts a whole Budlum node on the device; everything else happens at [budlum.com/garden](https://budlum.com/garden/), in the browser of the same device.
- **No host.** Whoever founded a garden has no power the others lack. Nobody can remove, mute or freeze anyone.
- **Posts, files, messages and calls.** They are sealed on the sender's device and travel as QR videos through B.U.D., the Broad Universal Database.
- **A game in every group.** The plus of a chat leads into a garden of cubes and flowers in which the group walks about together, talks and calls. There is no server in it either: each device tells the others where its user is.
- **On any network.** Devices on one Wi-Fi find each other by themselves. Elsewhere they meet through the public libp2p network. This project runs no server for it.
- **Part of the testnet.** While its garden is open, a device also validates the Budlum testnet. Its user can leave that at any time.

## Platforms

| Platform | Needs | Package | State of 1.3 |
| --- | --- | --- | --- |
| Android | Android 10 or newer, 64-bit ARM | `.apk` | Released, signed. The site serves it |
| Windows | Windows 10 or 11, x64 | `.exe` installer | New. Not signed yet: Windows asks before it opens it. The site serves it |
| macOS | macOS 12 or newer, Apple silicon or Intel | `.dmg`, universal | New. Not signed yet: opened once through System Settings. The site serves it |
| Linux | x64, glibc 2.35 or newer, WebKitGTK 4.1, a keyring | `.deb`, `.rpm`, `.AppImage` | Released as `.deb` and `.rpm`. The site serves them |
| iPhone, iPad | | | Not available. See below |

The desktop packages are built by the [Garden desktop](.github/workflows/garden-desktop.yml) workflow, which keeps them for 14 days as artifacts of each run: those for Windows and Linux with every change to the app, and the one for the Mac at the end of a release. The download page offers a computer its own file as soon as a release holds one; until then it leads to the phone.

**Browsers.** The page has to reach the app at `127.0.0.1`. Chrome, Edge, Firefox and browsers built on them allow it. Safari blocks it for every site ([WebKit bug 171934](https://bugs.webkit.org/show_bug.cgi?id=171934)), so on a Mac the app opens the page in another installed browser and says so when there is none.

**iPhone and iPad.** Every browser there has Safari's limit, and the system suspends an app that is not on the screen, which a node cannot live with.

**One app, the same rules.** All of them run the same native half and talk to the same page. They differ in what the system gives them:

| | Android | Windows, macOS, Linux |
| --- | --- | --- |
| Stays on | Foreground service with a notification | Sign beside the clock; the window can be closed |
| Starts again | After a reboot | At sign-in |
| Keeps the device secret in | Android Keystore | Credential Manager, Keychain or Secret Service |
| Confirms a payment with | Fingerprint or screen lock | A press in the app's window, without a fingerprint or password |
| Pauses | On low battery, heat, or mobile data if chosen | When its user says so |

**At rest.** While nobody looks at a garden and nothing happens in it, the app waits for the next event or the next full minute. A message, a call or somebody who comes wakes it at once. Beside two others and with nothing going on, a phone wakes 11 times a second and not 197, and takes an eleventh of the processor time it took in 1.2.

## Quick start

The website needs Node.js 22:

```bash
npm ci
npm run dev        # http://localhost:5173
```

The desktop app also needs Rust 1.97.1, `protoc` and [Tauri's system packages](https://v2.tauri.app/start/prerequisites/):

```bash
npm ci
garden/protocol.sh          # the protocol with this repository's patches on top
npm run desktop:build       # packages for the system you are on
```

The packages are written to `garden/desktop/target/release/bundle/`. The first build compiles a whole node and takes a while.

The Android app needs JDK 17, the Android SDK and NDK 27.2.12479018:

```bash
garden/build-native.sh      # the native libraries and their Kotlin bindings
(cd garden/android && ./gradlew assembleRelease)
```

## How it works

```mermaid
flowchart LR
  subgraph device["Your phone or computer"]
    page["budlum.com/garden<br/>in your browser"]
    app["Garden app<br/>one switch"]
    subgraph native["Native half, garden/ffi"]
      door["Door<br/>127.0.0.1:47613"]
      node["Garden and<br/>testnet nodes"]
      wallet["Wallet"]
    end
  end
  others["Devices of<br/>the other members"]
  app -- "starts" --> native
  app -- "lets in" --> page
  page -- "calls" --> door
  door --> node
  door --> wallet
  node <-- "end to end encrypted" --> others
```

**Pairing.** The page opens the app: with an intent named for its package on Android, with a `budlum-garden://` link on a computer. A phone's app answers by opening the page with a secret in the address fragment, which no server receives and which the page removes at once. On a computer the page stays in its own tab, whichever browser that is in: it makes a key, the link carries the key's digest, and once the app has let that in the page fetches its secret with the key. Several tabs may be in at the same time, and the tabs of one browser let each other in. From then on the page talks only to `127.0.0.1:47613`. Chrome asks before a public page may reach the device's own address; the page never tries before a tap, and says what to do when the answer was no.

**Finding each other.** Away from a shared Wi-Fi, devices meet in the open network that libp2p programs share, under a name only the garden's members can work out and that changes every three hours. They make their way through both routers, over IPv6 where both have it, or over relays, encrypted from end to end. Relays lend a little to each circuit, so what is large goes over several of them by turns, and over a friend who is reachable by both. The friend passes on what it cannot read and keeps none of it.

**Sharing.** A text, a picture, a voice message, a file and every piece of a call become the scenes of a QR video on the sender's device and are read back out of them on the other. A post is such an object with an NFT over it, and each picture and file it carries is an object of its own. Messages and calls travel as party sessions between their parties alone. A picture or file has no limit of size: it is cut into pieces, stays with whoever shared it, and comes to another device when somebody there opens it. B.U.D.'s difference machine works between everybody of a garden: what is shared again is not stored or sent again, and of a later version only the difference is. What a member shared stays on their device, and what came from others makes room when it is needed. Lists are vault folders: a member's own posts by their records, the others' by a note that names them.

**What happens now.** Where everybody is in the game of a group, and what a call says and shows, is worth something only in that moment. It goes on lanes, one from each device to every other that is here, on the connection the two hold anyway (`garden/ffi/src/lane.rs`): the other device confirms what came, no more is sent than the way carries at that moment, what could not be sent in time is let go and never sent late, and nothing of it is kept. The page has a socket of its own for it. A chat uses them too: a device is told that something lies there, and does not have to look again and again. An app from before knows no lanes and is reached as before.

**A whole group at once.** Not every device has a way to every other, and of a few hundred none has one to all. So the page hands on what it hears. In the game each says beside its own place where the others are, and how long ago that was, and whoever comes is known to everybody a moment later (`src/garden/carry.ts`, tested with three hundred). Everybody has a name in the game; the nearest have a body, as many as the device can draw. In a call one of those who hear two others passes on between them what each says and shows (`src/garden/passing.ts`). A session holds eight; whoever calls more, up to 28 others, holds several and passes on between them who speaks and who shows something. A group has one call: whoever is in it says so to everybody who is here, and whoever calls the group at the same time or later is in the same one.

**Said once and for all.** What is said to a whole group is said the moment it stands on the sender's own device. There it waits, as a post does that is still on its way into the garden, and goes to each of the others as soon as a session with them can take it, also after a restart (`Life::post_on` in `garden/ffi/src/life.rs`). Something a device cannot open, because a later app wrote it or because it is damaged, stands in the chat as such and holds up nothing that comes after it; the page says so and leads to the newer app, for the computer or the phone it is open on.

**Taking back.** What its writer takes back is deleted on every member's device: posts, words under them, messages, voice messages and files, with their videos. A device that is away does it when it is back. A picture somebody took of a screen is beyond anybody's reach.

**The testnet.** The devices carry that chain themselves: whoever finds nobody begins it, everyone who comes lets themselves in, and it begins anew with every month.

**One wallet.** It signs in every garden and on the testnet. Each signature covers its chain id, and a garden's chain id starts with `0x4741`.

## Security and privacy

- The page keeps nothing in the browser: no cookie, no storage, no key. Its colours, language, pinned chats and names given to people are the app's to remember.
- It loads no third-party script, font or analytics. Its content policy allows connections to the site and the loopback address alone.
- The wallet and node keys are sealed with a secret that only the system's own key store holds. No password is asked for.
- Sending BUD, showing the backup words, restoring a wallet and leaving the testnet each wait for a yes in the app.
- What is stored exists only while members' devices keep it. When everybody leaves a garden, it is gone.

[docs/garden/AUDIT.md](docs/garden/AUDIT.md) maps what an attacker can reach, what stops them and the test for each boundary, with the known limits of the desktop app. It was written with the code and is not an outside audit.

## Repository layout

| Path | What it is |
| --- | --- |
| `src/` | The website: React, TypeScript and Vite |
| `src/garden/` | Garden's page, which is interface alone. Its Turkish is in `src/garden/l10n/tr-TR/` |
| `src/scan/` | The scan of the testnet at `/scan/`. It has no server: it asks the garden that is open in the same browser |
| `src/story/` | The first page: five scenes told by scrolling. The stones, the two lands and everything that grows on them are models made from the brand's drawings, in `art/`. It uses WebGL and no library, and is fetched after the page is there. Where it cannot run, or less movement is asked for, the same scenes stand still |
| `src/soon/` | The world of cubes and flowers at `/soon/`, and with others in it the game of a group. It uses WebGL and no library |
| `src/own/`, `src/look/` | The brand's drawings, colours and parts, shared by the page and the desktop app |
| `garden/ffi/` | The native half in Rust: the node in process, the wallet, the way to devices elsewhere (`src/wide/`), the testnet (`src/commons.rs`) and the door the page talks to. It holds no chain rule, encoding or cryptography of its own |
| `garden/android/` | The Android app in Kotlin. `assets/meeting.json` names the computers of the open network a device asks first, and `assets/testnet.json` a testnet with servers of its own, if there ever is one. The desktop app reads the same two |
| `garden/desktop/` | The app for Windows, macOS and Linux: Tauri around `garden/ffi`, with its window in `ui/` |
| `garden/qrv/`, `garden/mix/`, `garden/codec/` | B.U.D.'s difference machine: content as QR scenes of twenty-four codes, each kept as its difference from those before it, with the models that make it small. `garden/qrv2/` and `garden/qrv1/` are the machines before it, and read what earlier versions of the app wrote |
| `garden/patches/` | What a garden needs beyond the pinned protocol commit, one patch for each reason, meant to go upstream |
| `garden/release/` | The released files the site serves, each beside its SHA-256 |
| `garden/tests/` | End-to-end tests with several devices |
| `protocol/` | [budlum-xyz/budlum](https://github.com/budlum-xyz/budlum) at the commit in `protocol/SOURCE`, unchanged. `garden/protocol.sh` puts the patches on top of a copy in `garden/.protocol` |
| `docs/garden/` | The audit map, and `figma-map.json`, which ties every screen to its frame in the design file |
| `scripts/` | Repository gates, prerendering, icons, drawings and the release check |

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | The website with live reload, on port 5173 |
| `npm run build` | The production site, in `dist/` |
| `npm run preview` | Serves `dist/` on port 8787 |
| `npm run gates` | The repository's rules: language, headings, pinned actions, content policy, app rules and more |
| `npm run desktop:ui` | The desktop app's window alone |
| `npm run desktop:build` | The desktop app and its packages |
| `npm run desktop:icons` | Draws the desktop icons again from the shared drawings |
| `node scripts/garden-drawing.mjs` | Writes the Android drawings from the page's; `--check` says whether they are current |

Brand and metadata settings are in `site.config.json`.

## Testing

**Website**

```bash
npm run gates
npm test                                        # unit tests
npm run build && npm run test:built             # the built pages
npx playwright install --with-deps chromium
npm run test:e2e                                # browser tests
npm run test:garden                             # Garden's page against a stand-in app
```

**Native half.** Run `garden/protocol.sh` first.

```bash
(cd garden/ffi && cargo test -- --test-threads=1)
for machine in codec mix qrv qrv2 qrv1; do (cd garden/$machine && cargo test --release); done
```

**Apps**

```bash
(cd garden/android && ./gradlew testDebugUnitTest lintRelease)
(cd garden/desktop && cargo test -- --test-threads=1)
garden/tests/desktop.sh <budlum-garden>         # window, switch, door and closing, on Linux
```

**Several devices.** These run on Linux in network namespaces and need root. `garden-dev` is the native half on a computer and `garden-public` a peer of the open network; build both in `garden/ffi` with `cargo build --release --features dev-origins --bins`. Without `--release` they are ten times slower than a phone.

```bash
sudo python3 garden/tests/phones.py <garden-dev>
sudo python3 garden/tests/parted.py <garden-dev>
sudo python3 garden/tests/pairs.py <garden-dev>
sudo python3 garden/tests/owed.py <garden-dev> [<garden-dev of the version before>]
sudo python3 garden/tests/far.py <garden-dev> <garden-public> [scenario]
sudo python3 garden/tests/update.py <garden-dev of the version before> <garden-dev>
```

`phones.py` puts three devices on one Wi-Fi. `parted.py` does too, and lets two of them reach only the third. In `pairs.py` two write to each other for the first time while apart, and one of three goes out in the middle of a call. In `owed.py` one speaks to the whole garden while nobody, or not everybody, can hear it. `far.py` puts them into homes behind a router each, with a small internet of the test's own between them:

| Scenario | What happens |
| --- | --- |
| `direct` | There is a direct way between the two homes |
| `relay` | There is none, and a relay is needed |
| `code` | Nothing is handed over but the twelve letters of an invite |
| `large` | Files go over relays that lend 128 KiB at a time, and over a friend who keeps nothing of them |
| `together` | Two devices join at the same moment and find each other within seconds |
| `apart` | Each home begins the testnet for itself, and it becomes one |
| `leave` | A device walks out of the shared Wi-Fi and comes back |
| `three` | A third device joins that knows nobody and has only its invite |
| `outage` | The internet goes and comes back |
| `crowd` | The open network is as full as the real one, and most of it leaves |

To try the real open network, give `garden/android/app/src/main/assets/meeting.json` in place of `<garden-public>`, with `world` as the scenario.

A debug build of the Android app adds `x86_64` for the emulator and knows nobody in the open network, so that no test becomes a validator of the testnet people are in.

## Releasing

Everything goes through one workflow, [Budlum.com](.github/workflows/all.yml): the site, its security, and the app where something of it is new. On `main` no merge stops the site that is on its way: it is tested and published to the end, and then the newest merge goes next. The tests of the app are given up for the newest merge, which answers for all that was merged since the last run that passed. Started by hand with `release` on, it also releases the app for phones, Windows and Linux, and then begins with the Mac. The parts below can be started alone as well.

`garden/release/` on `main` is what the site serves. The build of the site copies a file only when its SHA-256 is the one beside it.

### Android

1. Raise `gardenVersion` in `garden/android/gradle.properties`, and the version of `garden/desktop` with it.
2. Start the **Garden APK** workflow with `release` on. It builds the app twice and compares the two, tests it on an emulator and signs that same file.
3. With `GARDEN_KEYSTORE_BASE64`, `GARDEN_KEYSTORE_PASSWORD`, `GARDEN_KEY_ALIAS` and `GARDEN_KEY_PASSWORD` among the repository secrets, it commits the signed APK and builds the site again.

Without the secrets the APK waits unsigned on the branch `garden-unsigned`. Add them and start the workflow once more with `sign` on: it checks that this workflow built the file, signs it as it is and puts it on the site. `garden/sign.sh` does the same on a computer with Android's build tools. The site also checks the APK's signature against `garden/certificate.sha256`.

> [!IMPORTANT]
> A phone accepts an update only with the same key. That key is the one thing here that cannot be made again.

### Windows, macOS and Linux

Start the **Garden desktop** workflow with `release` on, after the Android release of the same version. It builds and tests the app on Windows and Linux, commits the files to `garden/release/`, and then begins with the Mac in a run of its own. A Mac takes hours and nothing waits for it: its file follows when it is there, and until then the page leads a Mac to the phone's app. `mac` tries the Mac alone, and with `release` it makes only that file again.

- **Linux** needs no certificate. The `.deb` and `.rpm` always go.
- **macOS** is signed when Apple's own check accepts the app on the runner. That takes a Developer ID Application certificate and notarization: the secrets `APPLE_CERTIFICATE` (the `.p12` in base64), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` (an app-specific one) and `APPLE_TEAM_ID`.
- **Windows** is signed when Windows finds the installer's signature valid. That takes a code signing certificate kept with SSL.com's eSigner: the secrets `ES_USERNAME`, `ES_PASSWORD`, `ES_CREDENTIAL_ID` and `ES_TOTP_SECRET`.

What has no valid signature goes with a `.unsigned` file beside it, and the run says so. The page then tells whoever fetched it how it is opened: on Windows **More info**, then **Run anyway**; on a Mac **Open Anyway** in System Settings under Privacy & Security. The project has neither certificate yet, so neither way of signing has been tried with a real one.

To publish a file that is built already, start the workflow with `from_run` set to the number of a run on this branch that passed. Its file for Windows or for the Mac is checked against its digest, marked as not signed and committed; nothing is built. A file never takes the place of a newer version.

GitHub takes no file over 100 MiB into a repository. The AppImage carries its own WebKit and is 108 MB, so it stays among the artifacts.

### The node of a server

Whoever has no Garden reads the testnet on [budlum.xyz](https://budlum.xyz) from a server, and every validator can run one. Beside it stands `garden-node`, the app without a window and without a user (`garden/ffi/src/bin/garden-node.rs`). The **Garden desktop** workflow builds it for Linux on x64 and arm64 and commits it with the other files, as `garden/release/garden-node-linux-<kind>.gz`. The name stays the same with every version: one line of [budlumxyz](https://github.com/budlum-xyz/budlumxyz/blob/main/server/README.md) fetches it from this site and sets both up. The page does not offer it.

### Website

**Site** in that run does the gates and tests on every pull request and every night, and publishes `dist/` to GitHub Pages when changes reach `main`. The browser tests run on four machines side by side, against the very files that are published. It can also be started by hand. The domain is `budlum.com`; `PAGES_BASE_PATH` supports deployments under a path.

## Design

The page `garden 1.2` of the Budlum Figma file is the design. It is made of the brand's own drawings: the petals in every cube of the grid, the washes of colour, the soil, the flowers, the signs cut from the letters, and the letters themselves. Sections 8 and 9 hold the desktop app in each of its states, on each system, and the download page for each.

The code draws from the same outlines. The desktop window uses `src/own/` and `src/look/` directly; for Android `scripts/garden-drawing.mjs` writes them out, and `garden_drawing_is_one_drawing` holds the two together.

- The ground is a grid. Where something stands, whole cubes of it are missing: no border, no shadow, no panel.
- White, black and a colour are three modes of the same variables. The colour is any of thirty places on the painted ring; the grass never changes with it.
- Two columns are seen, one on a phone. What is opened out of a tab stands beside it, and the button it came from closes all of them. A tab is held by its arrow and put under another one; nothing is pressed together for it, the page goes on below, cube by cube. The line between a tab and the cubes round it can be drawn.
- What somebody shared has their picture on its upper left corner and its sparkle on the upper right one. The name and what others said lie along the edge between them, and what can be done with it comes out of three dots.
- A sign shows its own state: lines at rest, a soft body when it is on. In a garden everybody is a flower of the land, open while their device is here.
- The site's docs are a map. `src/lib/docs.ts` says what is on it and where it stands. The little a visitor has to know of each document is told on the map, in the `told.ts` beside each language's strings, and the whole of it is one step away in `protocol/docs/`: `tests/unit/docs.test.mjs` holds every number that is told against it. What the documents speak of is read out of them when the site is built (`src/lib/docs-words.ts`), so a search also finds words that no title has.
- What moves was made to move in the design file first. `docs/garden/figma-map.json` names the timeline of each movement and ties every frame to the address that shows it, and `garden_screens_match_figma` compares the page with the frames.

## Contributing

- Run `npm run gates` before you push. It checks the rules a review would.
- Everything in the repository is written in English, except the Turkish translations in their own folders.
- Changes to `protocol/` belong in [budlum-xyz/budlum](https://github.com/budlum-xyz/budlum). What a garden needs before it lands there is a patch in `garden/patches/`.
- A new screen begins in the design file and has its frame in `docs/garden/figma-map.json`.

## License

The protocol tree is under the [PolyForm Shield License 1.0.0](protocol/LICENSE.md), and so are the native half and the desktop app. Notices for the fonts and libraries the site carries are in [public/licenses](public/licenses). The rest of this repository names no license yet.
