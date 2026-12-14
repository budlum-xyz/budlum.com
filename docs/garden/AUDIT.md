# Garden Web security audit

This audit covers the website and Garden Web (`src/garden`, `public/garden`,
the build scripts and the workflows). It follows three steps for every
finding:

1. **Map the attack surface**: every input that crosses a trust boundary.
2. **Trace the path**: from that input, through the code, to the effect.
3. **Prove it with a test**: each fixed finding has a test, named in the
   table below, that fails if the fix is undone. `node scripts/garden-gates.mjs
   garden_acceptance` fails if one of those tests is removed.

## The goal: decentralized from end to end

Every Garden is its own chain. Every member is a validator of it. Content is
kept with B.U.D. on the members' devices, and on nothing else:

- A message or a photo is sealed into a B.U.D. object with the Garden's
  content key, coded into symbols and spread over the active validators.
  The chain names only its content id. Each device keeps its own symbols in
  IndexedDB, sealed with its own non-extractable storage key.
- Any content can leave as a QR video or as its text form (`BUD-OBJECT 1`)
  and come back on another device, where it is rebuilt and checked against
  the chain (`garden_readback_video_and_text`).
- The site is static. It is only loaded; a device never sends it anything
  (`garden_no_server_storage`).
- The public rendezvous only introduces two browsers by signed signals. It
  never sees content or keys (`garden_no_server_storage`), and a device can
  turn it off: members then connect through members already connected, or
  by direct pairing with QR codes (`garden_pairing_serverless`).

## Attack surface

| Surface | Who controls it | Where it enters |
| --- | --- | --- |
| Invitation link, QR code, pasted text | Anyone who can send a link | `invite.ts` `parseInvite`, `GardenPage.tsx` |
| Rendezvous messages | The rendezvous operator, any of its clients | `net.ts` `Broker`, `Mesh.onEnvelope` |
| Pairing codes | The other device, anyone who can show a QR code | `net.ts` `readPairing` |
| Data channel messages | Every connected peer, member or not | `node.ts` `onMessage`, `onGossip` |
| Blocks, votes, presence | Every validator, the leader of a round | `node.ts` `consider`, `chain.ts` `checkHeader`, `verifyVotes` |
| Deposits, recipes, symbols | Every validator | `node.ts` `onDeposit`, `acceptRecipe`, `collect` |
| QR video frames, text forms | Whatever the camera sees, any file | `bud/qr.ts` `VideoReader`, `bud/text.ts` `readObjectText` |
| Budlum RPC answers | The RPC endpoint a user names | `settlement.ts` `readDomain` |
| Static files, service worker | The site and its hosting | `scripts/prerender.mjs`, `public/garden/sw.js` |
| Workflows and dependencies | Pull requests, registries, actions | `.github/workflows`, `package-lock.json` |

## Findings

| # | Finding | Path traced | Fix | Test |
| --- | --- | --- | --- | --- |
| F1 | After a reload, a peer echoes this device's presence from its earlier session; the node took it for another device and stopped. | `onGossip` presence under `this.me`, `myWindows` is empty after a reload, `blocked` is set | A window from before this session is an echo; only a window of this session that this device did not sign means another device. The set of own windows holds the whole session. | `garden_audit_presence_echo` |
| F2 | The rendezvous still holding this device's address after a reload stopped the node as "open on another device". | `Broker` `ID-TAKEN`, the `broker` event, `blocked` | The rendezvous state is shown, never blocking. One device per Garden is kept by the browser lock and by presence. | `garden_invite_host_moves` |
| F3 | A device that had just joined could not reach direct pairing: the Invite button, the only way to it, was disabled until the device had a chain. | `RoomWorkspace` head, `InviteDialog` `onPair` | "Pair directly" is in the room head whenever no member is connected, and always in Status. | `garden_pairing_serverless` |
| F4 | The public rendezvous could not be turned off: an empty relay list meant the default relay in `Mesh.start`, `joinGarden` and `invite`, and fitting an invitation could drop its only relay. | `createGarden`, `joinGarden`, `Mesh.start`, `fitInvite` | The record's relays are authoritative, empty means none. Status turns the rendezvous on and off at once. Fitting drops extra relays before peers and keeps the last. | `garden_audit_serverless_invite`, `garden_audit_serverless_join`, `garden_pairing_serverless` |
| F5 | A leader could propose a back-dated block, and validators signed it, so an invitation could be admitted after it expired. | `consider` checked only a future bound; `ticketProblem` compares `expiresAt` with the block time | A block is signed only within two minutes ahead and ten minutes behind this device's clock. | `garden_audit_stale_block` |
| F6 | Any member could overwrite the author's deposit for a content id with a recipe of its own, or evict other members' deposits by flooding. | `onDeposit` stored by content id without checking the recipe; eviction removed the oldest of anyone | A deposit is kept only if its recipe hashes to the content id; up to three senders per object; a sender over its share loses only its own oldest. | `garden_audit_deposit_recipe`, `garden_audit_deposit_eviction` |
| F7 | A connected peer could send requests (`commits?`, `recipe?`, `shares?`, `audit?`, `genesis?`, `admission?`) without limit, each making this device read storage and answer. | `onMessage` dispatch | Each link has a budget of 40 requests a second and 96 MiB of served symbols a minute. | `garden_audit_request_budget` |
| F8 | Pages had no content security policy: an injected script would run with access to the Garden's keys in IndexedDB. | `scripts/prerender.mjs` | Every page carries a policy first in its head: scripts only from the site, no eval, no objects, no base or form changes. | `tests/built/site.test.mjs`, gate `content_policy` |
| F9 | Workflows: nothing checked that actions stay pinned, that tokens stay scoped, or that the lockfile comes from the registry. | `.github/workflows`, `package-lock.json` | Gates `actions_pinned`, `workflow_permissions`, `checkout_no_credentials`, `no_pull_request_target`, `lockfile_integrity`, `no_secrets`, each with a canary in `tests/unit/gates.test.mjs`; the Security workflow runs actionlint, zizmor, CodeQL, dependency review, npm audit and typos. | `tests/unit/gates.test.mjs` |

## Checked and sound

- **Invitations.** The record is parsed with fixed sizes and a schema; the
  ticket is signed by a validator over the genesis hash, its uses and expiry
  are enforced on chain (`garden_invite_rejected`, `garden_invite_size`).
- **Signaling.** Every signal is signed by the sender's validator key and
  carries the invite proof; the hello and auth handshake binds both DTLS
  fingerprints, so a rendezvous or a relaying member cannot stand in the
  middle.
- **Messages.** Every data channel message is parsed with a strict schema and
  size limits (60 000 byte frames, 8 MiB messages) before it is dispatched.
- **Content.** Every symbol is checked against its Merkle leaf and segment
  root before it is used; a rebuilt object is checked against its content id;
  a text form altered by one character is refused
  (`garden_readback_video_and_text`).
- **Storage.** Records are sealed with a non-extractable AES-GCM key and
  bound to their names; leaving deletes the records and then the keys
  (`garden_storage_shrink`).
- **RPC.** A Budlum node's answer is parsed with a schema and compared with
  this Garden's genesis; nothing from it is executed or stored.

## Kept by design

- **Placement churn.** When the validator set changes, every validator
  recomputes its share by rendezvous ranking and repairs it in full. This
  moves more symbols than a minimal reassignment would, and it keeps every
  object readable after the sudden loss of up to a third of the validators
  (`garden_storage_shrink`, `garden_bud_placement`).
- **What a rendezvous learns.** With the rendezvous on, its operator sees
  which addresses (hashes of the chain id and validator key) are online and
  the IP addresses of their browsers. Turning it off removes that.
- **STUN and TURN.** WebRTC asks a public STUN server for this device's
  public address, and may relay encrypted traffic through TURN. Both carry
  DTLS-encrypted bytes only.
- **Hosting headers.** GitHub Pages sets no custom headers, so
  `frame-ancestors` and other header-only protections cannot be set; the
  policy is delivered by a meta element.
