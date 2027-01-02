/**
 * The map of the docs, after his drawing. It opens out of the sparkle; a
 * heading that is touched goes to its place below on the left, its documents
 * come out round it, and the rest draws back above on the right. A document
 * goes the same way once more: to the left, and what it says comes out of it,
 * while its heading draws back with the others. The sparkle leads back, and
 * so do the word, the way back of the browser and Escape. Where everything
 * stands is in lib/docs.ts. As long as nothing was touched the stylesheet
 * alone puts it there, so that the page is whole from the first picture on;
 * after that each thing is a number that goes somewhere.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent, type PointerEvent } from 'react';
import { LANGUAGES, translate, type Key, type Language } from '../garden/l10n';
import { ALL, find, most, placeOf, plain, plan, sourceOf, SPARK, SUBJECTS, type Found, type Kind, type Place, type Speech, type Spot } from '../lib/docs';
import { useSite } from '../lib/site';
import { brings, saidOf, TOLD } from '../lib/told';
import { goTo } from '../look/address';
import { useHref } from '../look/look';
import { pageHref, site } from '../metadata';
import { calm, seconds } from '../own/paint';
import { Duo, Sign } from '../own/Sign';
import { Track } from '../own/time';
import { DocsTold } from './DocsTold';

const address = (file: string) => `${site.protocolRepository}/blob/${site.protocolBranch}${file.startsWith('/') ? file : `/docs/${file}`}`;
/** What the address asks for: one of them by its name, none, or something that is no business of the map. */
const asked = () => { const said = window.location.hash.slice(1); return !said ? null : placeOf(said) ? said : undefined; };
const docsOf = (head: string | null | undefined) => SUBJECTS.find(({ id }) => id === head)?.docs ?? [];
const NARROW = [['(max-width: 699px)', 'phone'], ['(max-width: 1179px)', 'middle']] as const;
const kindOf = (): Kind => NARROW.find(([query]) => window.matchMedia(query).matches)?.[1] ?? 'wide';

/** One thing on the map: where it is, counted from what it hangs on, and how far it is there. */
type Piece = { el: HTMLElement; /** What goes away with it. */ item: HTMLElement; up: Piece | null; x: Track; y: Track; on: Track; tie: SVGLineElement | null; at: [number, number]; /** Half its width with a little room beside it, in hundredths of the map, and how much that little is. */ half: number; room: number };
/** What there is to be seen: a heading that is open, the document that is read there, or what was found. */
type View = { kind: Kind; open: string | null; read: string | null; found: readonly string[] | null };
/** A long name of something that was found and stands beside the sparkle. On a phone it is on two lines, so that it stays beside it: as near to its middle as there is a space. */
function broken(name: string) {
  if (name.length < 19 || !name.includes(' ')) return name; const at = [...name.matchAll(/ /g)].map(({ index }) => index + 1).reduce((near, one) => (Math.abs(one - name.length / 2) < Math.abs(near - name.length / 2) ? one : near)); return <span className="slip-long">{name.slice(0, at)}<br />{name.slice(at)}</span>;
}

class Stage {
  private readonly all = new Map<string, Piece>(); private readonly size = new Track(1); private frame = 0; private view: View | null = null; private readonly box: HTMLElement; private readonly ties: SVGGElement;
  constructor(box: HTMLElement, ties: SVGGElement) { this.box = box; this.ties = ties; }

  private piece(name: string, up: Piece | null, x = 0, y = 0, on = 0): Piece {
    const had = this.all.get(name); const el = this.box.querySelector<HTMLElement>(`[data-spot="${name}"]`); if (had && had.el === el) return had; if (!el) throw new Error(`Nothing on the map is ${name}.`);
    const tie = up && this.ties.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'line')); tie?.setAttribute('data-tie', name); had?.tie?.remove();
    const made: Piece = { el, item: el.closest('li') ?? el, up, x: new Track(x), y: new Track(y), on: new Track(on), tie, at: [0, 0], half: 0, room: 0 }; this.all.set(name, made); return made;
  }
  /** How wide they are, all of them at once: what is not seen yet is let in for that moment. */
  private measure(all: readonly Piece[]) {
    const away = all.filter(({ item }) => item.hidden); away.forEach(({ item }) => { item.hidden = false; }); const wide = Math.max(1, this.box.clientWidth); all.forEach((one) => { one.half = Math.min(50, ((one.el.offsetWidth / 2 + 5) / wide) * 100); one.room = 500 / wide; }); away.forEach(({ item }) => { item.hidden = true; });
  }

  /** Where it all was before anything was touched. */
  private begin(kind: Kind) { const { root, ring } = plan(kind); const middle = this.piece('root', null, root[0], root[1], 1); SUBJECTS.forEach(({ id }, i) => { const at = ring[i] ?? root; this.piece(id, middle, at[0] - root[0], at[1] - root[1], 1); }); }

  go(view: View, quick = calm()) {
    const { kind, open, read, found } = view; const last = this.view; if (!last) { if (!open && !found) return; this.begin(kind); } this.view = view;
    const want = plan(kind, open, found?.length ?? null, read); const t = seconds(); const middle = this.piece('root', null); const before = last?.open; const still = quick || (last !== null && last.kind !== kind);
    const to = (track: Track, wait: number, long: number, value: number, e: 'o' | 'io' | 'd' | 'l') => { if (still) track.set(value); else if (track.end !== value) track.to(t + wait, long, value, e); };
    const move = (one: Piece, [x, y]: Spot, wait: number, long: number, e: 'o' | 'io' | 'd') => { to(one.x, wait, long, x, e); to(one.y, wait, long, y, e); };
    const comes = (one: Piece, at: Spot, wait: number, long: number) => { if (one.on.end) { move(one, at, wait, long, 'd'); return; } to(one.on, wait, 0.08, 1, 'l'); move(one, at, wait, long, 'o'); };
    const goes = (one: Piece, wait: number, long: number) => {
      if (!one.on.end) return; if (!one.on.at(t)) { [one.x, one.y, one.on].forEach((track) => track.set(0)); return; } move(one, [0, 0], wait, long, 'io'); to(one.on, wait + long - 0.08, 0.08, 0, 'l');
    };
    // First the documents of what is closed draw back into it, and only then does anything else move.
    const closed = before && before !== open ? docsOf(before) : []; closed.forEach(({ id }, i) => goes(this.piece(id, this.piece(before as string, middle)), (closed.length - 1 - i) * 0.018, 0.3)); const wait = closed.length ? 0.22 : 0;
    /** The one that is read, or that was, leads and its heading goes with it, each straight to its place; the others follow, and the sparkle last of all. */
    const turns = !found && last !== null && before === open && open !== null && last.read !== read; const after = (i: number) => (turns ? 0.05 + i * 0.024 : 0);
    move(middle, want.root, found ? 0 : wait + after(1), 0.7, 'd'); to(this.size, found ? 0 : wait + after(1), 0.7, want.size, 'd');
    // What was found before and is no longer has left the page already.
    for (const [name, one] of this.all) if (name.startsWith('found-') && !one.el.isConnected) { one.tie?.remove(); this.all.delete(name); }
    const from = open ? this.piece(open, middle) : middle; const heads = SUBJECTS.map(({ id }) => this.piece(id, middle)); const docs = docsOf(open).map(({ id }) => this.piece(id, from)); const hits = (found ?? []).map((id) => this.piece(`found-${id}`, middle)); this.measure([...(open ? heads : []), ...docs, ...hits]);
    /** What is so wide that it would leave the map stands a little further in. */
    const within = ({ half }: Piece, [x, y, side]: Spot): Spot => [Math.min(100 - half, Math.max(half, x + (side ?? 0) * half)), y];
    const edge = ({ half, room }: Piece, [x, y, side]: Spot): Spot => [x + (side ?? 0) * (half - room), y];
    let late = 0; heads.forEach((one, i) => {
      const at = want.ring[i]; if (!at) { goes(one, 0, 0.36); return; } const [x, y] = SUBJECTS[i].id === read ? edge(one, at) : open ? within(one, at) : at; comes(one, [x - want.root[0], y - want.root[1]], one.on.end ? wait : wait + 0.06 + 0.03 * late++, one.on.end ? 0.7 : 0.6);
    });
    const own = open ? within(from, want.ring[heads.indexOf(from)] ?? want.root) : want.root; docs.forEach((one, i) => {
      const at = want.docs[i]; if (!at) { goes(one, 0, 0.34); return; } const { id } = docsOf(open)[i]; /* What is read begins where its words do. */ const [x, y] = id === read ? edge(one, at) : within(one, at); const leads = id === read || id === last?.read;
      comes(one, [x - own[0], y - own[1]], one.on.end ? (leads ? 0 : after(i)) : turns ? 0.12 + i * 0.03 : wait + 0.38 + i * 0.045, leads && one.on.end ? 0.7 : 0.55);
    });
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
  const { t, language } = useSite(); const href = useHref(); const [at, setAt] = useState<string | null>(null); const [text, setText] = useState(''); const [kind, setKind] = useState<Kind>('wide'); const [speech, setSpeech] = useState<Speech | null>(null); /** Under which heading of its document one was found: the way to the whole of it leads there. */ const [led, setLed] = useState<{ id: string; at: string } | null>(null);
  const box = useRef<HTMLElement>(null); const ties = useRef<SVGGElement>(null); const stage = useRef<Stage | null>(null); const place = useMemo<Place | null>(() => (at ? placeOf(at) ?? null : null), [at]); const open = place?.head ?? null; const read = place?.doc ?? null;
  const said = useCallback((name: string) => [language, ...LANGUAGES.filter((one) => one !== language)].map((one) => translate(one, `docs.${name}` as Key)), [language]); const told = useMemo(() => (speech ? saidOf(ALL) : {}), [speech]);
  /** In which language it is told, and for which one it was asked: what has not come yet is not shown in another. */ const [words, setWords] = useState<{ asked: Language; come: Language }>({ asked: 'en', come: 'en' }); useEffect(() => { let gone = false; void brings(language).then(() => { if (!gone) setWords({ asked: language, come: TOLD[language] ? language : 'en' }); }); return () => { gone = true; }; }, [language]);
  const found = useMemo<Found[] | null>(() => (plain(text).trim() ? find(text, said, most(kind), speech, told) : null), [text, said, kind, speech, told]); const away = open !== null || found !== null;
  const name = (id: string, whole = false) => t(`docs.${id}${whole ? '.whole' : ''}` as Key);

  useEffect(() => { const ask = () => { const said = asked(); if (said !== undefined) { setAt(said); setText(''); } }; const size = () => setKind(kindOf()); const all = NARROW.map(([query]) => window.matchMedia(query)); size(); ask();
    window.addEventListener('popstate', ask); window.addEventListener('hashchange', ask); all.forEach((one) => one.addEventListener('change', size)); return () => { window.removeEventListener('popstate', ask); window.removeEventListener('hashchange', ask); all.forEach((one) => one.removeEventListener('change', size)); }; }, []);
  /** The page is as long as what is said on it. */
  const reach = () => { const page = box.current?.closest<HTMLElement>('.page'); const one = box.current?.querySelector('.told.is-on'); page?.style.setProperty('--needs', `${one ? Math.ceil(one.getBoundingClientRect().bottom - page.getBoundingClientRect().top) : 0}px`); };
  useLayoutEffect(() => { if (!box.current || !ties.current) return; const made = new Stage(box.current, ties.current); stage.current = made; const wide = new ResizeObserver(() => { made.again(true); reach(); }); wide.observe(box.current); void document.fonts?.ready.then(() => { made.again(); reach(); }); return () => { wide.disconnect(); made.leave(); stage.current = null; }; }, []);
  useLayoutEffect(() => { stage.current?.go({ kind, open: found ? null : open, read: found ? null : read, found: found && found.map(({ id }) => id) }); reach(); }, [kind, open, read, found, language, words]);

  /** What the documents speak of is asked for when somebody begins to search. Without it their names are found all the same. */
  const asks = useRef(false); const listen = () => { if (asks.current) return; asks.current = true; void Promise.all([import('virtual:docs-words'), brings('tr-TR')]).then(([all]) => setSpeech(all.default), () => { asks.current = false; setSpeech({}); }); };

  /** As soon as it is there to be focused. */
  const focus = (id: string, left = 40) => { requestAnimationFrame(() => { const one = box.current?.querySelector<HTMLElement>(`[data-spot="${id}"]`); if (one?.getClientRects().length) one.focus({ preventScroll: true }); else if (left) focus(id, left - 1); }); };
  /** The address has it too, so that one of them can be sent to somebody and the way back of the browser closes it. */
  const go = (id: string | null, under?: string) => { const { pathname, search } = window.location; if (id !== asked()) goTo(`${pathname}${search}${id ? `#${id}` : ''}`); setText(''); setLed(id && under ? { id, at: under } : null); setAt(id); if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); };
  const touch = (id: string | null, under?: string) => (event: MouseEvent) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); const was = at; go(id, under); focus(id ?? was ?? ''); };
  /** One step back: from a document to its heading, and from there to all of them. */
  const before = (id: string): string | null => { const one = placeOf(id); return one && one.head !== id ? one.head : null; };
  const back = () => { const was = at; go(null); if (was) focus(placeOf(was)?.head ?? was); }; const step = () => { const was = at; const to = was && before(was); if (!to) { back(); return; } go(to); focus(was); };
  const escape = useRef(() => undefined as void); escape.current = () => { if (text) setText(''); else step(); };
  useEffect(() => { if (!away) return; const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector('.top.is-open')) escape.current(); }; document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); }, [away]);
  const first = (event: FormEvent) => { event.preventDefault(); const one = found?.[0]; if (!one) return; box.current?.querySelector<HTMLElement>(`[data-spot="found-${one.id}"]`)?.click(); };
  /** The line that leads to what the pointer is on is seen better than the others. */
  const lit = (event: PointerEvent) => { const over = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-spot]')?.dataset.spot : undefined; box.current?.querySelectorAll('[data-tie]').forEach((one) => one.classList.toggle('is-lit', event.type !== 'pointerleave' && one.getAttribute('data-tie') === over)); };

  /** One of them. What is open closes when it is touched again. */
  const slip = (id: string, style?: CSSProperties, others = false) => { const on = open === id || read === id; const to = at === id ? before(id) : id; return <a className="slip" data-spot={id} style={style} href={to ? `#${to}` : href(pageHref('docs/'))} aria-expanded={on} onClick={touch(to)}>{name(id)}{others && <Sign name="fold" size={12} />}</a>; };
  const say = (id: string, others = false) => { const told = (TOLD[words.come] ?? TOLD.en)[id]; const file = told.whole ?? sourceOf(id); const under = led?.id === id ? led.at : null; return <DocsTold id={id} told={told} on={!found && at === id && words.asked === language} aside={others} whole={file && address(under ? `${file.split('#')[0]}#${under}` : file)} way={touch} />; };
  return <section className="docs" data-hole="">
    <div className="docs-name"><h1 aria-label={t('heading.docs')}>{away ? <a href={href(pageHref('docs/'))} aria-label={t('heading.docs')} onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); back(); }}>docs</a> : <span aria-hidden="true">docs</span>}</h1>{open && !found && <span key={open}>{`/ ${name(open)}`}</span>}</div>
    <form className="docs-find" role="search" onSubmit={first}><label><Sign name="lens" size={19} /><input type="search" value={text} maxLength={60} aria-label={t('docs.find')} placeholder={t('docs.find')} enterKeyHint="go" autoComplete="off" spellCheck={false} onFocus={listen} onChange={(event) => { listen(); setText(event.target.value); }} /></label>
      <button type="submit" aria-label={t('docs.first')} disabled={!found?.length}><Duo name="send" on={Boolean(found?.length)} size={19} /></button></form>
    <nav ref={box} className="map" aria-label={t('docs.subjects')} onPointerOver={lit} onPointerLeave={lit}>
      <svg className="map-ties" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{([['wide', WIDE], ['phone', PHONE]] as const).map(([size, { root: [x, y], ring }]) => <g key={size} className={`is-${size}`} style={{ '--from': `${x}px ${y}px` } as CSSProperties}>{ring.map((at, i) => at && <line key={i} data-tie={SUBJECTS[i].id} x1={x} y1={y} x2={at[0].toFixed(2)} y2={at[1].toFixed(2)} style={{ '--i': i } as CSSProperties} />)}</g>)}<g ref={ties} /></svg>
      <ul className="map-list">{SUBJECTS.map(({ id, docs }, i) => <li key={id}>{slip(id, spot(WIDE.ring[i], PHONE.ring[i], i), Boolean(docs))}{say(id, Boolean(docs))}{docs && <ul className="map-list">{docs.map((doc) => <li key={doc.id} hidden>{slip(doc.id)}{say(doc.id)}</li>)}</ul>}</li>)}</ul>
      {found && <ul className="map-list">{found.map(({ id, at: under, whole }, i) => <li key={id}><a className="slip" data-spot={`found-${id}`} href={`#${id}`} onClick={touch(id, under)}>{i > 2 ? broken(name(id, whole)) : name(id, whole)}</a></li>)}</ul>}
      <button type="button" className="map-spark" data-spot="root" style={spot(null, null)} aria-label={t('docs.all')} aria-hidden={away ? undefined : true} disabled={!away} onClick={back}><svg viewBox="0 0 100 100" aria-hidden="true"><path d={SPARK} /></svg></button>
      <p className={found && !found.length && speech ? 'map-none' : 'sr-only'} role="status">{found?.length ? t('search.found', { count: found.length }) : found && speech ? t('search.none') : ''}</p>
    </nav></section>;
}
