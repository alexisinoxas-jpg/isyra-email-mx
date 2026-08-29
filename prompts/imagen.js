const { MARCA } = require('../config');

/**
 * Prompts para las imágenes verticales del correo.
 *
 * Se generan tres variantes por intento, y son deliberadamente distintas entre
 * sí en concepto (no en iluminación): si las tres son la misma foto con otra
 * luz, elegir no sirve de nada.
 *
 * La imagen nunca lleva texto: el titular y la oferta van en el HTML, que sí
 * se puede leer con el lector de pantalla y no se rompe si el cliente de correo
 * bloquea imágenes.
 */

const PALETA = process.env.ISYRA_PALETA
  || 'crema cálido (#F4F1EA), marrón profundo (#2E2A26), toques de terracota suave';

const VARIANTES = [
  {
    id: 'A',
    nombre: 'Estudio',
    direccion: 'Bodegón de estudio: fondo liso en el color crema de la marca, luz suave y direccional, sombras largas y limpias. El producto es el protagonista absoluto, centrado, con mucho aire alrededor.',
  },
  {
    id: 'B',
    nombre: 'Vida real',
    direccion: 'Escena de la vida real en una casa mexicana luminosa: una mujer de entre 40 y 55 años, cabello oscuro, de aspecto natural y no de modelo publicitaria, en un momento cotidiano de su rutina. Luz de ventana. El producto aparece de forma natural en la escena, no exhibido.',
  },
  {
    id: 'C',
    nombre: 'Detalle',
    direccion: 'Plano de detalle muy cercano: textura, gesto de las manos, o el producto en uso a corta distancia. Composición gráfica y táctil, profundidad de campo corta. Sin rostro completo.',
  },
];

/**
 * @param {object} ctx
 * @param {string} ctx.ideaImagen     lo que propuso el planificador
 * @param {string} ctx.headline
 * @param {string} ctx.tipo
 * @param {string} [ctx.producto]
 * @param {string} [ctx.efemeride]
 * @param {string} [ctx.feedback]     correcciones de intentos anteriores de ESTE correo
 * @param {string} [ctx.aprendizajes] correcciones acumuladas de todos los correos
 * @param {object} variante
 */
function prompt(ctx, variante) {
  const partes = [];

  partes.push(
    `Fotografía publicitaria vertical en formato 9:16 para el correo de ${MARCA.nombre}, marca de cuidado capilar en ${MARCA.mercado}.`
  );

  partes.push(`\nESCENA\n${ctx.ideaImagen}`);
  partes.push(`\nDIRECCIÓN VISUAL DE ESTA VERSIÓN\n${variante.direccion}`);

  partes.push(
    `\nESTILO DE MARCA\nPaleta: ${PALETA}. Fotografía real, cálida y serena, con grano fino y natural. ` +
    `Nada de aspecto de render 3D, ni de stock genérico, ni de sobresaturación, ni de HDR.`
  );

  if (ctx.producto) {
    partes.push(
      `\nPRODUCTO\nLa imagen de referencia es el producto real (${ctx.producto}). ` +
      `Reprodúcelo con exactitud: forma, proporciones, color y etiqueta tal como aparecen en la referencia. ` +
      `No cambies su diseño ni inventes variantes.`
    );
  }

  if (ctx.efemeride) {
    partes.push(
      `\nTEMPORADA\nLa escena debe sentirse de ${ctx.efemeride} en ${MARCA.mercado}, ` +
      `mediante ambiente, luz, color y objetos del entorno — nunca mediante letreros ni símbolos obvios.`
    );
  }

  // Por defecto la imagen va sin texto (el titular y la oferta viven en el HTML,
  // que se puede leer aunque el cliente de correo bloquee las imágenes). Pero si
  // en el feedback se pide texto explícitamente, la regla se levanta.
  const pideTexto = /\b(texto|palabra|frase|letra|escrib|título|titular|leyenda|dice|poné|pon)\b/i
    .test(`${ctx.feedback || ''} ${ctx.ideaImagen || ''}`);

  partes.push(
    `\nREGLAS\n` +
    (pideTexto
      ? `- Si se te pidió texto dentro de la imagen, escribilo en español de México, ` +
        `correctamente escrito y con buen contraste. Nada más que ese texto.\n`
      : `- Sin ningún texto, letra, número, logo ni marca de agua dentro de la imagen.\n`) +
    `- Formato vertical 9:16 exacto, composición pensada para pantalla de celular.\n` +
    `- Deja aire en la parte superior e inferior: la imagen se recorta ligeramente en algunos clientes de correo.\n` +
    `- Personas de aspecto latinoamericano, reales, sin retoque de piel exagerado.\n` +
    `- Nada de comparaciones antes/después ni de cabello imposible.`
  );

  if (ctx.feedback) {
    partes.push(`\nCORRECCIONES PARA ESTE CORREO — tienen prioridad sobre todo lo anterior\n${ctx.feedback}`);
  }
  if (ctx.aprendizajes) {
    partes.push(`\nERRORES A NO REPETIR (de imágenes anteriores)\n${ctx.aprendizajes}`);
  }

  return partes.join('\n');
}

module.exports = { VARIANTES, prompt, PALETA };
