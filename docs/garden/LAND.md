# The land: one world in three layers, carried by its people

**Status:** accepted · **Date:** 2027-01-01 · **Decided by:** Lubos Ruler (what it is), the work on `claude/layers-lots-characters` (how)

## Context

The game of a garden and the page at budlum.com/soon are one world. budlum.xyz shows every wallet of the testnet as a cube on a map. The two belong together: a cube there is a lot one walks on here, strangers meet on it, and each of them may be a character they made themselves.

What the answer had to hold to:

- No load on the site. Everybody who is there is a validator, so the people there carry it. The page reaches `budlum.com` and the app on this device, and nothing else; tests guard that.
- A page keeps nothing. The app keeps what somebody is, and their wallet signs it.
- The same wallet stands on the same cube on both pages, and every device comes to that by itself.
- Many at once: nobody can hold a way to everybody, and where somebody is concerns those near by alone.
- What two say to each other is theirs. Nothing of it stands on a chain or a server.
- The testnet's chain begins anew every month, and phones with an older app go on carrying it.

## Decision

1. **Places and characters are words on the chain.** A transfer to oneself of nothing carries them, signed by the wallet: `{"budlum":1,"at":[x,y],"own":true,"look":…}`. Every phone reads the month's chain in its order and comes to the same land (`garden/ffi/src/land.rs`). Who says a cube first has it; whoever has said nothing stands where `placeFor` puts them, and gives way to a word. In a new month every app says its own again.
2. **Strangers talk as friends do.** The sessions, calls and lanes of a garden run on the testnet's node as well (`life.rs`, with an `Open` beside it). Its node takes eight short words of somebody nobody has answered, three rings and then one a minute; a file stays with whoever sent it until somebody asks for it.
3. **One is found at a place, not in a list.** Phones meet in the open network under names everybody can work out (`near.rs`): a part of the land, eight lots wide, for those who walk there, and a person's own door for whoever has something to say to them. Who knocks at a door leaves no word of it.
4. **A lane for what one looks like.** Where somebody is goes out ten times a second and names their character in eight bytes. What the character is goes over the lane once, and stands on the chain for when its owner is away.
5. **budlum.xyz has a door that only reads.** `https://budlum.xyz` may ask the app six questions about the testnet's chain and gets no secret, no socket and no other answer (`listener.rs`, `out.rs`).
6. **A cube taken on budlum.xyz is a word its wallet signed, and anybody may carry it.** A wallet made there has no phone and nothing to send with. So it signs the cube with the land's own number in the place of a chain's (`claim.rs`), and whoever has an app brings it to the chain in a transfer to themselves: `{"budlum":1,"places":[{"whose":…,"at":[x,y],"when":…,"proof":…}]}`, up to eight together. That comes from the visitor's own Garden, over a link they open, or from the server of budlum.xyz. It holds in every month: the phones keep it, and in a new month they bring all of them again, in turns. One phone keeps 2,048 of them, and when there are more, those it comes first for; so the phones together keep all of them, and nobody pushes out somebody else's by taking many. `garden-node`, which is never away, keeps 65,536.
7. **Who has no Garden asks a server, and every validator can be one.** `garden-node` is the app without a window. Beside it stands the server of budlum.xyz and asks it what that page may ask; one line sets both up on a machine (`deploy/install.sh` there). Both go over to each new month by themselves.

## What else was possible

| | Who carries the load | What is stored where | When somebody is away | Why not |
|---|---|---|---|---|
| **A. Words on the chain, lanes between those near** (chosen) | The phones that are there | Chain: cube and character. Nothing else anywhere | Cube and character stay, a word waits with its sender | |
| B. A server that knows where everybody is | The site | Positions and characters on the server | Works | It is the load the site must not have, and one who sees where everybody walks |
| C. Everything over the testnet's gossip | All phones, for everybody | Nothing | Nothing is there | Ten states a second of each to all: a hundred people are a hundred kilobytes a second for every phone on earth |
| D. A signed record in the open network's table | Strangers' computers | Table entries that end after a day | Gone after a day | No order: two who want the same cube are told different things on different phones |

And for a cube that is taken on budlum.xyz: a transaction of its own would need a balance, a nonce and a chain that is still there next month; a list on the server would be the site's word and not the wallet's. What the wallet signed once needs neither.

## What follows from it

- A cube changes hands within one block, and a page learns of it without asking anybody outside the device.
- Where somebody is goes no further than twelve lots. A phone that waits at the part its own lot is in, so that whoever comes by there finds the lot empty, hears of those further away only that they are out.
- A phone at a busy place holds ways to the twenty nearest. The others are said on by those who hear them (`carry.ts`), so a crowd is seen, and seen later the further away it is.
- A word to somebody who is away waits with whoever wrote it. Their app looks for the other again, every three quarters of a minute while its page is open and every ten minutes otherwise; the other need not know that anybody waits.
- What was said on the land is kept beside the month's chain on the two phones alone, so it is still there in the next month.
- Whoever has an older app stays a validator of the same chain and has a cube. They are seen on it, and cannot be written to until they have the new one.
- The same wallet stands on the same cube on both pages, whoever brought it there, and there is no second list of places anywhere.
- A wallet made on budlum.xyz while nobody can be reached is a wallet all the same. Its word waits in that browser, and is the only thing there that is not on the chain yet.

## To be looked at again

- At more than a few thousand wallets the land is read in full at every start of a month. What was read is kept, so it is the first start that takes long.
- 7380 bytes of proof for each cube that is taken are much for a chain and little for a testnet: a thousand of them are eight megabytes a month on every phone.
- A block is made when something waits for one. Should the testnet carry much more than words and joins, the 192 MiB a phone gives it have to be looked at again.
