/* Before anything is painted: the ground, the writing and the colour the address asks for, the bar of a phone in the colour of the ground, and how many cubes the page has. Without a wish the site stands on black, and the garden on what the browser prefers. look.ts and own/cells.ts have the same numbers. */
(function () {
  var root = document.documentElement, address = new URLSearchParams(location.search), said = /^(light|dark|colored)(?:-(\d{1,3}))?(?:-([wkc]))?$/.exec(address.get('look') || '');
  var own = { light: 'dark', dark: 'light', colored: 'dark' }, ink = { w: 'light', k: 'dark', c: 'colored' }, garden = /^\/g(?:arden)?\/?$/.test(location.pathname);
  var ground = said ? said[1] : garden && !matchMedia('(prefers-color-scheme: dark)').matches ? 'light' : 'dark', writing = said && ink[said[3]] && ink[said[3]] !== ground ? ink[said[3]] : own[ground];
  root.dataset.ground = ground; root.dataset.ink = writing;
  if (said && said[2] && said[2] < 360) root.style.setProperty('--hue', said[2]);
  var bar = document.querySelector('meta[name="theme-color"]'); if (bar) bar.content = ground === 'light' ? '#fbfcfa' : ground === 'dark' ? '#060705' : 'hsl(' + (said[2] && said[2] < 360 ? +said[2] : 96) + ', 18.6%, 61%)';
  if (address.get('lang') === 'tr') root.lang = 'tr-TR';
  /* The first page has a picture for each ground: the one that is seen is on its way before the page is read. If it comes to a page that is there already it comes softly, and its stones take their colour only then. */
  var picture = document.querySelector('link[data-on~="' + ground + '"]'); if (picture) picture.rel = 'preload';
  document.addEventListener('load', function (event) {
    var one = event.target; if (!one.classList) return; if (one.classList.contains('hero-toned')) root.dataset.stones = 'there'; if (!one.classList.contains('hero-picture')) return;
    var place = one.closest('.hero'); if (place && place.animate && one.getClientRects().length && performance.getEntriesByName('first-paint').length && !matchMedia('(prefers-reduced-motion: reduce)').matches) place.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 340, easing: 'ease-out' });
  }, true);
  var wide = innerWidth, high = innerHeight, columns = wide < 700 ? 18 : 2 * Math.max(16, Math.round(wide / Math.min(34, Math.max(21.3, wide / 64)) / 2)), cell = wide / columns, rows = Math.max(12, Math.round(high / cell));
  root.style.setProperty('--c', cell + 'px'); root.style.setProperty('--r', high / rows + 'px'); root.style.setProperty('--columns', columns); root.style.setProperty('--rows', rows);
})();
