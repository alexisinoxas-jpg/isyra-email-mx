/**
 * Conecta Klaviyo: te muestra tus listas y segmentos para elegir a quién enviar,
 * y sube el logo de ISYRA a la biblioteca para usarlo en los correos.
 *
 *   node klaviyo-setup.js                  → muestra listas, segmentos y remitentes
 *   node klaviyo-setup.js --lista <id>     → guarda esa lista en el .env
 *   node klaviyo-setup.js --logo ruta.png  → sube el logo y guarda su URL en el .env
 */
require('./lib/env');
const fs = require('fs');
const path = require('path');

const klaviyo = require('./lib/klaviyo');
const { KLAVIYO } = require('./config');

const ENV_PATH = path.join(__dirname, '.env');
const args = process.argv.slice(2);
const valor = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const log = (...a) => console.log(...a);

function guardar(clave, v) {
  let c = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
  const re = new RegExp(`^${clave}=.*$`, 'm');
  c = re.test(c) ? c.replace(re, `${clave}=${v}`) : c.replace(/\s*$/, '\n') + `${clave}=${v}\n`;
  fs.writeFileSync(ENV_PATH, c.replace(/^\n/, ''), 'utf8');
  process.env[clave] = v;
  log(`✓ ${clave} guardado en el .env`);
}

async function main() {
  const rutaLogo = valor('--logo');
  if (rutaLogo) {
    if (!fs.existsSync(rutaLogo)) { console.error(`No encuentro ${rutaLogo}`); process.exit(1); }
    const buffer = fs.readFileSync(rutaLogo);
    const mime = rutaLogo.toLowerCase().endsWith('.jpg') || rutaLogo.toLowerCase().endsWith('.jpeg')
      ? 'image/jpeg' : 'image/png';
    log(`Subiendo ${path.basename(rutaLogo)} (${Math.round(buffer.length / 1024)} KB)...`);
    const { url } = await klaviyo.subirImagen(buffer, 'logo-isyra', mime);
    log(`   ${url}`);
    guardar('ISYRA_LOGO_URL', url);
    return;
  }

  const idLista = valor('--lista');
  if (idLista) { guardar('KLAVIYO_LIST_ID', idLista); return; }

  const cuenta = await klaviyo.cuenta();
  log(`\nCuenta: ${cuenta.contact_information?.organization_name || '(sin nombre)'}`);
  log(`Zona horaria: ${cuenta.timezone || '—'} · Moneda: ${cuenta.preferred_currency || '—'}\n`);

  const [listas, segmentos, metricas] = await Promise.all([
    klaviyo.listas(), klaviyo.segmentos(), klaviyo.metricas(),
  ]);

  log('LISTAS');
  for (const l of listas) log(`  ${l.id}   ${l.nombre}`);
  log('\nSEGMENTOS');
  for (const s of segmentos) log(`  ${s.id}   ${s.nombre}`);

  const conversion = metricas.find(m => /placed order/i.test(m.nombre || ''));
  log(`\nMÉTRICA DE CONVERSIÓN\n  ${conversion ? `${conversion.id}   ${conversion.nombre}` : 'no encontré "Placed Order"'}`);

  const remitentes = cuenta.contact_information?.default_sender_email;
  log(`\nREMITENTE POR DEFECTO\n  ${remitentes || '(configuralo en Klaviyo > Settings > Account)'}`);

  log('\nSiguientes pasos:');
  log('  1. Elegí a quién enviar:   node klaviyo-setup.js --lista <id de arriba>');
  log('  2. Subí el logo:           node klaviyo-setup.js --logo C:/ruta/logo.png');
  log(`  3. Poné el remitente en el .env:  KLAVIYO_FROM_EMAIL=${remitentes || 'hola@isyra.com.mx'}`);
  if (conversion && !KLAVIYO.metricaConversion) {
    log(`  4. Y la métrica de ventas:        KLAVIYO_CONVERSION_METRIC_ID=${conversion.id}`);
  }
  log('');
}

main().catch(e => { console.error('\n✗', e.message, '\n'); process.exit(1); });
