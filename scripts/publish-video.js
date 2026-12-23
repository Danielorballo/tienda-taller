#!/usr/bin/env node
/**
 * Publica UN vídeo ya aprobado por Daniel en Instagram (reel) y Facebook (página). Solo a mano, nunca programado.
 *   node scripts/publish-video.js <id> comprueba|instagram|facebook|ambas
 * Lee social/videos/<id>.mp4 y <id>.json (textos). «comprueba» no publica nada.
 */
const fs = require('fs'), path = require('path');
const [id, modo = 'comprueba'] = process.argv.slice(2);
if (!/^[a-z0-9-]+$/.test(id || '')) throw new Error('id no válido');
const base = path.join(__dirname, '..', 'social', 'videos', id), F = JSON.parse(fs.readFileSync(base + '.json', 'utf8')), V = fs.readFileSync(base + '.mp4');
const G = 'https://graph.facebook.com/v21.0', E = Object.fromEntries(['FB_PAGE_ID', 'FB_PAGE_TOKEN', 'IG_USER_ID', 'IG_ACCESS_TOKEN'].map(k => [k, (process.env[k] || '').replace(/[\uFEFF\u200B\s]/g, '')]));   // 23-dic: la clave de Facebook está guardada con un BOM delante
async function api(url, opc) { const r = await fetch(url, opc), j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(`${r.status} ${JSON.stringify(j.error || j).slice(0, 400)}`); return j; }
const get = (ruta, campos, t) => api(`${G}/${ruta}?fields=${campos}`, { headers: { Authorization: `Bearer ${t}` } });
const post = (ruta, datos, t) => api(`${G}/${ruta}`, { method: 'POST', headers: { Authorization: `Bearer ${t}` }, body: new URLSearchParams(datos) });
// La cuenta de Instagram se resuelve desde la página de Facebook a la que está vinculada; así vale una sola clave
async function cuentaIG() {
  const p = await get(E.FB_PAGE_ID, 'instagram_business_account', E.FB_PAGE_TOKEN).catch(e => { console.log('  (vía página:', e.message.slice(0, 200) + ')'); return {}; });
  if (p.instagram_business_account) { E.IG_USER_ID = p.instagram_business_account.id; E.IG_ACCESS_TOKEN = E.FB_PAGE_TOKEN; console.log('  Instagram: por la página vinculada'); }
}
const cada = (n, f) => f().catch(e => { process.exitCode = 1; console.error(`❌ ${n}: ${e.message}`); });
async function comprueba() {
  await cada('Instagram', async () => {
  await cuentaIG();
  const ig = await get(E.IG_USER_ID, 'username,website,biography,media_count', E.IG_ACCESS_TOKEN); console.log('Instagram:', ig.username, '· enlace:', ig.website || '(ninguno)', '· publicaciones:', ig.media_count, '· bio:', ig.biography);
  const u = await get(`${E.IG_USER_ID}/media`, 'caption,timestamp,permalink&limit=3', E.IG_ACCESS_TOKEN); for (const m of u.data) console.log('  ', m.timestamp, m.permalink, (m.caption || '').slice(0, 60).replace(/\n/g, ' '));
  });
  await cada('Facebook', async () => {
  const perm = await get('me', 'id,name', E.FB_PAGE_TOKEN); console.log('  clave de:', perm.name);
  const fb = await get(E.FB_PAGE_ID, 'name,link,website', E.FB_PAGE_TOKEN); console.log('Facebook:', fb.name, fb.link, '· web:', fb.website || '(ninguna)');
  });
  console.log('Vídeo:', (V.length / 1e6).toFixed(1), 'MB · texto IG', F.instagram.length, 'caracteres');
}
async function instagram() {
  await cuentaIG();
  const c = await post(`${E.IG_USER_ID}/media`, { media_type: 'REELS', upload_type: 'resumable', caption: F.instagram, share_to_feed: 'true', thumb_offset: String(F.portada_ms || 0) }, E.IG_ACCESS_TOKEN);
  await api(c.uri || `https://rupload.facebook.com/ig-api-upload/v21.0/${c.id}`, { method: 'POST', headers: { Authorization: `OAuth ${E.IG_ACCESS_TOKEN}`, offset: '0', file_size: String(V.length) }, body: V });
  let s; for (let i = 0; i < 60; i++) { s = await get(c.id, 'status_code,status', E.IG_ACCESS_TOKEN); if (s.status_code === 'FINISHED') break; if (s.status_code === 'ERROR') throw new Error(s.status); await new Promise(r => setTimeout(r, 5000)); }
  if (s.status_code !== 'FINISHED') throw new Error('Instagram no terminó de procesar el vídeo; no publicado');
  const p = await post(`${E.IG_USER_ID}/media_publish`, { creation_id: c.id }, E.IG_ACCESS_TOKEN); console.log('✅ Instagram publicado:', p.id); console.log((await get(p.id, 'permalink', E.IG_ACCESS_TOKEN)).permalink);
}
async function facebook() {
  const f = new FormData(); f.set('description', F.facebook); f.set('source', new Blob([V], { type: 'video/mp4' }), id + '.mp4');
  const p = await api(`https://graph-video.facebook.com/v21.0/${E.FB_PAGE_ID}/videos`, { method: 'POST', headers: { Authorization: `Bearer ${E.FB_PAGE_TOKEN}` }, body: f }); console.log('✅ Facebook publicado:', p.id);
  await new Promise(r => setTimeout(r, 20000)); console.log('https://www.facebook.com' + (await get(p.id, 'permalink_url', E.FB_PAGE_TOKEN)).permalink_url);
}
(async () => {
  let mal = 0; const pasos = { comprueba: [comprueba], instagram: [instagram], facebook: [facebook], ambas: [instagram, facebook] }[modo]; if (!pasos) throw new Error('modo no válido');
  for (const p of pasos) await p().catch(e => { mal++; console.error(`❌ ${p.name}: ${e.message}`); }); if (mal) process.exitCode = 1;
})();
