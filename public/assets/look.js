/* Before anything is painted: the ground, the writing and the colour the address asks for. Without one the site stands on black, the garden on what the browser prefers. The garden's page also needs its cells: as many as fit, none cut (tabs.ts has the same numbers). */
(function () {
  var root = document.documentElement, address = new URLSearchParams(location.search), said = /^(light|dark|colored)(?:-(\d{1,3}))?(?:-([wkc]))?$/.exec(address.get('look') || '');
  var own = { light: 'dark', dark: 'light', colored: 'light' }, ink = { w: 'light', k: 'dark', c: 'colored' }, garden = /^\/g(?:arden)?\/?$/.test(location.pathname);
  var ground = said ? said[1] : garden && !matchMedia('(prefers-color-scheme: dark)').matches ? 'light' : 'dark', writing = said && ink[said[3]] && ink[said[3]] !== ground ? ink[said[3]] : own[ground];
  root.dataset.ground = ground; root.dataset.ink = writing;
  if (said && said[2] && said[2] < 360) root.style.setProperty('--hue', said[2]);
  if (address.get('lang') === 'tr') root.lang = 'tr-TR';
  if (!garden) return;
  var wide = innerWidth, high = innerHeight, wish = wide < 700 ? 24 : Math.min(30, Math.max(21.3, wide / 64)), columns = 2 * Math.max(6, Math.round(wide / wish / 2)), cell = wide / columns;
  root.style.setProperty('--c', cell + 'px'); root.style.setProperty('--r', high / Math.max(10, Math.round(high / cell)) + 'px'); root.style.setProperty('--columns', columns);
})();
