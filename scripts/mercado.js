#!/usr/bin/env node
/** Análisis de mercado de herramientas (22-dic-2026). Consulta la API oficial de afiliados con muchas búsquedas del oficio y guarda
 *  TODOS los candidatos con sus datos en data/mercado/ultimo.json. NO publica nada en la tienda: la selección es un paso aparte.
 *  Credenciales solo por entorno: ALIEXPRESS_APP_KEY / ALIEXPRESS_APP_SECRET. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..'), cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/settings.json'), 'utf8'));
const KEY = process.env.ALIEXPRESS_APP_KEY, SEC = process.env.ALIEXPRESS_APP_SECRET, TRACK = cfg.afiliado.trackingId;
if (!KEY || !SEC) { console.error('Faltan credenciales'); process.exit(1); }
const B = { corte: ['japanese pull saw', 'ryoba saw', 'dozuki saw', 'wood chisel set', 'hand plane woodworking', 'spokeshave', 'wood carving knife set', 'marking knife woodworking', 'coping saw', 'flush cut saw'],
  afilado: ['sharpening stone whetstone', 'diamond sharpening plate', 'chisel honing guide', 'leather strop sharpening', 'rolling knife sharpener'],
  medicion: ['combination square', 'marking gauge woodworking', 'digital caliper', 'angle ruler woodworking', 'center finder', 'contour gauge', 'laser level', 'digital angle finder'],
  sujecion: ['quick release clamp', 'f clamp woodworking', 'corner clamp', 'bench vise', 'pocket hole jig', 'dowel jig', 'bench dog', 'pipe clamp', 'band clamp'],
  electricas: ['router bit set', 'forstner bit set', 'brad point drill bit', 'countersink drill bit', 'oscillating tool blades', 'random orbital sander', 'cordless screwdriver', 'sanding discs 125mm', 'hole saw', 'mini table saw', 'impact driver bit set', 'trim router'],
  taller: ['woodworking apron', 'tool bag', 'magnetic tool holder', 'wood glue brush', 'dust collection hose', 'pencil carpenter mechanical', 'safety glasses work', 'tool roll'] };
const espera = ms => new Promise(r => setTimeout(r, ms)), num = v => parseFloat(String(v ?? '').replace('%', '')) || 0;
async function api(method, extra) {
  const p = { method, app_key: KEY, sign_method: 'md5', timestamp: new Date(Date.now() + 288e5).toISOString().replace('T', ' ').slice(0, 19), format: 'json', v: '2.0', ...extra };
  p.sign = crypto.createHash('md5').update(SEC + Object.keys(p).sort().map(k => k + p[k]).join('') + SEC, 'utf8').digest('hex').toUpperCase();
  const r = await fetch('https://api-sg.aliexpress.com/sync', { method: 'POST', body: new URLSearchParams(p), signal: AbortSignal.timeout(20000) }); return r.json();
}
(async () => {
  const M = new Map(), errores = {}; let llamadas = 0;
  const tareas = Object.entries(B).flatMap(([cat, ks]) => ks.flatMap(kw => ['aliexpress.affiliate.hotproduct.query', 'aliexpress.affiliate.product.query'].map(m => [cat, kw, m])));
  async function obrero() {
    for (let t; (t = tareas.shift());) {
      const [cat, kw, m] = t;
      try {
        const r = await api(m, { keywords: kw, target_currency: 'EUR', target_language: 'ES', tracking_id: TRACK, page_size: '50', sort: 'LAST_VOLUME_DESC', ship_to_country: 'ES' }); llamadas++;
        if (r.error_response) { errores[r.error_response.code] = (errores[r.error_response.code] || 0) + 1; await espera(1200); continue; }
        const lista = r[m.replaceAll('.', '_') + '_response']?.resp_result?.result?.products?.product || [];
        for (const i of lista) {
          const precio = num(i.target_sale_price), com = Math.max(num(i.commission_rate), num(i.hot_product_commission_rate)), id = String(i.product_id); if (!precio || !i.promotion_link) continue;
          const v = M.get(id) || { id, cat, kws: [], titulo: i.product_title, tienda: i.shop_name || '', precio, antes: num(i.target_original_price), nota: +(num(i.evaluate_rate) / 20).toFixed(2), ventas: num(i.lastest_volume), com, comEur: +(precio * com / 100).toFixed(2), imagen: i.product_main_image_url, fotos: i.product_small_image_urls?.string || [], url: i.product_detail_url, afiliado: i.promotion_link, clase: i.second_level_category_name || '' };
          if (!v.kws.includes(kw)) v.kws.push(kw); M.set(id, v);
        }
      } catch (e) { errores[e.name] = (errores[e.name] || 0) + 1; }
      await espera(350);
    }
  }
  await Promise.all([obrero(), obrero(), obrero()]);
  // valor = demanda (con rendimiento decreciente) × comisión por venta × confianza en la nota
  const L = [...M.values()].map(v => ({ ...v, valor: +(Math.sqrt(v.ventas) * v.comEur * Math.max(0, (v.nota - 4) / .8)).toFixed(2) })).sort((a, b) => b.valor - a.valor);
  if (L.length < 50) { console.error('Muy pocos datos', L.length, errores); process.exit(1); }
  fs.mkdirSync(path.join(ROOT, 'data/mercado'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'data/mercado/ultimo.json'), JSON.stringify({ fecha: new Date().toISOString(), llamadas, errores, productos: L }, null, 1));
  console.log(`${L.length} productos, ${llamadas} consultas, errores ${JSON.stringify(errores)}`);
})();
