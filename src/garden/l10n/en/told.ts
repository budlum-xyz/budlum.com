import type { Told } from '../../../lib/told.ts';

/** What the documents say, in English. Every sentence is one of the protocol's own, only shorter. */
export const EN: Readonly<Record<string, Told>> = {
  consensus: { say: 'Every network keeps its rules\nBudlum asks for its *proof*', text: [
    'Every system joins Budlum as a domain. Budlum stays out of what is inside; it checks that a result is really [final](#finality) there and writes it into one record that everybody can use.'] },
  finality: { say: 'Nothing is final until\nboth *lanes* have signed', text: [
    'A block comes every 3 seconds: lane A proposes it, lane B locks it. Once two thirds of each lane have signed, the checkpoint is final. On the testnet that takes 15 to 30 seconds.',
    'Echoes from other networks raise the grade of finality, and finality does not wait for them. If a lane goes silent, blocks go on and finality waits until that lane is back.'] },
  settlement: { say: 'Not who carries it\nbut what it *proves*', text: [
    'A domain makes its block final by its own rule and sends the result with the proof. Budlum checks the proof with that domain’s [adapter](#adapters) and refuses whatever is not proven.',
    'Anybody may carry a proof, with no bond. A carriage that is of use gets part of its fee back. Only those who make a promise put down a bond.'] },
  shared: { say: '*Collateral* on Ethereum\ncan guard Budlum too', text: [
    'An operator who restakes on Ethereum can be a Budlum validator with the same collateral. The keys are separate. The weight that comes this way is at most 30 percent of the total and finalizes nothing by itself.',
    'Whoever signs two different blocks at one height is punished on both networks. Still closed on the testnet.'] },
  light: { say: 'Check it *yourself*\nwithout the whole chain', text: [
    'A light client starts from one trusted checkpoint. That point does not come from the network; it comes with the app.',
    'From there it checks the headers and the signatures of both lanes by itself, on a phone, and downloads no transactions. It tells you what is true, not that the data can always be fetched.'] },

  validators: { say: 'Two *lanes* hold the network up\nyou choose one', text: [
    'Lane A proposes blocks, votes and keeps shares of the files. Lane B locks every block and attests the checkpoint. Either one takes a stake of at least 1,000 BUD.'] },
  guide: { say: 'Make a key, post a stake\nstart the *node*', text: [
    'Once you have chosen your lane, three commands are enough: `bud validator init`, `bud validator join`, `budlum-core`. An address works in one lane and changes it only at an epoch boundary.',
    'Never run one key on two machines, and never bring back an old copy of it. Signing two different checkpoints burns the whole stake.'] },
  roles: { say: '*Consensus* is your duty\nAI is up to you', text: [
    'Making blocks and voting is what a validator is for. In the Full class you also keep shares of the files. Giving hardware to AI is a role of its own, and you need not be a validator for it.',
    'Every role has its own stake: a fault in AI does not touch the one for consensus.'] },
  delegation: { say: 'Back a validator with BUD\nshare the *reward* and the risk', text: [
    'Your stake adds to its voting weight, and you get a share of the reward it really receives. There is no fixed yield; if the validator is slashed, you lose as well.',
    'On the testnet its commission is at most 20 percent. Leaving takes 48 hours, moving to another validator takes no waiting.'] },
  node: { say: 'The chain can be fetched again\nyour *key* cannot', text: [
    '`budlum-core --config config/testnet.toml` starts a testnet node. It writes a verified backup every hour and keeps the last 24. Without one it still gets the blocks from other nodes.',
    'Keep the secret files encrypted, offline and in two places. A lost validator key cannot be recovered.'] },

  contracts: { say: 'The *contract* you know\nruns unchanged', text: [
    'Ethereum, CosmWasm, Solana, Move and BudZero contracts run on one chain and share one BUD. Each environment has a process of its own; if one crashes, the node stays up.'] },
  execution: { say: 'Five environments, one chain\none *state*', text: [
    'All environments share the same BUD and the same state root. A contract in one of them can call a contract in another.',
    'Of the base fee 10 percent is burned and 90 percent goes to the reward pool. The tip belongs to whoever makes the block.'] },
  limits: { say: 'What it will *not* do\nis written down too', text: [
    'A block spends at most 60 million gas and a transaction at most 15 million. Contract code stays under 512 KiB, and calls across environments go 8 deep at most.',
    'Blob transactions of Ethereum are not taken, because files belong in [B.U.D.](#bud) For every refusal the document gives the reason and the test that holds it.'] },
  parallel: { say: 'Side by side, and still\nthe same *result*', text: [
    'Transfers that do not touch each other can run at the same time. The result has to come out byte for byte as if they had run in order, and whatever collides waits its turn.',
    'Still closed on the testnet: today transactions run in order.'] },

  budzero: { say: 'Do not compute it again\nlook at the *proof*', text: [
    'BudZero runs a program and makes a STARK proof that it ran correctly. Whoever checks the proof knows the result without running the program again. A proof is never the only safeguard here.'] },
  proofs: { say: 'One proof that *proves*\nthe others', text: [
    'It folds many proofs into one: a reader checks that one and not all of them. It rests on hash functions only and aims at 128 bits of security or more.',
    'All nine steps of the plan are in the code. It has had no independent review, and no consensus rule rests on it.'] },
  hashes: { say: 'Every digest says\nwhich *hash* made it', text: [
    'BudZero uses three hash functions: Poseidon inside a proof, SHA3-256 on the chain and BLAKE3 for the parts of files. The first byte of a record says which one it is.',
    'Digests are 256 bits long. One that was cut down to 64 bits is refused.'] },

  ai: { say: 'You can see how far\nan answer was *checked*', text: [
    'Every answer carries one of four levels, from output that nobody checked to a full proof. The AI layer is still closed on the testnet; its verification has to be finished first.'] },
  levels: { say: 'There are four *levels*\nand none goes back', text: [
    'At 0 an answer is unchecked. At 1, four of a committee of five reach the same result. At 2, every step can be disputed, and work that carries value needs at least this. At 3 there is a full proof.',
    'An answer that turns out wrong is not erased; the record says that it was refuted.'] },
  status: { say: 'What *works* is known\nand so is what waits', text: [
    'The register of models, the operators’ bond and access to data by permission work in the code. Verifying the proof of an inference on the chain is closed, because the proof does not bind the output yet.',
    'That is why the AI layer is closed on the testnet.'] },

  security: { say: 'No single *signature*\nis trusted alone', text: [
    'Every key that carries value needs several signatures that rest on different assumptions. The code has had no independent audit yet and there is no mainnet; use it knowing that.'] },
  policy: { say: 'Tell us in *private*\nnot in public', text: [
    'Send what you found through the [private report form](/security/advisories/new) on GitHub. The report and the talk stay private until there is a fix. Say how to reproduce it and in which version you saw it.',
    'Budlum is still a research release; fixes land on the main branch.'] },
  quantum: { say: 'If one signature falls\nthe *other* holds', text: [
    'A transaction with full rights needs three signatures together: classical Ed25519, lattice-based ML-DSA-87 and a hash signature that belongs to the device. Finality rests on two separate hash families.',
    'That is no guarantee: every claim is tied to a test, and the independent audit has not been done yet.'] },
  threats: { say: 'We take the attacker as *strong*\nand design from there', text: [
    'The model assumes an attacker who has a quantum computer, records today’s traffic to open it later, and hides what has been broken. The design is judged against all of it at once.',
    'The genesis publishes decoy keys whose secret nobody knows. If one is broken, the chain switches that kind of signature off by itself.'] },

  networks: { say: 'Every network comes\nin its own *language*', text: [
    'An adapter reads a network’s proof of finality. A gateway answers that network’s clients in their own language. Budlum keeps no assets in a vault.'] },
  adapters: { say: 'Code that reads\nanother network’s *proof*', text: [
    'An adapter tells Budlum what a network has made final. When in doubt it refuses; there is no half answer.',
    'To be registered it has to accept a good sample and refuse, one by one, the faults its author listed. That does not prove it right; a bond stands behind it.'] },
  gateways: { say: 'It makes nothing *up*\nit shows you the door', text: [
    'A gateway answers a client of another network in that network’s language, and every answer is read from the Budlum chain. Nodes speak the languages of Ethereum, Solana and Aptos.',
    'What it cannot answer it refuses by name, and it names the Budlum method that can. Only a small part of each language is open today.'] },
  solana: { say: 'A Solana client\ngets *four* answers', text: [
    'A node tells its health, its version, its slot and its block height in Solana’s language. For a balance or a transaction it points to Budlum’s own method.',
    'It is not a Solana node, and it does not pretend to be one.'] },
  aptos: { say: 'It *knows* what Aptos asks\nand answers two itself', text: [
    'Of eighteen Aptos routes two are answered: the health of the node and the facts of the chain. The others are refused openly and name what Budlum has in their place.',
    'An operator may pass all of them on to an Aptos node of their choice. The answers are then those of Aptos, not of Budlum.'] },
  ethereum: { say: 'Your contract comes\nat the same *address*', text: [
    'A contract you deployed on Ethereum or Sepolia opens on Budlum at the same address, with its code and its storage proven. Only whoever deployed it can sign the move; what a factory contract created is not taken.',
    'The ETH there does not come along: on Budlum the contract starts with a balance of zero.'] },
  objects: { say: 'An asset lives here\nwithout a *copy*', text: [
    'An asset of another network is used on Budlum without minting a wrapped copy. It has one identity and is in one place at a time. If what backs it at home runs short, its class is frozen and the way out stays open.',
    'Still closed on the testnet.'] },
  bridge: { say: 'The bridge is no *vault*\nbut a lock that a proof opens', text: [
    'An asset is locked at its source, minted on Budlum with the proof, and unlocked with a proof again on the way back. Its id begins with the number of the domain it came from; no two domains can take the same one.',
    'A flow from an outside network is refused until governance has set a ceiling for it.'] },
  standards: { say: 'It writes in *forms*\nthat others read as well', text: [
    'CAIP-2 for the name of a network, CAIP-10 for an account, ERC-7930 for an address, ERC-7683 for an order across chains: forms that wallets and networks already know.',
    'You can bind your accounts on other networks to the one on Budlum. Each signs with its own key, eight at most.'] },
  apps: { say: 'The app stays in its *place*\nand you pay in BUD', text: [
    'It is made for using an app of another network from inside Budlum. Anybody can register the app, but registering gives no ownership: its real owner comes with a proof from its own network and receives what has been paid.',
    'Still closed on the testnet.'] },

  bud: { say: 'Your file is *sealed* with you\nand only then leaves', text: [
    'B.U.D. is where Budlum keeps data. Content is encrypted on your device and its parts are spread over validators. The chain knows only its record, not what it is or how long it really is.'] },
  storing: { say: 'It is kept in parts\nnobody holds the *whole*', text: [
    'In the sturdiest class the file still comes back if fewer than a third of its holders vanish. A share that is lost is renewed on another validator.',
    'On the testnet the price of keeping 1 GiB for a year is about 1.1 to 1.5 BUD, by its class. You choose the class and the time.'] },
  sharing: { say: '*You* choose\nwho can open it', text: [
    'Share it with a person, by a link, with a group or for one view, sell it on Polen, or open it to everybody. The chain sees neither what it is nor who it was opened to.',
    'You can take a permission back, but nobody can call back a copy that was already made. What was made public does not become secret again.'] },
  video: { say: 'A file becomes a *video*\nand the video the file', text: [
    'Content is turned into plain text, and the text into a video made of QR frames. Read back, it gives the same file byte for byte. The text is no recipe; it is the data itself.',
    'The device you look at makes the frames on the spot. Reading them with a camera is still closed on the testnet.'] },
  deleting: { say: 'What is deleted\nis *really* gone', text: [
    'Once the deletion is final, the validators drop their shares of the file. If the content has an NFT, burning it deletes the data as well.',
    'If other content stands on your public file, the file is not deleted; it is handed over to a new owner.'] },

  testnet: { say: 'First the *test* network\nthere is no mainnet yet', text: [
    'Testnet BUD has no value and the network can be reset; unless a security incident forces it, that is announced at least 72 hours ahead. The public addresses will be published at launch.'] },
  wallet: { say: 'All your keys come\nfrom 24 *words*', text: [
    '`bud wallet create` opens a wallet and shows the words once. Keep them offline and apart from every device: every key comes from them, the root key included.',
    'Each new device adds a key of its own to the account. [If you lose the words](#lost), your sealed files may never open again.'] },
  faucet: { say: 'Test BUD is *free*\nand worth nothing', text: [
    'The faucet gives 100 BUD to whoever solves a small puzzle of work: once in 24 hours for each address and each IP address. `bud faucet request` solves it for you.',
    '1 BUD is 1,000,000 units.'] },
  numbers: { say: 'The *numbers* of the testnet', text: [], rows: [['Chain id', '45261'], ['Block', '3 seconds'], ['Checkpoint', 'every 5 blocks'], ['Finality', 'about 15 to 30 seconds'], ['Validator stake', 'at least 1,000 BUD'], ['Total supply', '100 million BUD'], ['Block reward', 'none']] },

  questions: { say: 'What people\n*ask* first', text: [] },
  what: { say: 'One *proof*\nevery network', text: [
    'Budlum is the consensus of consensuses: every network goes on working by its own rules and brings its final result to Budlum with the proof. What happened on one network can be used on another with nobody in between.',
    'Today it is at the testnet stage. There is no mainnet, and the code has had no independent audit.'] },
  valid: { say: '*Valid* once it is in a block\nfor good once it is final', text: [
    'Most transactions take effect as soon as they are in a block. Those that release value, delete data or release keys wait for [finality](#finality).',
    'Releasing 100,000 BUD or more also asks for an echo from another family of consensus.'] },
  silent: { say: 'Blocks go on\n*finality* waits', text: [
    'Whatever needs finality waits until two thirds of the lane sign again. If lane A proposes nothing for a minute, the lock leaders of lane B propose in its place, one block a minute.',
    'If the networks that echo go silent, finality goes on; only its grade does not rise.'] },
  record: { say: 'Only its *record*\nis on the chain', text: [
    'The data itself sits on the disks of the validators, encrypted if it is sealed.',
    'The text under an NFT is no recipe but the content written as plain text: the content comes back from it byte for byte.'] },
  lost: { say: 'You can go on spending\nbut not change the *rules*', text: [
    'A device that still has its key file goes on spending, but only the root key, which comes from the words, changes the rules of the account.',
    'Guardian shares, if you set them up before, bring back the key of your data and not the words. With neither, your sealed data cannot be opened.'] },
  alone: { say: 'One device is not enough\na network is made *together*', text: [
    'Budlum has no mode for a single device, and Garden needs more than one as well.',
    'The smallest healthy network has eight validators in lane A and eight in lane B, four PoA authorities, four BFT validators and at least one PoW miner, each on a machine of its own.'] },

  contributing: { say: 'A small *fix*\nis a contribution too', text: [
    'The code is Rust. Take the repository, build it with `cargo build` and test it with `cargo test --lib`.',
    'Open an issue before a large change, and keep a pull request to one subject. Do not write about a vulnerability in public; report it [in private](#policy).'] },
};
