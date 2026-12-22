#!/usr/bin/env node
/** Pone en la tienda SOLO la selección (data/seleccion.json) con precio, nota y ventas del último análisis (data/mercado/ultimo.json). */
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..'), L = f => JSON.parse(fs.readFileSync(path.join(R, f), 'utf8'));
const M = new Map(L('data/mercado/ultimo.json').productos.map(p => [p.id, p])), D = L('data/products.json'), S = L('data/seleccion.json'), eur = v => v.toFixed(2).replace('.', ',') + ' €';
const slug = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60), fuera = [];
D.productos = S.flatMap(([id, categoria, titulo, veredicto, pros, contras]) => { const p = M.get(id); if (!p || p.nota < 4.6) { fuera.push(titulo); return []; } return [{ id: slug(titulo), ali: id, categoria, titulo, tituloReal: p.titulo, precio: eur(p.precio), precioAntes: '', valoracion: Math.round(p.nota * 10) / 10, ventas: p.ventas, imagen: p.imagen, urlProducto: p.url, affiliateUrl: p.afiliado, veredicto, pros, contras, tendencia: false, origen: 'seleccion' }]; });
if (D.productos.length < 15) { console.error('Selección demasiado corta', fuera); process.exit(1); }
fs.writeFileSync(path.join(R, 'data/products.json'), JSON.stringify(D, null, 2)); console.log(D.productos.length, 'productos; fuera:', fuera);
