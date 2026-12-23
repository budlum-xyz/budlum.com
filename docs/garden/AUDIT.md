# Garden attack surface

What an attacker can reach in Budlum Garden, what stops them, and the test that proves it. The page is `src/garden`, the app is `garden/android` with its native half `garden/ffi`, and the protocol is `protocol/` with `garden/patches/` on top.

## The door on 127.0.0.1:47613

| Threat | Defense | Test |
| --- | --- | --- |
| Another site in the phone's browser calls the app | Every route requires the origin `https://budlum.com` (development origins only in debug builds). `/v1/hello` tells the version and nothing of the owner; everything else needs the paired secret. CORS and private network grants go to that origin alone | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| DNS rebinding: a hostile name resolves to 127.0.0.1 | The `Host` header must be the loopback address and port | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| A page or another app guesses the secret | 32 random bytes compared in constant time; after five wrong ones in a minute every further guess is answered 429, while the live secret still passes, so guessing costs the guesser and not the page | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| Another browser or app opens the app again without a pairing | `/v1/resume` answers a one-time challenge only against a signature over the origin and the challenge, made with the P-256 key registered in a paired session; that key cannot be exported from its browser | `garden_known_browser_resumes_and_no_other_does` (garden/ffi) |
| A connection holds a slot, or a body fills the memory | Host, origin and session are checked before a body is read, and the session again after it; header, body and WebSocket handshake share one deadline; connections and sizes are limited | `garden_partial_ready_head_cannot_hold_a_connection_slot_past_its_deadline`, `garden_body_timeout_releases_the_slot_and_read_routes_skip_bodies` (garden/ffi) |
| Someone's file runs as a page of the app's address | Pictures, voices and films are served by what their bytes are, and every other file as a download; the door for bytes is the door for calls | `garden_content_types_are_told_from_the_bytes`, `garden_bytes_pass_the_same_door` (garden/ffi) |
| The network, or anyone while the garden rests, reaches the door | Bound to 127.0.0.1; nothing listens while the garden is closed | `garden_switch_off_serves_nothing` (garden/ffi) |
| Another app uses the node's own RPC | Both listeners on 127.0.0.1 behind a key made at every start and held in this process | `garden_node_rpc_is_loopback_and_keyed` (garden/ffi) |

## The page

| Threat | Defense | Test |
| --- | --- | --- |
| Another app takes the pairing answer | The intent names `com.budlum.garden`; the secret returns only in the fragment of `https://budlum.com/garden/`, to a browser | `garden_apk_manifest_rules` (garden/android) |
| The secret stays in the address bar or the history | It is read once, removed with `history.replaceState` and kept in memory | `garden_fragment_is_read_once_and_leaves_no_secret_behind` (tests/garden) |
| Content, keys or secrets are left in the browser | Only the colours, the language and one key that cannot be exported are kept; no cookie, cache or service worker | `garden_web_stores_nothing` (tests/garden), gate `garden_web_storage` |
| The page leaks to a third party | The content policy allows scripts from the site and connections to the site and the loopback address | `garden_web_connects_only_to_loopback` (tests/garden), gate `content_policy` |
| The page reaches for the phone before its owner asked | No loopback request before a tap while the browser's permission is still to be asked | `garden_waits_for_the_user_before_it_reaches_for_the_app` (tests/garden) |
| A tampered file is served as the app | The site serves the file in `garden/release/` only when its SHA-256 is the one beside it and Android's verifier finds the certificate in `garden/certificate.sha256` on it; `garden/sign.sh` refuses any other key | `garden_download_matches_published_digest` (tests/garden) |

## The app

| Threat | Defense | Test |
| --- | --- | --- |
| A backup copies the wallet off the phone | No backup and no device transfer; files in no-backup storage | `garden_apk_manifest_rules` (garden/android) |
| The words are read from storage | Sealed with a secret that a Keystore key encrypts; no password is asked | `garden_wallet_is_created_without_password` (garden/ffi) |
| A paired page shows the words, restores another wallet or leaves the testnet without the owner | These wait for Android's own confirmation (fingerprint or screen lock) and stay open for a minute; without a screen lock the page says that nothing was checked | `GUARDED` in `garden/ffi/src/lib.rs`, `AuthActivity` (garden/android) |
| Other apps use its components | Only the launcher and the pairing activity are exported | `garden_apk_manifest_rules` (garden/android), gate `garden_apk_manifest` |
| Traffic off the phone in the clear | Cleartext is off except to 127.0.0.1; peers speak TLS or Noise | `garden_apk_manifest_rules` (garden/android) |
| A left garden's data stays | Leaving removes the garden's directory | `garden_leaving_wipes_the_device` (garden/ffi) |
| A server the owner cannot replace | No endpoint is written in code. The testnet's chain, peers and faucet come from `assets/testnet.json`, empty until it opens; gardens find peers from invites and on the Wi-Fi | `garden_names_no_fixed_server` (garden/ffi), gate `garden_no_service` |

## The garden

| Threat | Defense | Test |
| --- | --- | --- |
| A forged, expired, used up or foreign invite | The protocol checks the signature, the inviter's membership, expiry, uses, the chain and the genesis, and says which rule failed. The app checks the signature before it writes anything | `garden_invalid_invite_says_why` (protocol), `garden_invite_carries_the_garden_and_its_refusals_say_why` (garden/ffi) |
| A link that was cut or added to | The short form is read whole or not at all, and says what was signed | `garden_link_that_is_cut_or_longer_is_not_read`, `garden_link_reads_back_what_was_signed` (garden/ffi) |
| The founder or any member removes or silences another | There is no transaction for it: a member leaves only themselves | `garden_founder_has_no_extra_power`, `garden_runs_after_founder_leaves` (protocol) |
| A member who opened another garden, or had one before the invite came, is shut out as a stranger | A phone of another garden is let go and nothing is held against it. Whatever else counts against a member's phone lasts ten seconds | `garden_shuts_nobody_out` (protocol, garden/patches), `garden/tests/phones.py` |
| A phone that walked out of the Wi-Fi counts as here, and is not found when it comes back | A connection whose pings stay unanswered is closed, and members who are away are dialed again | `garden/tests/phones.py` |
| A member who is away stops the garden | Every member has a turn at every height, half a second apart | `garden_every_member_has_a_turn_at_every_height`, `garden_silent_member_does_not_stall` (protocol, garden/patches) |
| A member sends what no block can carry, so that every pool holds it and every phone makes blocks for nothing | It is carried on a copy of the state where it comes in, and refused with the reason. What becomes impossible while it waits leaves the pool, and no block is made without something in it | `garden_impossible_is_refused_and_never_waits` (protocol, garden/patches) |
| A garden nobody used for a month refuses everyone | A block is stamped with the time it is made | `garden_old_and_quiet_still_admits_someone` (protocol, garden/patches) |
| A signature is replayed on another chain | Every signature covers its chain id | `garden_signature_is_bound_to_chain_id`, `garden_traffic_is_separate_from_testnet` (protocol) |
| A member outside a conversation reads it | Party sessions hold messages with their parties only | `garden_message_stays_with_its_parties` (protocol) |
| One member blocks another for everyone | A block is the blocking phone's own list: its node refuses that member's sessions and no other node changes | `garden_block_is_local` (garden/ffi) |

## The testnet

| Threat | Defense | Test |
| --- | --- | --- |
| The app claims a role the chain has not given | The state follows the finalized validator set | `garden_status_never_claims_unproven_state` (garden/ffi) |
| A failed read claims that the phone is out, or an unfinished exit stops its node | The exit is kept across restarts, and the node stays until its holdings are proven empty | `garden_exit_does_not_claim_empty_on_an_initial_read_failure`, `garden_exit_pending_survives_reload_and_keeps_the_read_node` (garden/ffi) |
| A plain or redirected faucet request leaks the address | HTTPS only, no redirects, and the challenge must name the testnet's chain | `garden_network_definition_names_only_https` (garden/ffi) |

## What it is built from

Actions are pinned to commits, tokens have only the permissions a job needs, no workflow runs on `pull_request_target`, checkouts keep no credentials, the Gradle wrapper and its dependencies are verified by checksum, npm packages by integrity hash, and `cargo audit` reads `garden/ffi/Cargo.lock`. The protocol tree is compared with its commit file for file. The APK is built twice from nothing and the two must agree before it is signed. Gates: `actions_pinned`, `workflow_permissions`, `no_pull_request_target`, `checkout_no_credentials`, `lockfile_integrity`, `garden_protocol_pin`, `garden_protocol_patches`, `no_secrets`.

## Open

- Members on different networks need one phone or computer among them that can be reached from outside, and it relays for the others. Many mobile networks let nobody in, and then a garden comes together on one Wi-Fi.
- The emulator job runs with lenient Gradle dependency verification: the test platform artifacts it downloads are not in `garden/android/gradle/verification-metadata.xml`. The build, lint, JVM tests and release run strict.
- The faucet client is proven only against the faucet's protocol in code, since the testnet has no endpoint yet.
- The patches in `garden/patches/` are not in budlum-xyz/budlum yet. Two of them mend faults that any node has, not only a garden's: the order in which connection limits are applied, and waiting transactions that were offered before anyone listened.
