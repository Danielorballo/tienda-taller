#!/usr/bin/env node
/** Solo consulta: por cada producto de la tienda, los precios que da la API y si el vendedor tiene vídeo. No cambia nada. */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), D = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/products.json'), 'utf8')), T = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/settings.json'), 'utf8')).afiliado.trackingId, K = process.env.ALIEXPRESS_APP_KEY, S = process.env.ALIEXPRESS_APP_SECRET;
(async () => {
  const ids = D.productos.filter(p => p.ali), out = [];
  for (let i = 0; i < ids.length; i += 20) for (let n = 0; n < 5; n++) {
    await new Promise(z => setTimeout(z, 1500 + n * 2500));
    const p = { method: 'aliexpress.affiliate.productdetail.get', app_key: K, sign_method: 'md5', timestamp: new Date(Date.now() + 288e5).toISOString().replace('T', ' ').slice(0, 19), format: 'json', v: '2.0', product_ids: ids.slice(i, i + 20).map(x => x.ali).join(','), target_currency: 'EUR', target_language: 'ES', country: 'ES', tracking_id: T };
    p.sign = crypto.createHash('md5').update(S + Object.keys(p).sort().map(k => k + p[k]).join('') + S, 'utf8').digest('hex').toUpperCase();
    const r = await (await fetch('https://api-sg.aliexpress.com/sync', { method: 'POST', body: new URLSearchParams(p), signal: AbortSignal.timeout(20000) })).json();
    if (r.error_response) { console.log('API', r.error_response.code); continue; }
    out.push(...(r.aliexpress_affiliate_productdetail_get_response?.resp_result?.result?.products?.product || [])); break;
  }
  for (const x of out) { const p = ids.find(y => y.ali === String(x.product_id)); console.log('DATO ' + JSON.stringify({ id: p?.id, venta: x.target_sale_price, app: x.target_app_sale_price, original: x.target_original_price, nota: x.evaluate_rate, ventas: x.lastest_volume, comision: x.commission_rate, video: !!x.product_video_url })); }
})();
