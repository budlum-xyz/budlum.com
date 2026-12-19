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

/**
 * The garden rail, as the Figma page "bud" draws it and the "garden" page
 * repeats it: a cube that leads back to this phone's gardens, then six icons,
 * top to bottom parilti (feed), buyutec (search), raptiye (pinned), b
 * (lists), u (share) and d (chats). Members, profile and data open from the
 * feed's side panel, as the frames show.
 */
export const RAIL_ICONS: readonly { screen: Screen; icon: string; open?: string }[] = [
  { screen: 'feed', icon: 'parilti' },
  { screen: 'search', icon: 'buyutec' },
  { screen: 'pinned', icon: 'raptiye' },
  { screen: 'lists', icon: 'b-closed', open: 'b-open' },
  { screen: 'share', icon: 'u-closed', open: 'u-open' },
  { screen: 'chats', icon: 'd-closed', open: 'd-open' },
];
/** Screens of an open garden reached from the side panel, not the rail. */
export const SIDE_SCREENS: readonly Screen[] = ['members', 'profile', 'data'];
/** The screens reached once a garden is open. */
export const RAIL: readonly Screen[] = [...RAIL_ICONS.map((r) => r.screen), ...SIDE_SCREENS];
/**
 * The screens of the phone itself, reached from the dock under the sparkle.
 * Each dock tile is a part of the Figma kit: the garden tile, the Bud flower,
 * the Lum sparkle, the selected cube and the plain cube.
 */
export const DEVICE: readonly { screen: Screen; part: string }[] = [
  { screen: 'gardens', part: 'tile' },
  { screen: 'wallet', part: 'flower' },
  { screen: 'testnet', part: 'lum' },
  { screen: 'node', part: 'cube-selected' },
  { screen: 'settings', part: 'cube' },
];

/**
 * Every function a screen offers, and where the node serves it. `local`
 * names a method of the app's own listener; behind it the node or the phone.
 */
export const FUNCTIONS: Record<Screen, readonly { name: string; source: string }[]> = {
  entry: [{ name: 'connect', source: 'pairing intent com.budlum.garden' }, { name: 'download', source: 'the signed release next to the page' }],
  connection: [{ name: 'pair', source: 'local:hello' }, { name: 'disconnect', source: 'local:forget' }],
  wallet: [
    { name: 'address', source: 'local:wallet (wallet-core)' },
    { name: 'balance', source: 'local:wallet (bud_getBalance on the testnet node)' },
    { name: 'send', source: 'local:wallet.send (Transfer, after Android confirms)' },
    { name: 'words', source: 'local:wallet.words (wallet-core, after Android confirms)' },
    { name: 'restore', source: 'local:wallet.restore (wallet-core, after Android confirms)' },
  ],
  testnet: [
    { name: 'status', source: 'local:testnet (ValidatorTx Register class Mobile)' },
    { name: 'exit', source: 'local:testnet.exit (ReleaseShares, ValidatorTx Unbond)' },
    { name: 'rejoin', source: 'local:testnet.set' },
  ],
  gardens: [
    { name: 'found', source: 'local:garden.found (GardenGenesis)' },
    { name: 'join', source: 'local:garden.join (GardenInvite, ValidatorTx GardenJoin)' },
    { name: 'open', source: 'local:garden.open' },
    { name: 'ground', source: 'local:gardens and local:garden.open; a tile moves with its cell in this tab only' },
  ],
  node: [{ name: 'status', source: 'local:node (bud_getStatus)' }],
  settings: [
    { name: 'theme', source: 'web theme and language' },
    { name: 'quota', source: 'local:data.quota (mobile core quota)' },
    { name: 'wifi only', source: 'local:settings.set (mobile core policy)' },
    { name: 'leave garden', source: 'local:garden.leave (ValidatorTx GardenLeave)' },
    { name: 'leave testnet', source: 'local:testnet.exit' },
  ],
  feed: [{ name: 'posts', source: 'local:feed (bud_socialGetFeed)' }, { name: 'list', source: 'local:list.add (VaultTx AddMember)' }, { name: 'pin', source: 'local:pin (this phone)' }],
  share: [{ name: 'post', source: 'local:post (bud_storageUpload*, bud_socialPreparePost, NftTag)' }],
  chats: [
    { name: 'list', source: 'local:chats (bud_partyList)' }, { name: 'open', source: 'local:chat.open (bud_partyOpen)' },
    { name: 'send', source: 'local:chat.send (bud_partySend)' }, { name: 'next', source: 'local:chat.next (bud_partyNext)' },
    { name: 'voice', source: 'local:chat.voice (bud_partySend)' }, { name: 'call', source: 'local:call.push, call.next (bud_partyCallPush, bud_partyCallNext)' },
    { name: 'delete', source: 'local:chat.delete (bud_partyDelete)' }, { name: 'mute and unread', source: 'local:chat.prefs (this phone)' },
    { name: 'block', source: 'local:block ([party] deny on this phone)' },
  ],
  members: [
    { name: 'members', source: 'local:members (bud_gardenMembers)' },
    { name: 'invite', source: 'local:garden.invite (GardenInvite)' },
    { name: 'leave', source: 'local:garden.leave (ValidatorTx GardenLeave)' },
    { name: 'block', source: 'local:block ([party] deny on this phone)' },
  ],
  search: [{ name: 'search', source: 'local:search (on the phone)' }],
  lists: [
    { name: 'lists', source: 'local:lists (bud_vaultFolders)' }, { name: 'create', source: 'local:list.create (VaultTx RegisterFolder)' },
    { name: 'remove', source: 'local:list.remove (VaultTx ExtractMember)' },
  ],
  pinned: [{ name: 'pinned', source: 'local:pinned (this phone, bud_socialGetProfile)' }, { name: 'unpin', source: 'local:unpin (this phone)' }],
  profile: [{ name: 'name', source: 'local:status (bud_bnsReverse)' }, { name: 'posts', source: 'local:profile (bud_socialGetProfile)' }],
  data: [
    { name: 'object', source: 'local:object (bud_storageGetObject, bud_storageGetPlacement, bud_storageMayView)' },
    { name: 'text', source: 'local:object.text (bud_storageGetText)' },
  ],
};

/**
 * Functions the designs show that no node serves. They are not in the
 * interface; the report lists them.
 */
export const withoutSource = [
  'ratings and counts', 'likes', 'view counts', 'pin counts', 'comments', 'polls',
  'stakeholder shares', 'live streaming', 'camera QR reading', 'buy', 'swap', 'transfer history',
  'QR video export from the page',
] as const;
