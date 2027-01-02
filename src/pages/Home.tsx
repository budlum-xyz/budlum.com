import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Foot } from '../components/Foot';
import { Header, useMenu } from '../components/Header';
import { files, PICTURES, SIZES, type Picture } from '../lib/hero';
import { useSite } from '../lib/site';
import { useHref, useLook, writeLook } from '../look/look';
import { LAND } from '../garden/local';
import { asset, pageHref } from '../metadata';
import type { Cells } from '../own/cells';
import type { Hole } from '../own/ground';
import { Ground } from '../own/Ground';
import { calm } from '../own/paint';
import { grown, laid, pictured } from '../own/place';
import { Pointers } from '../own/Pointers';
import { Light } from '../own/Sign';
import { found, notes } from '../story/find';
import { Said } from '../story/Said';
import { slid, upperRows } from '../story/times';
import type { Tale } from '../story/tale';
import './home.css';
import '../story/story.css';

/** Cubes that are missing round the stones and the words: on a page of 64 columns, and on a phone. */
const WIDE: readonly Hole[] = [[0, 5, 4, 11], [4, 6, 3, 5], [7, 7, 2, 1], [0, 16, 2, 3], [11, 2, 4, 2], [15, 2, 2, 1], [60, 5, 4, 8], [57, 6, 3, 3], [55, 7, 2, 1], [62, 13, 2, 3], [40, 3, 3, 1], [42, 4, 3, 1], [17, 6, 30, 3], [19, 9, 3, 1], [42, 9, 4, 1], [45, 10, 2, 1], [22, 28, 20, 3], [24, 31, 7, 1], [38, 31, 6, 1], [43, 32, 2, 1], [0, 38, 6, 8], [6, 39, 3, 5], [9, 41, 2, 1], [57, 37, 7, 9], [54, 39, 3, 4], [52, 40, 2, 1]];
const PHONE: readonly Hole[] = [[2, 6, 14, 6], [3, 12, 3, 1], [11, 12, 4, 1], [14, 13, 2, 1], [0, 8, 1, 6], [17, 7, 1, 5], [2, 29, 14, 3], [4, 32, 4, 1], [12, 32, 3, 1]];

/** Over how many rows the open cubes of the first screen are strewn: as many as the upper ground of the story has. The screen of a phone is as high there as it is without its bars. */
function sown(page: Cells): number {
  let { height } = page; if (page.phone) { const one = document.createElement('i'); one.style.cssText = 'position:fixed;height:100vh;visibility:hidden'; document.body.append(one); height = Math.max(height, one.offsetHeight); one.remove(); }
  const rows = Math.ceil(height / page.row - 0.05); return upperRows(rows, slid({ ...page, height }, pictured({ ...page, rows: Math.round(page.height / page.row) })));
}

export function Home() {
  const { t, language } = useSite(); const href = useHref(); const look = useLook(); const open = useMenu(); const page = useRef<HTMLDivElement>(null); const stage = useRef<HTMLDivElement>(null); const slides = useRef<HTMLDivElement>(null); const hero = useRef<HTMLDivElement>(null); const canvas = useRef<HTMLCanvasElement>(null); const world = useRef<HTMLCanvasElement>(null); const heart = useRef<HTMLCanvasElement>(null);
  /** The story is told where something may move and a card paints it. Otherwise the same five pictures stand one under the other, and until it is known which of both it is, they are only read. */
  const [mode, setMode] = useState<'read' | 'told' | 'still'>('read'); const tale = useRef<Tale | null>(null); const pictures = useRef<{ dress: () => void; stop: () => void } | null>(null);
  const bare = useCallback((page: Cells) => { /* The first picture belongs to the first screen, however long the page is. */ const size = { ...page, rows: Math.round(page.height / page.row) }; return size.phone ? laid(PHONE.filter(([, r]) => !(open && r > 4 && r < 14)), size) : grown(WIDE.filter(([c, r]) => !(open && c > 53 && r < 14)), size); }, [open]);
  // The colours are in the menu: with it the picture for the other ground is on its way, and what gives the stones their colour.
  useEffect(() => { if (open) for (const name of ['hero-stones.webp', 'hero-shape.webp']) new Image().src = asset(name); }, [open]);
  const drawn = (name: Picture, as: string) => <picture><source type="image/avif" srcSet={files(name, 'avif')} sizes={SIZES} /><img className={as} src={asset(`hero-${name}-3072.webp`)} srcSet={files(name, 'webp')} sizes={SIZES} alt="" width="3072" height="2565" loading={open ? 'eager' : 'lazy'} fetchPriority="high" /></picture>;
  useEffect(() => {
    if (calm() || window.matchMedia('(forced-colors: active)').matches || !document.createElement('canvas').getContext('webgl2')) { setMode('still'); return; } let gone = false; const stands = () => { if (gone) return; tale.current?.stop(); tale.current = null; setMode('still'); };
    const later = window.setTimeout(() => { void import('../story/tale').then(({ Tale }) => {
      // The page is laid out for the story, and that has its first look at it before anybody sees it so.
      if (gone || !stage.current) return; const at = found(stage.current); flushSync(() => setMode('told')); if (!page.current || !stage.current || !slides.current || !canvas.current) return; if (at > 0) window.scrollTo({ top: at * stage.current.clientHeight, behavior: 'instant' });
      tale.current = new Tale({ page: page.current, stage: stage.current, slides: slides.current, canvas: canvas.current }, stands); tale.current.bare(bare);
    }).catch(stands); }, 60);
    const quiet = notes(() => (tale.current ? window.scrollY / (stage.current?.clientHeight || 1) : null)); return () => { gone = true; window.clearTimeout(later); quiet(); tale.current?.stop(); tale.current = null; };
    // It is told once, and hears of everything else below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (mode !== 'still') return; let gone = false; void import('../story/stills').then(({ stills }) => { if (!gone && world.current && heart.current) pictures.current = stills(world.current, heart.current); }).catch(() => undefined); return () => { gone = true; pictures.current?.stop(); pictures.current = null; }; }, [mode]);
  useEffect(() => { tale.current?.bare(bare); }, [bare]);
  // From one ground to another, or far round the ring, the colours go over the page from where one pressed; the ring is followed at once.
  const wore = useRef(look); useEffect(() => { const was = wore.current; wore.current = look; const round = Math.abs(((look.hue - was.hue + 540) % 360) - 180); tale.current?.dress(was.ground !== look.ground || was.ink !== look.ink || round > 30); pictures.current?.dress(); }, [look]);
  // Whoever goes from here to the world itself finds it in the same colours.
  const [lands, setLands] = useState(LAND); useEffect(() => { setLands(`${LAND}?look=${writeLook(look)}`); }, [look]);
  useLayoutEffect(() => { tale.current?.reads(); }, [language]);
  /** Told, the whole story goes back the way it came. */
  const up = useCallback(() => { if (tale.current) tale.current.up(); else window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); }, []);
  const still = mode === 'still'; return <div ref={page} className={`page is-home is-${mode}${open ? ' has-menu' : ''}`}><div ref={stage} className="stage"><Ground long bare={bare} stepped={false} sown={still ? undefined : sown} asleep={mode === 'told'} /><canvas ref={canvas} className="stage-card" aria-hidden="true" /><Pointers /><Light /><Header />
    <main id="main-content" tabIndex={-1}>
      <div ref={slides} className="slides">
        {language === 'en' ? <h1 className="say"><span className="sr-only">Consensus of consensuses</span><span className="say-line" aria-hidden="true" /><span className="say-words" aria-hidden="true">consensus <i>of</i> consensuses</span></h1>
          : <h1 className="say is-written">{'konsens\u00fcs'}<i>lerin</i>{' konsens\u00fcs\u00fc'}</h1>}
        <div ref={hero} className="hero" aria-hidden="true">
          {(Object.keys(PICTURES) as Picture[]).map((name) => <Fragment key={name}>{drawn(name, `hero-picture is-${name}`)}</Fragment>)}
          {/* On a colour the same stones once more, in every step of that colour. */}
          <span className="hero-tint">{drawn('art', 'hero-toned')}</span>
        </div>
        <a className="grow" href={href(pageHref('docs/'))} aria-label={t('site.start')}><span /></a>
      </div>
      <section className="tale is-hands"><Said name="hands1" text={t('story.hands1')} /><Said name="hands2" text={t('story.hands2')} /><Said name="hands3" text={t('story.hands3')} /></section>
      <section className="tale is-land"><Said name="land1" text={t('story.land1')} />{still && <img className="still-land" src={asset('land-flowers.webp')} alt="" width="1163" height="1200" loading="lazy" />}<Said name="land2" text={t('story.land2')} /></section>
      <section className="tale is-world" data-hole=""><a className="world" href={lands} aria-label={t('story.world')}>{still && <canvas ref={world} className="still-world" aria-hidden="true" />}<Said name="budlum" text="budlum" /><Said name="xyz" text="xyz" /></a></section>
      <section className="tale is-heart">{still && <canvas ref={heart} className="still-heart" aria-hidden="true" />}</section>
    </main><Foot onUp={up} /></div></div>;
}
