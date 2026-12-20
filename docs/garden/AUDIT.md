# Garden attack surface

What an attacker can reach in Budlum Garden, what stops them, and the test that proves it. The page is `src/garden`, the app is `garden/android` with its native half `garden/ffi`, and the protocol is the budlum repository at the commit `garden/ffi/Cargo.toml` names.

| Surface | Threat | Defense | Test |
| --- | --- | --- | --- |
| Loopback listener | Another site in the phone's browser calls the app | Only the `https://budlum.com` origin is answered (development origins only in debug builds); CORS and Private Network Access grants go to that origin alone | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| Loopback listener | DNS rebinding: a hostile name resolves to 127.0.0.1 | The `Host` header must be `127.0.0.1:47613` or `localhost:47613` | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| Loopback listener | A page guesses the session secret | 32 random bytes; compared in constant time; after five wrong secrets in a minute every further guess is answered 429; one session at a time | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| Loopback listener | Another app on the phone locks the page out by guessing | The live secret passes even while guesses are limited, so wrong guesses cost the guesser and not the page | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| Loopback listener | Another app on the phone exhausts memory with large bodies or many connections | Host, origin and secret are checked on the request head before any body is read; at most 16 connections are served at once | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| Loopback listener | Another app on the phone, or the network, reaches the listener | Bound to 127.0.0.1 only; nothing listens while the switch is off | `garden_switch_off_serves_nothing` (garden/ffi) |
| Event socket | A cross-site WebSocket from another origin | The origin and host are checked during the handshake; the first frame must carry the secret | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| Pairing | Another app intercepts the pairing intent | The intent names the package `com.budlum.garden`; the secret comes back only in the fragment of `https://budlum.com/garden/`, which no server receives, and only to an app that opens any https address (the calling browser, else the default one), so an app claiming budlum.com links alone never receives it | `garden_apk_manifest_rules` (garden/android), `garden_web_stores_nothing` (tests/garden) |
| Pairing | The secret lingers in the address bar or history | The page removes it with `history.replaceState` and keeps it in memory only | `garden_web_stores_nothing` (tests/garden) |
| In-process node RPC | Another app on the phone uses the node's RPC | Both listeners on 127.0.0.1 and both behind a key made at every start and held in this process only | `garden_node_rpc_is_loopback_and_keyed` (garden/ffi) |
| Page storage | Content, keys or session secrets left in the browser | Only `garden.theme` and `garden.language` are written; no IndexedDB, cookie, cache or service worker | `garden_web_stores_nothing` (tests/garden), gate `garden_web_storage` |
| Page network | The page leaks to a third party | The content security policy allows `script-src 'self'` and connections only to the site and the loopback listener; no third-party script, font or analytics | `garden_web_connects_only_to_loopback` (tests/garden), gate `content_policy` |
| Download | A tampered or debug-signed file is served | The site serves the newest `garden-v` release only when its SHA-256 equals the published one and its certificate equals the release key's fingerprint | `garden_download_matches_published_digest` (tests/garden) |
| App storage | Backups copy the wallet off the phone | `allowBackup="false"`, backup and device transfer exclude everything, files in no-backup storage | `garden_apk_manifest_rules` (garden/android) |
| Wallet | The words are read from storage | Sealed with a secret that a Keystore key encrypts; no password is asked | `garden_wallet_is_created_without_password` (garden/ffi) |
| Wallet | A paired page shows the words, restores another wallet, moves value or leaves the testnet without the owner | These calls wait for Android's own confirmation window (fingerprint or screen lock) and open for one minute; the words are shown once per confirmation; without a screen lock the page says nothing was checked | `GUARDED` in `garden/ffi/src/lib.rs`; the not-exported `AuthActivity` (garden/android) |
| App surface | Exported components abused by other apps | Only the launcher and the pairing activity are exported; the service, the boot receiver and the confirmation activity are not | `garden_apk_manifest_rules` (garden/android), gate `garden_apk_manifest` |
| App network | Cleartext traffic off the phone | Cleartext is off except to 127.0.0.1 | `garden_apk_manifest_rules` (garden/android) |
| Invites | A forged, expired, used up or foreign invite | The protocol checks the signature, the inviter's membership, expiry, uses, the chain and the genesis, and says which rule failed | `garden_invalid_invite_says_why`, `garden_join_needs_only_invite_and_wallet` (budlum) |
| Power | The founder or any member removes or silences another | There is no transaction to do it: a member leaves only themselves | `garden_founder_has_no_extra_power`, `garden_runs_after_founder_leaves` (budlum) |
| Signatures | A signature replayed on another chain | Every signature covers its chain id; garden chain ids start with `0x4741` | `garden_signature_is_bound_to_chain_id`, `garden_traffic_is_separate_from_testnet` (budlum) |
| Messages | A member outside a conversation reads it | Party sessions hold messages with their parties only | `garden_message_stays_with_its_parties` (budlum) |
| Blocking | One member blocks another for everyone | A block is the blocking phone's own `[party] deny` list: its node refuses the member's sessions and nobody else's node changes | `garden_block_is_local` (garden/ffi) |
| Faucet | A plain or redirected request leaks the address | HTTPS only, no redirects, the faucet named by the APK's network definition; the challenge must name the testnet chain | `garden_network_definition_names_only_https` (garden/ffi) |
| Leaving | A left garden's data stays on the phone | Leaving removes the garden's directory under the app's data directory | `garden_leaving_wipes_the_device` (garden/ffi) |
| Testnet status | The app claims a role the chain has not given | The state follows the finalized validator set; "validator" appears only for a Mobile validator there | `garden_status_never_claims_unproven_state` (garden/ffi) |
| Fixed servers | A server the user cannot replace | No endpoint is written in code: the testnet's chain, peers and faucet come from `assets/testnet.json` in the APK, which is empty until the testnet opens; gardens find peers from invites and mDNS | `garden_names_no_fixed_server` (garden/ffi), gate `garden_no_service` |
| Supply chain | A dependency or tool is swapped | Actions pinned to commits, explicit token permissions, no `pull_request_target`, checkouts without credentials, Gradle wrapper and dependencies verified by checksum, npm lockfile integrity, `cargo audit` on `garden/ffi/Cargo.lock` | gates `actions_pinned`, `workflow_permissions`, `no_pull_request_target`, `checkout_no_credentials`, `lockfile_integrity`; workflow Security |
| Protocol pin | The app follows a moving branch | One full commit, reachable from budlum main | gate `garden_protocol_pin` |

## Open

- The emulator job runs with lenient Gradle dependency verification: the test platform artifacts it downloads are not yet in `garden/android/gradle/verification-metadata.xml`. The build, lint, JVM tests and release run strict.
- The faucet client follows the faucet's own challenge and request; it is proven only against the faucet's protocol in code, since the public testnet has no endpoint yet.
