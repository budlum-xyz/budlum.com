# Garden attack surface

What an attacker can reach in Budlum Garden, what stops them, and the test that proves it. The page is `src/garden`, the app is `garden/android` on a phone and `garden/desktop` on a computer, both around the native half `garden/ffi`, what everything travels as is `garden/qrv` with `garden/mix` and `garden/codec` (and `garden/qrv2` and `garden/qrv1` read what earlier versions of the app wrote), and the protocol is `protocol/` with `garden/patches/` on top.

## The door on 127.0.0.1:47613

| Threat | Defense | Test |
| --- | --- | --- |
| Another site in the phone's browser calls the app | Every route requires the origin `https://budlum.com` (development origins only in debug builds). `/v1/hello` tells the version and nothing of the owner; everything else needs the paired secret. CORS and private network grants go to that origin alone | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| DNS rebinding: a hostile name resolves to 127.0.0.1 | The `Host` header must be the loopback address and port | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| A page or another app guesses the secret | 32 random bytes compared in constant time; after five wrong ones in a minute every further guess is answered 429, while the live secret still passes, so guessing costs the guesser and not the page | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| Another browser or app opens the app again without a pairing | There is no way in but a pairing the app itself makes: a new secret each time, which ends the one before. The page keeps nothing it could come back with | `garden_node_refuses_unpaired_origin` (garden/ffi), `garden_web_stores_nothing` (tests/garden) |
| A connection holds a slot, or a body fills the memory | Host, origin and session are checked before a body is read, and the session again after it; header, body and WebSocket handshake share one deadline; connections and sizes are limited | `garden_partial_ready_head_cannot_hold_a_connection_slot_past_its_deadline`, `garden_body_timeout_releases_the_slot_and_read_routes_skip_bodies` (garden/ffi) |
| Someone's file runs as a page of the app's address | Pictures, voices and films are served by what their bytes are, and every other file as a download; the door for bytes is the door for calls | `garden_content_types_are_told_from_the_bytes`, `garden_bytes_pass_the_same_door` (garden/ffi) |
| The network, or anyone while the garden rests, reaches the door | Bound to 127.0.0.1; nothing listens while the garden is closed | `garden_switch_off_serves_nothing` (garden/ffi) |
| Another app uses the node's own RPC | Both listeners on 127.0.0.1 behind a key made at every start and held in this process | `garden_node_rpc_is_loopback_and_keyed` (garden/ffi) |

## The page

| Threat | Defense | Test |
| --- | --- | --- |
| Another app takes the pairing answer | The intent names `com.budlum.garden`; the secret returns only in the fragment of `https://budlum.com/garden/`, to a browser | `garden_apk_manifest_rules` (garden/android) |
| The secret stays in the address bar or the history | It is read once, removed with `history.replaceState` and kept in memory | `garden_fragment_is_read_once_and_leaves_no_secret_behind` (tests/garden) |
| Content, keys or secrets are left in the browser | Nothing at all is kept: no storage of any kind, cookie, cache or service worker. The colours, the language, pinned chats and names given to people are kept by the app | `garden_web_stores_nothing` (tests/garden), gate `garden_web_storage` |
| The page leaks to a third party | The content policy allows scripts from the site and connections to the site and the loopback address | `garden_web_connects_only_to_loopback` (tests/garden), gate `content_policy` |
| The page reaches for the phone before its owner asked | No loopback request before a tap while the browser's permission is still to be asked | `garden_waits_for_the_user_before_it_reaches_for_the_app` (tests/garden) |
| A tampered file is served as the app | The site serves the file in `garden/release/` only when its SHA-256 is the one beside it and Android's verifier finds the certificate in `garden/certificate.sha256` on it; `garden/sign.sh` refuses any other key | `garden_download_matches_published_digest` (tests/garden) |

## The app

| Threat | Defense | Test |
| --- | --- | --- |
| The phone goes on after its owner turned it off, because the service came late or Android brought it back | Only a press in the app turns the switch. After a reboot or a restart the service brings back what the switch says, and ends where it is off | `garden_switch_off_serves_nothing` (garden/ffi), `garden_service_returns_after_reboot` (garden/android) |
| A backup copies the wallet off the phone | No backup and no device transfer; files in no-backup storage | `garden_apk_manifest_rules` (garden/android) |
| The words are read from storage | Sealed with a secret that a Keystore key encrypts; no password is asked | `garden_wallet_is_created_without_password` (garden/ffi) |
| A paired page shows the words, restores another wallet, sends BUD or leaves the testnet without the owner | Each waits for the owner's yes in the app: a notification says what is asked, with the amount and both ends of the address, and Android's own window takes the fingerprint or the screen lock. One yes is good for that call, word for word, and once; a no is told to the page. Without a screen lock the owner is asked all the same, and the page says that nothing was checked | `garden_one_confirmation_is_good_for_one_deed`, `garden_a_confirmation_does_not_wait_for_ever` (garden/ffi), `garden_confirms_with_the_app_in_the_background`, `garden_confirmation_begins_with_a_notification` (garden/android) |
| The question comes while the app is not on the screen, Android refuses to show its window, and the answer is lost | The app never comes to the front by itself. The notification leads there, one question after the other, and the confirmation is a task of its own that stays while the system asks for the screen lock | `garden_confirms_with_the_app_in_the_background`, `garden_confirmation_begins_with_a_notification` (garden/android), `garden_questions_are_told_in_their_order` (garden/ffi) |
| Other apps use its components | Only the launcher and the activity behind the site's two links are exported; that one opens the user's browser, or a confirmation the page has already asked for | `garden_apk_manifest_rules` (garden/android), gate `garden_apk_manifest` |
| Traffic off the phone in the clear | Cleartext is off except to 127.0.0.1; peers speak TLS or Noise, also inside a way that leads over somebody's relay | `garden_apk_manifest_rules` (garden/android) |
| A left garden's data stays | Leaving removes the garden's directory | `garden_leaving_wipes_the_device` (garden/ffi) |
| A server the owner cannot replace | No endpoint is written in code. `assets/meeting.json` names the first computers of the open network, which are the usual ones of every libp2p program; after the first day a phone asks those it has met. `assets/testnet.json` would name a testnet with servers of its own and is empty | `garden_names_no_fixed_server`, `garden_meeting_file_names_peers` (garden/ffi), gate `garden_no_service` |

## The desktop app

It is the same native half behind the same door, so what stands above about the door, the page and the wallet holds here as well. What differs is the system around it.

| Threat | Defense | Test |
| --- | --- | --- |
| The words are read from storage | Sealed with a secret that only the system's own keeper holds: Credential Manager, the Keychain or the Secret Service. Without a keeper the app does not open, and an error of the keeper never ends in a new secret | `garden_desktop_secret_stays_with_the_computer`, `garden_desktop_secret_is_32_random_bytes` (garden/desktop) |
| The window is made to load or run something else | It has files of its own alone, its policy allows no other host, and it may call six commands of the app and nothing of the system | gate `garden_desktop_rules` |
| A site presses the app's link | `budlum-garden://pair` opens the user's browser at `https://budlum.com/garden/` and carries an invite or nothing; `budlum-garden://yes` shows the window. Neither answers anything | `garden_desktop_takes_only_an_invite_from_a_link` (garden/desktop) |
| A key meant for another program confirms a payment when the window comes over it | Nothing is in focus that a key could press: the yes needs a press on its button | none yet |
| Whoever sits at an open computer confirms | **Not checked.** The app asks for a yes and for no fingerprint or password, and tells the page so | none: a known limit of 1.2 |
| Another user of the same computer reaches the door | The door is on the loopback address, which all users of a computer share, and needs the paired secret like every other visitor. A browser is started with the address it opens, and on some systems other users can read that for a moment; a new pairing ends the one before | `garden_node_refuses_unpaired_origin` (garden/ffi) |
| A changed installer is served | The site serves a file only when its SHA-256 is the one beside it. The installers for Windows and macOS are **not signed** yet: they are served all the same, marked as such in `garden/release.json`, their system asks before it opens them, and the page says how. Until they are signed nothing but the digest and the build's own run ties them to this project. Linux checks no signature: what is there for it is the digest and the provenance of the build | `garden_site_serves_the_files_for_computers` (tests/garden) |

## The garden

| Threat | Defense | Test |
| --- | --- | --- |
| A forged, expired, used up or foreign invite | The protocol checks the signature, the inviter's membership, expiry, uses, the chain and the genesis, and says which rule failed. The app checks the signature before it writes anything | `garden_invalid_invite_says_why` (protocol), `garden_invite_carries_the_garden_and_its_refusals_say_why` (garden/ffi) |
| A link that was cut or added to | The short form is read whole or not at all, and says what was signed | `garden_link_that_is_cut_or_longer_is_not_read`, `garden_link_reads_back_what_was_signed` (garden/ffi) |
| Somebody guesses the twelve letters an invite can be said in, or reads them out of the open network | They are sixty bits, hashed 131072 times into the place where the two phones meet, so that every guess costs as much, and has to be made against a phone that is on. Whoever answers is asked to know them first, in the greeting every way begins with. The code ends with its invite | `garden_code_leads_two_phones_to_one_place`, `garden_code_hands_over_an_invite_and_nothing_else`, `garden_greeting_needs_the_secret_and_the_pair_it_was_made_for` (garden/ffi), `garden/tests/far.py code` |
| The founder or any member removes or silences another | There is no transaction for it: a member leaves only themselves | `garden_founder_has_no_extra_power`, `garden_runs_after_founder_leaves` (protocol) |
| A member who opened another garden, or had one before the invite came, is shut out as a stranger | A phone of another garden is let go and nothing is held against it. Whatever else counts against a member's phone lasts ten seconds | `garden_shuts_nobody_out` (protocol, garden/patches), `garden/tests/phones.py` |
| Two phones share one garden and not another, and the other one keeps them apart: a phone has one name and a node for each of its gardens | A node says which garden it is in at the head of every connection. A door that leads elsewhere is closed and left alone for a while, and that phone's next one is tried at once. Two that had only just met begin anew then, so that nothing said between them went next door | `garden_phone_in_two_gardens_is_met_in_each`, `garden_next_door_is_tried_at_once`, `garden_what_was_said_next_door_is_said_again` (protocol, garden/patches), `garden/tests/phones.py` |
| A phone that walked out of the Wi-Fi counts as here, and is not found when it comes back | A connection whose pings stay unanswered is closed, and members who are away are dialed again | `garden/tests/phones.py` |
| A member who is away stops the garden | Every member has a turn at every height, half a second apart | `garden_every_member_has_a_turn_at_every_height`, `garden_silent_member_does_not_stall` (protocol, garden/patches) |
| A member sends what no block can carry, so that every pool holds it and every phone makes blocks for nothing | It is carried on a copy of the state where it comes in, and refused with the reason. What becomes impossible while it waits leaves the pool, and no block is made without something in it | `garden_impossible_is_refused_and_never_waits` (protocol, garden/patches) |
| A garden nobody used for a month refuses everyone | A block is stamped with the time it is made | `garden_old_and_quiet_still_admits_someone` (protocol, garden/patches) |
| What somebody took back stays with the others | Its record is burnt or its message withdrawn, and every phone then drops the content, the video it came as and what was opened of it. A phone that was away does so when it is back; one that was reading it at that moment does too | `garden/tests/phones.py` (posts, words, messages, voice messages, and a phone that was away) |
| A picture that was chosen on the page stays on the phone as it was handed over, beside the sealed one | The garden that shares it takes the file and removes it once it is sealed; the last of several gardens leaves nothing where it came. What nobody came for goes after two hours, and when the app starts | `garden_an_upload_is_left_nowhere_once_it_is_taken` (garden/ffi), `garden/tests/phones.py` |
| A QR video that lies about its size, or is hurt on the way | Every symbol is read back and the content compared with the digest it was filmed with; sizes are held to a limit before anything is made room for | `a_made_up_object_is_refused_or_read_but_never_breaks`, `a_hurt_symbol_still_reads_and_a_hurt_object_is_refused` (garden/qrv) |
| A member's phone hands out something else than what was asked for, or says that it has what it has not | Every piece is compared with its digest and the whole with its own before anything of it is shown. What does not fit is thrown away and somebody else is asked | `garden_a_phone_that_lies_is_not_believed` (garden/ffi) |
| What was sent to one person in a conversation is found by the others because phones look for what they already have | Only what was shared with a garden is named there. What came in a message is asked for by its parties and named to nobody else | `garden_what_was_sent_to_one_is_named_to_nobody` (garden/ffi) |
| Large things of others fill a phone | They stay with whoever shared them until somebody opens them. What came from others makes room when it is needed, and one's own is never removed for it | `garden_the_others_things_make_room_and_ones_own_stay` (garden/ffi) |
| A photograph tells where it was taken | The page leaves out what its file says about place, time and camera before it hands it over, without touching the picture | `garden_a_photograph_leaves_without_its_place` (tests/garden) |
| A signature is replayed on another chain | Every signature covers its chain id | `garden_signature_is_bound_to_chain_id`, `garden_traffic_is_separate_from_testnet` (protocol) |
| A member outside a conversation reads it | Party sessions hold messages with their parties only | `garden_message_stays_with_its_parties` (protocol) |
| One member blocks another for everyone | A block is the blocking phone's own list: its node refuses that member's sessions and no other node changes | `garden_block_is_local` (garden/ffi) |

## Between networks

Phones that are not on one Wi-Fi meet in the open network libp2p programs share, over computers that belong to other people.

| Threat | Defense | Test |
| --- | --- | --- |
| A stranger learns who is in a garden from where its phones leave word | The place is a hash of the garden's own key and the hour, in watches of three: 32 random bytes to everybody else, and other ones in the next watch | `garden_place_is_another_one_in_every_watch_and_garden` (garden/ffi) |
| A stranger who found the place talks to the phone there | Whoever dials proves that they know the garden's key and are the member they say, for this pair and this connection alone, before a byte reaches the node | `garden_greeting_needs_the_secret_and_the_pair_it_was_made_for` (garden/ffi) |
| An invite that went astray tells where the inviter's phone is for good | It names the relay that keeps a place for the phone at the moment, under a name the phone has until its next network. The place is asked nothing after an hour, and whoever comes there has to know the garden's key like anybody else | `garden_link_carries_the_place_a_relay_keeps`, `garden_node_is_not_sent_to_a_relay_and_nobody_is_after_an_hour` (garden/ffi), `garden/tests/far.py three` |
| A relay, or anybody on the way, reads or changes what passes | The two phones encrypt from end to end over the relay, and the two nodes once more inside. A relay sees two addresses and how much passes | `garden/tests/far.py relay` |
| A relay ends the way in the middle of something | A session goes on over the next way from the byte the other side has. A relay says how much it lends, and the session stops short of that, so that nothing is lost on the way and sent twice | `garden_session_goes_on_over_the_next_stream`, `garden_session_stops_short_of_where_a_circuit_is_cut` (garden/ffi), `garden/tests/far.py relay` |
| A friend who passes something on for two others reads it, or keeps it | The two encrypt from end to end over the friend as over a relay. The friend sees how much passes and stores none of it, and passes on only between members of the garden | `garden/tests/far.py large` |
| A phone that asks for a session the other one no longer has asks without a pause, and uses up what the relays lend | It is told that there is none, and the session ends with it. What comes to nothing twice waits | `garden_session_the_other_side_does_not_know_is_over` (garden/ffi) |
| Phones that could not reach each other for a while, as when the internet is gone at one home, give each other up | A name is dialed for as long as word is left of it, less and less often, and at once when this phone is back in the open network | `garden_phone_under_a_new_name_leaves_nothing_behind` (garden/ffi), `garden/tests/far.py outage` |
| The internet is gone while the phone is still in its network, as in a lift, and connections that only seem to stand keep it from beginning anew | A connection that leaves two pings unanswered is closed, and all of them are when nobody has been heard for 45 seconds. Whoever answers first tells that the internet is back, and the relays that kept a place are asked before any other | `garden_silence_ends_what_only_seems_to_stand` (garden/ffi), `garden/tests/far.py outage` |
| A phone that walked out of the Wi-Fi is taken for one that is still there, and hears nothing until the old connections are given up | It greets from where it is now, under a new name, and says since when. What stood before that is closed at both ends, and in one Wi-Fi the phones take the near way again | `garden_phone_under_a_new_name_leaves_nothing_behind` (garden/ffi), `garden/tests/far.py leave` |
| A walk through the table takes every connection the phone may have, and the other phone is refused until the strangers have gone, for a minute after every start and every change of networks | The walks have a room of their own. Whoever is dialed at an address is not counted in it: a phone, and the relay it is reached over | `garden_strangers_leave_room_for_phones`, `garden_strangers_do_not_come_in_crowds` (garden/ffi), `garden/tests/far.py crowd` |
| Word is left halfway to the place where it is looked for, because the strangers near it are slow or gone, and nobody finds the phone | A walk is ended early only after twenty answers. Whoever did not answer is not asked again for a while, and whoever did is where the next walk begins | `garden_strangers_that_are_silent_are_left_alone` (garden/ffi), `garden/tests/far.py crowd` |
| The way to a friend ends, and nobody looks for her: for this phone's node she is there until its pings have gone unanswered, for the better part of a minute | The phone looks for whoever something waits for and no way leads to, whatever the node says | `garden_friend_is_looked_for_before_the_node_misses_it` (garden/ffi), `garden/tests/far.py crowd` |
| Everybody a phone knew out there is gone, after weeks in a drawer or when many go at once, and it dials the same ones for ever | It dials others every time, the last that answered first, and then those the app was delivered with. When a relay is gone and nobody it is connected to can take its place, it asks around as well | `garden_others_are_asked_when_nobody_answers`, `garden_relays_are_asked_first_where_somebody_is` (garden/ffi), `garden/tests/far.py crowd` |
| Looking for friends who are away uses up what the phone may send and receive in a month | It looks when it comes, when its own word is left and when somebody opens the page, and then ever less often, once in three hours at the end. It does not look for itself under its former names, and tells its new addresses to phones and not to strangers | `garden_friends_are_looked_for_when_the_page_is_opened`, `garden_phone_does_not_look_for_itself` (garden/ffi) |
| Phones wear out the relays, which are other people's | A phone holds a place at two of them, and asks for twenty circuits to one phone within 40 seconds, and then for one every two. What is used up is given back at once | `garden_relays_are_left_alone_after_a_picture` (garden/ffi) |

## The testnet

| Threat | Defense | Test |
| --- | --- | --- |
| Someone keeps phones out of the testnet, or runs it | It has a garden's rules and an open door: its genesis is the same on every phone, everybody has the key that signs the invites, and no node is that key once a phone is in | `garden_testnet_is_the_same_on_every_phone`, `garden_testnet_door_lets_everybody_in` (garden/ffi) |
| Phones that never come back slow it down | It begins anew with every month, with the phones that are there | `garden_testnet_begins_anew_with_every_month` (garden/ffi) |
| Phones that began it apart stay on two chains | The nodes keep the longer one, and whoever is not in it lets themselves in there | `garden/tests/far.py apart` |
| Strangers of the testnet reach a garden, or its members' sessions | The two are two nodes with keys of their own; the testnet's takes no sessions | `garden_node_of_an_open_chain_takes_no_strangers_session`, `garden_and_testnet_run_together` (garden/ffi) |
| The app claims a role the chain has not given | The state follows the finalized validator set | `garden_status_never_claims_unproven_state` (garden/ffi) |
| The scan takes the garden's secret, or shows what is not public | The scan and the garden are two pages of one site and speak inside the browser alone. The garden's page keeps the secret and answers two questions, the state of the testnet and what a number, hash or address in it is, without the names its user gave to anybody | `garden_scan_asks_the_open_garden` (tests/garden) |
| A failed read claims that the phone is out, or an unfinished exit stops its node | The exit is kept across restarts, and the node stays until its holdings are proven empty | `garden_exit_does_not_claim_empty_on_an_initial_read_failure`, `garden_exit_pending_survives_reload_and_keeps_the_read_node` (garden/ffi) |
| A plain or redirected faucet request leaks the address | HTTPS only, no redirects, and the challenge must name the testnet's chain | `garden_network_definition_names_only_https` (garden/ffi) |

## What it is built from

Actions are pinned to commits, tokens have only the permissions a job needs, no workflow runs on `pull_request_target`, checkouts keep no credentials, the Gradle wrapper and its dependencies are verified by checksum, npm packages by integrity hash, and `cargo audit` reads `garden/ffi/Cargo.lock`. The protocol tree is compared with its commit file for file. The APK is built twice from nothing and the two must agree before it is signed. Gates: `actions_pinned`, `workflow_permissions`, `no_pull_request_target`, `checkout_no_credentials`, `lockfile_integrity`, `garden_protocol_pin`, `garden_protocol_patches`, `no_secrets`.

## Open

- Phones on different networks show their address to the computers of the open network they ask, as every program of that kind does, and to the phones they talk to. What they say stays between them.
- The testnet is anybody's to join and its BUD is worth nothing: someone with many machines could be most of its validators for the rest of a month.
- What was photographed off a screen, or copied out of it by hand, cannot be taken back by its writer.
- The emulator job runs with lenient Gradle dependency verification: the test platform artifacts it downloads are not in `garden/android/gradle/verification-metadata.xml`. The build, lint, JVM tests and release run strict.
- The faucet client is for a testnet with servers of its own and is proven only against the faucet's protocol in code. The phones' own testnet needs none.
- The patches in `garden/patches/` are not in budlum-xyz/budlum yet. Two of them mend faults that any node has, not only a garden's: the order in which connection limits are applied, and waiting transactions that were offered before anyone listened.
