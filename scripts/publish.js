#!/usr/bin/env node
/**
 * Publicador automático del pack del día (generado por make-posts.js).
 *
 * Redes con publicación 100% automática (si hay credenciales en el entorno):
 *   X          → X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET
 *   Facebook   → FB_PAGE_ID, FB_PAGE_TOKEN            (página, no perfil)
 *   Instagram  → IG_USER_ID, FB_PAGE_TOKEN + SOCIAL_IMAGE_BASE (URL pública base
 *                donde queda el PNG, p.ej. https://raw.githubusercontent.com/USER/tienda-taller/main)
 *
 * TikTok y YouTube requieren vídeo + aprobación de API: el pack queda listo en
 * social/out/<fecha>/ para subirlo a mano (fase 2: API oficial cuando aprueben la app).
 *
 * Sin credenciales de una red: la salta con aviso, nunca rompe.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');

const ROOT = path.join(__dirname, '..');
const state = JSON.parse(fs.readFileSync(path.join(ROOT, 'social', 'state.json'), 'utf8'));
const OUT = path.join(ROOT, state.ultimo.dir);
const leer = red => fs.readFileSync(path.join(OUT, `${red}.txt`), 'utf8');

function pedir(url, { method = 'POST', headers = {}, body = '' } = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method, headers, timeout: 20000 }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => resolve({ status: res.statusCode, body: buf }));
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.end(body);
  });
}

// ---------- X (OAuth 1.0a firmado a mano, cero dependencias) ----------
async function publicarX() {
  const { X_API_KEY: ck, X_API_SECRET: cs, X_ACCESS_TOKEN: at, X_ACCESS_SECRET: as } = process.env;
  if (!ck || !cs || !at || !as) return console.log('⏭️ X: sin credenciales (X_API_KEY…). Saltada.');
  const url = 'https://api.x.com/2/tweets';
  const oauth = {
    oauth_consumer_key: ck,
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: at,
    oauth_version: '1.0',
  };
  const enc = encodeURIComponent;
  const paramStr = Object.keys(oauth).sort().map(k => `${enc(k)}=${enc(oauth[k])}`).join('&');
  const base = `POST&${enc(url)}&${enc(paramStr)}`;
  oauth.oauth_signature = crypto.createHmac('sha1', `${enc(cs)}&${enc(as)}`).update(base).digest('base64');
  const authHeader = 'OAuth ' + Object.keys(oauth).sort().map(k => `${enc(k)}="${enc(oauth[k])}"`).join(', ');
  const r = await pedir(url, {
    headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: leer('x') }),
  });
  console.log(r.status === 201 ? '✅ X: publicado.' : `❌ X: ${r.status} ${r.body.slice(0, 300)}`);
}

// ---------- Facebook (página) ----------
async function publicarFacebook() {
  const { FB_PAGE_ID: id, FB_PAGE_TOKEN: token } = process.env;
  if (!id || !token) return console.log('⏭️ Facebook: sin credenciales (FB_PAGE_ID/FB_PAGE_TOKEN). Saltada.');
  const body = new URLSearchParams({ message: leer('facebook'), link: state.ultimo.urlFicha, access_token: token }).toString();
  const r = await pedir(`https://graph.facebook.com/v21.0/${id}/feed`, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
  });
  console.log(r.status === 200 ? '✅ Facebook: publicado.' : `❌ Facebook: ${r.status} ${r.body.slice(0, 300)}`);
}

// ---------- Instagram (API de Instagram con login de Instagram; imagen en URL pública) ----------
// 15-dic-2026: Instagram pasa a la API de Facebook (graph.facebook.com) con el token de un usuario del
// sistema del Business Manager, que no caduca. Con «Instagram Login» (graph.instagram.com) el token caduca
// a los 60 días: así se quedó muerto el 6-sep. IG_USER_ID = instagram_business_account de la página.
const IG_API = (process.env.IG_API_BASE || 'https://graph.facebook.com/v21.0').replace(/\/$/, '');

async function publicarInstagram() {
  const { IG_USER_ID: id, IG_ACCESS_TOKEN: token, SOCIAL_IMAGE_BASE: base } = process.env;
  if (!id || !token) return console.log('⏭️ Instagram: sin credenciales (IG_USER_ID/IG_ACCESS_TOKEN). Saltada.');
  const imagen = fs.existsSync(path.join(OUT, 'foto-ia.png')) ? 'foto-ia.png' : 'card-cuadrada.png';
  if (!fs.existsSync(path.join(OUT, imagen))) return console.log('⏭️ Instagram: no hay imagen del día.');
  if (!base) return console.log('⏭️ Instagram: falta SOCIAL_IMAGE_BASE (URL pública base del repo para servir el PNG).');
  const imageUrl = `${base.replace(/\/$/, '')}/${state.ultimo.dir}/${imagen}`;
  const crear = await pedir(`${IG_API}/${id}/media`, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ image_url: imageUrl, caption: leer('instagram'), access_token: token }).toString(),
  });
  const creationId = JSON.parse(crear.body || '{}').id;
  if (!creationId) return console.log(`❌ Instagram (contenedor): ${crear.status} ${crear.body.slice(0, 300)}`);
  // esperar a que el contenedor procese la imagen (hasta ~60s)
  for (let i = 0; i < 12; i++) {
    const st = await pedir(`${IG_API}/${creationId}?fields=status_code&access_token=${encodeURIComponent(token)}`, { method: 'GET' });
    const status = JSON.parse(st.body || '{}').status_code;
    if (status === 'FINISHED') break;
    if (status === 'ERROR') return console.log(`❌ Instagram: el contenedor falló al procesar la imagen: ${st.body.slice(0, 200)}`);
    await new Promise(r => setTimeout(r, 5000));
  }
  const pub = await pedir(`${IG_API}/${id}/media_publish`, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ creation_id: creationId, access_token: token }).toString(),
  });
  console.log(pub.status === 200 ? '✅ Instagram: publicado.' : `❌ Instagram: ${pub.status} ${pub.body.slice(0, 300)}`);
}

// 15-dic-2026: antes la acción salía «success» aunque fallaran TODAS las redes (tokens de Meta caducados
// desde el 6-sep y X sin créditos: 3 meses sin publicar sin que nadie se enterara). Ahora, si ninguna red
// publica, la acción termina en ERROR (GitHub avisa por correo).
let ok = 0, fallos = 0;
for (const m of ['log', 'error']) {
  const orig = console[m].bind(console);
  console[m] = (...a) => { const s = String(a[0] ?? ''); if (s.startsWith('✅')) ok++; if (s.startsWith('❌')) fallos++; orig(...a); };
}

(async () => {
  console.log(`📣 Publicando pack del ${state.ultimo.fecha} — producto ${state.ultimo.productoId}`);
  // X retirado el 15-dic-2026 (decisión de Daniel): sin créditos y poco valor para la tienda; volver a probar
  // un mes con 10 $ cuando las métricas de IG/FB digan que las fichas reciben visitas.
  await publicarFacebook().catch(e => console.error('❌ Facebook:', e.message));
  await publicarInstagram().catch(e => console.error('❌ Instagram:', e.message));
  console.log('📦 TikTok y YouTube: pack listo en ' + state.ultimo.dir + ' (guion + caption + tarjeta vertical). Subida manual hasta aprobar sus APIs.');
  if (fallos && !ok) { console.error(`🚨 Ninguna red ha publicado (${fallos} fallos): revisar tokens/créditos.`); process.exitCode = 1; }
})();
