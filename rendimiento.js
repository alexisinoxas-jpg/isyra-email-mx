/**
 * Cruza los resultados de Klaviyo con lo que el sistema decidió en cada correo.
 *
 * Klaviyo sabe cuánto abrió y vendió un correo, pero no sabe con qué estructura
 * se escribió, qué ángulo tenía ni qué imagen elegiste. Eso solo está en Notion.
 * Este script junta las dos mitades y escribe learnings/rendimiento.md, que se
 * inyecta en los prompts para que el sistema repita lo que funciona.
 *
 * Es deliberadamente prudente con la estadística: con pocos correos por grupo,
 * cualquier diferencia es ruido, y el documento tiene que decirlo en vez de
 * inventar un patrón.
 *
 *   node rendimiento.js
 *   node rendimiento.js --ver      → muestra la tabla, no escribe el documento
 *   node rendimiento.js --min 3    → mínimo de correos por grupo para opinar (por defecto 3)
 */
require('./lib/env');

const { DB, S, MARCA, VENTA } = require('./config');
const { queryAll, log, rich, select, num, date, title } = require('./lib/notion');
const learnings = require('./lib/learnings');
const { texto: iaTexto } = require('./lib/ia');

const args = process.argv.slice(2);
const SOLO_VER = args.includes('--ver');
const MINIMO = Number(args[args.indexOf('--min') + 1]) || 3;

const pct = n => (typeof n === 'number' ? `${(n * 100).toFixed(1)}%` : '—');
const media = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** Agrupa los correos por una dimensión y saca las medias de cada grupo. */
function agrupar(correos, nombreDimension, obtenerClave) {
  const grupos = {};
  for (const c of correos) {
    const k = obtenerClave(c);
    if (!k) continue;
    (grupos[k] = grupos[k] || []).push(c);
  }
  return Object.entries(grupos)
    .map(([clave, lista]) => ({
      dimension: nombreDimension,
      clave,
      n: lista.length,
      aperturas: media(lista.map(c => c.aperturas).filter(x => x != null)),
      clics: media(lista.map(c => c.clics).filter(x => x != null)),
      bajas: media(lista.map(c => c.bajas).filter(x => x != null)),
      ventas: lista.reduce((a, c) => a + (c.ventas || 0), 0),
      ingresos: lista.reduce((a, c) => a + (c.ingresos || 0), 0),
    }))
    .sort((a, b) => (b.clics ?? 0) - (a.clics ?? 0));
}

function tabla(filas) {
  if (!filas.length) return '  (sin datos)';
  return filas.map(f =>
    `  ${String(f.n).padStart(2)} correos · aperturas ${pct(f.aperturas).padStart(7)}` +
    ` · clics ${pct(f.clics).padStart(6)} · bajas ${pct(f.bajas).padStart(6)}` +
    ` · ${String(f.ventas).padStart(3)} ventas · ${f.clave}`
  ).join('\n');
}

async function main() {
  if (!DB.emails) {
    console.error('Falta NOTION_DB_EMAILS. Corré primero: node setup-notion.js');
    process.exit(1);
  }

  log(`\nLeyendo los correos ya enviados de ${MARCA.nombre} ${MARCA.mercado}...`);
  const filas = await queryAll(DB.emails, {
    property: 'Status', select: { equals: S.ENVIADO },
  });

  const correos = filas.map(f => {
    const p = f.properties;
    const fecha = date(p['Fecha y hora']) || '';
    let variante = '';
    try {
      const vs = JSON.parse(rich(p['Variantes']) || '[]');
      variante = vs.find(v => v.id === select(p['Variante elegida']))?.nombre || '';
    } catch { /* sin variantes */ }
    return {
      nombre: title(p['Nombre']),
      asunto: rich(p['Asunto']),
      fecha,
      diaSemana: fecha ? DIAS[new Date(fecha).getDay()] : '',
      hora: fecha.slice(11, 16),
      tipo: select(p['Tipo']),
      estructura: select(p['Estructura usada']),
      angulo: select(p['Ángulo']),
      producto: select(p['Producto']),
      efemeride: p['Efeméride']?.relation?.length ? 'con efeméride' : 'sin efeméride',
      variante,
      aperturas: num(p['Aperturas %']),
      clics: num(p['Clics %']),
      ventas: num(p['Ventas']) || 0,
      ingresos: num(p['Ingresos']) || 0,
      bajas: num(p['Bajas %']),
    };
  }).filter(c => c.aperturas != null);

  if (correos.length < 2) {
    log(`\nTodavía hay ${correos.length} correo(s) enviado(s) con métricas.`);
    log('Este análisis necesita al menos 8 o 10 para decir algo que no sea ruido.');
    log('Volvé a correrlo dentro de un par de semanas.\n');
    return;
  }

  log(`  ${correos.length} correos con resultados\n`);

  const dimensiones = [
    agrupar(correos, 'Tipo de correo', c => c.tipo),
    agrupar(correos, 'Estructura de redacción', c => c.estructura),
    agrupar(correos, 'Ángulo', c => c.angulo),
    agrupar(correos, 'Estilo de imagen', c => c.variante),
    agrupar(correos, 'Día de la semana', c => c.diaSemana),
    agrupar(correos, 'Hora de envío', c => c.hora),
    agrupar(correos, 'Efeméride', c => c.efemeride),
    agrupar(correos, 'Producto', c => c.producto),
  ];

  for (const d of dimensiones) {
    if (!d.length) continue;
    log(`${d[0].dimension}`);
    log(tabla(d));
    log('');
  }

  if (SOLO_VER) { log('(--ver: no escribí nada)\n'); return; }

  const bloques = dimensiones
    .filter(d => d.length)
    .map(d => `### ${d[0].dimension}\n${tabla(d)}`)
    .join('\n\n');

  const listado = correos
    .sort((a, b) => (b.clics ?? 0) - (a.clics ?? 0))
    .map(c => `- "${c.asunto}" · ${c.tipo} · ${c.estructura} · imagen ${c.variante || '—'} · ` +
              `aperturas ${pct(c.aperturas)} · clics ${pct(c.clics)} · ${c.ventas} ventas`)
    .join('\n');

  log('Sacando conclusiones...');
  const analisis = await iaTexto({
    system: 'Sos un analista que distingue con rigor lo que los datos sostienen de lo que solo lo parece. ' +
            'Preferís decir "no se puede concluir todavía" antes que inventar un patrón.',
    maxTokens: 12000,
    prompt: `Estos son los correos de ${MARCA.nombre} ${MARCA.mercado} que ya se enviaron, con sus resultados reales
cruzados con las decisiones que tomó el sistema al escribirlos.

## Medias por dimensión

${bloques}

## Correo por correo, de más a menos clics

${listado}

Escribí un documento breve en español, dirigido a quien va a escribir los próximos correos.

Reglas que no podés romper:
- Solo afirmá algo si hay al menos ${MINIMO} correos en el grupo. Con menos, decilo y no concluyas.
- Con menos de 10 correos en total, tratá TODO como indicio, nunca como conclusión.
- Siempre que menciones una diferencia, poné entre paréntesis cuántos correos la sostienen.
- Si una dimensión no tiene suficiente variedad para comparar, decilo y pasá a la siguiente.
- No inventes explicaciones psicológicas de por qué algo funciona: quedate en lo que se ve.

**Lo más importante: separá siempre los correos de VENTA DIRECTA de los de
CONTENIDO DE VALOR.** Son dos trabajos distintos y se miden distinto:
- En los de venta lo que importa son los clics, las ventas y los ingresos.
- En los de valor importan las aperturas, los clics y sobre todo que NO generen
  bajas: su función es sostener la relación para que los de venta funcionen.
Nunca compares un correo de valor con uno de venta como si compitieran, ni
saques un promedio mezclando los dos.

Contenido:
1. Cómo va cada tipo por separado: primero venta directa, después contenido de
   valor. Para cada uno, qué se puede afirmar hoy y con cuánta confianza.
2. Si la mezcla actual (4 de venta y 3 de valor por semana) se sostiene con los
   datos, o si conviene mover la proporción en algún sentido.
3. Qué estructuras de redacción se ven mejor y peor, dentro de cada tipo.
4. Qué estilo de imagen acompaña mejor a los clics, si hay diferencia.
5. Si el día o la hora muestran algo.
6. Señales de alerta: cualquier correo con tasa de bajas alta, y qué tenía en común.
7. Qué habría que probar a propósito en la próxima tanda para salir de dudas
   (por ejemplo: "faltan correos de valor con estructura X para poder compararla").

Terminá con tres recomendaciones concretas para los próximos correos, cada una
marcada como "sostenido por los datos" o "hipótesis a probar".`,
  });

  learnings.escribir('rendimiento', analisis);
  await learnings.respaldar('rendimiento');
  log(`  → ${learnings.ruta('rendimiento')}`);
  log('\n✓ Listo. Este documento entra en los prompts de los próximos correos.\n');
}

main().catch(e => { console.error('\n✗', e.message, '\n'); process.exit(1); });
