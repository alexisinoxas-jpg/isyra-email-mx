require('./env');

/**
 * Catálogo de productos de la tienda de México.
 * Se usa para que el generador escriba sobre productos que existen de verdad,
 * con su precio y su URL correcta, en vez de inventarlos.
 */

const VERSION = process.env.SHOPIFY_API_VERSION || '2024-10';

function dominio() {
  const d = process.env.SHOPIFY_MX_DOMAIN;
  if (!d) throw new Error('Falta SHOPIFY_MX_DOMAIN en el .env (sale de soporte-clientes).');
  return d.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

async function api(ruta) {
  const r = await fetch(`https://${dominio()}/admin/api/${VERSION}/${ruta}`, {
    headers: { 'X-Shopify-Access-Token': process.env.SHOPIFY_MX_TOKEN },
  });
  if (!r.ok) throw new Error(`Shopify ${r.status} en ${ruta}`);
  return r.json();
}

// El dominio de la API es el *.myshopify.com interno; los enlaces del correo
// tienen que apuntar al dominio público de la tienda (isyra.com.mx), que sale
// de shop.json. Se cachea porque no cambia entre corridas.
let dominioPublico;
async function tiendaUrl() {
  if (process.env.SHOPIFY_MX_TIENDA_URL) return process.env.SHOPIFY_MX_TIENDA_URL.replace(/\/$/, '');
  if (!dominioPublico) {
    const j = await api('shop.json');
    dominioPublico = j.shop?.domain || dominio();
  }
  return `https://${dominioPublico}`;
}

/** Productos activos, con precio, URL pública e imagen principal. */
async function productos() {
  const [j, tienda] = await Promise.all([
    api('products.json?status=active&limit=250'),
    tiendaUrl(),
  ]);

  return (j.products || []).map(p => {
    const variantes = p.variants || [];
    const precios = variantes.map(v => Number(v.price)).filter(n => !isNaN(n));
    return {
      id: p.id,
      titulo: p.title,
      handle: p.handle,
      // Algunos handles traen ™ o emoji: hay que codificarlos o el enlace se rompe
      url: `${tienda}/products/${encodeURIComponent(p.handle)}`,
      tipo: p.product_type,
      etiquetas: (p.tags || '').split(',').map(t => t.trim()).filter(Boolean),
      precio: precios.length ? Math.min(...precios) : null,
      descripcion: (p.body_html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600),
      imagen: p.image?.src || (p.images || [])[0]?.src || null,
      imagenes: (p.images || []).map(i => i.src),
      disponible: variantes.some(v => v.inventory_quantity > 0 || v.inventory_management === null),
    };
  });
}

/** Versión compacta para meter en el prompt sin gastar medio contexto. */
async function catalogoParaPrompt() {
  const todos = await productos();
  return todos
    .filter(p => p.disponible)
    .map(p => ({
      titulo: p.titulo,
      url: p.url,
      precio: p.precio,
      resumen: p.descripcion.slice(0, 240),
    }));
}

/** Busca un producto por título aproximado (lo que devolvió Claude). */
async function buscar(titulo, cache) {
  const lista = cache || await productos();
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const objetivo = norm(titulo);
  return lista.find(p => norm(p.titulo) === objetivo)
      || lista.find(p => norm(p.titulo).includes(objetivo) || objetivo.includes(norm(p.titulo)))
      || null;
}

module.exports = { productos, catalogoParaPrompt, buscar };
