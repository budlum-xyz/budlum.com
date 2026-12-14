/**
 * The erasure code of the Garden B.U.D. profile: a systematic Cauchy
 * Reed-Solomon code over GF(2^8).
 *
 * B.U.D. cuts every segment into `k` source symbols and derives repair
 * symbols from them. Symbol `esi < k` is source symbol `esi` itself; symbol
 * `esi >= k` is the Cauchy combination of the sources with the row
 * `1 / (esi xor i)`. Any `k` distinct symbols of a segment rebuild it,
 * whichever they are: the code is maximum distance separable, so a reader
 * never needs more than `k` symbols and never fails with `k`.
 *
 * The native protocol uses RFC 6330 for this step. The browser profile uses
 * this code instead: it is small enough to audit, needs exactly `k`
 * symbols, and every symbol it produces is still checked against the
 * commitment the chain holds before it is used.
 */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let value = 1;
  for (let power = 0; power < 255; power++) {
    EXP[power] = value; LOG[value] = power;
    value <<= 1;
    if (value & 0x100) value ^= 0x11d;
  }
  for (let power = 255; power < 512; power++) EXP[power] = EXP[power - 255];
})();

/** The largest number of distinct symbols one segment can have. */
export const MAX_SYMBOLS = 255;

export function mul(a: number, b: number) { return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]; }
export function inverse(a: number) {
  if (a === 0) throw new Error('zero has no inverse in GF(256)');
  return EXP[255 - LOG[a]];
}
const tables = new Map<number, Uint8Array>();
/** The 256 products of `c`, so a row times a symbol is one lookup per byte. */
function productTable(c: number) {
  let table = tables.get(c);
  if (!table) {
    table = new Uint8Array(256);
    for (let value = 0; value < 256; value++) table[value] = mul(c, value);
    tables.set(c, table);
  }
  return table;
}
/** `target ^= c * source`, byte by byte. */
function addScaled(target: Uint8Array, source: Uint8Array, c: number) {
  if (c === 0) return;
  if (c === 1) { for (let i = 0; i < target.length; i++) target[i] ^= source[i]; return; }
  const table = productTable(c);
  for (let i = 0; i < target.length; i++) target[i] ^= table[source[i]];
}
function scale(target: Uint8Array, c: number) {
  if (c === 1) return;
  const table = productTable(c);
  for (let i = 0; i < target.length; i++) target[i] = table[target[i]];
}

/** The generator row of symbol `esi` for a segment of `k` source symbols. */
export function generatorRow(esi: number, k: number): Uint8Array {
  if (!Number.isInteger(k) || k < 1 || k >= MAX_SYMBOLS) throw new Error(`a segment has 1..${MAX_SYMBOLS - 1} source symbols`);
  if (!Number.isInteger(esi) || esi < 0 || esi >= MAX_SYMBOLS) throw new Error(`symbol id ${esi} is outside 0..${MAX_SYMBOLS - 1}`);
  const row = new Uint8Array(k);
  if (esi < k) { row[esi] = 1; return row; }
  // x = esi and y = i are distinct elements, so x xor y is never zero.
  for (let i = 0; i < k; i++) row[i] = inverse(esi ^ i);
  return row;
}

/** Symbol `esi` of a segment whose source symbols are `sources`. */
export function encodeSymbol(sources: Uint8Array[], esi: number): Uint8Array {
  const k = sources.length;
  if (esi < k) return sources[esi].slice();
  const row = generatorRow(esi, k);
  const out = new Uint8Array(sources[0].length);
  for (let i = 0; i < k; i++) addScaled(out, sources[i], row[i]);
  return out;
}

/**
 * Rebuild the `k` source symbols from any `k` distinct symbols.
 *
 * Present source symbols are taken as they are; only the missing ones are
 * solved, from as many repair symbols, by Gauss-Jordan elimination.
 */
export function decodeSegment(k: number, symbols: Map<number, Uint8Array>, symbolSize: number): Uint8Array[] {
  if (symbols.size < k) throw new Error(`a segment of ${k} source symbols needs ${k} symbols, ${symbols.size} were given`);
  const sources: (Uint8Array | null)[] = Array.from({ length: k }, (_, i) => symbols.get(i)?.slice() ?? null);
  const missing = sources.map((value, index) => value ? -1 : index).filter((index) => index >= 0);
  if (!missing.length) return sources as Uint8Array[];
  const repairs = [...symbols.keys()].filter((esi) => esi >= k).sort((a, b) => a - b).slice(0, missing.length);
  if (repairs.length < missing.length) throw new Error('not enough distinct symbols to rebuild the segment');
  // Each repair symbol minus the known sources is a combination of the missing ones.
  const rows: Uint8Array[] = [];
  const values: Uint8Array[] = [];
  for (const esi of repairs) {
    const row = generatorRow(esi, k);
    const value = symbols.get(esi)!.slice();
    if (value.length !== symbolSize) throw new Error('symbol has the wrong size');
    for (let i = 0; i < k; i++) if (sources[i]) addScaled(value, sources[i]!, row[i]);
    rows.push(Uint8Array.from(missing, (index) => row[index]));
    values.push(value);
  }
  const m = missing.length;
  for (let column = 0; column < m; column++) {
    let pivot = column;
    while (pivot < m && rows[pivot][column] === 0) pivot++;
    if (pivot === m) throw new Error('the symbols do not determine the segment');
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    [values[column], values[pivot]] = [values[pivot], values[column]];
    const factor = inverse(rows[column][column]);
    scale(rows[column], factor); scale(values[column], factor);
    for (let row = 0; row < m; row++) {
      if (row === column || rows[row][column] === 0) continue;
      const c = rows[row][column];
      addScaled(rows[row], rows[column], c);
      addScaled(values[row], values[column], c);
    }
  }
  missing.forEach((index, position) => { sources[index] = values[position]; });
  return sources as Uint8Array[];
}
