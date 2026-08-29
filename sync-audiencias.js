/**
 * Pone en Notion las audiencias que existen en Klaviyo, como opciones de las
 * columnas "Enviar a" y "No enviar a".
 *
 * Así podés decidir por correo a quién va y a quién no, sin salir de Notion, y
 * sin tener que acordarte de identificadores raros: elegís por nombre.
 *
 * Corré esto cada vez que crees una lista o segmento nuevo en Klaviyo.
 *
 *   node sync-audiencias.js
 *   node sync-audiencias.js --ver   → solo muestra qué haría
 */
require('./lib/env');

const { DB, S, COLOR_STATUS } = require('./config');
const { notion, log } = require('./lib/notion');
const klaviyo = require('./lib/klaviyo');

const SOLO_VER = process.argv.includes('--ver');

// Notion no admite comas en el nombre de una opción de select.
const limpiar = n => String(n).replace(/,/g, ' ').slice(0, 100);

async function main() {
  if (!DB.emails) {
    console.error('Falta NOTION_DB_EMAILS. Corré primero: node setup-notion.js');
    process.exit(1);
  }

  const disponibles = await klaviyo.audiencias();
  log(`\n${disponibles.length} audiencias en Klaviyo:\n`);
  for (const a of disponibles) log(`  ${a.clase.padEnd(9)} ${a.nombre}`);

  const opciones = disponibles.map(a => ({ name: limpiar(a.nombre) }));

  const db = await notion(`/databases/${DB.emails}`);
  const yaExiste = p => !!db.properties[p];

  // Las opciones del Status se amplían con el nuevo estado de ajuste
  const opcionesStatus = Object.values(S).map(n => ({
    name: n, color: COLOR_STATUS[n] || 'default',
  }));

  const cambios = {
    'Enviar a': { multi_select: { options: opciones } },
    'No enviar a': { multi_select: { options: opciones } },
    'Feedback general': { rich_text: {} },
    'Status': { select: { options: opcionesStatus } },
  };

  log('\nColumnas a crear o actualizar:');
  for (const [nombre] of Object.entries(cambios)) {
    log(`  ${yaExiste(nombre) ? 'actualizar' : 'crear    '}  ${nombre}`);
  }

  if (SOLO_VER) { log('\n(--ver: no cambié nada)\n'); return; }

  await notion(`/databases/${DB.emails}`, 'PATCH', { properties: cambios });
  log('\n✓ Listo. En cada correo ya podés elegir a quién enviar y a quién no.\n');
}

main().catch(e => { console.error('\n✗', e.message, '\n'); process.exit(1); });
