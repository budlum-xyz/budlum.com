/** What the window asks of the app around it, and what that tells. The names are those of the commands in src/main.rs. */
export type Asks = { kind: 'send' | 'words' | 'restore' | 'exit'; amount: string; to: string; name: string; who: string };
export type Now = {
  system: string; language: 'en' | 'tr'; on: boolean; opening: boolean; paused: boolean; look: string; me: string; here: number;
  groups: { id: string; name: string; validates: boolean }[]; asks: Asks | null;
};
type Tauri = {
  core: { invoke: <T>(name: string, given?: Record<string, unknown>) => Promise<T> };
  event: { listen: <T>(name: string, told: (event: { payload: T }) => void) => Promise<() => void> };
};
const app = () => (window as unknown as { __TAURI__: Tauri }).__TAURI__;

export const now = () => app().core.invoke<Now>('now');
export const turn = (on: boolean) => app().core.invoke<void>('switch', { on });
export const validate = (id: string, on: boolean) => app().core.invoke<void>('validate', { id, on });
export const page = () => app().core.invoke<void>('page');
export const answer = (yes: boolean) => app().core.invoke<void>('answer', { yes });
export const away = () => app().core.invoke<void>('away');
export function listen<T>(name: 'changed' | 'wrong', told: (said: T) => void): () => void {
  let stop: (() => void) | null = null; let over = false;
  void app().event.listen<T>(name, (event) => told(event.payload)).then((end) => { if (over) end(); else stop = end; });
  return () => { over = true; stop?.(); };
}
