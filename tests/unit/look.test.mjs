/** What a page says of itself in its address, in a browser that hears it only so often. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { goTo, inAddress, toAddress } from '../../src/look/address.ts';

/** A window whose history says no after `most` words, until it is let off. */
function browser(at, most) {
  const said = { left: most, calls: 0, pushed: [] }; const location = new URL(at);
  const hear = (keep) => (_state, _title, address) => { said.calls += 1; if (!said.left) throw new DOMException('Attempt to use history.replaceState() more than 100 times per 30 seconds', 'SecurityError'); said.left -= 1; keep(String(address)); };
  globalThis.window = { location, history: { state: null, replaceState: hear((address) => { location.href = new URL(address, location).href; }), pushState: hear((address) => { said.pushed.push(address); location.href = new URL(address, location).href; }) } }; return said;
}

test('a ring is turned as far as anybody likes, and the address says where it came to rest', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const said = browser('https://budlum.com/docs/?lang=tr#start', 100);
  for (let step = 0; step < 400; step++) toAddress('look', `colored-${(step * 12) % 360}`);
  assert.equal(inAddress('look'), `colored-${(399 * 12) % 360}`, 'what is still to be said counts already'); assert.equal(new URL(window.location.href).searchParams.get('look'), `colored-${(99 * 12) % 360}`);
  // While the browser hears nothing the page asks again once a second, and no more often.
  const before = said.calls; for (let i = 0; i < 5; i++) t.mock.timers.tick(1000); assert.equal(said.calls - before, 5); said.left = 100; t.mock.timers.tick(1000);
  assert.equal(window.location.href, `https://budlum.com/docs/?lang=tr&look=colored-${(399 * 12) % 360}#start`); const after = said.calls; t.mock.timers.tick(60_000); assert.equal(said.calls, after, 'and then it is said');
});

test('the language and the look are said side by side, and one that is taken back is gone', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const said = browser('https://budlum.com/', 0); toAddress('look', 'light'); toAddress('lang', 'tr'); assert.deepEqual([inAddress('look'), inAddress('lang'), window.location.href], ['light', 'tr', 'https://budlum.com/']);
  toAddress('lang', null); assert.equal(inAddress('lang'), null); toAddress('lang', 'tr'); said.left = 9; t.mock.timers.tick(1000); assert.equal(window.location.href, 'https://budlum.com/?look=light&lang=tr');
  toAddress('lang', null); assert.deepEqual([inAddress('lang'), window.location.href], [null, 'https://budlum.com/?look=light']);
});

test('a heading of the map opens also where the browser does not let the address say so', () => {
  const said = browser('https://budlum.com/docs/', 1); goTo('/docs/#start'); assert.deepEqual(said.pushed, ['/docs/#start']); assert.doesNotThrow(() => goTo('/docs/#network')); assert.deepEqual(said.pushed, ['/docs/#start']);
});
