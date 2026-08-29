/**
 * Lee el buzón de Gmail donde estás suscrito a los competidores, analiza cada
 * correo nuevo y lo guarda en la Biblioteca Competencia de Notion.
 *
 * Guarda asunto, preview, estructura de bloques, texto e imágenes. El HTML
 * crudo va a Drive. Vos marcás "Útil" en los que valgan la pena: solo esos
 * alimentan al generador.
 *
 *   node ingesta-competencia.js
 *   node ingesta-competencia.js --dias 14   → cuánto hacia atrás mirar (por defecto 3)
 *   node ingesta-competencia.js --dry-run
 */
require('./lib/env');

const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');

const { DB } = require('./config');
const N = require('./lib/notion');
const { queryAll, createPage, log, rich } = N;
const drive = require('./lib/drive');
const { json } = require('./lib/ia');

const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const DIAS = Number(args[args.indexOf('--dias') + 1]) || 3;

const MESES = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['tipo', 'estructura', 'aprendizaje'],
  properties: {
    tipo: { type: 'string', enum: ['Venta', 'Valor', 'Lanzamiento', 'Recuperación', 'Otro'] },
    estructura: {
      type: 'string',
      description: 'Los bloques del correo en orden, uno por línea, con una descripción corta de cada uno.',
    },
    aprendizaje: {
      type: 'string',
      description: 'Qué hace bien o mal este correo y qué se podría robar de él. Dos o tres frases.',
    },
  },
};

// Remitentes que no son competencia: avisos de la propia cuenta, servicios.
// Guardarlos gastaría una llamada a Claude y ensuciaría la biblioteca.
const IGNORAR = [
  /@google\.com$/i, /@accounts\.google\.com$/i, /@gmail\.com$/i,
  /noreply@|no-reply@|mailer-daemon@|postmaster@/i,
];
const esIgnorable = direccion => IGNORAR.some(re => re.test(direccion || ''));

function textoDeHtml(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|tr|h1|h2|h3|li|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function imagenesDeHtml(html) {
  const out = [];
  const re = /<img[^>]+src=["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(html || '')) && out.length < 12) {
    if (!/\.(gif)$|spacer|pixel|track|open\?/i.test(m[1])) out.push(m[1]);
  }
  return out;
}

async function yaGuardados() {
  if (!DB.competencia) return new Set();
  const filas = await queryAll(DB.competencia);
  return new Set(filas.map(f => rich(f.properties['Message-ID'])).filter(Boolean));
}

async function main() {
  const { GMAIL_COMPETENCIA_ADDRESS: usuario, GMAIL_COMPETENCIA_APP_PASSWORD: clave } = process.env;
  if (!usuario || !clave) {
    console.error(
      'Faltan GMAIL_COMPETENCIA_ADDRESS y GMAIL_COMPETENCIA_APP_PASSWORD en el .env.\n' +
      'Creá una contraseña de aplicación en https://myaccount.google.com/apppasswords'
    );
    process.exit(1);
  }
  if (!DB.competencia) {
    console.error('Falta NOTION_DB_COMPETENCIA. Corré primero: node setup-notion.js');
    process.exit(1);
  }

  const cliente = new ImapFlow({
    host: 'imap.gmail.com', port: 993, secure: true,
    auth: { user: usuario, pass: clave },
    logger: false,
  });

  log(`\nConectando a ${usuario}...`);
  await cliente.connect();
  const lock = await cliente.getMailboxLock('INBOX');

  try {
    const desde = new Date(Date.now() - DIAS * 86400000);
    const ids = await cliente.search({ since: desde });
    log(`  ${ids.length} correo(s) en los últimos ${DIAS} días`);

    const vistos = await yaGuardados();
    let nuevos = 0;

    for await (const msg of cliente.fetch(ids, { source: true, envelope: true })) {
      const correo = await simpleParser(msg.source);
      const messageId = correo.messageId || `${msg.uid}@local`;
      if (vistos.has(messageId)) continue;

      const remitente = correo.from?.value?.[0] || {};
      if (esIgnorable(remitente.address)) continue;

      const marca = remitente.name || remitente.address || 'desconocido';
      const asunto = correo.subject || '(sin asunto)';
      const html = correo.html || '';
      const cuerpo = (correo.text || textoDeHtml(html)).slice(0, 6000);
      const imagenes = imagenesDeHtml(html);
      const fecha = (correo.date || new Date()).toISOString().slice(0, 10);

      log(`\n  ${marca} · ${asunto.slice(0, 60)}`);
      if (DRY) { nuevos++; continue; }

      let analisis = { tipo: 'Otro', estructura: '', aprendizaje: '' };
      try {
        const r = await json({
          schema: SCHEMA,
          maxTokens: 3000,
          prompt: `Analizá este correo de una marca de la competencia (cuidado capilar / belleza).

Remitente: ${marca}
Asunto: ${asunto}
Preview: ${(correo.text || '').slice(0, 120)}

Contenido:
${cuerpo.slice(0, 4000)}

Devolvé el tipo de correo, su estructura de bloques en orden, y qué se puede aprender de él.`,
        });
        analisis = r.datos;
      } catch (e) {
        log(`    (no pude analizarlo: ${e.message})`);
      }

      let enlaceHtml = null;
      const raiz = process.env.DRIVE_FOLDER_EMAIL_MX;
      if (raiz && html) {
        try {
          const carpeta = await drive.asegurarRuta(
            ['Competencia', `${fecha.slice(0, 4)}-${MESES[Number(fecha.slice(5, 7)) - 1]}`], raiz);
          const nombre = `${marca.replace(/[^\w]+/g, '-').slice(0, 30)}_${fecha}.html`;
          enlaceHtml = (await drive.subirArchivo(Buffer.from(html, 'utf8'), nombre, 'text/html', carpeta)).link;
        } catch (e) {
          log(`    (no pude guardar el HTML: ${e.message})`);
        }
      }

      await createPage(DB.competencia, {
        'Asunto': N.tit(asunto.slice(0, 200)),
        'Marca': N.sel(marca.slice(0, 60)),
        'Fecha recibido': N.fch(fecha),
        'Preview text': N.txt((correo.text || '').slice(0, 300)),
        'Tipo detectado': N.sel(analisis.tipo),
        'Estructura detectada': N.txt(analisis.estructura),
        'Texto extraído': N.txt(cuerpo.slice(0, 4000)),
        'Imágenes': N.txt(imagenes.join('\n')),
        'Aprendizaje': N.txt(analisis.aprendizaje),
        'Message-ID': N.txt(messageId),
        ...(enlaceHtml ? { 'HTML crudo': N.lnk(enlaceHtml) } : {}),
      });

      log(`    guardado · ${analisis.tipo}`);
      nuevos++;
    }

    log(`\n✓ ${nuevos} correo(s) nuevo(s)${DRY ? ' (modo prueba)' : ' guardados'}.`);
    log('Marcá "Útil" en Notion los que valgan la pena.\n');
  } finally {
    lock.release();
    await cliente.logout();
  }
}

main().catch(e => { console.error('\n✗', e.message, '\n'); process.exit(1); });
