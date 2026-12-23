/**
 * What the page consists of: its screens, the frames that stand for them in
 * the design file, and every method it calls on the app with where the answer
 * comes from. A function without such a source is not offered.
 */
export const THEMES = ['dark', 'colored', 'light'] as const;
export type Theme = (typeof THEMES)[number];

export const SCREENS = [
  'entry', 'found', 'join', 'feed', 'search', 'pinned', 'lists', 'share', 'chats', 'call', 'members', 'invite', 'profile',
  'gardens', 'settings', 'data', 'node', 'wallet', 'testnet',
] as const;
export type Screen = (typeof SCREENS)[number];
export const SIZES = ['desktop', 'phone'] as const;
/** The screens drawn in all three modes; the others follow the same colours. */
export const IN_EVERY_MODE: readonly Screen[] = ['entry', 'feed', 'chats', 'members', 'settings'];

/** The frame of every screen, as `screen/size/theme`. */
export const FRAMES: readonly string[] = SCREENS.flatMap((screen) => SIZES.flatMap((size) =>
  THEMES.filter((theme) => theme === 'dark' || IN_EVERY_MODE.includes(screen)).map((theme) => `${screen}/${size}/${theme}`)));

/** Every method the page calls, and what stands behind it on the phone. */
export const METHODS: Record<string, string> = {
  status: 'bud_nodeInfo, bud_gardenMembers and the device file',
  'garden.found': 'GardenGenesis, made on this phone', 'garden.join': 'GardenInvite, ValidatorTx GardenJoin', 'garden.open': 'the device file',
  'garden.leave': 'ValidatorTx GardenLeave', 'garden.invite': 'GardenInvite, signed with the member key',
  members: 'bud_gardenMembers, bud_nodeInfo', feed: 'bud_socialGetFeed and the objects it names', search: 'what this phone has opened', profile: 'bud_socialGetProfile',
  'profile.set': 'NftMint over a sealed object', pinned: 'the device file', pin: 'the device file', unpin: 'the device file', block: 'the device file and [party] deny', unblock: 'the device file and [party] deny',
  post: 'bud_storageUpload, NftMint over a sealed object', 'post.again': 'the seedbed on this phone', 'post.drop': 'the seedbed on this phone', 'post.remove': 'NftBurn, ReleaseObject', 'post.holders': 'bud_storageGetPlacement',
  lists: 'bud_vaultFolders', list: 'bud_vaultFolders and what this phone has opened', 'list.create': 'VaultTx RegisterFolder', 'list.add': 'VaultTx AddMember', 'list.remove': 'VaultTx ExtractMember',
  chats: 'bud_partyList', 'chat.open': 'bud_partyOpen', 'chat.messages': 'bud_partyNext', 'chat.send': 'bud_partySend', 'chat.attach': 'bud_partySend', 'chat.prefs': 'the device file', 'chat.delete': 'bud_partyDelete',
  'call.start': 'bud_partyOpen', 'call.say': 'bud_partySend', 'call.push': 'bud_partyCallPush', 'call.next': 'bud_partyCallNext', 'call.end': 'bud_partyDelete',
  node: 'bud_getBlock, bud_nodeInfo', data: 'the store of the node', 'data.quota': 'the device file', settings: 'the device file', 'settings.set': 'the device file',
  wallet: 'wallet-core, bud_getBalance on the testnet node', 'wallet.send': 'Transfer, once Android confirmed it', 'wallet.words': 'wallet-core, once Android confirmed it', 'wallet.restore': 'wallet-core, once Android confirmed it',
  testnet: 'the testnet duty', 'testnet.set': 'the testnet duty', 'testnet.exit': 'ReleaseShares, ValidatorTx Unbond',
  'browser.remember': 'the device file', 'browser.forget': 'the device file',
};

/** Functions the designs show that nothing serves. They are not in the interface. */
export const withoutSource = [
  'ratings and counts', 'likes', 'view counts', 'pin counts', 'comments', 'polls',
  'stakeholder shares', 'live streaming', 'camera QR reading', 'buy', 'swap', 'transfer history',
  'QR video export from the page',
] as const;
