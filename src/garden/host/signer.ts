/**
 * The web signer: one non-extractable WebCrypto Ed25519 key per Garden
 * member. It answers the core's `Output::Sign` with `Input::Signed`: an
 * RFC 8032 signature over exactly the bytes the core gave (a 32-byte Garden
 * message or a raw Budlum message). It never verifies anything: every
 * verification is done by the core (Garden Protocol v4, section 5.2).
 */
export type Signer = { publicKey: Uint8Array; sign(message: Uint8Array): Promise<Uint8Array> };

/** A new member key; the private half can never leave WebCrypto. */
export async function createSigner(): Promise<{ signer: Signer; key: CryptoKeyPair }> {
  const key = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']) as CryptoKeyPair;
  return { signer: await signerOf(key), key };
}
/** The signer of a stored key pair. */
export async function signerOf(key: CryptoKeyPair): Promise<Signer> {
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', key.publicKey));
  if (publicKey.length !== 32) throw new Error('This browser returned an Ed25519 public key that is not 32 bytes.');
  return {
    publicKey,
    async sign(message) {
      if (message.length > 4096) throw new Error('The Garden core asked to sign more than 4096 bytes.');
      const signature = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key.privateKey, message));
      if (signature.length !== 64) throw new Error('This browser returned an Ed25519 signature that is not 64 bytes.');
      return signature;
    },
  };
}
