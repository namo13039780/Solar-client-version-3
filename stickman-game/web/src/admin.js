// Admin proof. The game holds only the public half of the admin key (ADMIN_PUB); the admin's
// own device stores the private half (typed in once on the menu). When the admin joins a room,
// the host sends a one-time random challenge and the admin's device signs it. The host checks
// the signature with the public key: nobody without the private key can fake it, and a
// signature is useless anywhere else (every room / visit gets a new challenge).
import { ADMIN_PUB } from './config.js';

const enc = new TextEncoder();
const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };
const jwk = (d) => ({ kty: 'EC', crv: 'P-256', x: ADMIN_PUB.x, y: ADMIN_PUB.y, ext: true, ...(d ? { d } : {}) });
const msg = (n) => enc.encode('stickbrawl-admin:' + n);

export const adminKey = () => { try { return localStorage.getItem('adminKey') || ''; } catch (e) { return ''; } };

export function makeNonce() {
  const b = new Uint8Array(16); crypto.getRandomValues(b);
  return Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
}

export async function signAdmin(nonce, d = adminKey()) {
  if (!d || !crypto.subtle) return null;
  try {
    const k = await crypto.subtle.importKey('jwk', jwk(d), ALG, false, ['sign']);
    const s = new Uint8Array(await crypto.subtle.sign(SIG, k, msg(nonce)));
    return btoa(String.fromCharCode(...s));
  } catch (e) { return null; }
}

let pub = null;
export async function verifyAdmin(nonce, sig) {
  if (!nonce || typeof sig !== 'string' || sig.length > 200 || !crypto.subtle) return false;
  try {
    pub = pub || await crypto.subtle.importKey('jwk', jwk(), ALG, false, ['verify']);
    const b = Uint8Array.from(atob(sig), (c) => c.charCodeAt(0));
    return await crypto.subtle.verify(SIG, pub, b, msg(nonce));
  } catch (e) { return false; }
}

// is this the real admin key? (signs a test challenge and checks it)
export async function checkKey(d) {
  const n = makeNonce();
  return verifyAdmin(n, await signAdmin(n, d.trim()));
}
