#!/usr/bin/env node
/**
 * Repository gates, after the gates of the Budlum repository.
 *
 *   tree_is_english        Every tracked text file is written in English.
 *   no_unicode_dashes      No Unicode dash or minus sign in tracked text.
 *   garden_test_names      Every Garden test, on the page, in the native half
 *                          and in the app, is named garden_*.
 *   garden_acceptance      Every Garden acceptance test exists in its layer:
 *                          the page's in tests/garden, the app's in
 *                          garden/ffi and garden/android, the protocol's in
 *                          the protocol tree under protocol/.
 *   garden_no_service      Garden code names no host but the site, Budlum's
 *                          land (budlum.xyz) and the loopback address. XML namespaces are not hosts.
 *   garden_headings        Garden headings carry no punctuation.
 *   garden_web_storage     The Garden page keeps its theme and language, and
 *                          the key of this browser in browser.ts, which
 *                          nothing can read out of it.
 *   garden_apk_manifest    The app's manifest and build follow the app rules.
 *   garden_desktop_rules   The desktop app is the phone's: its version, its
 *                          name and its native half; its window loads nothing
 *                          from elsewhere and may ask only for its commands.
 *   garden_protocol_pin    The native half builds the protocol tree under
 *                          protocol/ by path; protocol/SOURCE names the full
 *                          budlum-xyz/budlum commit that tree is, and when
 *                          BUDLUM_DIR names a budlum checkout the tree must
 *                          match that commit file for file.
 *   garden_protocol_patches  What the app needs beyond that commit stands in
 *                          garden/patches/, one reason a patch, and applies
 *                          without fuzz.
 *   garden_figma_map       Every screen has a frame in the Figma map, wide
 *                          and on a phone, the app has one for each of its
 *                          moments, every frame has its exported image, and
 *                          what moves names the timeline it was made on.
 *   actions_pinned         Every action a workflow uses is pinned to a commit.
 *   workflow_permissions   Every workflow sets its token permissions, and no
 *                          workflow grants write to everything.
 *   checkout_no_credentials  Every checkout leaves no token in .git/config.
 *   no_pull_request_target Nothing runs untrusted pull request code with
 *                          the repository's token.
 *   lockfile_integrity     Every locked package comes from the npm registry
 *                          with an integrity hash.
 *   content_policy         Every built page is given a content security policy.
 *   no_secrets             No private key or token is committed.
 *   new_dependencies       Against GATE_BASE (a commit): no package added or
 *                          changed in the lockfile brings a new install script.
 *
 * `node scripts/garden-gates.mjs` runs them all; a gate name runs one.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const TURKISH_CHARS = /[\u015f\u011f\u0131\u00e7\u00f6\u00fc\u015e\u011e\u0130\u00c7\u00d6\u00dc]/;
const PROPER_NOUNS = ['Gr\u00f6bner', 'Schr\u00f6dinger', 'Poincar\u00e9', '\u00c5ngstr\u00f6m', 'Erd\u0151s'];
/** Turkish words that do not collide with English, from the Budlum tree_is_english gate. */
const TURKISH_WORDS = [
  'acikca', 'acikken', 'acikla', 'adresleme', 'agac', 'alinir', 'altinda', 'anahtar', 'anlasma', 'arasinda', 'artik', 'asagidaki', 'ayirma',
  'ayrica', 'ayrint', 'bagimli', 'bagimsiz', 'baglamak', 'baglant', 'bakiniz', 'baska', 'bayraga', 'baytlik', 'belirtir', 'betigin', 'birakir',
  'birlikte', 'butun', 'buyuk', 'cagir', 'cagri', 'calis', 'cikar', 'cozul', 'cozum', 'cunku', 'degeri', 'degil', 'degisik', 'denetimi', 'denetler',
  'derleme', 'devam', 'dogru', 'dogrula', 'dosyanin', 'dugum', 'durum', 'dusuk', 'edildi', 'edilebilir', 'edilir', 'edilmeli', 'eklenir', 'gecerken',
  'gecerli', 'gecersiz', 'gecmeli', 'gecti', 'gerekce', 'gereken', 'gerekir', 'gerekli', 'girdi', 'gizli', 'gorunur', 'guvenl', 'hangi', 'herhangi',
  'hicbir', 'hizli', 'icerik', 'icin', 'iliski', 'ilki', 'imzalama', 'isaretlemek', 'kademesi', 'kanarya', 'kanit', 'kapali', 'kapisi', 'kapiyi',
  'kararsiz', 'katman', 'kaydi', 'kayit', 'kilidi', 'kisit', 'kopyalanmayan', 'korumaz', 'kosar', 'kosur', 'kucuk', 'kullanici', 'kurulamazsa',
  'kurulur', 'nasil', 'nobetci', 'noktasi', 'okunamad', 'okunamazsa', 'olarak', 'olcul', 'olcum', 'olmali', 'olmasi', 'olmayan', 'olustur', 'onceki',
  'oncesi', 'onemli', 'ornegin', 'ornek', 'ozellik', 'ozet', 'parcasi', 'reddedil', 'sadece', 'satir', 'sayfa', 'sessizce', 'silinen', 'sinir',
  'siralanir', 'sirasinda', 'sisirilmis', 'sonraki', 'sonrasi', 'soylemeyen', 'surum', 'surumunde', 'tamami', 'tarafindan', 'tasima', 'tohumunu',
  'turetir', 'tutulan', 'tutulur', 'uretil', 'uretim', 'uretiyordu', 'uzerinden', 'uzlasma', 'uzunlugu', 'verilir', 'yalniz', 'yanlis', 'yapild',
  'yardimcisi', 'yazilir', 'yeniden', 'yerine', 'yerlesim', 'yukaridaki', 'yurut', 'zorunlu',
];
/** English words that begin with a word of the list above. */
const ENGLISH_COLLISIONS = ['satire', 'satires', 'satirical', 'satirically', 'satirist', 'satirists', 'satirize', 'satirized', 'icing', 'hanging', 'hangings'];
const DASHES = /[\u2010-\u2015\u2212\u2e3a\u2e3b\ufe58\ufe63\uff0d]/;
const BINARY = /\.(icns|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf|pdf|zip|gz|apk|deb|rpm|exe|dmg|bqv3|tiff?|mp4|zdict)$/i;
/** The Garden acceptance tests, each in the layer that proves it. */
const ACCEPTANCE = {
  web: [
    'garden_web_stores_nothing', 'garden_web_connects_only_to_loopback', 'garden_download_is_one_click', 'garden_download_matches_published_digest',
    'garden_headings_have_no_punctuation', 'garden_fonts_follow_the_rule', 'garden_font_matches_the_archive', 'garden_every_screen_has_a_frame',
    'garden_screens_match_figma', 'garden_ui_has_only_functions_with_a_node_source', 'garden_everything_is_seen_as_qr_codes', 'garden_call_carries_sound_and_picture_as_qr_codes',
    'garden_has_five_buttons_where_the_design_has_them', 'garden_buttons_are_edges_at_rest_and_a_soft_body_when_pressed', 'garden_arrow_closes_and_a_button_closes_all_of_its_own', 'garden_tab_is_a_place_without_cubes',
    'garden_tabs_fit_at_every_width', 'garden_text_is_small_and_in_the_brand_s_face', 'garden_words_are_readable_at_every_place_of_the_ring', 'garden_drawing_is_one_drawing',
    'garden_group_is_his_land_with_a_flower_for_everybody', 'garden_whole_group_is_spoken_to_at_once', 'garden_phone_validates_where_its_user_says', 'garden_is_a_validator_of_the_testnet',
    'garden_bud_is_sent_in_one_line_and_confirmed_on_the_phone', 'garden_chats_are_pinned_muted_named_and_blocked', 'garden_share_goes_into_the_garden_and_back_out', 'garden_screens_show_every_state',
    'garden_a_group_has_its_game_and_whoever_goes_in_is_seen', 'garden_a_key_opens_the_chat_with_whoever_is_nearest_and_one_gives_them_coins', 'garden_a_tab_is_carried_under_another_and_the_page_goes_on_below',
  ],
  ffi: [
    'garden_wallet_is_created_without_password', 'garden_switch_off_serves_nothing', 'garden_first_switch_joins_testnet_as_mobile',
    'garden_faucet_limit_becomes_a_wait', 'garden_testnet_exit_releases_and_unbonds', 'garden_status_never_claims_unproven_state',
    'garden_and_testnet_run_together', 'garden_search_runs_on_the_device', 'garden_leaving_wipes_the_device', 'garden_block_is_local',
    'garden_names_no_fixed_server', 'garden_node_refuses_unpaired_origin', 'garden_everybody_in_the_game_hears_where_the_others_are', 'garden_a_call_goes_in_its_order_and_never_late',
    'garden_a_way_is_full_while_its_answers_are_late', 'garden_only_a_party_of_a_call_is_heard_in_it', 'garden_the_way_for_now_is_for_the_paired_page_alone',
  ],
  android: [
    'garden_apk_has_one_control', 'garden_apk_manifest_rules', 'garden_service_returns_after_reboot', 'garden_testnet_duty_stays_in_budget',
  ],
  protocol: [
    'garden_one_device_produces_blocks', 'garden_block_is_valid_with_one_signature', 'garden_runs_after_founder_leaves', 'garden_founder_has_no_extra_power',
    'garden_join_needs_only_invite_and_wallet', 'garden_any_member_invites', 'garden_invalid_invite_says_why', 'garden_silent_member_does_not_stall',
    'garden_signature_is_bound_to_chain_id', 'garden_traffic_is_separate_from_testnet', 'garden_works_on_one_wifi_without_internet',
    'garden_two_phones_behind_nat_connect', 'garden_message_stays_with_its_parties', 'garden_offline_party_gets_messages_on_return',
    'garden_post_is_an_nft_over_a_bud_object', 'garden_folder_holds_posts_not_copies', 'garden_file_round_trips_through_bud',
    'garden_small_garden_places_objects', 'garden_unreachable_is_not_shown_as_lost', 'garden_last_member_leaves_nothing',
  ],
};
/** Where Turkish is allowed. */
const TURKISH_DIRS = ['src/garden/l10n/tr-TR/', 'garden/android/app/src/main/res/values-tr/', 'garden/desktop/l10n/tr-TR/'];
const FFI_TOML = 'garden/ffi/Cargo.toml';
const MANIFEST = 'garden/android/app/src/main/AndroidManifest.xml';
const APP_BUILD = 'garden/android/app/build.gradle.kts';
const FIGMA_MAP = 'docs/garden/figma-map.json';
const FIGMA_PICTURES = 'docs/garden/figma/';
/** The columns of the garden, and what stands before and over them: each is drawn for a wide screen and for a phone. */
const SCREENS = ['entry', 'empty', 'wallet', 'search', 'mix', 'lists', 'list', 'pick', 'words', 'write', 'me', 'edit', 'settings', 'keys', 'restore', 'space', 'blocks', 'chats', 'group', 'about', 'invite', 'begin', 'found', 'join', 'chat', 'person', 'call', 'picture', 'land', 'talks'];
const APP = ['closed', 'opening', 'open', 'confirm', 'notification'];
/** The same on a computer, how it stands on each system, and where it is fetched. */
const DESKTOP = ['closed', 'opening', 'open', 'open-mac', 'confirm', 'windows', 'macos', 'linux', 'download'];
/** Every way a page can keep something in a browser. The site uses none of them. */
const STORAGE = ['localStorage', 'sessionStorage', 'indexedDB', 'document.cookie', 'cookieStore', 'caches.', 'serviceWorker', 'navigator.storage', 'showSaveFilePicker', 'webkitRequestFileSystem'];
/** Hosts Garden code may name: the site, Budlum's land, which the page is left for with the wallet it asked for, and the loopback address. */
const HOSTS = new Set(['budlum.com', 'budlum.xyz', '127.0.0.1', 'localhost']);
/** Namespace names of XML vocabularies: identifiers, never fetched. */
const NAMESPACES = ['http://schemas.android.com/apk/res/android', 'http://schemas.android.com/tools', 'http://apache.org/xml/features/', 'http://www.w3.org/'];
const WORKFLOWS = '.github/workflows/';
/** Packages whose install scripts are known; npm ci runs with --ignore-scripts all the same. */
const INSTALL_SCRIPTS = new Set(['node_modules/esbuild', 'node_modules/fsevents']);

/** The protocol tree: budlum-xyz/budlum at one commit, checked by its own gates there and by garden_protocol_pin here. */
const PROTOCOL = 'protocol/';
const PROTOCOL_SOURCE = 'protocol/SOURCE';
const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const protocolFiles = tracked.filter((file) => file.startsWith(PROTOCOL));
const files = tracked.filter((file) => !file.startsWith(PROTOCOL) && !BINARY.test(file) && !/\.jar$/.test(file) && file !== 'package-lock.json');
const text = new Map(files.map((file) => { try { return [file, readFileSync(file, 'utf8')]; } catch { return [file, '']; } }));
const lines = (file) => text.get(file).split('\n');

function turkishWord(line) {
  let lower = line.toLowerCase();
  for (const word of ENGLISH_COLLISIONS) lower = lower.replaceAll(word, ' '.repeat(word.length));
  for (const word of TURKISH_WORDS) {
    let from = 0;
    for (let at = lower.indexOf(word, from); at >= 0; at = lower.indexOf(word, from)) {
      if (at === 0 || !/[a-z0-9]/.test(lower[at - 1])) return word;
      from = at + 1;
    }
  }
  return null;
}
/** A text as a pattern that means the text itself. */
const literal = (said) => said.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
/** The budlum commit garden/ffi names, and what is wrong with how it names it. */
function protocolPin() {
  const toml = text.get(FFI_TOML);
  if (!toml) return { rev: null, problems: [`${FFI_TOML}: missing`] };
  const problems = [];
  if (/"[^"\n]*\bbudlum-xyz\/budlum\b[^"\n]*"/.test(toml)) problems.push(`${FFI_TOML}: fetches budlum from the network instead of protocol/`);
  for (const [name, path] of [['budlum-core', '../.protocol'], ['budlum-wallet-core', '../.protocol/crates/wallet-core']]) {
    const line = new RegExp(`^${name}\\s*=\\s*\\{[^}]*path\\s*=\\s*"${literal(path)}"`, 'm');
    if (!line.test(toml)) problems.push(`${FFI_TOML}: ${name} is not built from ${path}`);
  }
  let rev = '';
  try { rev = readFileSync(PROTOCOL_SOURCE, 'utf8').trim(); } catch { problems.push(`${PROTOCOL_SOURCE}: missing`); }
  if (rev && !/^[0-9a-f]{40}$/.test(rev)) problems.push(`${PROTOCOL_SOURCE}: not a full commit`);
  return { rev: problems.length ? null : rev, problems };
}

/** Texts the difference machine learns to read from, in the languages people write: they are data and stand as they were written. */
const READING = ['garden/qrv/reading/'];

const gates = {
  tree_is_english() {
    const found = [];
    // This file carries the vocabulary itself.
    for (const file of files.filter((name) => name !== 'scripts/garden-gates.mjs' && ![...TURKISH_DIRS, ...READING].some((dir) => name.startsWith(dir)))) lines(file).forEach((line, index) => {
      let scrubbed = line;
      for (const name of PROPER_NOUNS) scrubbed = scrubbed.replaceAll(name, '');
      const char = TURKISH_CHARS.exec(scrubbed)?.[0];
      const word = char ? null : turkishWord(scrubbed);
      if (char || word) found.push(`${file}:${index + 1}: ${char ? `Turkish character ${char}` : `Turkish word "${word}"`}`);
    });
    return found;
  },
  no_unicode_dashes() {
    const found = [];
    for (const file of files.filter((name) => !READING.some((dir) => name.startsWith(dir)))) lines(file).forEach((line, index) => {
      const match = DASHES.exec(line);
      if (match) found.push(`${file}:${index + 1}: U+${match[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
    });
    return found;
  },
  garden_test_names() {
    const found = [];
    for (const file of files.filter((name) => name.startsWith('tests/garden/') && /\.(test\.mjs|spec\.ts)$/.test(name))) {
      for (const match of text.get(file).matchAll(/^test\(\s*'([^']*)'/gm)) if (!match[1].startsWith('garden_')) found.push(`${file}: test "${match[1]}" is not named garden_*`);
    }
    // Rust tests in the native half, Kotlin tests in the app.
    for (const file of files.filter((name) => /^garden\/(?:ffi|desktop)\/src\//.test(name) && name.endsWith('.rs'))) {
      for (const match of text.get(file).matchAll(/#\[(?:tokio::)?test\]\s*(?:async\s+)?fn\s+(\w+)/g)) if (!match[1].startsWith('garden_')) found.push(`${file}: test ${match[1]} is not named garden_*`);
    }
    for (const file of files.filter((name) => name.startsWith('garden/android/') && name.endsWith('.kt'))) {
      for (const match of text.get(file).matchAll(/@Test\s+fun\s+(\w+)/g)) if (!match[1].startsWith('garden_')) found.push(`${file}: test ${match[1]} is not named garden_*`);
    }
    return found;
  },
  garden_acceptance() {
    const found = [];
    const corpus = (prefix, pattern) => files.filter((name) => name.startsWith(prefix) && pattern.test(name)).map((file) => text.get(file)).join('\n');
    const web = corpus('tests/garden/', /\.(mjs|ts)$/);
    for (const name of ACCEPTANCE.web) if (!new RegExp(`test\\(\\s*'${name}'`).test(web)) found.push(`tests/garden: missing ${name}`);
    const ffi = corpus('garden/ffi/src/', /\.rs$/);
    for (const name of ACCEPTANCE.ffi) if (!new RegExp(`#\\[(?:tokio::)?test\\]\\s*(?:async\\s+)?fn\\s+${name}\\b`).test(ffi)) found.push(`garden/ffi: missing ${name}`);
    const app = corpus('garden/android/', /\.kt$/);
    for (const name of ACCEPTANCE.android) if (!new RegExp(`@Test\\s+fun\\s+${name}\\b`).test(app)) found.push(`garden/android: missing ${name}`);
    const source = protocolFiles.filter((name) => name.startsWith(`${PROTOCOL}src/`) && name.endsWith('.rs')).map((file) => readFileSync(file, 'utf8')).join('\n');
    for (const name of ACCEPTANCE.protocol) if (!new RegExp(`fn ${name}\\b`).test(source)) found.push(`${PROTOCOL}: missing ${name}`);
    return found;
  },
  garden_no_service() {
    const found = [];
    const scanned = files.filter((name) => name.startsWith('src/garden/') || name.startsWith('garden/ffi/src/') || name.startsWith('garden/android/app/src/') || /^garden\/desktop\/(?:src|ui)\//.test(name));
    for (const file of scanned) {
      lines(file).forEach((line, index) => {
        // An XML namespace or schema location names a vocabulary, not a host.
        let scrubbed = line.replace(/xmlns(?::\w+)?="[^"]*"/g, '').replace(/xsi:schemaLocation="[^"]*"/g, '');
        for (const name of NAMESPACES) scrubbed = scrubbed.replaceAll(name, '');
        for (const match of scrubbed.matchAll(/\b(?:https?|wss?):\/\/([^\s'"`)<>/:\\]*)/g)) {
          const host = match[1];
          // An empty or templated host names nothing.
          if (!host || /[[${]/.test(host)) continue;
          // Reserved names (RFC 2606) never resolve: tests use them as the attacker.
          if (/\.(example|invalid|test)$/.test(host)) continue;
          if (!HOSTS.has(host)) found.push(`${file}:${index + 1}: names ${match[0]}`);
        }
      });
    }
    return found;
  },
  garden_headings() {
    const found = [];
    const punctuation = /[.,;:!?'"()\-\u2019]/;
    for (const file of files.filter((name) => /^src\/garden\/l10n\/[^/]+\/strings\.json$/.test(name))) {
      let strings = {};
      try { strings = JSON.parse(text.get(file)); } catch { found.push(`${file}: not JSON`); continue; }
      for (const [key, value] of Object.entries(strings)) if (key.startsWith('heading.') && punctuation.test(value)) found.push(`${file}: ${key} "${value}" has punctuation`);
    }
    for (const file of files.filter((name) => /^src\/.*\.tsx$/.test(name))) {
      for (const match of text.get(file).matchAll(/<h([1-6])\b[^>]*>([^<{]*)</g)) {
        const words = match[2].trim();
        if (words && punctuation.test(words)) found.push(`${file}: <h${match[1]}> "${words}" has punctuation`);
      }
    }
    return found;
  },
  /** The site keeps nothing in the browser: neither its pages, nor the garden, nor what is written into them when they are built. */
  garden_web_storage() {
    const found = [];
    for (const file of files.filter((name) => (name.startsWith('src/') && /\.(ts|tsx|mjs|js)$/.test(name)) || name === 'index.html' || name === 'scripts/prerender.mjs' || name.startsWith('garden/desktop/ui/'))) {
      lines(file).forEach((line, index) => { for (const api of STORAGE) if (line.includes(api)) found.push(`${file}:${index + 1}: uses ${api}`); });
    }
    return found;
  },
  garden_apk_manifest() {
    const manifest = text.get(MANIFEST);
    const build = text.get(APP_BUILD);
    if (!manifest || !build) return [`${!manifest ? MANIFEST : APP_BUILD}: missing`];
    const found = [];
    const need = (ok, what) => { if (!ok) found.push(what); };
    need(/android:allowBackup="false"/.test(manifest), `${MANIFEST}: allowBackup is not false`);
    need(!/REQUEST_IGNORE_BATTERY_OPTIMIZATIONS/.test(manifest + build), `${MANIFEST}: asks to ignore battery optimizations`);
    need(/android:foregroundServiceType="specialUse"/.test(manifest), `${MANIFEST}: the service is not specialUse`);
    need(/android:usesCleartextTraffic="false"/.test(manifest), `${MANIFEST}: cleartext is not off`);
    const exported = [...manifest.matchAll(/<(activity|service|receiver|provider)\b([^>]*)>/g)].filter((m) => /android:exported="true"/.test(m[2])).map((m) => /android:name="([^"]+)"/.exec(m[2])?.[1]);
    need(exported.length === 2 && exported.includes('.MainActivity') && exported.includes('.PairActivity'), `${MANIFEST}: exported ${exported.join(', ') || 'nothing'}, not the launcher and the pairing activity alone`);
    const network = text.get('garden/android/app/src/main/res/xml/network_security_config.xml') ?? '';
    need(/<base-config cleartextTrafficPermitted="false"/.test(network), 'network_security_config.xml: cleartext is not off by default');
    const domains = [...network.matchAll(/<domain[^>]*>([^<]*)<\/domain>/g)].map((m) => m[1].trim());
    need(domains.every((d) => d === '127.0.0.1'), `network_security_config.xml: cleartext to ${domains.join(', ')}`);
    for (const [rule, pattern] of [
      ['application id com.budlum.garden', /applicationId = "com\.budlum\.garden"/], ['minSdk 29', /minSdk = 29\b/], ['targetSdk 36', /targetSdk = 36\b/],
      ['NDK 27.2.12479018', /ndkVersion = "27\.2\.12479018"/], ['a release for arm64-v8a alone', /release \{(?:(?!debug \{)[\s\S])*ndk \{ abiFilters \+= "arm64-v8a" \}/],
      ['native libraries compressed in the APK', /useLegacyPackaging = true/], ['JDK 17', /JavaVersion\.VERSION_17/],
    ]) need(pattern.test(build), `${APP_BUILD}: not ${rule}`);
    for (const kit of ['firebase', 'crashlytics', 'sentry', 'bugsnag', 'admob', 'play-services-ads', 'appsflyer', 'mixpanel', 'amplitude']) need(!build.toLowerCase().includes(kit), `${APP_BUILD}: brings ${kit}`);
    return found;
  },
  garden_desktop_rules() {
    const found = []; const need = (ok, what) => { if (!ok) found.push(what); };
    const toml = text.get('garden/desktop/Cargo.toml'); const raw = text.get('garden/desktop/tauri.conf.json'); const can = text.get('garden/desktop/capabilities/main.json');
    if (!toml || !raw || !can) return ['garden/desktop: missing Cargo.toml, tauri.conf.json or capabilities/main.json'];
    const conf = JSON.parse(raw); const version = /^gardenVersion=(\S+)/m.exec(text.get('garden/android/gradle.properties') ?? '')?.[1];
    for (const [file, own] of [['Cargo.toml', /^version = "([^"]+)"/m.exec(toml)?.[1]], ['tauri.conf.json', conf.version]]) need(own === version, `garden/desktop/${file}: version ${own}, and the phone's app is ${version}`);
    need(conf.identifier === 'com.budlum.garden', 'garden/desktop/tauri.conf.json: not com.budlum.garden');
    need(/^budlum-garden-ffi = \{ path = "\.\.\/ffi" \}/m.test(toml), 'garden/desktop/Cargo.toml: the native half is not garden/ffi by path');
    need(!/dev-origins/.test(toml), 'garden/desktop/Cargo.toml: opens the door to development origins');
    const policy = conf.app?.security?.csp ?? '';
    need(/default-src 'none'/.test(policy) && /script-src 'self'(?:;|$)/.test(policy), "garden/desktop/tauri.conf.json: the window's policy is not its own files alone");
    need(!/https?:\/\/(?!ipc\.localhost)/.test(policy), 'garden/desktop/tauri.conf.json: the window may reach another host');
    for (const one of JSON.parse(can).permissions) need(/^core:(?:event:allow-(?:un)?listen|window:allow-start-dragging)$/.test(one), `garden/desktop/capabilities/main.json: allows ${one}`);
    const words = ['en', 'tr-TR'].map((language) => Object.keys(JSON.parse(text.get(`garden/desktop/l10n/${language}/strings.json`) ?? '{}')).join()); need(words[0] === words[1] && words[0], 'garden/desktop/l10n: the two languages do not say the same');
    return found;
  },
  garden_protocol_pin() {
    const pin = protocolPin();
    const found = [...pin.problems];
    if (!pin.rev) return found;
    if (!protocolFiles.includes('protocol/Cargo.toml')) found.push('protocol/: no protocol tree');
    // With a budlum checkout at hand, the tree here must be that commit, file
    // for file: the protocol is kept, not rewritten, in this repository.
    const dir = process.env.BUDLUM_DIR;
    if (!dir) return found;
    let theirs = [];
    try { theirs = execFileSync('git', ['-C', dir, 'ls-tree', '-r', pin.rev], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean); }
    catch (error) { found.push(`budlum at ${pin.rev}: ${String(error.message).split('\n')[0]}`); return found; }
    const ours = new Map(execFileSync('git', ['ls-files', '-s', '--', PROTOCOL], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean)
      .map((row) => { const [meta, path] = row.split('\t'); return [path.slice(PROTOCOL.length), meta.split(' ')[1]]; }));
    ours.delete('SOURCE');
    for (const row of theirs) {
      const [meta, path] = row.split('\t'); const blob = meta.split(' ')[2];
      if (ours.get(path) !== blob) found.push(`${PROTOCOL}${path}: differs from budlum ${pin.rev.slice(0, 12)}`);
      ours.delete(path);
    }
    for (const path of ours.keys()) found.push(`${PROTOCOL}${path}: not in budlum ${pin.rev.slice(0, 12)}`);
    return found.slice(0, 50);
  },
  /** What the app adds to that commit is a series of patches, each with its reason, and it applies as it is. */
  garden_protocol_patches() {
    const found = [];
    if (tracked.some((name) => name.startsWith('garden/.protocol/'))) found.push('garden/.protocol: made by garden/protocol.sh, not kept');
    const patches = files.filter((name) => name.startsWith('garden/patches/'));
    for (const file of patches) if (!/^Subject: \[PATCH\] (garden|net|poa|rpc): \S/m.test(text.get(file))) found.push(`${file}: says no reason`);
    const out = mkdtempSync(join(tmpdir(), 'garden-protocol-'));
    try { execFileSync('garden/protocol.sh', { env: { ...process.env, GARDEN_PROTOCOL_DIR: join(out, 'tree') }, stdio: 'pipe' }); }
    catch (error) { found.push(`garden/patches: ${String(error.stderr ?? '') || String(error.stdout ?? '') || error.message}`.trim()); }
    finally { rmSync(out, { recursive: true, force: true }); }
    return found;
  },
  garden_figma_map() {
    const raw = text.get(FIGMA_MAP);
    if (!raw) return [`${FIGMA_MAP}: missing`];
    let map;
    try { map = JSON.parse(raw); } catch { return [`${FIGMA_MAP}: not JSON`]; }
    const found = [];
    if (!/^[A-Za-z0-9]{10,}$/.test(map.fileKey ?? '')) found.push(`${FIGMA_MAP}: no file key`);
    const ids = new Map(); const pictures = new Set();
    const node = (id, key) => {
      if (!/^\d+:\d+$/.test(id ?? '')) { found.push(`${FIGMA_MAP}: ${key} has no node id`); return; }
      if (ids.has(id)) found.push(`${FIGMA_MAP}: ${key} is the same node as ${ids.get(id)}`); else ids.set(id, key);
    };
    const hold = (frame, key) => {
      if (!frame) { found.push(`${FIGMA_MAP}: no frame for ${key}`); return; }
      node(frame.id, key);
      if (!frame.image || !existsSync(frame.image)) found.push(`${FIGMA_MAP}: ${key} has no exported image`); else pictures.add(frame.image);
    };
    // A wide frame may hold two tabs beside each other, as the page does.
    const frames = Object.entries(map.frames ?? {}); const shown = new Set();
    for (const [key, frame] of frames) {
      const [, size, mode] = key.split('/');
      if (!['desktop', 'phone'].includes(size) || !['dark', 'colored', 'light'].includes(mode)) found.push(`${FIGMA_MAP}: ${key} is no size or mode`);
      hold(frame, key);
      for (const screen of frame.shows ?? []) { if (SCREENS.includes(screen)) shown.add(`${screen} ${size}`); else found.push(`${FIGMA_MAP}: ${key} shows ${screen}, which is not a screen`); }
    }
    for (const screen of SCREENS) for (const size of ['desktop', 'phone']) if (!shown.has(`${screen} ${size}`)) found.push(`${FIGMA_MAP}: no ${size} frame shows ${screen}`);
    for (const moment of APP) hold(map.app?.[moment], `the app, ${moment}`);
    for (const moment of DESKTOP) hold(map.desktop?.[moment], `the desktop app, ${moment}`);
    // What moves was made to move there.
    const motion = Object.entries(map.motion ?? {}); if (!motion.length) found.push(`${FIGMA_MAP}: names no motion`);
    for (const [what, id] of motion) node(id, what);
    for (const file of files.filter((name) => name.startsWith(FIGMA_PICTURES))) if (!pictures.has(file)) found.push(`${file}: no frame has this picture`);
    return found;
  },
  actions_pinned() {
    const found = [];
    for (const file of files.filter((name) => name.startsWith(WORKFLOWS))) lines(file).forEach((line, index) => {
      const match = /^\s*(?:-\s*)?uses:\s*([^\s#]+)/.exec(line);
      if (match && !match[1].startsWith('./') && !/@[0-9a-f]{40}$/.test(match[1])) found.push(`${file}:${index + 1}: ${match[1]} is not pinned to a commit`);
    });
    return found;
  },
  workflow_permissions() {
    const found = [];
    for (const file of files.filter((name) => name.startsWith(WORKFLOWS) && /\.ya?ml$/.test(name))) {
      if (!/^permissions:/m.test(text.get(file))) found.push(`${file}: sets no top-level permissions`);
      if (/permissions:\s*write-all/.test(text.get(file))) found.push(`${file}: grants write-all`);
    }
    return found;
  },
  checkout_no_credentials() {
    const found = [];
    for (const file of files.filter((name) => name.startsWith(WORKFLOWS))) {
      const all = lines(file);
      all.forEach((line, index) => {
        if (!/uses:\s*actions\/checkout@/.test(line)) return;
        const step = [];
        for (let at = index + 1; at < all.length && !/^\s*-\s/.test(all[at]); at++) step.push(all[at]);
        if (!step.some((item) => /persist-credentials:\s*false/.test(item))) found.push(`${file}:${index + 1}: checkout keeps the token`);
      });
    }
    return found;
  },
  no_pull_request_target() {
    return files.filter((name) => name.startsWith(WORKFLOWS) && /pull_request_target|workflow_run/.test(text.get(name))).map((name) => `${name}: runs on pull_request_target or workflow_run`);
  },
  lockfile_integrity() {
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
    const found = [];
    for (const [path, entry] of Object.entries(lock.packages ?? {})) {
      if (!path || entry.link) continue;
      if (!entry.resolved?.startsWith('https://registry.npmjs.org/')) found.push(`${path}: resolved from ${entry.resolved ?? 'nowhere'}`);
      if (!/^sha512-/.test(entry.integrity ?? '')) found.push(`${path}: no sha512 integrity`);
    }
    return found;
  },
  content_policy() {
    const source = text.get('scripts/prerender.mjs') ?? '';
    const found = [];
    if (!/http-equiv="Content-Security-Policy"/.test(source)) found.push('scripts/prerender.mjs: pages are built without a content security policy');
    if (!/"script-src 'self'"/.test(source)) found.push("scripts/prerender.mjs: script-src is not 'self' alone");
    if (/unsafe-eval/.test(source)) found.push('scripts/prerender.mjs: the policy allows eval');
    // The page connects only to the site and the app's loopback listener.
    const connect = /connect-src ([^;"`]*)/.exec(source)?.[1]?.trim().split(/\s+/) ?? [];
    if (!connect.length) found.push('scripts/prerender.mjs: no connect-src');
    for (const target of connect) if (!/^('self'|https?:\/\/127\.0\.0\.1:\d+|wss?:\/\/127\.0\.0\.1:\d+)$/.test(target)) found.push(`scripts/prerender.mjs: connect-src allows ${target}`);
    return found;
  },
  new_dependencies() {
    const base = process.env.GATE_BASE;
    if (!base) { console.log('     GATE_BASE is not set: nothing to compare'); return []; }
    let old = {};
    try { old = JSON.parse(execFileSync('git', ['show', `${base}:package-lock.json`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })).packages ?? {}; }
    catch { console.log(`     ${base} has no package-lock.json: every package is new`); }
    const now = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages ?? {};
    const found = [];
    for (const [path, entry] of Object.entries(now)) {
      if (!path || entry.link) continue;
      const before = old[path];
      if (before && before.version === entry.version && before.integrity === entry.integrity) continue;
      console.log(`     ${before ? 'changed' : 'added'} ${path} ${entry.version}`);
      if (entry.hasInstallScript && !INSTALL_SCRIPTS.has(path)) found.push(`${path}: brings an install script`);
    }
    return found;
  },
  no_secrets() {
    const patterns = [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bgh[pousr]_[A-Za-z0-9]{36}\b/, /\bAKIA[0-9A-Z]{16}\b/, /\bxox[baprs]-[A-Za-z0-9-]{10,}/, /\bsk-[A-Za-z0-9]{32,}\b/];
    const found = [];
    // This file carries the patterns themselves.
    for (const file of files.filter((name) => name !== 'scripts/garden-gates.mjs')) lines(file).forEach((line, index) => {
      if (patterns.some((pattern) => pattern.test(line))) found.push(`${file}:${index + 1}: looks like a secret`);
    });
    return found;
  },
};

const chosen = process.argv.slice(2);
let failed = false;
for (const [name, gate] of Object.entries(gates)) {
  if (chosen.length && !chosen.includes(name)) continue;
  const found = gate();
  console.log(`${found.length ? 'FAIL' : 'ok  '} ${name}${found.length ? ` (${found.length})` : ''}`);
  for (const line of found.slice(0, 50)) console.log('     ' + line);
  failed ||= found.length > 0;
}
process.exit(failed ? 1 : 0);
