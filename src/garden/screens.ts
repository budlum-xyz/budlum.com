/**
 * What the page consists of: its tabs, the frames that stand for them in the
 * design file, and every method it calls on the app with where the answer
 * comes from. A function without such a source is not offered.
 */
import { KINDS } from './tabs.ts';

/** The page before the app is there, the garden with nothing open in it, and every tab. */
export const SCREENS = ['entry', 'empty', ...KINDS] as const;
export type Screen = (typeof SCREENS)[number];

/** Every method the page calls, and what stands behind it on the phone. */
export const METHODS: Record<string, string> = {
  status: 'bud_nodeInfo, bud_gardenMembers and the device file',
  'garden.found': 'GardenGenesis, made on this phone', 'garden.join': 'GardenInvite, ValidatorTx GardenJoin', 'garden.open': 'the device file', 'garden.serve': 'the garden node of this phone',
  'garden.leave': 'ValidatorTx GardenLeave', 'garden.invite': 'GardenInvite, signed with the member key',
  members: 'bud_gardenMembers, bud_nodeInfo and the open network', feed: 'bud_socialGetFeed and the objects it names', search: 'what this phone has opened', profile: 'bud_socialGetProfile',
  'profile.set': 'NftMint over a sealed object', nick: 'the device file', block: 'the device file and [party] deny', unblock: 'the device file and [party] deny',
  post: 'bud_storageUpload, NftMint over a sealed object', 'post.again': 'the seedbed on this phone', 'post.drop': 'the seedbed on this phone', 'post.remove': 'NftBurn, ReleaseObject',
  mark: 'NftMint over a sealed object', words: 'bud_socialGetFeed and the objects it names', word: 'NftMint over a sealed object',
  lists: 'bud_vaultFolders', list: 'bud_vaultFolders and what this phone has opened', 'list.create': 'VaultTx RegisterFolder', 'list.add': 'VaultTx AddMember', 'list.remove': 'VaultTx ExtractMember',
  chats: 'bud_partyList', talk: 'bud_partyRead of the sessions everybody is in', 'talk.prefs': 'the device file', 'chat.open': 'bud_partyOpen', 'chat.messages': 'bud_partyRead', 'chat.send': 'bud_partySend', 'chat.attach': 'bud_partySend', 'chat.prefs': 'the device file', 'chat.unsay': 'bud_partyWithdraw', 'chat.delete': 'bud_partyClear', 'chat.where': 'bud_partyList of the gardens this phone keeps',
  'land.who': 'the lanes between the devices, garden/ffi/src/lane.rs',
  'land.lots': 'the blocks of the testnet, read by this phone', 'land.find': 'the blocks of the testnet, read by this phone', 'land.looks': 'the blocks of the testnet, read by this phone',
  'land.take': 'Transfer of nothing to oneself on the testnet, which says the place', 'land.pass': 'Transfer of nothing to oneself on the testnet, which says what another wallet signed',
  made: 'the device file', 'made.keep': 'the device file, and Transfer of nothing to oneself on the testnet, which says the look', 'made.wear': 'the device file, and Transfer of nothing to oneself on the testnet, which says the look', 'made.of': 'the blocks of the testnet and the lanes between the devices',
  'call.start': 'bud_partyOpen', 'call.say': 'bud_partyCallPush', 'call.push': 'bud_partyCallPush', 'call.next': 'bud_partyCallNext', 'call.end': 'bud_partyDelete',
  node: 'bud_getBlock, bud_nodeInfo', scan: 'bud_getBlockByNumber, bud_getBlockByHash, bud_getTransactionByHash and bud_getBalance of the testnet node', data: 'the store of the node', 'data.quota': 'the device file', settings: 'the device file', 'settings.set': 'the device file',
  wallet: 'wallet-core, bud_getBalance on the testnet node', 'wallet.send': 'Transfer, once Android confirmed it', 'wallet.words': 'wallet-core, once Android confirmed it', 'wallet.restore': 'wallet-core, once Android confirmed it',
  'confirm.stop': 'the question Android was given',
  'testnet.set': 'the testnet duty', 'testnet.exit': 'the testnet duty, once Android confirmed it',
};

/** Functions the designs show that nothing serves. They are not in the interface. */
export const withoutSource = [
  'view counts', 'pin counts', 'polls', 'stakeholder shares', 'live streaming', 'camera QR reading', 'buy', 'swap', 'price in dollars', 'transfer history', 'stickers', 'links of a profile',
] as const;
