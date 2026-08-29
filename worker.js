/**
 * El robot. Revisa Notion y actúa según el Status de cada correo.
 *
 *   2 · Validado / Crear imagen      → genera 3 variantes 9:16 → 3
 *   ↩ Rehacer imagen                 → aprende del feedback y genera 3 nuevas → 3
 *   4 · Imagen validada / Crear HTML → arma el HTML con la variante elegida → 5
 *   5 · Código creado / Por subir    → deja la campaña en BORRADOR en Klaviyo → 6
 *   ↩ Rehacer texto                  → aprende del feedback y reescribe → 1
 *
 *   node worker.js              → procesa lo que haya pendiente
 *   node worker.js --dry-run    → dice qué haría, sin hacerlo
 *   node worker.js --uno        → procesa un solo correo y para
 */
require('./lib/env');

const { DB, S, LIMITES, MARCA, IMAGEN, KLAVIYO, VENTA } = require('./config');
const N = require('./lib/notion');
const { queryAll, notion, updatePage, log, rich, select, url: propUrl, num, date, title } = N;
const imagen = require('./lib/imagen');
const drive = require('./lib/drive');
const klaviyo = require('./lib/klaviyo');
const shopify = require('./lib/shopify');
const learnings = require('./lib/learnings');
const plantilla = require('./templates/email');
const Pimg = require('./prompts/imagen');
const { json, texto: iaTexto } = require('./lib/ia');

const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const UNO = args.includes('--uno');

const MESES = ['01-Enero', '02-Febrero', '03-Marzo', '04-Abril', '05-Mayo', '06-Junio',
               '07-Julio', '08-Agosto', '09-Septiembre', '10-Octubre', '11-Noviembre', '12-Diciembre'];

// --- utilidades -------------------------------------------------------------

const slug = s => String(s || '')
  .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

function carpetaDe(correo) {
  const fecha = (correo.fecha || '').slice(0, 10);
  const [anio, mes] = fecha.split('-');
  const tipo = correo.tipo === VENTA ? 'venta' : 'valor';
  return {
    tramos: [anio, MESES[Number(mes) - 1] || mes, `${fecha}_${tipo}_${slug(correo.producto || correo.angulo || correo.asunto)}`],
  };
}

function leerCorreo(pagina) {
  const p = pagina.properties;
  return {
    id: pagina.id,
    nombre: title(p['Nombre']),
    fecha: date(p['Fecha y hora']),
    tipo: select(p['Tipo']),
    asunto: rich(p['Asunto']),
    subasunto: rich(p['Sub-asunto']),
    texto: rich(p['Texto']),
    objetivo: rich(p['Objetivo']),
    ctaTexto: rich(p['CTA texto']),
    urlDestino: propUrl(p['URL destino']),
    producto: select(p['Producto']),
    estructura: select(p['Estructura usada']),
    angulo: select(p['Ángulo']),
    status: select(p['Status']),
    varianteElegida: select(p['Variante elegida']),
    variantes: rich(p['Variantes']),
    urlKlaviyo: propUrl(p['URL imagen Klaviyo']),
    urlDrive: propUrl(p['URL Drive']),
    feedbackTexto: rich(p['Feedback texto']),
    feedbackImagen: rich(p['Feedback imagen']),
    intentosTexto: num(p['Intentos texto']) || 0,
    intentosImagen: num(p['Intentos imagen']) || 0,
    idCampana: rich(p['ID campaña Klaviyo']),
    feedbackGeneral: rich(p['Feedback general']),
    enviarA: (p['Enviar a']?.multi_select || []).map(o => o.name),
    noEnviarA: (p['No enviar a']?.multi_select || []).map(o => o.name),
  };
}

/** El texto guardado en Notion vuelve a sus partes: titular, cuerpo, despedida. */
function partirTexto(texto) {
  const lineas = String(texto || '').split('\n');
  const headline = (lineas[0] || '').trim();
  const resto = lineas.slice(1).map(l => l.trim()).filter(Boolean);
  const despedida = resto.length ? resto[resto.length - 1] : '';
  return { headline, cuerpo: resto.slice(0, -1), despedida };
}

async function bloques(pageId, hijos) {
  return notion(`/blocks/${pageId}/children`, 'PATCH', { children: hijos });
}

/** El HTML no cabe en una propiedad (tope 2000): va troceado al cuerpo. */
function bloquesDeCodigo(html) {
  const trozos = [];
  for (let i = 0; i < html.length; i += 1900) trozos.push(html.slice(i, i + 1900));
  return trozos.map(t => ({
    object: 'block', type: 'code',
    code: { language: 'html', rich_text: [{ text: { content: t } }] },
  }));
}

async function idea(pageId) {
  // El planificador dejó la idea de imagen en el cuerpo de la página.
  const r = await notion(`/blocks/${pageId}/children?page_size=20`);
  const parrafos = r.results.filter(b => b.type === 'paragraph');
  return parrafos.map(b => (b.paragraph.rich_text || []).map(t => t.plain_text).join('')).join(' ').trim();
}

// --- paso: generar imágenes -------------------------------------------------

async function generarImagenes(correo, esReintento) {
  const intentos = correo.intentosImagen + (esReintento ? 1 : 0);

  if (intentos >= LIMITES.maxIntentosImagen) {
    log(`  ${correo.asunto}: ${intentos} intentos sin acertar → lo dejo en pausa para que lo mires`);
    if (!DRY) {
      await updatePage(correo.id, {
        'Status': N.sel(S.PAUSADO),
        'Intentos imagen': N.nmb(intentos),
      });
    }
    return;
  }

  // El feedback de este correo se guarda además en el archivo global: así deja
  // de repetirse el mismo error en TODOS los correos siguientes, no solo en éste.
  if (esReintento && correo.feedbackImagen) {
    const nuevo = learnings.agregar('imagen', correo.feedbackImagen, correo.asunto.slice(0, 50));
    if (nuevo) await learnings.respaldar('imagen');
    if (nuevo) log(`    aprendido: "${correo.feedbackImagen.slice(0, 70)}"`);
  }

  const ideaImagen = (await idea(correo.id)) || correo.objetivo || correo.asunto;
  const ctx = {
    ideaImagen,
    headline: partirTexto(correo.texto).headline,
    tipo: correo.tipo,
    producto: correo.producto,
    efemeride: '',
    feedback: esReintento ? correo.feedbackImagen : '',
    aprendizajes: learnings.leer('imagen').split('\n').filter(l => l.startsWith('- ')).join('\n'),
  };

  // Foto real del producto como referencia, para que no se lo invente
  let referencias = [];
  if (correo.producto) {
    try {
      const p = await shopify.buscar(correo.producto);
      if (p?.imagen) {
        const esJpg = /\.jpe?g(\?|$)/i.test(p.imagen);
        referencias = [{
          buffer: await imagen.descargar(p.imagen),
          nombre: esJpg ? 'producto.jpg' : 'producto.png',
          mime: esJpg ? 'image/jpeg' : 'image/png',
        }];
      }
    } catch (e) {
      log(`    (sin foto de referencia: ${e.message})`);
    }
  }

  log(`  ${correo.asunto}`);
  log(`    generando 3 variantes 9:16${referencias.length ? ' con foto del producto' : ''}...`);
  if (DRY) { log('    (prueba: no genero nada)'); return; }

  const carpeta = carpetaDe(correo);
  const raiz = process.env.DRIVE_FOLDER_EMAIL_MX;
  const carpetaId = raiz ? await drive.asegurarRuta(carpeta.tramos, raiz) : null;

  const variantes = [];
  for (const v of Pimg.VARIANTES) {
    const buffer = await imagen.generar(Pimg.prompt(ctx, v), referencias);
    const nombre = `${carpeta.tramos[2]}_${v.id}.jpg`;

    if (carpetaId) await drive.subirArchivo(buffer, nombre, 'image/jpeg', carpetaId);

    // Se suben también a Klaviyo (ocultas) para poder verlas dentro de Notion:
    // los enlaces de Drive no se renderizan de forma fiable como imagen.
    const subida = await klaviyo.subirImagen(buffer, nombre.replace('.jpg', ''), 'image/jpeg');
    variantes.push({ id: v.id, nombre: v.nombre, url: subida.url });
    log(`    ${v.id} · ${v.nombre} listo`);
  }

  await bloques(correo.id, [
    { object: 'block', type: 'heading_3',
      heading_3: { rich_text: [{ text: { content: `Variantes de imagen — intento ${intentos + 1}` } }] } },
    ...variantes.flatMap(v => ([
      { object: 'block', type: 'paragraph',
        paragraph: { rich_text: [{ text: { content: `${v.id} — ${v.nombre}` }, annotations: { bold: true } }] } },
      { object: 'block', type: 'image', image: { type: 'external', external: { url: v.url } } },
    ])),
  ]);

  const props = {
    'Status': N.sel(S.VALIDAR_IMAGEN),
    'Variantes': N.txt(JSON.stringify(variantes)),
    'Intentos imagen': N.nmb(intentos + 1),
    'Variante elegida': N.sel(null),
    'Feedback imagen': N.txt(''),
  };
  if (carpetaId) props['URL Drive'] = N.lnk(`https://drive.google.com/drive/folders/${carpetaId}`);

  await updatePage(correo.id, props);
  log(`    → "${S.VALIDAR_IMAGEN}": elegí A, B o C, o escribí qué corregir`);
}

// --- paso: armar el HTML ----------------------------------------------------

async function armarHtml(correo) {
  const elegida = correo.varianteElegida;
  let variantes = [];
  try { variantes = JSON.parse(correo.variantes || '[]'); } catch { /* vacío */ }

  const v = variantes.find(x => x.id === elegida);
  if (!v) {
    // Sin saber qué imagen usar no se puede armar el correo. Se devuelve a la
    // columna de validar imagen en vez de dejarla parada en silencio: así se
    // ve en el tablero que falta algo, sin tener que mirar los registros.
    const motivo = variantes.length
      ? `Falta elegir la variante: escribí A, B o C en "Variante elegida" y volvé a mover la tarjeta.`
      : `Todavía no hay imágenes generadas para este correo.`;
    log(`  ${correo.asunto}: ${motivo}`);
    if (!DRY) {
      await updatePage(correo.id, {
        'Status': N.sel(variantes.length ? S.VALIDAR_IMAGEN : S.CREAR_IMAGEN),
      });
      await bloques(correo.id, [{
        object: 'block', type: 'callout',
        callout: {
          icon: { type: 'emoji', emoji: '⚠️' },
          rich_text: [{ text: { content: motivo } }],
        },
      }]);
    }
    return;
  }

  log(`  ${correo.asunto}`);
  log(`    armando HTML con la variante ${elegida}...`);
  if (DRY) return;

  const { headline, cuerpo, despedida } = partirTexto(correo.texto);
  const datos = {
    headline, cuerpo, despedida,
    ctaTexto: correo.ctaTexto || 'Ver más',
    urlDestino: correo.urlDestino || `https://${MARCA.sitio}`,
    imagenUrl: v.url,
    altImagen: headline,
    preheader: correo.subasunto,
  };

  const html = plantilla.html(datos);

  const raiz = process.env.DRIVE_FOLDER_EMAIL_MX;
  let enlaceHtml = null;
  if (raiz) {
    const carpetaId = await drive.asegurarRuta(carpetaDe(correo).tramos, raiz);
    const subido = await drive.subirArchivo(Buffer.from(html, 'utf8'), 'correo.html', 'text/html', carpetaId);
    enlaceHtml = subido.link;
  }

  await bloques(correo.id, [
    { object: 'block', type: 'heading_3', heading_3: { rich_text: [{ text: { content: 'Código HTML' } }] } },
    ...bloquesDeCodigo(html),
  ]);

  await updatePage(correo.id, {
    'Status': N.sel(S.POR_SUBIR),
    'URL imagen Klaviyo': N.lnk(v.url),
    ...(enlaceHtml ? { 'HTML': N.lnk(enlaceHtml) } : {}),
  });

  log(`    → "${S.POR_SUBIR}"`);
}

// --- paso: subir a Klaviyo --------------------------------------------------

async function subirAKlaviyo(correo) {
  if (!KLAVIYO.listId) {
    log('  ! Falta KLAVIYO_LIST_ID en el .env: no sé a qué lista enviar. Corré `node listas-klaviyo.js`.');
    return;
  }
  if (correo.idCampana) {
    log(`  ${correo.asunto}: ya tiene campaña (${correo.idCampana}), no la duplico`);
    return;
  }

  log(`  ${correo.asunto}`);
  log('    subiendo plantilla y creando la campaña en borrador...');
  if (DRY) return;

  const { headline, cuerpo, despedida } = partirTexto(correo.texto);
  const datos = {
    headline, cuerpo, despedida,
    ctaTexto: correo.ctaTexto || 'Ver más',
    urlDestino: correo.urlDestino || `https://${MARCA.sitio}`,
    imagenUrl: correo.urlKlaviyo,
    altImagen: headline,
    preheader: correo.subasunto,
  };

  const templateId = await klaviyo.crearTemplate(
    `${correo.fecha?.slice(0, 10)} · ${correo.asunto}`.slice(0, 100),
    plantilla.html(datos),
    plantilla.texto(datos)
  );

  // Audiencia elegida en Notion para este correo; si no elegiste ninguna, va a
  // la lista general del .env.
  const incluidos = await klaviyo.idsDeAudiencias(correo.enviarA);
  const excluidos = await klaviyo.idsDeAudiencias(correo.noEnviarA);
  if (correo.enviarA.length) log(`    enviar a: ${correo.enviarA.join(', ')}`);
  if (correo.noEnviarA.length) log(`    excluir:  ${correo.noEnviarA.join(', ')}`);
  if (correo.enviarA.length && !incluidos.length) {
    log('    ! No reconocí esas audiencias en Klaviyo. Corré: node sync-audiencias.js');
    return;
  }

  const { campaignId, messageId } = await klaviyo.crearCampana({
    nombre: correo.nombre.slice(0, 100),
    listaId: KLAVIYO.listId,
    asunto: correo.asunto,
    preview: correo.subasunto,
    remitenteNombre: MARCA.remitente,
    remitenteEmail: process.env.KLAVIYO_FROM_EMAIL,
    datetimeLocal: correo.fecha,
    incluidos,
    excluidos,
  });

  await klaviyo.asignarTemplate(messageId, templateId);

  await updatePage(correo.id, {
    'Status': N.sel(S.PROGRAMADO),
    'ID campaña Klaviyo': N.txt(campaignId),
  });

  log(`    → "${S.PROGRAMADO}" · campaña ${campaignId} lista en BORRADOR`);
  log('      Entrá a Klaviyo, revisala y apretá enviar.');
}

// --- paso: rehacer el texto -------------------------------------------------

async function rehacerTexto(correo) {
  const intentos = correo.intentosTexto + 1;
  if (intentos > LIMITES.maxIntentosTexto) {
    log(`  ${correo.asunto}: ${intentos} intentos de texto → lo dejo en pausa`);
    if (!DRY) await updatePage(correo.id, { 'Status': N.sel(S.PAUSADO), 'Intentos texto': N.nmb(intentos) });
    return;
  }
  if (!correo.feedbackTexto) {
    // Igual que con la imagen: sin la corrección escrita no hay nada que hacer,
    // así que vuelve a la columna de validar con un aviso a la vista.
    const motivo = 'Escribí en "Feedback texto" qué querés corregir y volvé a mover la tarjeta a Rehacer texto.';
    log(`  ${correo.asunto}: ${motivo}`);
    if (!DRY) {
      await updatePage(correo.id, { 'Status': N.sel(S.BORRADOR) });
      await bloques(correo.id, [{
        object: 'block', type: 'callout',
        callout: {
          icon: { type: 'emoji', emoji: '⚠️' },
          rich_text: [{ text: { content: motivo } }],
        },
      }]);
    }
    return;
  }

  const nuevo = learnings.agregar('copy', correo.feedbackTexto, correo.asunto.slice(0, 50));
  if (nuevo) await learnings.respaldar('copy');
  if (nuevo) log(`    aprendido: "${correo.feedbackTexto.slice(0, 70)}"`);

  log(`  ${correo.asunto}`);
  log('    reescribiendo con tu corrección...');
  if (DRY) return;

  const schema = {
    type: 'object', additionalProperties: false,
    required: ['asunto', 'subasunto', 'headline', 'cuerpo', 'despedida', 'cta_texto'],
    properties: {
      asunto: { type: 'string' }, subasunto: { type: 'string' }, headline: { type: 'string' },
      cuerpo: { type: 'array', items: { type: 'string' } },
      despedida: { type: 'string' }, cta_texto: { type: 'string' },
    },
  };

  const { datos } = await json({
    system: require('./prompts/quincena').SYSTEM,
    schema,
    prompt: `Reescribí este correo de ${MARCA.nombre} ${MARCA.mercado} atendiendo la corrección.

Objetivo: ${correo.objetivo}
Tipo: ${correo.tipo}
Estructura de redacción: ${correo.estructura}
Producto: ${correo.producto || '(ninguno)'}

Versión actual:
Asunto: ${correo.asunto}
Sub-asunto: ${correo.subasunto}
${correo.texto}

LO QUE HAY QUE CORREGIR:
${correo.feedbackTexto}

${learnings.bloque('tono', 'rendimiento', 'copy')}

Mantené la estructura de redacción asignada y el objetivo. Cambiá lo que haga falta para atender la corrección.`,
    maxTokens: 8000,
  });

  await updatePage(correo.id, {
    'Status': N.sel(S.BORRADOR),
    'Asunto': N.txt(datos.asunto),
    'Sub-asunto': N.txt(datos.subasunto),
    'Texto': N.txt([datos.headline, '', ...datos.cuerpo, '', datos.despedida].join('\n')),
    'CTA texto': N.txt(datos.cta_texto),
    'Intentos texto': N.nmb(intentos),
    'Feedback texto': N.txt(''),
  });

  log(`    → "${S.BORRADOR}" reescrito`);
}

// --- paso: mantener la fecha en línea con Notion ----------------------------

/**
 * Si movés la fecha de un correo que ya está subido a Klaviyo, la campaña
 * seguiría apuntando al día viejo. Esto la reprograma sola.
 * Es lo que permite reordenar el calendario cuando el trabajo humano se atrasa.
 */
async function sincronizarFecha(correo) {
  if (!correo.idCampana || !correo.fecha) return;

  const enKlaviyo = await klaviyo.fechaDeCampana(correo.idCampana);
  if (!enKlaviyo) return;

  const normalizar = f => String(f).replace(/\.\d{3}(?=[+-Z])/, '');
  const deNotion = normalizar(correo.fecha);
  if (new Date(enKlaviyo).getTime() === new Date(deNotion).getTime()) return;

  log(`  ${correo.asunto}`);
  log(`    cambiaste la fecha: ${enKlaviyo.slice(0, 16)} → ${deNotion.slice(0, 16)}`);
  if (DRY) return;

  await klaviyo.reprogramar(correo.idCampana, deNotion);
  log('    reprogramada en Klaviyo');
}

// --- paso: ajustar (correcciones que no son ni de texto ni de imagen) -------

/**
 * Para todo lo que no encaja en "rehacer texto" ni "rehacer imagen": el asunto
 * no pega con la foto, el botón dice algo que no corresponde, la tipografía,
 * los espaciados. Se lee el comentario, se decide a qué parte apunta, y se
 * encamina solo. Lo de maquetación queda anotado para tocar la plantilla.
 */
async function ajustarCorreo(correo) {
  if (!correo.feedbackGeneral) {
    const motivo = 'Escribí en "Feedback general" qué querés cambiar y volvé a mover la tarjeta.';
    log(`  ${correo.asunto}: ${motivo}`);
    if (!DRY) {
      await updatePage(correo.id, { 'Status': N.sel(S.BORRADOR) });
      await bloques(correo.id, [{
        object: 'block', type: 'callout',
        callout: { icon: { type: 'emoji', emoji: '⚠️' }, rich_text: [{ text: { content: motivo } }] },
      }]);
    }
    return;
  }

  log(`  ${correo.asunto}`);
  log(`    "${correo.feedbackGeneral.slice(0, 80)}"`);
  if (DRY) return;

  const { datos } = await json({
    maxTokens: 3000,
    schema: {
      type: 'object', additionalProperties: false,
      required: ['destino', 'resumen'],
      properties: {
        destino: {
          type: 'string',
          enum: ['texto', 'imagen', 'maquetacion'],
          description: 'texto = redacción, asunto o llamado a la acción. imagen = la foto. ' +
                       'maquetacion = tipografía, colores, tamaños, espaciados u orden de los bloques.',
        },
        resumen: { type: 'string', description: 'La corrección en una frase, en imperativo.' },
      },
    },
    prompt: `Un correo de ISYRA recibió esta corrección:

"${correo.feedbackGeneral}"

Contexto — asunto: "${correo.asunto}", producto: ${correo.producto || 'ninguno'}.

¿A qué parte apunta? Si habla de lo que dice el correo (palabras, asunto, botón), es "texto".
Si habla de la foto, es "imagen". Si habla de cómo se ve el correo en sí (letra, colores,
tamaños, separaciones, orden de los bloques), es "maquetacion".`,
  });

  // Si ya había una campaña subida, se borra: se va a rehacer.
  if (correo.idCampana && datos.destino !== 'maquetacion') {
    try {
      await klaviyo.borrarCampana(correo.idCampana);
      log('    borré el borrador anterior en Klaviyo');
    } catch (e) {
      log(`    (no pude borrar la campaña anterior: ${e.message})`);
    }
  }

  if (datos.destino === 'maquetacion') {
    // Esto toca la plantilla, no un correo suelto: se anota y se avisa.
    learnings.agregar('formato', datos.resumen, correo.asunto.slice(0, 50));
    await learnings.respaldar('formato');
    await updatePage(correo.id, {
      'Status': N.sel(correo.idCampana ? S.PROGRAMADO : S.POR_SUBIR),
      'Feedback general': N.txt(''),
    });
    await bloques(correo.id, [{
      object: 'block', type: 'callout',
      callout: {
        icon: { type: 'emoji', emoji: '🎨' },
        rich_text: [{ text: { content:
          `Anotado como cambio de diseño: "${datos.resumen}". Esto afecta a la plantilla de ` +
          `todos los correos, así que no lo cambia el robot solo — queda registrado para aplicarlo.` } }],
      },
    }]);
    log(`    → es de maquetación. Anotado: "${datos.resumen}"`);
    return;
  }

  const esTexto = datos.destino === 'texto';
  const campo = esTexto ? 'Feedback texto' : 'Feedback imagen';
  await updatePage(correo.id, {
    'Status': N.sel(esTexto ? S.REHACER_TEXTO : S.REHACER_IMAGEN),
    [campo]: N.txt(datos.resumen),
    'Feedback general': N.txt(''),
    ...(esTexto ? {} : { 'ID campaña Klaviyo': N.txt('') }),
  });
  log(`    → lo mando a rehacer ${esTexto ? 'el texto' : 'la imagen'}: "${datos.resumen}"`);
}

// --- main -------------------------------------------------------------------

const ACCIONES = [
  { status: S.CREAR_IMAGEN,   fn: c => generarImagenes(c, false) },
  { status: S.REHACER_IMAGEN, fn: c => generarImagenes(c, true) },
  { status: S.CREAR_HTML,     fn: armarHtml },
  { status: S.POR_SUBIR,      fn: subirAKlaviyo },
  { status: S.REHACER_TEXTO,  fn: rehacerTexto },
  { status: S.AJUSTAR,        fn: ajustarCorreo },
  { status: S.PROGRAMADO,     fn: sincronizarFecha },
];

async function main() {
  if (!DB.emails) {
    console.error('Falta NOTION_DB_EMAILS en el .env. Corré primero: node setup-notion.js');
    process.exit(1);
  }

  await learnings.sincronizar();

  const filas = await queryAll(DB.emails, {
    or: ACCIONES.map(a => ({ property: 'Status', select: { equals: a.status } })),
  });

  if (!filas.length) { log('Nada pendiente.'); return; }
  log(`\n${filas.length} correo(s) pendiente(s)${DRY ? ' — modo prueba' : ''}\n`);

  let hechos = 0;
  for (const fila of filas) {
    const correo = leerCorreo(fila);
    const accion = ACCIONES.find(a => a.status === correo.status);
    if (!accion) continue;
    try {
      await accion.fn(correo);
      hechos++;
    } catch (e) {
      log(`  ✗ ${correo.asunto}: ${e.message}`);
    }
    if (UNO && hechos) break;
  }
  log('');
}

main().catch(e => { console.error('\n✗', e.message, '\n'); process.exit(1); });
