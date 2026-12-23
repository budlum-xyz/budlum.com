/**
 * The icons of the page "bud" of the Budlum Figma file, drawn as lines: the
 * six of its rail, where a closed one is filled and an open one is not, and
 * the gear, the pencil, the arrow and the triangle of its screens.
 */
export type IconName = 'feed' | 'search' | 'pinned' | 'lists' | 'share' | 'chats' | 'settings' | 'edit' | 'up' | 'send' | 'add';

const SPARKLE = 'M17.6 4.6C17.9 2.1 22.1 2.1 22.4 4.6C23.6 12.6 27.4 16.4 35.4 17.6C37.9 17.9 37.9 22.1 35.4 22.4C27.4 23.6 23.6 27.4 22.4 35.4C22.1 37.9 17.9 37.9 17.6 35.4C16.4 27.4 12.6 23.6 4.6 22.4C2.1 22.1 2.1 17.9 4.6 17.6C12.6 16.4 16.4 12.6 17.6 4.6Z';
const LINES: Record<IconName, string> = {
  feed: SPARKLE,
  add: SPARKLE,
  search: 'M16.4 4.9Q20.6 1.6 25.4 4.4L32.6 8.9Q37.6 12.1 35.2 17.6L30.6 26.2Q27.4 31.4 21.6 30.2L11.2 24.4Q4.6 20.4 7.6 14.2ZM15.6 27.4L10.4 36.4',
  pinned: 'M10.6 14.6L17.2 4.2C18.3 2.4 20.6 1.9 22.4 3L35.2 10.8C37.4 12.1 37.9 14.2 36.7 16.1L30.4 26.9C32.6 28 33.2 29.5 32.1 31.4L29.8 35C28.7 36.8 27.2 37.1 25.4 36L5.2 23.6C3 22.2 2.6 20.4 3.8 18.4L5.6 15.4C6.8 13.4 8.5 13.2 10.6 14.6ZM14.6 29.6L10.2 36.9',
  lists: 'M9.5 3.8H28.8V18.2Q28.8 19.6 27.4 19.6H13.2Q11.8 19.6 11.8 18.2V7.4ZM12 22H28.6Q31.3 22 31.5 24.7L32.5 36.3H8L9 24.7Q9.3 22 12 22Z',
  share: 'M8.4 5.5H18.4V24.6H8.4ZM21.6 5.5H31.6V24.6H21.6ZM5.4 27.2H34.6Q36.2 27.2 36.2 28.8V32.9Q36.2 34.5 34.6 34.5H5.4Q3.8 34.5 3.8 32.9V28.8Q3.8 27.2 5.4 27.2Z',
  chats: 'M11.4 2.4H28.6Q35.6 2.4 35.6 9.4V30.6Q35.6 37.6 28.6 37.6H11.4Q4.4 37.6 4.4 30.6V9.4Q4.4 2.4 11.4 2.4ZM9.4 3V37',
  settings: 'M16.4 10.0L16.1 5.1L23.9 5.1L23.6 10.0L26.8 11.9L31.0 9.2L34.8 15.9L30.4 18.2L30.4 21.8L34.8 24.1L31.0 30.8L26.8 28.1L23.6 30.0L23.9 34.9L16.1 34.9L16.4 30.0L13.2 28.1L9.0 30.8L5.2 24.1L9.6 21.8L9.6 18.2L5.2 15.9L9.0 9.2L13.2 11.9Z'
    + 'M26.4 20A6.4 6.4 0 1 1 13.6 20A6.4 6.4 0 1 1 26.4 20Z',
  edit: 'M11 26.2L24.2 5.3Q25.3 3.7 27 4.7L33.9 9Q35.5 10 34.6 11.6L23 30.4Q21.6 32.6 19.2 33.3L15.8 34.4Q13.4 35 12.4 32.8L11 29.4Q10.4 27.6 11 26.2Z',
  up: 'M17.2 11.6Q20 8.4 22.8 11.6L33.4 23.6Q35.8 27.6 31.4 28H8.6Q4.2 27.6 6.6 23.6Z',
  send: 'M13 3.4C14.6 12 19 16.8 27.4 17.9C29.6 18.5 29.6 21.5 27.4 22.1C19 23.2 14.6 28 13 36.6',
};
/** The three books and boxes of the rail are filled until they are opened. */
const FILLED = new Set<IconName>(['lists', 'share', 'chats']);

export function Icon({ name, open = false }: { name: IconName; open?: boolean }) {
  return <svg className="icon" viewBox="0 0 40 40" aria-hidden="true">
    <path d={LINES[name]} fill={FILLED.has(name) && !open ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    {name === 'chats' && !open && <path d="M9.4 3.4V36.6" stroke="var(--ground)" strokeWidth="1.7" />}
  </svg>;
}
