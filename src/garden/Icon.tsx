/**
 * The icons of the page "bud" of the Budlum Figma file, traced from the
 * pictures the file holds (scripts and node ids are in
 * src/components/icons.json). In the rail a closed one is filled and an open
 * one is its line, as the file has them.
 */
import icons from '../components/icons.json';

export type IconName = keyof typeof icons;
type Drawn = { node: string; line: string; body?: string };
const drawn = icons as Record<IconName, Drawn>;

export function Icon({ name, full = false, className = '' }: { name: IconName; full?: boolean; className?: string }) {
  const own = `${name}-full`;
  const one = full && own in drawn ? drawn[own as IconName] : drawn[name];
  return <svg className={`icon ${className}`} viewBox="0 0 40 40" aria-hidden="true">
    {one.body && <path className={full && !(own in drawn) ? 'icon-line' : 'icon-body'} d={one.body} />}
    <path className="icon-line" fillRule="evenodd" d={one.line} />
  </svg>;
}
