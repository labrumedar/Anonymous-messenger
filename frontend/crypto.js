// E2EE: ECDH P-256 -> HKDF -> AES-256-GCM. Закрытый ключ неизвлекаемый и лежит в IndexedDB.
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const EC = { name: "ECDH", namedCurve: "P-256" };

function store(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("veil", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keys");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("keys", mode);
      const req = run(tx.objectStore("keys"));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = () => reject(tx.error);
    };
  });
}
export const loadKeys = id => store("readonly", s => s.get(id));
export const forgetKeys = id => store("readwrite", s => s.delete(id));
export async function createKeys(id) {
  const pair = await crypto.subtle.generateKey(EC, false, ["deriveBits"]);
  const keys = { privateKey: pair.privateKey, publicKey: b64(await crypto.subtle.exportKey("raw", pair.publicKey)) };
  await store("readwrite", s => s.put(keys, id));
  return keys;
}
export async function dialogKey(privateKey, peerPublic, dialogId) {
  const pub = await crypto.subtle.importKey("raw", raw(peerPublic), EC, false, []);
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, privateKey, 256);
  const base = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: enc.encode(dialogId), info: enc.encode("veil-v1") },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
// additionalData = отправитель: сервер не сможет выдать ваше сообщение за чужое
export async function seal(key, text, senderId) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(senderId) }, key, enc.encode(text));
  return { ciphertext: b64(data), nonce: b64(iv) };
}
export async function unseal(key, m) {
  try {
    return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw(m.nonce), additionalData: enc.encode(m.sender_id) }, key, raw(m.ciphertext)));
  } catch { return "Не удалось расшифровать"; }
}
export async function fingerprint(publicKey) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", raw(publicKey)));
  return [...hash].map(x => x.toString(16).padStart(2, "0")).join("").match(/.{4}/g).join(" ");
}
