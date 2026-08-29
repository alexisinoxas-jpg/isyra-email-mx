/**
 * Baja de Klaviyo las métricas de los correos ya enviados y las escribe en Notion.
 * Corre a diario. Los correos que ya salieron pasan a "7 · Enviado".
 *
 *   node metricas.js
 *   node metricas.js --dry-run
 */
require('./lib/env');

const { DB, S } = require('./config');
const N = require('./lib/notion');
const { queryAll, updatePage, log, rich, select } = N;
const klaviyo = require('./lib/klaviyo');

const DRY = process.argv.includes('--dry-run');

const ESTADISTICAS = [
  'open_rate', 'click_rate', 'delivered', 'conversions',
  'conversion_value', 'unsubscribe_rate',
];

async function main() {
  if (!DB.emails) {
    console.error('Falta NOTION_DB_EMAILS. Corré primero: node setup-notion.js');
    process.exit(1);
  }

  const filas = await queryAll(DB.emails, {
    or: [
      { property: 'Status', select: { equals: S.PROGRAMADO } },
      { property: 'Status', select: { equals: S.ENVIADO } },
    ],
  });

  const conCampana = filas
    .map(f => ({ id: f.id, campana: rich(f.properties['ID campaña Klaviyo']), status: select(f.properties['Status']),
                 nombre: (f.properties['Nombre']?.title || []).map(t => t.plain_text).join('') }))
    .filter(f => f.campana);

  if (!conCampana.length) { log('No hay correos con campaña de Klaviyo todavía.'); return; }
  log(`\n${conCampana.length} correo(s) con campaña${DRY ? ' — modo prueba' : ''}\n`);

  const [reporte, enviadas] = await Promise.all([
    klaviyo.reporteCampanas(ESTADISTICAS, { key: 'last_12_months' }),
    klaviyo.campanas('Sent').then(cs => new Set(cs.map(c => c.id))),
  ]);

  let actualizados = 0;
  for (const fila of conCampana) {
    const m = reporte[fila.campana];
    const yaSalio = enviadas.has(fila.campana);

    if (!m) {
      log(`  · ${fila.nombre}: sin métricas todavía${yaSalio ? '' : ' (aún no se envía)'}`);
      continue;
    }

    log(`  ✓ ${fila.nombre}`);
    log(`      aperturas ${(m.open_rate * 100 || 0).toFixed(1)}% · clics ${(m.click_rate * 100 || 0).toFixed(1)}%` +
        ` · ventas ${m.conversions ?? 0} · bajas ${(m.unsubscribe_rate * 100 || 0).toFixed(2)}%`);

    // Aviso: por encima de ~0,5% de bajas por envío conviene bajar la frecuencia
    if ((m.unsubscribe_rate || 0) > 0.005) {
      log(`      ⚠ tasa de bajas alta — si se repite, conviene enviar menos seguido`);
    }

    if (DRY) continue;

    await updatePage(fila.id, {
      'Aperturas %': N.nmb(m.open_rate ?? null),
      'Clics %': N.nmb(m.click_rate ?? null),
      'Ventas': N.nmb(m.conversions ?? null),
      'Ingresos': N.nmb(m.conversion_value ?? null),
      'Bajas %': N.nmb(m.unsubscribe_rate ?? null),
      'Métricas actualizadas': N.fch(new Date().toISOString().slice(0, 10)),
      ...(yaSalio && fila.status !== S.ENVIADO ? { 'Status': N.sel(S.ENVIADO) } : {}),
    });
    actualizados++;
  }

  log(`\n✓ ${actualizados} correo(s) actualizado(s).\n`);
}

main().catch(e => { console.error('\n✗', e.message, '\n'); process.exit(1); });
