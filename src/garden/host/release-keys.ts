/** Generated from release/keys.json by scripts/release-keys.mjs; do not edit. */
export type ReleaseKey = { keyId: string; publicKey: string };
/** The Garden Web release keys this build trusts; none means an unsigned build. */
export const RELEASE_KEYS: readonly ReleaseKey[] = [];
/** Signatures by distinct release keys a release needs. */
export const RELEASE_THRESHOLD = 2;
