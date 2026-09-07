/**
 * Planificador: genera una tanda corta de correos y los deja en Notion.
 *
 * Arranca el día siguiente al último correo que ya tengas, así las tandas se
 * encadenan sin huecos ni solapes. El tipo (venta o valor) sale del día de la
 * semana, de modo que la alternancia se mantiene aunque generes de a poco.
 *
 *   node plan-quincena.js                    → los próximos 3, desde donde quedaste
 *   node plan-quincena.js --dry-run          → no toca Notion, escribe salida/quincena.json
 *   node plan-quincena.js --desde 2026-09-07 → arranca en esa fecha
 *   node plan-quincena.js --dias 7           → solo una semana
 */
require('./lib/env');
const fs = require('fs');
const path = require('path');

const { DB, S, PLAN_SEMANAL, VENTA, VALOR, LIMITES, MARCA } = require('./config');
const { queryAll, createPage, log, rich, select, date, tit, txt, sel, fch, lnk, nmb, rel } = require('./lib/notion');
const { json, coste } = require('./lib/ia');
const { catalogoParaPrompt } = require('./lib/shopify');
const learnings = require('./lib/learnings');
const estructuras = require('./estructuras.json');
const P = require('./prompts/quincena');

const args = process.argv.slice(2);
const flag = n => args.includes(n);
const valor = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };

const DRY = flag('--dry-run');
const DIAS = Number(valor('--dias') || LIMITES.correosPorTanda);

// --- fechas -----------------------------------------------------------------
const iso = d => d.toISOString().slice(0, 10);
const masDias = (d, n) => new Date(d.getTime() + n * 86400000);

const hoyUTC = () => {
  const h = new Date();
  return new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth(), h.getUTCDate()));
};

/**
 * Qué días ya tienen correo, mirando las dos puntas: Notion y Klaviyo.
 *
 * Klaviyo hace falta porque puede haber campañas cargadas a mano que no estén
 * en Notion; sin mirarlas, se programarían dos correos el mismo día.
 */
async function diasOcupados() {
  const hoy = iso(hoyUTC());
  const ocupados = new Set();

  if (DB.emails) {
    const filas = await queryAll(DB.emails);
    for (const f of filas) {
      const d = (date(f.properties['Fecha y hora']) || '').slice(0, 10);
      if (d && d >= hoy) ocupados.add(d);   // lo ya enviado no estorba
    }
  }

  try {
    const campanas = await require('./lib/klaviyo').campanas();
    for (const c of campanas) {
      const d = (c.enviada || '').slice(0, 10);
      if (d && d >= hoy && c.estado !== 'Cancelled') ocupados.add(d);
    }
  } catch { /* si Klaviyo no responde, seguimos solo con Notion */ }

  return ocupados;
}

/**
 * Los próximos días libres a partir de mañana.
 *
 * Se buscan HUECOS, no el final de la fila: si hoy es 7 y hay un correo el 13,
 * la tanda va al 8, 9 y 10 — no al 14. Así no quedan días muertos por el
 * medio y nunca se pisa un correo ya programado.
 */
async function diasDelPlan(cuantos) {
  const ocupados = await diasOcupados();
  const out = [];
  let d = masDias(hoyUTC(), 1);            // nunca hoy: no da tiempo a validarlo
  let vueltas = 0;

  while (out.length < cuantos && vueltas < 400) {
    vueltas++;
    const fecha = iso(d);
    if (!ocupados.has(fecha)) {
      const cfg = PLAN_SEMANAL[d.getUTCDay()];
      out.push({ fecha, tipo: cfg.tipo, hora: cfg.hora });
    }
    d = masDias(d, 1);
  }
  return out;
}

// --- rotación de estructuras ------------------------------------------------
/**
 * Asigna estructuras evitando las usadas más recientemente.
 * Ordena el catálogo por "hace cuánto se usó" (las nunca usadas primero) y va
 * repartiendo. Con 12 estructuras de valor y 8 de venta, una quincena entera
 * entra sin repetir ninguna.
 */
function asignarEstructuras(dias, historial) {
  const ultimoUso = {};
  historial.forEach((h, i) => {
    if (h.estructura && !(h.estructura in ultimoUso)) ultimoUso[h.estructura] = i; // 0 = el más reciente
  });

  const colas = {};
  for (const tipo of [VALOR, VENTA]) {
    colas[tipo] = [...estructuras[tipo]].sort((a, b) => {
      const ua = ultimoUso[a.id] ?? Infinity;   // nunca usada → al frente
      const ub = ultimoUso[b.id] ?? Infinity;
      return ub - ua;                            // más antigua primero
    });
  }

  const cursor = { [VALOR]: 0, [VENTA]: 0 };
  return dias.map(d => {
    const cola = colas[d.tipo];
    const e = cola[cursor[d.tipo] % cola.length];
    cursor[d.tipo]++;
    return { ...d, estructura: e };
  });
}

// --- contexto ---------------------------------------------------------------
async function efemeridesEnRango(desde, hasta) {
  if (!DB.fechas) return [];
  const filas = await queryAll(DB.fechas);
  const out = [];
  for (const f of filas) {
    const p = f.properties;
    if (p['Activa'] && p['Activa'].checkbox === false) continue;
    const fecha = date(p['Fecha']);
    if (!fecha) continue;
    const calentamiento = p['Días de calentamiento']?.number ?? 7;
    // Entra si el período de planificación toca su ventana de calentamiento
    const inicioVentana = iso(masDias(new Date(`${fecha}T00:00:00Z`), -calentamiento));
    if (inicioVentana <= hasta && fecha >= desde) {
      out.push({
        fecha,
        nombre: (p['Nombre']?.title || []).map(t => t.plain_text).join(''),
        tono: rich(p['Tono sugerido']),
        notas: rich(p['Notas']),
        descuento: !!p['Admite descuento']?.checkbox,
        pageId: f.id,
      });
    }
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

async function historialReciente() {
  if (!DB.emails) return [];
  const filas = await queryAll(DB.emails, undefined, [{ property: 'Fecha y hora', direction: 'descending' }]);
  return filas.slice(0, LIMITES.historialAntiRepeticion).map(f => {
    const p = f.properties;
    const cuerpo = rich(p['Texto']);
    return {
      fecha: date(p['Fecha y hora']),
      tipo: select(p['Tipo']),
      estructura: select(p['Estructura usada']),
      asunto: rich(p['Asunto']),
      apertura: cuerpo.split('\n').filter(Boolean)[1]?.slice(0, 120) || cuerpo.slice(0, 120),
    };
  });
}

// --- escritura en Notion ----------------------------------------------------
function textoCompleto(c) {
  return [c.headline, '', ...c.cuerpo, '', c.despedida].join('\n');
}

async function crearFila(correo, dia, efemeridesPorNombre) {
  const nombre = `${correo.fecha} · ${correo.tipo === VENTA ? 'Venta' : 'Valor'} · ${correo.asunto.slice(0, 40)}`;
  const efemeride = efemeridesPorNombre[correo.efemeride];

  const props = {
    'Nombre': tit(nombre),
    'Fecha y hora': fch(`${correo.fecha}T${dia.hora}:00`, MARCA.tz),
    'Tipo': sel(correo.tipo),
    'Objetivo': txt(correo.objetivo),
    'Asunto': txt(correo.asunto),
    'Sub-asunto': txt(correo.subasunto),
    'Texto': txt(textoCompleto(correo)),
    'CTA texto': txt(correo.cta_texto),
    'URL destino': lnk(correo.url_destino),
    'Estructura usada': sel(correo.estructura_id),
    'Ángulo': sel(correo.angulo),
    'Status': sel(S.BORRADOR),
    'Intentos texto': nmb(0),
    'Intentos imagen': nmb(0),
  };
  if (correo.producto) props['Producto'] = sel(correo.producto);
  if (efemeride) props['Efeméride'] = rel(efemeride.pageId);

  // La idea de imagen va en el cuerpo de la página: es una nota de trabajo
  // para el paso siguiente, no un dato del calendario.
  const children = [
    { object: 'block', type: 'heading_3', heading_3: { rich_text: [{ text: { content: 'Idea para la imagen' } }] } },
    { object: 'block', type: 'paragraph', paragraph: { rich_text: [{ text: { content: correo.idea_imagen.slice(0, 1900) } }] } },
  ];

  return createPage(DB.emails, props, children);
}

// --- main -------------------------------------------------------------------
async function main() {
  // Con --desde se fuerza el arranque; si no, se buscan los primeros días libres.
  let dias;
  if (valor('--desde')) {
    const base = new Date(`${valor('--desde')}T00:00:00Z`);
    dias = Array.from({ length: DIAS }, (_, i) => {
      const d = masDias(base, i);
      const cfg = PLAN_SEMANAL[d.getUTCDay()];
      return { fecha: iso(d), tipo: cfg.tipo, hora: cfg.hora };
    });
  } else {
    dias = await diasDelPlan(DIAS);
  }
  const hasta = dias[dias.length - 1].fecha;

  log(`\nPlanificando ${DIAS} correo(s): ${dias[0].fecha} → ${hasta}`);
  log(`  reparto: ${dias.map(d => (d.tipo === VENTA ? 'venta' : 'valor')).join(' · ')}`);
  if (DRY) log('MODO PRUEBA: no se va a escribir nada en Notion.\n');

  const [efemerides, historial, catalogo] = await Promise.all([
    efemeridesEnRango(dias[0].fecha, hasta),
    historialReciente(),
    catalogoParaPrompt().catch(e => { log(`  ! No pude leer el catálogo: ${e.message}`); return []; }),
  ]);

  log(`  efemérides en el período: ${efemerides.length ? efemerides.map(e => e.nombre).join(', ') : 'ninguna'}`);
  log(`  productos en catálogo:    ${catalogo.length}`);
  log(`  correos previos leídos:   ${historial.length}`);

  const diasConEstructura = asignarEstructuras(dias, historial);
  log(`  estructuras asignadas:    ${diasConEstructura.map(d => d.estructura.id).join(', ')}\n`);

  // Trae de Klaviyo las listas y segmentos nuevos, para poder elegirlos en Notion
  try {
    const { execFileSync } = require('child_process');
    execFileSync(process.execPath, [require('path').join(__dirname, 'sync-audiencias.js')], { stdio: 'ignore' });
    log('  audiencias de Klaviyo actualizadas en Notion');
  } catch { log('  (no pude refrescar las audiencias, sigo igual)'); }

  await learnings.sincronizar();
  const aprendizajes = learnings.bloque('tono', 'metricas', 'rendimiento', 'copy');
  log(aprendizajes ? `  aprendizajes cargados (${aprendizajes.length} caracteres)` : '  sin aprendizajes todavía (primera corrida)');

  log('\nEscribiendo... (esto tarda unos minutos)\n');
  const { datos, uso } = await json({
    system: P.SYSTEM,
    prompt: P.prompt({
      dias: diasConEstructura,
      efemerides, catalogo, historial, estructuras, aprendizajes,
    }),
    schema: P.schema(estructuras[VALOR], estructuras[VENTA]),
    maxTokens: 48000,
  });

  const correos = datos.correos || [];
  log(`Listos ${correos.length} correos · coste US$${coste(uso).toFixed(2)}\n`);

  for (const c of correos) {
    const marca = c.tipo === VENTA ? '$' : 'i';
    log(`  ${marca} ${c.fecha}  [${c.estructura_id}]  ${c.asunto}`);
  }

  if (DRY) {
    const dir = path.join(__dirname, 'salida');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const destino = path.join(dir, `quincena-${dias[0].fecha}.json`);
    fs.writeFileSync(destino, JSON.stringify({ dias: diasConEstructura, correos }, null, 2), 'utf8');
    log(`\nGuardado en ${destino}\nNo se escribió nada en Notion (--dry-run).\n`);
    return;
  }

  // Freno de acumulación: como cada tanda arranca donde terminó la anterior,
  // las fechas nunca chocan y nada impediría seguir generando indefinidamente.
  // Si ya tenés una tanda entera esperando que la leas, no se crea otra: el
  // cuello de botella sos vos, y de nada sirve amontonar borradores.
  const sinValidar = await queryAll(DB.emails, {
    property: 'Status', select: { equals: S.BORRADOR },
  });
  if (sinValidar.length >= DIAS && !flag('--forzar')) {
    log(`\n! Ya hay ${sinValidar.length} correo(s) esperando que los valides. No creo más.`);
    log('  Validalos (o pasalos a "Crear imagen") y volvé a pedir la tanda.');
    log('  Si igual querés generarlos ahora, agregá --forzar.\n');
    return;
  }

  const porNombre = Object.fromEntries(efemerides.map(e => [e.nombre, e]));
  let creados = 0;
  for (let i = 0; i < correos.length; i++) {
    const dia = diasConEstructura.find(d => d.fecha === correos[i].fecha) || diasConEstructura[i];
    await crearFila(correos[i], dia, porNombre);
    creados++;
  }

  log(`\n✓ ${creados} correos creados en Notion, en "${S.BORRADOR}".`);
  log('Revisalos y pasá a "2 · Validado / Crear imagen" los que te gusten.\n');
}

main().catch(e => { console.error('\n✗', e.message, '\n'); process.exit(1); });
