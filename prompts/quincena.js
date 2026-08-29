const { MARCA, VENTA, VALOR } = require('../config');

/**
 * Prompt del planificador quincenal.
 *
 * Tres reglas duras que el prompt tiene que hacer cumplir:
 *  1. La estructura de redacción no se repite hasta agotar la rotación.
 *  2. Las aperturas no se parecen a las de los últimos correos enviados.
 *  3. Solo se habla de productos que existen en el catálogo, con su URL real.
 */

const SYSTEM = `Sos la persona que escribe los correos de ISYRA México. Firmás como Sofía.

ISYRA vende cuidado capilar en México. Tu lectora típica es una mujer mexicana de 35 a 60 años que ha probado muchas cosas para su cabello y ya desconfía de las promesas grandes.

Cómo escribís:
- Español de México, natural y cálido. Nada de neutro acartonado ni de españolismos.
- Hablás de "tú", nunca de "usted" ni de "vos".
- Frases cortas. Sin jerga de marketing, sin signos de exclamación en cadena, sin MAYÚSCULAS para gritar.
- Honesta: si algo tarda, decís cuánto tarda. Si no sirve para todo el mundo, lo decís.
- Nunca prometés curar, ni das plazos garantizados de resultados, ni hacés afirmaciones médicas.
- Un emoji como mucho, y solo si aporta. Normalmente ninguno.

Cómo NO escribís:
- "¡Descubre el secreto que la industria no quiere que sepas!"
- "Transforma tu cabello en 7 días o te devolvemos tu dinero" (a menos que esa garantía exista de verdad)
- Preguntas retóricas encadenadas al inicio ("¿Cansada de X? ¿Harta de Y?")
- Falsa escasez, falsos testimonios, falsas cuentas regresivas.`;

/** Esquema de salida. Sin minLength/maxLength ni recursión: la API no los admite. */
function schema(estructurasValor, estructurasVenta) {
  const idsValor = estructurasValor.map(e => e.id);
  const idsVenta = estructurasVenta.map(e => e.id);

  return {
    type: 'object',
    additionalProperties: false,
    required: ['correos'],
    properties: {
      correos: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: [
            'fecha', 'tipo', 'estructura_id', 'objetivo', 'asunto', 'subasunto',
            'headline', 'cuerpo', 'despedida', 'cta_texto', 'url_destino',
            'producto', 'angulo', 'efemeride', 'idea_imagen',
          ],
          properties: {
            fecha: { type: 'string', description: 'YYYY-MM-DD, exactamente la que se te asignó' },
            tipo: { type: 'string', enum: [VENTA, VALOR] },
            estructura_id: {
              type: 'string',
              enum: [...idsValor, ...idsVenta],
              description: 'El id de la estructura asignada a este día. No lo cambies.',
            },
            objetivo: { type: 'string', description: 'Una línea: qué busca este correo.' },
            asunto: { type: 'string', description: 'Asunto del correo. Máximo unos 50 caracteres para que no se corte en el celular.' },
            subasunto: { type: 'string', description: 'Texto de vista previa. Complementa el asunto, no lo repite.' },
            headline: { type: 'string', description: 'Titular grande dentro del correo. Distinto del asunto.' },
            cuerpo: {
              type: 'array',
              items: { type: 'string' },
              description: 'Párrafos del cuerpo, en orden. Entre 2 y 5 párrafos. Sin encabezados markdown.',
            },
            despedida: { type: 'string', description: 'Una o dos líneas de cierre antes del botón. No incluyas la firma.' },
            cta_texto: { type: 'string', description: 'Texto del botón. Máximo 4 palabras, en primera persona ("Quiero el mío").' },
            url_destino: { type: 'string', description: 'URL exacta del catálogo. Para contenido de valor podés usar la home.' },
            producto: { type: 'string', description: 'Título exacto del producto del catálogo, o cadena vacía si no aplica.' },
            angulo: { type: 'string', description: 'Dos o tres palabras que resuman el ángulo.' },
            efemeride: { type: 'string', description: 'Nombre de la efeméride que aprovecha, o cadena vacía.' },
            idea_imagen: {
              type: 'string',
              description: 'Qué debe mostrar la imagen vertical del correo: escena, sujeto, ambiente, dónde queda el producto. Sin texto ni palabras dentro de la imagen.',
            },
          },
        },
      },
    },
  };
}

function listaEstructuras(lista) {
  return lista.map(e =>
    `- ${e.id} · ${e.nombre}\n    forma: ${e.forma}\n    apertura: ${e.apertura}\n    prohibido: ${e.prohibido}`
  ).join('\n');
}

/**
 * @param {object} ctx
 * @param {Array} ctx.dias            [{fecha, tipo, hora, estructura}]
 * @param {Array} ctx.efemerides      fechas del calendario dentro del rango
 * @param {Array} ctx.catalogo        productos de Shopify
 * @param {Array} ctx.historial       últimos correos (para no repetirse)
 * @param {object} ctx.estructuras    catálogo completo
 * @param {string} ctx.aprendizajes   bloque de learnings
 */
function prompt(ctx) {
  const { dias, efemerides, catalogo, historial, estructuras, aprendizajes } = ctx;

  const bloqueDias = dias.map(d => {
    const e = d.estructura;
    return `${d.fecha} (${diaSemana(d.fecha)}) · ${d.tipo} · estructura obligatoria: ${e.id} (${e.nombre})`;
  }).join('\n');

  const bloqueEfemerides = efemerides.length
    ? efemerides.map(e =>
        `- ${e.fecha} · ${e.nombre}${e.descuento ? ' · admite descuento' : ' · SIN descuento'}\n    tono: ${e.tono}${e.notas ? `\n    ojo: ${e.notas}` : ''}`
      ).join('\n')
    : '(ninguna en este período — no fuerces ninguna fecha)';

  const bloqueCatalogo = catalogo.length
    ? catalogo.map(p => `- ${p.titulo} · $${p.precio} MXN · ${p.url}\n    ${p.resumen}`).join('\n')
    : '(no pude leer el catálogo — no menciones productos concretos ni inventes URLs)';

  const bloqueHistorial = historial.length
    ? historial.map(h => `- ${h.fecha} · ${h.tipo} · estructura "${h.estructura}" · asunto: "${h.asunto}"\n    empezaba: "${h.apertura}"`).join('\n')
    : '(todavía no hay correos previos)';

  return `Planificá los próximos ${dias.length} correos de ISYRA México, uno por día.

## Días y estructura asignada

Cada día ya tiene su tipo y su estructura de redacción asignados. No los cambies: la rotación de estructuras es lo que impide que todos los correos se sientan iguales.

${bloqueDias}

## Estructuras de contenido de valor

${listaEstructuras(estructuras[VALOR])}

## Estructuras de venta directa

${listaEstructuras(estructuras[VENTA])}

## Calendario mexicano en este período

${bloqueEfemerides}

Un correo cuya fecha caiga cerca de una efeméride debe recogerla de forma natural. Si no hay ninguna cerca, no la inventes ni la fuerces.

## Catálogo real de la tienda

Solo podés hablar de estos productos y solo podés usar estas URLs. No inventes productos, precios ni enlaces.

${bloqueCatalogo}

## Correos anteriores — NO te repitas

${bloqueHistorial}

Las ideas se pueden repetir. La forma de escribirlas, no. Ninguna apertura puede parecerse a las de arriba: ni la misma frase, ni la misma construcción, ni el mismo truco.

${aprendizajes ? `## Lo que aprendimos\n\n${aprendizajes}\n` : ''}
## Qué devolver

Un correo por cada día de la lista, en el mismo orden, respetando la fecha, el tipo y la estructura asignada.

Recordá:
- El asunto y el titular tienen que ser distintos entre sí.
- El subasunto complementa al asunto; no lo repite.
- Los de venta llevan un producto real del catálogo y su URL.
- Los de valor pueden mencionar un producto al pasar al final, pero su trabajo es ser útiles. No los conviertas en venta encubierta.
- La firma "${MARCA.firma}" se agrega sola después; no la escribas en la despedida.
- "idea_imagen" describe una escena, no un cartel: la imagen no lleva texto.`;
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
function diaSemana(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  return DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
}

module.exports = { SYSTEM, schema, prompt };
