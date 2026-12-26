/** What kind of device the page is open on, and what the app is there. */
export type System = 'windows' | 'macos' | 'linux';
export type Device = 'unknown' | 'android' | 'iphone' | 'computer' | System;
/** As their makers write them, in every language. */
export const SYSTEMS: Record<System, string> = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };

/** Read from what the browser says of itself. An iPad says it is a Mac, and has a screen for fingers, which no Mac has. A Chromebook runs the Android app and is a computer like any other here. */
export function deviceOf(agent: string, touches = 0): Device {
  if (/Android/.test(agent)) return 'android';
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touches > 1)) return 'iphone';
  if (/CrOS/.test(agent)) return 'computer';
  return /Windows/.test(agent) ? 'windows' : /Macintosh/.test(agent) ? 'macos' : /Linux|X11/.test(agent) ? 'linux' : 'computer';
}
export const isSystem = (device: Device): device is System => device in SYSTEMS;
export const thisDevice = (): Device => (typeof navigator === 'undefined' ? 'unknown' : deviceOf(navigator.userAgent, navigator.maxTouchPoints));
