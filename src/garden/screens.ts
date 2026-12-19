/**
 * The sixteen Garden screens, their states, and the node source behind every
 * function a screen offers. A function with no node source is not offered:
 * the list of those left out is `withoutSource`.
 */
export const SCREENS = [
  'entry', 'connection', 'wallet', 'testnet', 'gardens', 'node', 'settings', 'feed',
  'share', 'chats', 'members', 'search', 'lists', 'pinned', 'profile', 'data',
] as const;
export type Screen = (typeof SCREENS)[number];

export const STATES = ['ready', 'empty', 'loading', 'error', 'offline'] as const;
export type ScreenState = (typeof STATES)[number];

export const THEMES = ['dark', 'colored', 'light'] as const;
export type Theme = (typeof THEMES)[number];

/** The screens reached from the rail once a garden is open, in rail order. */
export const RAIL: readonly Screen[] = ['feed', 'share', 'chats', 'search', 'lists', 'pinned', 'members', 'profile', 'data'];
/** The screens of the phone itself, reached from the top bar. */
export const DEVICE: readonly Screen[] = ['gardens', 'wallet', 'testnet', 'node', 'settings'];

/**
 * Every function a screen offers, and where the node serves it. `local` names
 * a method of the app's own listener that answers from the phone alone.
 */
export const FUNCTIONS: Record<Screen, readonly { name: string; source: string }[]> = {
  entry: [{ name: 'connect', source: 'pairing intent com.budlum.garden' }],
  connection: [{ name: 'pair', source: 'local:hello' }, { name: 'disconnect', source: 'local:forget' }],
  wallet: [{ name: 'address', source: 'local:wallet (wallet-core)' }, { name: 'words', source: 'local:wallet.words (wallet-core)' }],
  testnet: [
    { name: 'status', source: 'local:testnet (ValidatorTx Register class Mobile)' },
    { name: 'exit', source: 'local:testnet.exit (ReleaseShares, ValidatorTx Unbond)' },
    { name: 'rejoin', source: 'local:testnet.rejoin' },
  ],
  gardens: [
    { name: 'found', source: 'local:garden.found (GardenGenesis)' },
    { name: 'join', source: 'local:garden.join (ValidatorTx GardenJoin)' },
    { name: 'open', source: 'local:garden.open' },
  ],
  node: [{ name: 'status', source: 'bud_getStatus, bud_netPeerCount, bud_blockNumber' }],
  settings: [{ name: 'theme', source: 'web theme and language' }, { name: 'settings', source: 'local:settings' }],
  feed: [{ name: 'posts', source: 'bud_socialGetFeed' }, { name: 'pin', source: 'VaultTx AddMember' }, { name: 'list', source: 'VaultTx AddMember' }],
  share: [{ name: 'post', source: 'bud_storageUploadOpen, NftMint' }],
  chats: [
    { name: 'list', source: 'bud_partyList' }, { name: 'open', source: 'bud_partyOpen' },
    { name: 'send', source: 'bud_partySend' }, { name: 'next', source: 'bud_partyNext' },
  ],
  members: [
    { name: 'members', source: 'local:garden.members (validator set)' },
    { name: 'invite', source: 'local:garden.invite (GardenInvite)' },
    { name: 'leave', source: 'local:garden.leave (ValidatorTx GardenLeave)' },
    { name: 'block', source: 'local:block (this phone only)' },
  ],
  search: [{ name: 'search', source: 'local:search (on the phone)' }],
  lists: [
    { name: 'lists', source: 'VaultTx RegisterFolder' }, { name: 'add', source: 'VaultTx AddMember' },
    { name: 'remove', source: 'VaultTx ExtractMember' },
  ],
  pinned: [{ name: 'pinned', source: 'VaultTx folder' }, { name: 'unpin', source: 'VaultTx ExtractMember' }],
  profile: [{ name: 'name', source: 'bud_bnsReverse' }, { name: 'posts', source: 'bud_socialGetProfile' }],
  data: [
    { name: 'usage', source: 'local:data (mobile core quota)' },
    { name: 'availability', source: 'garden availability' }, { name: 'quota', source: 'local:data.quota' },
  ],
};

/**
 * Functions the designs show that no node serves. They are not in the
 * interface; the report lists them.
 */
export const withoutSource = [
  'ratings and counts', 'likes', 'view counts', 'pin counts', 'comments', 'polls',
  'stakeholder shares', 'live streaming', 'camera QR reading', 'buy', 'swap',
] as const;
