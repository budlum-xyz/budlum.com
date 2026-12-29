import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

type Leaf = { type?: string; start: number; end: number; quasis?: Leaf[]; name?: string; computed?: boolean; object?: Leaf; property?: Leaf };
/** A piece of what a painter is told, without what only somebody who reads it needs: remarks, line ends and the spaces beside signs. Not one word or number of it changes. */
function brief(text: string, last: boolean): string {
  const open = text.lastIndexOf('//'); if (!last && open > text.lastIndexOf('\n')) throw new Error(`A remark goes over a value: ${text.slice(open, open + 60)}`);
  return text.replace(/\/\*[^]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ').replace(/\s+/g, ' ').replace(/ ?([=*/<>(){}[\],;:?&|!^%]) ?/g, '$1').replace(/(?<=[\w.)\]]) ([+-])/g, '$1').replace(/([+-]) (?=[\w.(])/g, '$1');
}
/**
 * The programs for the painter lie in the script as they were written, with everything that explains them. This is how they are sent.
 * And what a thousand places ask of `Math` has a name of its own there, which becomes a short one: it is the same sine and the same root.
 */
const briefly = (): Plugin => ({
  name: 'soon-brief-programs', apply: 'build', enforce: 'post',
  renderChunk(code) {
    const cuts: [from: number, to: number, text: string][] = []; const asked = new Set<string>(); const look = (node: unknown): void => {
      if (Array.isArray(node)) { node.forEach(look); return; } if (typeof node !== 'object' || node === null) return; const { type, quasis, start, end, object, property, computed } = node as Leaf;
      if (type === 'MemberExpression' && !computed && object?.type === 'Identifier' && object.name === 'Math' && property?.name) { asked.add(property.name); cuts.push([start, end, `math_${property.name}`]); return; }
      if (type === 'TemplateLiteral' && quasis) { const texts = quasis.map(({ start, end }) => code.slice(start, end)); const whole = texts.join('0'); if (!whole.includes('#') && whole.includes(';') && /\b(?:float|[iu]?vec[234])\b/.test(whole)) quasis.forEach(({ start, end }, i) => cuts.push([start, end, brief(texts[i], i === quasis.length - 1)])); }
      Object.values(node).forEach(look);
    };
    look(this.parse(code)); let out = ''; let at = 0; for (const [from, to, text] of cuts.sort((a, b) => a[0] - b[0])) { out += code.slice(at, from) + text; at = to; }
    return { code: (asked.size ? `const { ${[...asked].map((one) => `${one}: math_${one}`).join(', ')} } = Math;\n` : '') + out + code.slice(at), map: null };
  },
});

/** The world at /soon/ is a page of its own: it is built after the site, next to it, and shares nothing with it. */
export default defineConfig(() => {
  const path = (process.env.PAGES_BASE_PATH || '').replace(/^\/+|\/+$/g, '');
  return {
    root: fileURLToPath(new URL('.', import.meta.url)),
    base: `${path ? `/${path}` : ''}/soon/`,
    publicDir: false as const,
    server: { host: '0.0.0.0', port: 5174, strictPort: true, fs: { allow: [process.cwd()] } },
    plugins: [briefly()],
    build: { outDir: fileURLToPath(new URL('../../dist/soon/', import.meta.url)), emptyOutDir: true, assetsInlineLimit: 0, sourcemap: false, modulePreload: { polyfill: false } },
  };
});
