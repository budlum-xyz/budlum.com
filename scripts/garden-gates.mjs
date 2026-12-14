#!/usr/bin/env node
/**
 * Repository gates, after the gates of the Budlum repository.
 *
 *   tree_is_english        Every tracked text file is written in English.
 *   no_unicode_dashes      No Unicode dash or minus sign in tracked text.
 *   garden_test_names      Every Garden test is named garden_*.
 *   garden_acceptance      Every acceptance test of the Garden directive exists.
 *   garden_no_service      Garden code reaches no service run by Budlum: the
 *                          only hosts it names are the site itself and the
 *                          public rendezvous a user can replace.
 *
 * `node scripts/garden-gates.mjs` runs them all; a gate name runs one.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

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
];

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
    const allowed = /^https?:\/\/(budlum\.com|rpc\.example|www\.w3\.org)\b|^peerjs:\/\/0\.peerjs\.com\//;
    for (const file of files.filter((name) => name.startsWith('src/garden/') || name === 'public/garden/sw.js')) {
      lines(file).forEach((line, index) => {
        // Placeholders in comments and templates, such as `peerjs://host[:port]/path`, name no host.
        for (const match of line.matchAll(/(?:https?|wss?|peerjs):\/\/[^\s'"`)<>]+/g)) if (!allowed.test(match[0]) && !/[[$]/.test(match[0])) found.push(`${file}:${index + 1}: names ${match[0]}`);
      });
    }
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
