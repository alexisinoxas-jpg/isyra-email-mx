/**
 * Lee tus campañas ya enviadas en Klaviyo y destila dos documentos:
 *
 *   learnings/tono.md      → cómo escribe ISYRA, sacado de tus mejores correos
 *   learnings/metricas.md  → qué tipo de asunto, día y hora rinden mejor
 *
 * Ambos se inyectan en todos los prompts. Se regenera una vez al mes.
 *
 *   node destilar-tono.js            → analiza y escribe los dos archivos
 *   node destilar-tono.js --ver      → solo muestra el ranking, no escribe nada
 *   node destilar-tono.js --top 30   → cuántas campañas analizar a fondo (por defecto 20)
 */
require('./lib/env');

const { MARCA } = require('./config');
const klaviyo = require('./lib/klaviyo');
const learnings = require('./lib/learnings');
const { json, texto: iaTexto, coste } = require('./lib/ia');

const args = process.argv.slice(2);
const SOLO_VER = args.includes('--ver');
const TOP = Number(args[args.indexOf('--top') + 1]) || 20;

const log = (...a) => console.log(...a);
const pct = n => (typeof n === 'number' ? `${(n * 100).toFixed(1)}%` : '—');

const ESTADISTICAS = [
  'open_rate', 'click_rate', 'click_to_open_rate', 'delivered',
  'conversion_rate', 'conversions', 'conversion_value',
  'revenue_per_recipient', 'unsubscribe_rate', 'spam_complaint_rate',
];

/** Limpia el HTML de un correo para quedarnos con lo que se lee. */
function textoDeHtml(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|tr|h1|h2|h3|li|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function main() {
  log(`\nLeyendo campañas de Klaviyo (${MARCA.nombre} ${MARCA.mercado})...`);

  const todas = await klaviyo.campanas('Sent');
  if (!todas.length) {
    log('\nNo encontré campañas enviadas. Si la cuenta es nueva, saltate este paso.\n');
    return;
  }
  log(`  ${todas.length} campañas enviadas`);

  const metricaId = await klaviyo.metricaConversion();
  log('  pidiendo el reporte de métricas...');
  const reporte = await klaviyo.reporteCampanas(ESTADISTICAS, { key: 'last_12_months' }, metricaId);

  const conDatos = todas
    .map(c => ({ ...c, m: reporte[c.id] || {} }))
    .filter(c => (c.m.delivered || 0) > 0);

  if (!conDatos.length) {
    log('\nHay campañas pero sin métricas en los últimos 12 meses. Probá con más historial.\n');
    return;
  }

  // Las mejores por clic y las mejores por ingresos: no siempre son las mismas,
  // y las dos enseñan cosas distintas sobre el tono.
  const porClic = [...conDatos].sort((a, b) => (b.m.click_rate || 0) - (a.m.click_rate || 0));
  const porIngreso = [...conDatos].sort((a, b) => (b.m.conversion_value || 0) - (a.m.conversion_value || 0));

  const elegidas = [];
  const vistas = new Set();
  for (let i = 0; i < conDatos.length && elegidas.length < TOP; i++) {
    for (const lista of [porClic, porIngreso]) {
      const c = lista[i];
      if (c && !vistas.has(c.id) && elegidas.length < TOP) { vistas.add(c.id); elegidas.push(c); }
    }
  }

  log(`\nMejores ${elegidas.length} campañas:\n`);
  log('  aperturas  clics   ventas  ingresos   bajas   asunto');
  for (const c of elegidas.slice(0, 15)) {
    log(`  ${pct(c.m.open_rate).padStart(8)} ${pct(c.m.click_rate).padStart(7)} ` +
        `${String(c.m.conversions ?? '—').padStart(7)} ${String(Math.round(c.m.conversion_value || 0)).padStart(9)} ` +
        `${pct(c.m.unsubscribe_rate).padStart(7)}   ${(c.nombre || '').slice(0, 45)}`);
  }

  if (SOLO_VER) { log('\n(--ver: no escribí nada)\n'); return; }

  log('\nDescargando el contenido de esas campañas...');
  const corpus = [];
  for (const c of elegidas) {
    try {
      const mensajes = await klaviyo.mensajesDeCampana(c.id);
      for (const m of mensajes) {
        const cuerpo = m.texto?.trim() || textoDeHtml(m.html);
        if (!cuerpo) continue;
        corpus.push({
          asunto: m.asunto || c.nombre,
          preview: m.preview,
          enviada: c.enviada,
          aperturas: c.m.open_rate, clics: c.m.click_rate,
          ventas: c.m.conversions, ingresos: c.m.conversion_value,
          bajas: c.m.unsubscribe_rate,
          cuerpo: cuerpo.slice(0, 2500),
        });
      }
    } catch (e) {
      log(`  (no pude leer "${c.nombre}": ${e.message})`);
    }
  }
  log(`  ${corpus.length} correos con contenido legible`);

  if (!corpus.length) {
    log('\nNo pude leer el contenido de ninguna campaña. Revisá que la clave tenga el scope campaigns:read.\n');
    return;
  }

  // --- 1. Tono ---------------------------------------------------------------
  log('\nDestilando el tono de voz...');
  const bloqueCorpus = corpus.map((c, i) =>
    `### Correo ${i + 1}\nAsunto: ${c.asunto}\nPreview: ${c.preview || '—'}\n` +
    `Aperturas ${pct(c.aperturas)} · Clics ${pct(c.clics)} · Ventas ${c.ventas ?? '—'} · Bajas ${pct(c.bajas)}\n\n${c.cuerpo}`
  ).join('\n\n---\n\n');

  const tono = await iaTexto({
    system: 'Sos un director creativo que documenta la voz de una marca para que otra persona pueda escribir igual que ella.',
    maxTokens: 24000,
    prompt: `Estos son los correos que mejor funcionaron de ${MARCA.nombre} en ${MARCA.mercado}, con sus métricas reales.

Escribí un documento en español que sirva de guía de voz para quien escriba los próximos correos. Que sea concreto y verificable contra los ejemplos, no genérico.

Cubrí:
1. Cómo suena esta marca en una frase.
2. Tratamiento, registro y nivel de formalidad (con ejemplos textuales).
3. Cómo empiezan los correos que mejor rinden, y cómo cierran.
4. Muletillas, giros y palabras propias de la marca que conviene conservar.
5. Qué NO hace nunca esta marca (deducido de los ejemplos).
6. Longitud y ritmo habituales: párrafos, frases, uso de preguntas.
7. Cómo se nombra al producto y cómo se pide la acción.
8. Diferencias observables entre los correos de venta y los de contenido.

Citá fragmentos textuales de los ejemplos para respaldar cada punto. Si algo no se puede deducir de los ejemplos, decilo en vez de inventarlo.

${bloqueCorpus}`,
  });
  learnings.escribir('tono', tono);
  await learnings.respaldar('tono');
  log(`  → ${learnings.ruta('tono')}`);

  // --- 2. Métricas -----------------------------------------------------------
  log('Analizando qué funciona...');
  const tabla = conDatos.map(c =>
    `${(c.enviada || '').slice(0, 10)} | ${pct(c.m.open_rate)} | ${pct(c.m.click_rate)} | ` +
    `${c.m.conversions ?? '—'} | ${Math.round(c.m.conversion_value || 0)} | ${pct(c.m.unsubscribe_rate)} | ${c.nombre}`
  ).join('\n');

  const analisis = await iaTexto({
    system: 'Sos un analista de email marketing. Distinguís lo que los datos sostienen de lo que solo parece.',
    maxTokens: 16000,
    prompt: `Estas son TODAS las campañas de ${MARCA.nombre} ${MARCA.mercado} de los últimos 12 meses.

fecha | aperturas | clics | ventas | ingresos | bajas | nombre
${tabla}

Y estos son los asuntos de las que mejor rindieron:
${corpus.map(c => `- "${c.asunto}" → aperturas ${pct(c.aperturas)}, clics ${pct(c.clics)}`).join('\n')}

Escribí un documento breve en español con lo que los datos realmente sostienen:
1. Qué tipo de asunto abre mejor (con los ejemplos que lo respaldan).
2. Qué día de la semana y qué franja horaria rinden mejor, si es que se nota algo.
3. Qué relación se ve entre frecuencia de envío y tasa de bajas.
4. Qué correos generaron más ingresos y qué tenían en común.
5. Tres recomendaciones concretas para los próximos correos.

Regla importante: si la muestra es demasiado chica para afirmar algo, decilo claramente en vez de inventar un patrón. Distinguí siempre entre "esto lo sostienen los datos" y "esto es una hipótesis a probar".`,
  });
  learnings.escribir('metricas', analisis);
  await learnings.respaldar('metricas');
  log(`  → ${learnings.ruta('metricas')}`);

  log('\n✓ Listo. Abrí los dos archivos y corregí a mano lo que no te represente.\n');
}

main().catch(e => { console.error('\n✗', e.message, '\n'); process.exit(1); });
