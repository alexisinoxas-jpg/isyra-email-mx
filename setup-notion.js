/**
 * Crea las 3 bases de datos del sistema en Notion y guarda sus IDs en el .env.
 *
 * Es idempotente: si el .env ya tiene los IDs, verifica que existan y no
 * recrea nada. Para rehacer una base, borra su línea del .env.
 *
 *   node setup-notion.js            → crea lo que falte
 *   node setup-notion.js --listar   → muestra páginas donde puede crearlas
 */
require('./lib/env');
const fs = require('fs');
const path = require('path');
const { notion, log } = require('./lib/notion');
const { S, COLOR_STATUS, VENTA, VALOR } = require('./config');

const ENV_PATH = path.join(__dirname, '.env');

const opciones = (pares) => ({
  options: pares.map(([name, color]) => (color ? { name, color } : { name })),
});

// ---------------------------------------------------------------------------
// Esquemas
// ---------------------------------------------------------------------------
const SCHEMA_FECHAS = {
  'Nombre': { title: {} },
  'Fecha': { date: {} },
  'Tipo': { select: opciones([
    ['Fecha fija', 'blue'], ['Fecha móvil', 'purple'], ['Evento comercial', 'orange'],
  ]) },
  'Días de calentamiento': { number: { format: 'number' } },
  'Tono sugerido': { rich_text: {} },
  'Admite descuento': { checkbox: {} },
  'Notas': { rich_text: {} },
  'Activa': { checkbox: {} },
};

const SCHEMA_COMPETENCIA = {
  'Asunto': { title: {} },
  'Marca': { select: opciones([]) },
  'Fecha recibido': { date: {} },
  'Preview text': { rich_text: {} },
  'Tipo detectado': { select: opciones([
    ['Venta', 'red'], ['Valor', 'green'], ['Lanzamiento', 'purple'],
    ['Recuperación', 'orange'], ['Otro', 'gray'],
  ]) },
  'Estructura detectada': { rich_text: {} },
  'Texto extraído': { rich_text: {} },
  'Imágenes': { rich_text: {} },
  'HTML crudo': { url: {} },
  'Útil': { checkbox: {} },
  'Aprendizaje': { rich_text: {} },
  // Identificador del correo original: evita guardar dos veces el mismo
  'Message-ID': { rich_text: {} },
};

function schemaEmails(dbFechasId) {
  return {
    'Nombre': { title: {} },
    'Fecha y hora': { date: {} },
    'Tipo': { select: opciones([[VENTA, 'red'], [VALOR, 'green']]) },
    'Objetivo': { rich_text: {} },
    'Asunto': { rich_text: {} },
    'Sub-asunto': { rich_text: {} },
    'Texto': { rich_text: {} },
    'CTA texto': { rich_text: {} },
    'URL destino': { url: {} },
    'Producto': { select: opciones([]) },
    'Efeméride': { relation: { database_id: dbFechasId, single_property: {} } },
    'Estructura usada': { select: opciones([]) },
    'Ángulo': { select: opciones([]) },
    'Status': { select: opciones(Object.values(S).map(n => [n, COLOR_STATUS[n] || 'default'])) },
    'Variante elegida': { select: opciones([['A', 'blue'], ['B', 'purple'], ['C', 'pink']]) },
    // JSON con las URLs de las 3 variantes generadas; lo escribe y lee el robot
    'Variantes': { rich_text: {} },
    'URL Drive': { url: {} },
    'URL imagen Klaviyo': { url: {} },
    'HTML': { url: {} },
    'Feedback texto': { rich_text: {} },
    'Feedback imagen': { rich_text: {} },
    'Intentos texto': { number: { format: 'number' } },
    'Intentos imagen': { number: { format: 'number' } },
    'ID campaña Klaviyo': { rich_text: {} },
    'Aperturas %': { number: { format: 'percent' } },
    'Clics %': { number: { format: 'percent' } },
    'Ventas': { number: { format: 'number' } },
    'Ingresos': { number: { format: 'mexican_peso' } },
    'Bajas %': { number: { format: 'percent' } },
    'Métricas actualizadas': { date: {} },
  };
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
async function paginasDisponibles() {
  const r = await notion('/search', 'POST', {
    filter: { property: 'object', value: 'page' },
    page_size: 100,
  });
  return r.results
    .map(p => {
      const propTitulo = Object.values(p.properties || {}).find(v => v.type === 'title');
      const nombre = (propTitulo?.title || []).map(t => t.plain_text).join('') || '(sin título)';
      return { id: p.id, nombre, url: p.url };
    })
    .filter(p => p.nombre !== '(sin título)');
}

async function existe(dbId) {
  if (!dbId) return false;
  try { await notion(`/databases/${dbId}`); return true; } catch { return false; }
}

function guardarEnEnv(clave, valor) {
  let contenido = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
  const re = new RegExp(`^${clave}=.*$`, 'm');
  if (re.test(contenido)) contenido = contenido.replace(re, `${clave}=${valor}`);
  else contenido = contenido.replace(/\s*$/, '\n') + `${clave}=${valor}\n`;
  fs.writeFileSync(ENV_PATH, contenido.replace(/^\n/, ''), 'utf8');
  process.env[clave] = valor;
}

async function crearDB(parentPageId, titulo, icono, properties) {
  const r = await notion('/databases', 'POST', {
    parent: { type: 'page_id', page_id: parentPageId },
    icon: { type: 'emoji', emoji: icono },
    title: [{ text: { content: titulo } }],
    properties,
  });
  return r;
}

// ---------------------------------------------------------------------------
async function main() {
  if (!process.env.NOTION_TOKEN) {
    console.error('Falta NOTION_TOKEN. Copiá el de isyra-decision-loop/.env al .env de este proyecto.');
    process.exit(1);
  }

  if (process.argv.includes('--listar')) {
    const paginas = await paginasDisponibles();
    log('\nPáginas de Notion donde puedo crear las bases:\n');
    for (const p of paginas) log(`  ${p.id}  ${p.nombre}`);
    log('\nElegí una y ponela en el .env como:  NOTION_PARENT_PAGE_ID=<id>\n');
    return;
  }

  const parent = process.env.NOTION_PARENT_PAGE_ID;
  if (!parent) {
    console.error(
      'Falta NOTION_PARENT_PAGE_ID en el .env — es la página de Notion donde van a vivir las bases.\n' +
      'Corré  node setup-notion.js --listar  para ver las opciones disponibles.'
    );
    process.exit(1);
  }

  // 1. Calendario estacional (primero: las otras lo referencian)
  let dbFechas = process.env.NOTION_DB_FECHAS;
  if (await existe(dbFechas)) {
    log(`✓ DB Fechas ya existe (${dbFechas})`);
  } else {
    const r = await crearDB(parent, 'Calendario Estacional México', '🗓️', SCHEMA_FECHAS);
    dbFechas = r.id;
    guardarEnEnv('NOTION_DB_FECHAS', dbFechas);
    log(`✓ Creada DB Fechas → ${r.url}`);
  }

  // 2. Biblioteca de competencia
  let dbComp = process.env.NOTION_DB_COMPETENCIA;
  if (await existe(dbComp)) {
    log(`✓ DB Competencia ya existe (${dbComp})`);
  } else {
    const r = await crearDB(parent, 'Biblioteca Competencia', '📚', SCHEMA_COMPETENCIA);
    dbComp = r.id;
    guardarEnEnv('NOTION_DB_COMPETENCIA', dbComp);
    log(`✓ Creada DB Competencia → ${r.url}`);
  }

  // 3. Calendario de emails
  let dbEmails = process.env.NOTION_DB_EMAILS;
  if (await existe(dbEmails)) {
    log(`✓ DB Emails ya existe (${dbEmails})`);
  } else {
    const r = await crearDB(parent, 'Calendario de Emails MX', '📧', schemaEmails(dbFechas));
    dbEmails = r.id;
    guardarEnEnv('NOTION_DB_EMAILS', dbEmails);
    log(`✓ Creada DB Emails → ${r.url}`);
  }

  log('\nListo. Los IDs quedaron guardados en el .env.');
  log('Siguiente paso:  node seed-fechas.js   (carga el calendario mexicano del año)\n');
}

main().catch(e => { console.error('\n✗', e.message, '\n'); process.exit(1); });
