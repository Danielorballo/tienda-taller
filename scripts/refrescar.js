#!/usr/bin/env node
/** Antes de cada publicación diaria: precio, nota y ventas al día de la selección. Si un producto desaparece o baja de 4,5, no se muestra ese día.
 *  Si la API falla o responde a medias, NO toca nada (se publica con los últimos datos buenos). */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), F = path.join(__dirname, '../data/products.json');
const D = JSON.parse(fs.readFileSync(F, 'utf8')), T = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/settings.json'), 'utf8')).afiliado.trackingId, K = process.env.ALIEXPRESS_APP_KEY, S = process.env.ALIEXPRESS_APP_SECRET;
const num = v => parseFloat(String(v ?? '').replace('%', '')) || 0;
(async () => {
  if (!K || !S) return console.log('Sin credenciales: se publica con los datos guardados');
  const ids = D.productos.map(p => p.ali).filter(Boolean), V = new Map();
  for (let i = 0; i < ids.length; i += 20) {
    let r;
    for (let n = 0; n < 5; n++) {               // la API corta si se pregunta muy seguido: esperar y repetir
      await new Promise(z => setTimeout(z, 1500 + n * 2500));
      const p = { method: 'aliexpress.affiliate.productdetail.get', app_key: K, sign_method: 'md5', timestamp: new Date(Date.now() + 288e5).toISOString().replace('T', ' ').slice(0, 19), format: 'json', v: '2.0', product_ids: ids.slice(i, i + 20).join(','), target_currency: 'EUR', target_language: 'ES', tracking_id: T, country: 'ES' };
    p.sign = crypto.createHash('md5').update(S + Object.keys(p).sort().map(k => k + p[k]).join('') + S, 'utf8').digest('hex').toUpperCase();
    r = await (await fetch('https://api-sg.aliexpress.com/sync', { method: 'POST', body: new URLSearchParams(p), signal: AbortSignal.timeout(20000) })).json();
      if (r.error_response?.code !== 'ApiCallLimit') break;
    }
    if (r.error_response) throw new Error('API ' + r.error_response.code);
    for (const x of r.aliexpress_affiliate_productdetail_get_response?.resp_result?.result?.products?.product || []) V.set(String(x.product_id), x);
  }
  if (V.size < ids.length * .7) return console.log(`Respuesta incompleta (${V.size}/${ids.length}): no se toca nada`);
  let cambios = 0; const fuera = [];
  D.productos = D.productos.filter(p => {
    const x = V.get(p.ali), pr = num(x?.target_sale_price), nota = num(x?.evaluate_rate) / 20; if (!x || !pr || (nota && nota < 4.5)) { fuera.push(p.titulo); return false; }
    const n = pr.toFixed(2).replace('.', ',') + ' €'; if (n !== p.precio) cambios++; p.precio = n; if (nota) p.valoracion = Math.round(nota * 10) / 10; if (x.lastest_volume != null) p.ventas = num(x.lastest_volume); if (x.promotion_link) p.affiliateUrl = x.promotion_link; return true;
  });
  fs.writeFileSync(F, JSON.stringify(D, null, 2)); console.log(`${D.productos.length} al día, ${cambios} precios cambiados, fuera hoy: ${fuera.join(', ') || 'ninguno'}`);
})().catch(e => console.log('Refresco omitido:', e.message));
