#!/usr/bin/env node
/**
 * Repository gates, after the gates of the Budlum repository.
 *
 *   tree_is_english        Every tracked text file is written in English.
 *   no_unicode_dashes      No Unicode dash or minus sign in tracked text.
 *   garden_test_names      Every Garden test is named garden_*.
 *   garden_acceptance      Every acceptance test of the Garden directive exists.
 *   garden_no_service      Garden code reaches no third-party service by
 *                          default: the only hosts it names are the site
 *                          itself, and it names no rendezvous, STUN or TURN
 *                          server; every helper is chosen by the members.
 *   actions_pinned         Every action a workflow uses is pinned to a commit.
 *   workflow_permissions   Every workflow sets its token permissions, and no
 *                          workflow grants write to everything.
 *   checkout_no_credentials  Every checkout leaves no token in .git/config.
 *   no_pull_request_target Nothing runs untrusted pull request code with
 *                          the repository's token.
 *   lockfile_integrity     Every locked package comes from the npm registry
 *                          with an integrity hash.
 *   content_policy         Every built page is given a content security policy
 *                          whose script-src is exactly 'self' and
 *                          'wasm-unsafe-eval', never 'unsafe-eval'.
 *   no_secrets             No private key or token is committed.
 *   garden_core_pinned     The committed Garden core (public/garden/core) is
 *                          exactly the build garden-core.lock.json pins; a
 *                          site without its core fails.
 *   garden_release_signed  When release/keys.json lists release keys, the
 *                          package version has committed signatures by at
 *                          least two distinct listed keys.
 *   no_planning_files      No tracked file is named as a plan, a list of
 *                          things to do, notes, a specification, a design or
 *                          a progress report (any case, plural forms too;
 *                          names ending in .spec.ts are Playwright tests).
 *   no_new_documents       No document file (md, markdown, rst, adoc, org) is
 *                          tracked beyond the baseline README.md and
 *                          docs/garden/AUDIT.md.
 *   new_dependencies       Against GATE_BASE (a commit): no package added or
 *                          changed in the lockfile brings a new install script.
 *
 * `node scripts/garden-gates.mjs` runs them all; a gate name runs one.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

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
const BINARY = /\.(png|jpe?g|webp|gif|ico|woff2?|ttf|otf|pdf|zip|gz|apk)$/i;
const ACCEPTANCE = [
  'garden_invite_same_record', 'garden_invite_any_validator', 'garden_invite_rejected', 'garden_invite_size', 'garden_invite_host_moves',
  'garden_invite_while_frozen', 'garden_every_validator_works', 'garden_storage_all_parts', 'garden_storage_shrink', 'garden_first_run',
  // The audit of docs/garden/AUDIT.md: one test proves each finding fixed.
  'garden_audit_presence_echo', 'garden_audit_stale_block', 'garden_audit_deposit_recipe', 'garden_audit_deposit_eviction',
  'garden_audit_request_budget', 'garden_audit_serverless_invite', 'garden_audit_serverless_join',
  // Decentralized end to end: content lives on the validators, and no server is needed.
  'garden_readback_video_and_text', 'garden_no_server_storage', 'garden_pairing_serverless',
];
const WORKFLOWS = '.github/workflows/';
/** Words that name a planning file, after the no-planning-documents gate of the Budlum repository. */
const PLANNING_WORDS = new Set(['plan', 'plans', 'planning', 'todo', 'todos', 'notes', 'spec', 'specs', 'specification', 'specifications', 'design', 'designs', 'progress']);
/** Tracked files that may match a planning word: none. */
const PLANNING_BASELINE = [];
const DOCUMENT = /\.(md|markdown|rst|adoc|org)$/i;
/** The only document files of this repository. */
const DOCUMENT_BASELINE = ['README.md', 'docs/garden/AUDIT.md'];

/** The words of a file's base name: split at every non-alphanumeric character and at lower-to-upper case changes. */
function nameWords(file) {
  const base = file.split('/').pop();
  return base.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean).map((word) => word.toLowerCase());
}
/** Packages whose install scripts are known; npm ci runs with --ignore-scripts all the same. */
const INSTALL_SCRIPTS = new Set(['node_modules/esbuild', 'node_modules/fsevents']);

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter((file) => file && !BINARY.test(file) && file !== 'package-lock.json');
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
const gates = {
  tree_is_english() {
    const found = [];
    // This file carries the vocabulary itself.
    for (const file of files.filter((name) => name !== 'scripts/garden-gates.mjs')) lines(file).forEach((line, index) => {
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
    for (const file of files) lines(file).forEach((line, index) => {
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
    return found;
  },
  garden_acceptance() {
    const names = files.filter((name) => name.startsWith('tests/garden/')).map((file) => text.get(file)).join('\n');
    return ACCEPTANCE.filter((name) => !new RegExp(`test\\(\\s*'[^']*\\b${name}\\b`).test(names)).map((name) => `missing acceptance test ${name}`);
  },
  garden_no_service() {
    const found = [];
    const allowed = /^https?:\/\/(budlum\.com|rpc\.example|www\.w3\.org)\b/;
    for (const file of files.filter((name) => name.startsWith('src/garden/') || name === 'public/garden/sw.js')) {
      lines(file).forEach((line, index) => {
        // Placeholders in comments and templates, such as `peerjs://host[:port]/path`, name no host.
        for (const match of line.matchAll(/(?:https?|wss?|peerjs):\/\/[^\s'"`)<>]+/g)) if (!allowed.test(match[0]) && !/[[$]/.test(match[0])) found.push(`${file}:${index + 1}: names ${match[0]}`);
        // An ICE server is a helper the members choose; none is compiled in.
        for (const match of line.matchAll(/\b(?:stuns?|turns?):[A-Za-z0-9][^\s'"`)<>,\]]*/g)) if (!/[[$]/.test(match[0])) found.push(`${file}:${index + 1}: names the ICE server ${match[0]}`);
      });
    }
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
    const script = /"script-src ([^"]*)"/.exec(source)?.[1];
    if (script !== "'self' 'wasm-unsafe-eval'") found.push("scripts/prerender.mjs: script-src is not exactly 'self' 'wasm-unsafe-eval'");
    if (/'unsafe-eval'/.test(source)) found.push("scripts/prerender.mjs: the policy allows eval ('unsafe-eval')");
    if (/'unsafe-inline'/.test(script ?? '')) found.push("scripts/prerender.mjs: script-src allows inline scripts ('unsafe-inline')");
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
  garden_core_pinned() {
    if (!existsSync('garden-core.lock.json')) return ['garden-core.lock.json: missing; the Garden core is not shipped (build it with scripts/build-garden-core.mjs)'];
    let lock;
    try { lock = JSON.parse(readFileSync('garden-core.lock.json', 'utf8')); } catch { return ['garden-core.lock.json: not JSON']; }
    const found = [];
    if (!/^[0-9a-f]{40}$/.test(lock.budlum_commit ?? '')) found.push('garden-core.lock.json: budlum_commit is not a full commit id');
    if (lock.rust !== '1.97.1') found.push('garden-core.lock.json: rust is not 1.97.1');
    if (lock.wasm_bindgen !== '0.2.130') found.push('garden-core.lock.json: wasm_bindgen is not 0.2.130');
    for (const [name, key] of [['garden_wasm_bg.wasm', 'wasm_sha256'], ['garden_wasm.js', 'js_sha256']]) {
      const path = `public/garden/core/${name}`;
      if (!existsSync(path)) { found.push(`${path}: missing`); continue; }
      const digest = createHash('sha256').update(readFileSync(path)).digest('hex');
      if (digest !== lock[key]) found.push(`${path}: SHA-256 ${digest} is not the pinned ${lock[key]}`);
    }
    return found;
  },
  garden_release_signed() {
    let keys = [];
    try { keys = JSON.parse(readFileSync('release/keys.json', 'utf8')); } catch { return ['release/keys.json: missing or not JSON']; }
    if (!Array.isArray(keys)) return ['release/keys.json: not a list of keys'];
    if (!keys.length) return [];
    const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
    let signatures = [];
    try { signatures = JSON.parse(readFileSync(`release/signatures/${version}.json`, 'utf8')); } catch { return [`release/signatures/${version}.json: release keys exist but this version carries no signatures`]; }
    const listed = new Set(keys.map((key) => key.key_id));
    const signers = new Set(signatures.filter((entry) => listed.has(entry.key_id) && /^[0-9a-f]{128}$/.test(entry.sig ?? '')).map((entry) => entry.key_id));
    return signers.size >= 2 ? [] : [`release/signatures/${version}.json: ${signers.size} distinct release keys signed; 2 are required`];
  },
  no_planning_files() {
    const found = [];
    for (const file of files) {
      if (file.endsWith('.spec.ts') || PLANNING_BASELINE.includes(file)) continue;
      const word = nameWords(file).find((item) => PLANNING_WORDS.has(item));
      if (word) found.push(`${file}: the name says "${word}"; a repository carries code, tests and user documents, never planning files`);
    }
    for (const file of PLANNING_BASELINE) if (!files.includes(file)) found.push(`${file}: listed in the baseline but gone; remove its line`);
    return found;
  },
  no_new_documents() {
    const found = [];
    const all = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
    for (const file of all) if (DOCUMENT.test(file) && !DOCUMENT_BASELINE.includes(file)) found.push(`${file}: a new document file; correct an existing document instead`);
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
