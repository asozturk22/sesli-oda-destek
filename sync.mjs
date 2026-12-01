// Sesli Oda destekçi listesi: Patreon üyelerini okur, imzalı supporters.json üretir.
// GitHub Actions saatte bir çalıştırır. Yerelde deneme: node sync.mjs --fake fake-members.json
//
// Gizli değerler (GitHub > Settings > Secrets and variables > Actions):
//   SIGN_KEY                 stüdyonun imza anahtarı (64 hex)
//   PATREON_ACCESS_TOKEN     Patreon "Creator's Access Token"
//   PATREON_REFRESH_TOKEN    Patreon "Creator's Refresh Token"
//   PATREON_CLIENT_ID / PATREON_CLIENT_SECRET   anahtar yenilemek için
import fs from 'node:fs';
import { seedFromEmail, pubFromSeed, signHex, openList, unhex, hex } from './lib/supporter.js';
import * as ed from '@noble/ed25519';

const OUT = 'supporters.json';
const STATE = 'state.json';
const API = 'https://www.patreon.com/api/oauth2/v2';
const TOKEN_URL = 'https://www.patreon.com/api/oauth2/token';
const env = Object.fromEntries(Object.entries(process.env).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])); // kopyalarken giren boşlukları temizle
const args = process.argv.slice(2);
const fakeFile = args.includes('--fake') ? args[args.indexOf('--fake') + 1] : null;

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const state = readJson(STATE, {});
let access = env.PATREON_ACCESS_TOKEN || '';
let refreshed = false;

async function refreshToken() {
  if (!env.PATREON_REFRESH_TOKEN || !env.PATREON_CLIENT_ID || !env.PATREON_CLIENT_SECRET) throw new Error('Yenileme bilgileri eksik');
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: env.PATREON_REFRESH_TOKEN,
    client_id: env.PATREON_CLIENT_ID,
    client_secret: env.PATREON_CLIENT_SECRET
  });
  // Patreon belgelerindeki biçim: parametreler adres satırında
  const r = await fetch(TOKEN_URL + '?' + body.toString(), {
    method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'SesliOda-Destek' }
  });
  if (!r.ok) {
    let why = '';
    try { const e = await r.json(); why = ' ' + (e.error || '') + ' ' + (e.error_description || ''); } catch {}
    throw new Error('Anahtar yenilenemedi: ' + r.status + why);
  }
  const j = await r.json();
  access = j.access_token;
  fs.writeFileSync('.new-access', j.access_token);
  fs.writeFileSync('.new-refresh', j.refresh_token);
  state.lastRefresh = new Date().toISOString();
  refreshed = true;
  console.log('Patreon anahtarı yenilendi.');
}

async function api(path) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(path.startsWith('http') ? path : API + path, { headers: { Authorization: 'Bearer ' + access, 'User-Agent': 'SesliOda-Destek' } });
    if (r.status === 401 && !refreshed && env.CAN_SAVE_TOKENS === 'true') { await refreshToken(); continue; }
    if (!r.ok) throw new Error('Patreon ' + r.status + ' ' + path);
    return r.json();
  }
  throw new Error('Patreon yetki hatası');
}

async function fetchMembers() {
  if (fakeFile) return readJson(fakeFile, []);
  // Anahtarın süresi dolmadan önce (14 günde bir) kendiliğinden yenile
  // Yeni anahtarı GitHub'a kaydedecek izin (GH_PAT) varsa yenile; yoksa eski anahtarı bozmamak için dokunma
  if (env.CAN_SAVE_TOKENS === 'true' && (!state.lastRefresh || Date.now() - Date.parse(state.lastRefresh) > 14 * 864e5)) {
    try { await refreshToken(); } catch (e) { console.log('Uyarı:', e.message); }
  }
  const camps = await api('/campaigns');
  const id = camps.data && camps.data[0] && camps.data[0].id;
  if (!id) throw new Error('Kampanya bulunamadı');
  const fields = 'fields%5Bmember%5D=email,full_name,patron_status,campaign_lifetime_support_cents,currently_entitled_amount_cents';
  let url = `/campaigns/${id}/members?${fields}&page%5Bcount%5D=500`;
  const out = [];
  while (url) {
    const j = await api(url);
    for (const m of j.data || []) out.push(m.attributes || {});
    url = j.links && j.links.next ? j.links.next : null;
  }
  return out;
}

function levelFor(cents) {
  return cents >= 1000 ? 'gold' : cents >= 500 ? 'silver' : cents >= 200 ? 'bronze' : null;
}
const RANK = { bronze: 1, silver: 2, gold: 3 };
function shortName(full) {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  return (parts[0] + (parts.length > 1 ? ' ' + parts[parts.length - 1][0] + '.' : '')).slice(0, 40);
}

async function main() {
  const members = await fetchMembers();
  // Önceki liste: seviyeler kalıcıdır, asla düşmez
  const prevDoc = readJson(OUT, null);
  const pubHex = hex(await ed.getPublicKeyAsync(unhex(env.SIGN_KEY.trim())));
  const prev = prevDoc ? await openList(prevDoc, pubHex) : null;
  const items = new Map();
  if (prev) for (const [k, v] of prev.map) items.set(k, { k, l: v.l, g: false, n: v.l === 'gold' ? v.n : '' });

  for (const m of members) {
    if (!m.email) continue;
    const k = await pubFromSeed(await seedFromEmail(m.email));
    const l = levelFor(m.campaign_lifetime_support_cents || 0);
    const g = m.patron_status === 'active_patron' && (m.currently_entitled_amount_cents || 0) >= 300;
    const old = items.get(k) || { k, l: null, g: false, n: '' };
    const best = (RANK[l] || 0) > (RANK[old.l] || 0) ? l : old.l;
    const it = { k, l: best, g, n: '' };
    if (best === 'gold' || g) it.n = shortName(m.full_name) || old.n;
    if (it.l || it.g) items.set(k, it);
  }
  const list = [...items.values()].filter((i) => i.l || i.g).sort((a, b) => a.k.localeCompare(b.k))
    .map((i) => { const o = { k: i.k }; if (i.l) o.l = i.l; if (i.g) o.g = 1; if (i.n) o.n = i.n; return o; });
  const payload = JSON.stringify({ v: 1, updated: new Date().toISOString().slice(0, 10), items: list });
  if (prevDoc && prevDoc.payload === payload) { console.log('Değişiklik yok.'); }
  else {
    const sig = await signHex(env.SIGN_KEY.trim(), payload);
    fs.writeFileSync(OUT, JSON.stringify({ payload, sig }, null, 1) + '\n');
    console.log('Liste güncellendi:', list.length, 'destekçi.');
  }
  fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
}

main().catch((e) => { console.error('HATA:', e.message); process.exit(1); });
