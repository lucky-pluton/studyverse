/**
 * Encryption for what Sahej-Shala sends through public MQTT brokers (presence and room chat).
 *
 * Public brokers such as broker.hivemq.com are shared: anyone can subscribe to any topic, including
 * with a wildcard. So every message is sealed with AES-256-GCM before it leaves the browser, and
 * each channel gets an opaque topic name that does not say which room it is. A broker, its operator
 * and anyone listening on the broker see only random-looking text. The topic is also bound into
 * the seal, so a message copied from one room's topic into another's is rejected.
 *
 * The limit, stated plainly: with no server of its own, the app has to carry the key in its code,
 * just as Trystero derives its handshake key from the app ID. Someone who studies the app's code can
 * rebuild the key, the same way anyone can simply open the app and see the campus and its chat.
 * This keeps the traffic private from outsiders and the relays, not from people using the app.
 */

const RELAY_SECRET = 'sahej-shala · relay · v3';
const PREFIX = '3:';
const enc = new TextEncoder();
const dec = new TextDecoder();

/** WebCrypto only exists on secure pages (https or localhost); without it nothing is sent over MQTT */
export const relayCryptoAvailable = typeof crypto !== 'undefined' && !!crypto.subtle;

/** cyrb53: a small, fast string hash; enough to give topics stable names that hide the room */
function hash53(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** the MQTT topic for a channel, such as 'presence' or 'chat:library' */
export function relayTopic(channel: string): string {
  return `sh3/${hash53(`${RELAY_SECRET}|${channel}`)}`;
}

let baseKey: Promise<CryptoKey> | null = null;
const topicKeys = new Map<string, Promise<CryptoKey>>();

/** one AES-GCM key per topic, derived from the app's secret with HKDF */
function keyFor(topic: string): Promise<CryptoKey> {
  let key = topicKeys.get(topic);
  if (!key) {
    baseKey ??= crypto.subtle.importKey('raw', enc.encode(RELAY_SECRET), 'HKDF', false, ['deriveKey']);
    key = baseKey.then((base) =>
      crypto.subtle.deriveKey(
        { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('sahej-shala'), info: enc.encode(topic) },
        base,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
      ),
    );
    topicKeys.set(topic, key);
  }
  return key;
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** seals a message for a topic: "3:" + base64(12-byte IV + ciphertext) */
export async function sealForRelay(topic: string, data: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(topic) }, await keyFor(topic), enc.encode(JSON.stringify(data))),
  );
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return PREFIX + toBase64(out);
}

/** opens a sealed message from a topic; null for anything that was not sealed for it (old plain-text clients, noise, tampering) */
export async function openFromRelay<T>(topic: string, text: string): Promise<T | null> {
  if (!relayCryptoAvailable || !text.startsWith(PREFIX)) return null;
  try {
    const bytes = fromBase64(text.slice(PREFIX.length));
    if (bytes.length < 12 + 16 + 1) return null;
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: enc.encode(topic) },
      await keyFor(topic),
      bytes.subarray(12),
    );
    return JSON.parse(dec.decode(plain)) as T;
  } catch {
    return null;
  }
}

/** a random MQTT client ID that does not carry the student's session ID */
export function randomClientId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return 'sh_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
