/**
 * The map of the docs, after his drawing. It opens out of the sparkle; a
 * heading that is touched goes to its place below on the left, its documents
 * come out round it, and the rest draws back above on the right. The sparkle
 * leads back, and so do the word, the way back of the browser and Escape.
 * Where everything stands is in lib/docs.ts. As long as nothing was touched
 * the stylesheet alone puts it there, so that the page is whole from the
 * first picture on; after that each thing is a number that goes somewhere.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent, type PointerEvent } from 'react';
import { LANGUAGES, translate, type Key } from '../garden/l10n';
import { find, most, plain, plan, SPARK, subjectOf, SUBJECTS, type Found, type Kind, type Speech, type Spot } from '../lib/docs';
import { useSite } from '../lib/site';
import { goTo } from '../look/address';
import { useHref } from '../look/look';
import { pageHref, site } from '../metadata';
import { calm, seconds } from '../own/paint';
import { Duo, Sign } from '../own/Sign';
import { Track } from '../own/time';

const address = (file: string) => `${site.protocolRepository}/blob/${site.protocolBranch}/docs/${file}`;
/** What the address asks for: a heading, none, or something that is no business of the map. */
const asked = () => { const said = window.location.hash.slice(1); return !said ? null : subjectOf(said) ? said : undefined; };
const NARROW = [['(max-width: 699px)', 'phone'], ['(max-width: 1179px)', 'middle']] as const;
const kindOf = (): Kind => NARROW.find(([query]) => window.matchMedia(query).matches)?.[1] ?? 'wide';

/** One thing on the map: where it is, counted from what it hangs on, and how far it is there. */
type Piece = { el: HTMLElement; /** What goes away with it. */ item: HTMLElement; up: Piece | null; x: Track; y: Track; on: Track; tie: SVGLineElement | null; at: [number, number]; /** Half its width, in hundredths of the map. */ half: number };
/** What there is to be seen: a heading that is open, or what was found. */
type View = { kind: Kind; open: string | null; found: readonly string[] | null };
class Stage {
  private readonly all = new Map<string, Piece>(); private readonly size = new Track(1); private frame = 0; private view: View | null = null; private readonly box: HTMLElement; private readonly ties: SVGGElement;
  constructor(box: HTMLElement, ties: SVGGElement) { this.box = box; this.ties = ties; }

  private piece(name: string, up: Piece | null, x = 0, y = 0, on = 0): Piece {
    const had = this.all.get(name); const el = this.box.querySelector<HTMLElement>(`[data-spot="${name}"]`); if (had && had.el === el) return had; if (!el) throw new Error(`Nothing on the map is ${name}.`);
    const tie = up && this.ties.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'line')); tie?.setAttribute('data-tie', name); had?.tie?.remove();
    const made: Piece = { el, item: el.closest('li') ?? el, up, x: new Track(x), y: new Track(y), on: new Track(on), tie, at: [0, 0], half: 0 }; this.all.set(name, made); return made;
  }
  /** How wide they are, all of them at once: what is not seen yet is let in for that moment. */
  private measure(all: readonly Piece[]) {
    const away = all.filter(({ item }) => item.hidden); away.forEach(({ item }) => { item.hidden = false; }); const wide = Math.max(1, this.box.clientWidth); all.forEach((one) => { one.half = Math.min(50, ((one.el.offsetWidth / 2 + 5) / wide) * 100); }); away.forEach(({ item }) => { item.hidden = true; });
  }

  /** Where it all was before anything was touched. */
  private begin(kind: Kind) { const { root, ring } = plan(kind); const middle = this.piece('root', null, root[0], root[1], 1); SUBJECTS.forEach(({ id }, i) => { const at = ring[i] ?? root; this.piece(id, middle, at[0] - root[0], at[1] - root[1], 1); }); }

  go(view: View, quick = calm()) {
    const { kind, open, found } = view; const last = this.view; if (!last) { if (!open && !found) return; this.begin(kind); } this.view = view;
    const want = plan(kind, open, found?.length ?? null); const t = seconds(); const middle = this.piece('root', null); const before = last?.open; const still = quick || (last !== null && last.kind !== kind);
    const to = (track: Track, wait: number, long: number, value: number, e: 'o' | 'io' | 'd' | 'l') => { if (still) track.set(value); else if (track.end !== value) track.to(t + wait, long, value, e); };
    const move = (one: Piece, [x, y]: Spot, wait: number, long: number, e: 'o' | 'io' | 'd') => { to(one.x, wait, long, x, e); to(one.y, wait, long, y, e); };
    const comes = (one: Piece, at: Spot, wait: number, long: number) => { if (one.on.end) { move(one, at, wait, long, 'd'); return; } to(one.on, wait, 0.08, 1, 'l'); move(one, at, wait, long, 'o'); };
    const goes = (one: Piece, wait: number, long: number) => {
      if (!one.on.end) return; if (!one.on.at(t)) { [one.x, one.y, one.on].forEach((track) => track.set(0)); return; } move(one, [0, 0], wait, long, 'io'); to(one.on, wait + long - 0.08, 0.08, 0, 'l');
    };
    // First the documents of what is closed draw back into it, and only then does anything else move.
    const closed = before && before !== open ? subjectOf(before)?.docs ?? [] : []; closed.forEach(({ id }, i) => goes(this.piece(id, this.piece(before as string, middle)), (closed.length - 1 - i) * 0.018, 0.3)); const wait = closed.length ? 0.22 : 0;
    move(middle, want.root, found ? 0 : wait, 0.7, 'd'); to(this.size, found ? 0 : wait, 0.7, want.size, 'd');
    // What was found before and is no longer has left the page already.
    for (const [name, one] of this.all) if (name.startsWith('found-') && !one.el.isConnected) { one.tie?.remove(); this.all.delete(name); }
    const from = open ? this.piece(open, middle) : middle; const heads = SUBJECTS.map(({ id }) => this.piece(id, middle)); const docs = (subjectOf(open ?? '')?.docs ?? []).map(({ id }) => this.piece(id, from)); const hits = (found ?? []).map((id) => this.piece(`found-${id}`, middle)); this.measure([...(open ? heads : []), ...docs, ...hits]);
    /** What is so wide that it would leave the map stands a little further in. */
    const within = ({ half }: Piece, [x, y, side]: Spot): Spot => [Math.min(100 - half, Math.max(half, x + (side ?? 0) * half)), y];
    let late = 0; heads.forEach((one, i) => {
      const at = want.ring[i]; if (!at) { goes(one, 0, 0.36); return; } const [x, y] = open ? within(one, at) : at; comes(one, [x - want.root[0], y - want.root[1]], one.on.end ? wait : wait + 0.06 + 0.03 * late++, one.on.end ? 0.7 : 0.6);
    });
    const own = open ? within(from, want.ring[heads.indexOf(from)] ?? want.root) : want.root; docs.forEach((one, i) => { const [x, y] = within(one, want.docs[i]); comes(one, [x - own[0], y - own[1]], one.on.end ? 0 : wait + 0.38 + i * 0.045, 0.55); });
    hits.forEach((one, i) => { const [x, y] = within(one, want.found[i]); comes(one, [x - want.root[0], y - want.root[1]], one.on.end ? 0 : 0.08 + i * 0.03, one.on.end ? 0.35 : 0.45); });
    this.box.dataset.live = ''; cancelAnimationFrame(this.frame); this.draw();
  }
  /** The page has another width, or its letters have come: everything stands where it belongs. */
  again(quick?: boolean) { if (this.view) this.go(this.view, quick); }

  private readonly draw = () => {
    const t = seconds(); let more = this.size.busy(t); this.box.style.setProperty('--as', this.size.now(t).toFixed(3));
    // What something hangs on was put there before it.
    for (const one of this.all.values()) {
      const [x, y, on] = [(one.up?.at[0] ?? 0) + one.x.now(t), (one.up?.at[1] ?? 0) + one.y.now(t), one.on.now(t)]; more ||= one.x.busy(t) || one.y.busy(t) || one.on.busy(t); one.at = [x, y]; if (one.item.hidden === on > 0) one.item.hidden = !on;
      if (on) { one.el.style.setProperty('--ax', x.toFixed(3)); one.el.style.setProperty('--ay', y.toFixed(3)); one.el.style.opacity = on === 1 ? '' : on.toFixed(3); }
      if (one.tie && one.up) { one.tie.style.opacity = on.toFixed(3); if (on) { const [a, b] = one.up.at; for (const [name, value] of [['x1', a], ['y1', b], ['x2', x], ['y2', y]] as const) one.tie.setAttribute(name, value.toFixed(3)); } }
    }
    this.frame = more ? requestAnimationFrame(this.draw) : 0;
  };
  leave() { cancelAnimationFrame(this.frame); for (const one of this.all.values()) one.tie?.remove(); this.all.clear(); this.view = null; delete this.box.dataset.live; }
}

/** Where the stylesheet puts something: on a wide page and on a phone. */
const WIDE = plan('wide'); const PHONE = plan('phone');
const spot = (wide: Spot | null, phone: Spot | null, i = 0) => { const [[x, y], [px, py]] = [wide ?? WIDE.root, phone ?? PHONE.root]; return { '--x': x.toFixed(2), '--y': y.toFixed(2), '--px': px.toFixed(2), '--py': py.toFixed(2), '--i': i } as CSSProperties; };

export function DocsMap() {
  const { t, language } = useSite(); const href = useHref(); const [open, setOpen] = useState<string | null>(null); const [text, setText] = useState(''); const [kind, setKind] = useState<Kind>('wide'); const [speech, setSpeech] = useState<Speech | null>(null);
  const box = useRef<HTMLElement>(null); const ties = useRef<SVGGElement>(null); const stage = useRef<Stage | null>(null);
  const said = useCallback((name: string) => [language, ...LANGUAGES.filter((one) => one !== language)].map((one) => translate(one, `docs.${name}` as Key)), [language]);
  const found = useMemo<Found[] | null>(() => (plain(text).trim() ? find(text, said, most(kind), speech) : null), [text, said, kind, speech]); const away = open !== null || found !== null;
  const name = (id: string, whole = false) => t(`docs.${id}${whole ? '.whole' : ''}` as Key);

  useEffect(() => { const read = () => { const said = asked(); if (said !== undefined) { setOpen(said); setText(''); } }; const size = () => setKind(kindOf()); const all = NARROW.map(([query]) => window.matchMedia(query)); size(); read();
    window.addEventListener('popstate', read); window.addEventListener('hashchange', read); all.forEach((one) => one.addEventListener('change', size)); return () => { window.removeEventListener('popstate', read); window.removeEventListener('hashchange', read); all.forEach((one) => one.removeEventListener('change', size)); }; }, []);
  useLayoutEffect(() => { if (!box.current || !ties.current) return; const made = new Stage(box.current, ties.current); stage.current = made; const wide = new ResizeObserver(() => made.again(true)); wide.observe(box.current); void document.fonts?.ready.then(() => made.again()); return () => { wide.disconnect(); made.leave(); stage.current = null; }; }, []);
  useLayoutEffect(() => stage.current?.go({ kind, open: found ? null : open, found: found && found.map(({ id }) => id) }), [kind, open, found, language]);

  /** What the documents speak of is asked for when somebody begins to search. Without it their names are found all the same. */
  const asks = useRef(false); const listen = () => { if (asks.current) return; asks.current = true; void import('virtual:docs-words').then((all) => setSpeech(all.default), () => { asks.current = false; setSpeech({}); }); };

  /** As soon as it is there to be focused. */
  const focus = (id: string, left = 40) => { requestAnimationFrame(() => { const one = box.current?.querySelector<HTMLElement>(`[data-spot="${id}"]`); if (one?.getClientRects().length) one.focus({ preventScroll: true }); else if (left) focus(id, left - 1); }); };
  /** The address has it too, so that a heading can be sent to somebody and the way back of the browser closes it. */
  const go = (id: string | null) => { const { pathname, search } = window.location; if (id !== asked()) goTo(`${pathname}${search}${id ? `#${id}` : ''}`); setText(''); setOpen(id); };
  const touch = (id: string | null) => (event: MouseEvent) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); const was = open; go(id); focus(id ?? was ?? ''); };
  const back = () => { const was = open; go(null); if (was) focus(was); };
  const escape = useRef(() => undefined as void); escape.current = () => { if (text) setText(''); else back(); };
  useEffect(() => { if (!away) return; const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector('.top.is-open')) escape.current(); }; document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); }, [away]);
  const first = (event: FormEvent) => { event.preventDefault(); const one = found?.[0]; if (!one) return; box.current?.querySelector<HTMLElement>(`[data-spot="found-${one.id}"]`)?.click(); };
  /** The line that leads to what the pointer is on is seen better than the others. */
  const lit = (event: PointerEvent) => { const over = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-spot]')?.dataset.spot : undefined; box.current?.querySelectorAll('[data-tie]').forEach((one) => one.classList.toggle('is-lit', event.type !== 'pointerleave' && one.getAttribute('data-tie') === over)); };

  const slip = (id: string, spots: { 'data-spot': string; style?: CSSProperties }, label: string, file?: string) => (file ? <a className="slip" {...spots} href={address(file)} target="_blank" rel="noopener noreferrer">{label}</a>
    : <a className="slip" {...spots} href={open === id ? href(pageHref('docs/')) : `#${id}`} aria-expanded={open === id} onClick={touch(open === id ? null : id)}>{label}<Sign name="fold" size={12} /></a>);
  return <section className="docs" data-hole="">
    <div className="docs-name"><h1 aria-label={t('heading.docs')}>{away ? <a href={href(pageHref('docs/'))} aria-label={t('heading.docs')} onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); back(); }}>docs</a> : <span aria-hidden="true">docs</span>}</h1>{open && !found && <span>{`/ ${name(open)}`}</span>}</div>
    <form className="docs-find" role="search" onSubmit={first}><label><Sign name="lens" size={19} /><input type="search" value={text} maxLength={60} aria-label={t('docs.find')} placeholder={t('docs.find')} enterKeyHint="go" autoComplete="off" spellCheck={false} onFocus={listen} onChange={(event) => { listen(); setText(event.target.value); }} /></label>
      <button type="submit" aria-label={t('docs.first')} disabled={!found?.length}><Duo name="send" on={Boolean(found?.length)} size={19} /></button></form>
    <nav ref={box} className="map" aria-label={t('docs.subjects')} onPointerOver={lit} onPointerLeave={lit}>
      <svg className="map-ties" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{([['wide', WIDE], ['phone', PHONE]] as const).map(([size, { root: [x, y], ring }]) => <g key={size} className={`is-${size}`} style={{ '--from': `${x}px ${y}px` } as CSSProperties}>{ring.map((at, i) => at && <line key={i} data-tie={SUBJECTS[i].id} x1={x} y1={y} x2={at[0].toFixed(2)} y2={at[1].toFixed(2)} style={{ '--i': i } as CSSProperties} />)}</g>)}<g ref={ties} /></svg>
      <ul className="map-list">{SUBJECTS.map(({ id, file, docs }, i) => <li key={id}>{slip(id, { 'data-spot': id, style: spot(WIDE.ring[i], PHONE.ring[i], i) }, name(id), file)}{docs && <ul className="map-list">{docs.map((doc) => <li key={doc.id} hidden>{slip(doc.id, { 'data-spot': doc.id }, name(doc.id), doc.file)}</li>)}</ul>}</li>)}</ul>
      {found && <ul className="map-list">{found.map(({ id, file, at, whole }) => <li key={id}>{slip(id, { 'data-spot': `found-${id}` }, name(id, whole), at ? `${file}#${at}` : file)}</li>)}</ul>}
      <button type="button" className="map-spark" data-spot="root" style={spot(null, null)} aria-label={t('docs.all')} aria-hidden={away ? undefined : true} disabled={!away} onClick={back}><svg viewBox="0 0 100 100" aria-hidden="true"><path d={SPARK} /></svg></button>
      <p className={found && !found.length && speech ? 'map-none' : 'sr-only'} role="status">{found?.length ? t('search.found', { count: found.length }) : found && speech ? t('search.none') : ''}</p>
    </nav></section>;
}
