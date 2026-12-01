// Sesli Oda — destekçi doğrulama (programda ve GitHub otomasyonunda ortak kullanılır)
//
// Sunucu yok. Mantık:
//  1. Destekçinin e-postasından (PBKDF2, yavaş) 32 baytlık bir tohum türetilir; tohumdan bir Ed25519 anahtar çifti çıkar.
//  2. GitHub otomasyonu Patreon destekçilerinin e-postalarından aynı açık anahtarı hesaplar ve
//     { k: açık anahtar, l: seviye, g: renkli isim, n: teşekkür adı } kayıtlarını stüdyonun imzasıyla yayınlar.
//     E-postaların kendisi hiçbir yerde yayınlanmaz.
//  3. Program kendi e-postasından aynı anahtarı türetir; listede bulursa rozeti açar.
//  4. Odada diğerlerine { k, s } gönderir: s, kendi oda kimliğinin bu anahtarla imzasıdır.
//     Listeyi okuyan herkes bunu doğrulayabilir; e-postayı bilmeyen biri başkasının rozetini kopyalayamaz.
import * as ed from '@noble/ed25519';

export const STUDIO_PUBKEY = 'daced319ba0a3d849bcc026bc4a72f459dde25e48f9c1141d1c478b346db38e9';
export const LIST_URL = 'https://raw.githubusercontent.com/asozturk22/sesli-oda-destek/main/supporters.json';
export const PATREON_URL = 'https://www.patreon.com/SteelHeartsGameStudio/membership';
export const LEVELS = ['bronze', 'silver', 'gold'];
const SALT = 'sesli-oda-destek-v1';
const ITER = 150000;

const enc = new TextEncoder();
export const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
export const unhex = (h) => new Uint8Array(String(h).match(/.{2}/g).map((x) => parseInt(x, 16)));

export function normEmail(e) {
  return String(e || '').trim().toLowerCase();
}

/** E-postadan 32 baytlık tohum (hex). Bilerek yavaş: listedeki anahtarlardan e-posta tahmin etmeyi zorlaştırır. */
export async function seedFromEmail(email) {
  const key = await crypto.subtle.importKey('raw', enc.encode(normEmail(email)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(SALT), iterations: ITER }, key, 256);
  return hex(new Uint8Array(bits));
}

export async function pubFromSeed(seedHex) {
  return hex(await ed.getPublicKeyAsync(unhex(seedHex)));
}

export async function signHex(seedHex, message) {
  return hex(await ed.signAsync(enc.encode(message), unhex(seedHex)));
}

export async function verifyHex(pubHex, sigHex, message) {
  try {
    if (!/^[0-9a-f]{64}$/.test(pubHex) || !/^[0-9a-f]{128}$/.test(sigHex)) return false;
    return await ed.verifyAsync(unhex(sigHex), enc.encode(message), unhex(pubHex));
  } catch {
    return false;
  }
}

/** Oda içi kanıt metni: başka odaya / başka kişiye taşınamaz. */
export const proofMessage = (peerId) => 'sesli-oda-destekci|' + peerId;

/** İmzalı liste: { payload: "<json>", sig: "<hex>" }. Doğruysa çözülmüş içeriği döndürür. */
export async function openList(doc, pubHex = STUDIO_PUBKEY) {
  if (!doc || typeof doc.payload !== 'string' || typeof doc.sig !== 'string') return null;
  if (!(await verifyHex(pubHex, doc.sig, doc.payload))) return null;
  try {
    const data = JSON.parse(doc.payload);
    if (!data || !Array.isArray(data.items)) return null;
    const map = new Map();
    for (const it of data.items) {
      if (!it || !/^[0-9a-f]{64}$/.test(it.k)) continue;
      map.set(it.k, { l: LEVELS.includes(it.l) ? it.l : null, g: !!it.g, n: typeof it.n === 'string' ? it.n.slice(0, 40) : '' });
    }
    return { updated: data.updated || '', map, thanks: data.items.filter((i) => i.n).map((i) => ({ n: String(i.n).slice(0, 40), l: i.l, g: !!i.g })) };
  } catch {
    return null;
  }
}

/** Seviyeye göre açılan ayrıcalıklar. Çerçeveler sadece destekçilere. */
export const FRAME_SETS = {
  bronze: ['steel', 'bronze', 'ice', 'toxic', 'camo'],
  monthly: ['ember', 'neon', 'laurel'],
  silver: ['gold', 'royal', 'crown', 'diamond'],
  gold: ['phoenix', 'galaxy', 'aurora', 'obsidian', 'emerald', 'ruby', 'sakura']
};
export function perks(level, glow) {
  const rank = level ? LEVELS.indexOf(level) + 1 : 0;
  const F = FRAME_SETS;
  let frames = [];
  if (rank >= 1 || glow) frames = frames.concat(F.bronze);
  if (glow || rank >= 2) frames = frames.concat(F.monthly);
  if (rank >= 2) frames = frames.concat(F.silver);
  if (rank >= 3) frames = frames.concat(F.gold);
  return { rank, frames, accent: rank >= 2, glow: !!glow || rank >= 3 };
}
