/**
 * The switch: his power sign. Off it is its edges, while the computer opens
 * its circle fills, and on it is a soft body with light on it. Nothing is put
 * around it. PowerSwitch.kt is the same on a phone.
 */
import { Pressed, Sign } from '../../../src/own/Sign.tsx';
import { SIGNS } from '../../../src/own/signs.ts';

export type State = 'off' | 'opening' | 'on';
const CIRCLE = SIGNS.power.line?.[0] ?? '';

export function Power({ state, label, onPress }: { state: State; label: string; onPress: () => void }) {
  return <button type="button" role="switch" aria-checked={state !== 'off'} aria-busy={state === 'opening'} aria-label={label} className={`power is-${state}`} onClick={onPress}>
    <Sign name="power" size={77} className="power-rest" />
    <svg className="sign power-fills" viewBox="0 0 100 100" width="77" height="77" aria-hidden="true"><path d={CIRCLE} pathLength={1} strokeWidth={4} /></svg>
    <Pressed name="power" size={77} className="power-on" />
  </button>;
}
