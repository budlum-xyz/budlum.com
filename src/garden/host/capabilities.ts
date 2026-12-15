/**
 * What this browser offers Garden: a secure context with WebCrypto, WebRTC,
 * IndexedDB, module workers and WebAssembly. The Origin Private File System
 * is optional (large values fall back to IndexedDB blobs).
 */
export function secureBrowserAvailable() {
  return typeof window !== 'undefined' && window.isSecureContext && !!globalThis.crypto?.subtle && typeof RTCPeerConnection !== 'undefined' && typeof indexedDB !== 'undefined' && typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined';
}
/** Whether large values can live in the Origin Private File System. */
export function opfsAvailable() {
  return typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function';
}
