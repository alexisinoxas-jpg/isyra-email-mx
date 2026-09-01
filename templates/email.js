const { MARCA, IMAGEN } = require('../config');
const AVISO = require('./aviso-privacidad');

/**
 * Plantilla HTML del correo.
 *
 * Estructura pedida, en este orden:
 *   logo → headline → texto → imagen 9:16 clicable → despedida → botón CTA → firma
 *
 * Construida con tablas y estilos en línea porque Outlook (que sigue usando el
 * motor de Word) ignora flexbox, grid y casi todo el CSS de <head>.
 *
 * La imagen va de borde a borde (600px). Al ser 9:16 eso son ~1066px de alto:
 * ocupa varias pantallas de celular y empuja el botón hacia abajo, pero se ve
 * potente y es lo que se pidió. El archivo original es 9:16 exacto, así que
 * sirve igual para historias y reels.
 */

const ANCHO = 600;

// Sacados de isyra.com.mx: la tienda usa Poppins y #EF4A65 como acento.
const COLOR = {
  fondo: '#FFFFFF',      // todo el correo en blanco
  papel: '#FFFFFF',
  texto: '#2E2A26',
  suave: '#6B635B',
  boton: '#EF4A65',        // el coral de la marca
  botonTexto: '#FFFFFF',
  borde: '#E5DFD5',
  legal: '#C9C4BC',        // gris claro: legible si lo buscás, invisible si no
};

// Poppins es una fuente web: Apple Mail y algunos otros la cargan, pero Gmail
// y Outlook la ignoran y usan la de reserva. Por eso la pila termina en fuentes
// de sistema con forma parecida, para que el correo se vea bien en todos.
const FUENTE = "'Poppins','Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * @param {object} c
 * @param {string} c.headline
 * @param {string[]} c.cuerpo       párrafos
 * @param {string} c.despedida
 * @param {string} c.ctaTexto
 * @param {string} c.urlDestino
 * @param {string} c.imagenUrl      URL del CDN de Klaviyo
 * @param {string} c.altImagen
 * @param {string} [c.preheader]    sub-asunto
 * @param {string} [c.logoUrl]
 */
function html(c) {
  const logo = c.logoUrl || MARCA.logoUrl;
  const anchoImagen = c.anchoImagen || IMAGEN.anchoEnEmail;

  const parrafos = (c.cuerpo || [])
    .filter(p => String(p).trim())
    .map(p => `
              <p style="margin:0 0 18px 0;font-size:16px;line-height:1.65;color:${COLOR.texto};">${esc(p)}</p>`)
    .join('');

  const bloqueLogo = logo ? `
          <tr>
            <td align="center" style="padding:32px 32px 24px 32px;">
              <img src="${esc(logo)}" width="120" alt="${esc(MARCA.nombre)}"
                   style="display:block;border:0;width:120px;max-width:40%;height:auto;">
            </td>
          </tr>` : `
          <tr>
            <td align="center" style="padding:32px 32px 24px 32px;font-size:24px;letter-spacing:.22em;color:${COLOR.texto};font-family:${FUENTE};">
              ${esc(MARCA.nombre)}
            </td>
          </tr>`;

  const bloqueImagen = c.imagenUrl ? `
          <tr>
            <td align="center" style="padding:8px 0 28px 0;">
              <a href="${esc(c.urlDestino)}" target="_blank" style="text-decoration:none;">
                <img src="${esc(c.imagenUrl)}" width="${anchoImagen}" alt="${esc(c.altImagen || c.headline)}"
                     style="display:block;border:0;width:100%;max-width:${anchoImagen}px;height:auto;">
              </a>
            </td>
          </tr>` : '';

  // Aviso de privacidad y frase de suscripción: al final del todo, en letra
  // chica y color tenue. Sube la proporción de texto real del correo, que
  // ayuda a la entregabilidad, sin competir con el mensaje.
  const bloqueLegal = `
        <tr>
          <td class="lados" style="padding:6px 32px 34px 32px;font-family:Arial,Helvetica,sans-serif;font-size:9px;line-height:1.45;color:${COLOR.legal};">
            <p style="margin:0 0 6px 0;color:${COLOR.legal};">Recibes este correo porque te suscribiste en nuestra tienda.</p>
            <p style="margin:0 0 4px 0;color:${COLOR.legal};">${esc(AVISO.TITULO)}</p>
${AVISO.PARRAFOS.map(t => `            <p style="margin:0 0 4px 0;color:${COLOR.legal};">${esc(t)}</p>`).join('\n')}
          </td>
        </tr>`;

  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="es-MX">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="format-detection" content="telephone=no" />
<title>${esc(c.headline)}</title>
<!--[if mso]><style type="text/css">body,table,td,p,a{font-family:${FUENTE} !important;}</style><![endif]-->
<style type="text/css">
  @import url('https://fonts.googleapis.com/css2?family=Poppins:ital,wght@0,300;0,400;0,600;1,400&display=swap');
  body{margin:0;padding:0;width:100% !important;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;}
  img{-ms-interpolation-mode:bicubic;}
  a{color:${COLOR.texto};}
  @media only screen and (max-width:620px){
    .contenedor{width:100% !important;}
    .lados{padding-left:22px !important;padding-right:22px !important;}
    .titular{font-size:26px !important;}
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:${COLOR.fondo};">

<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${COLOR.fondo};">${esc(c.preheader || '')}</div>
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLOR.fondo};">
  <tr>
    <td align="center" style="padding:24px 12px;">

      <table role="presentation" class="contenedor" width="${ANCHO}" cellpadding="0" cellspacing="0" border="0"
             style="width:${ANCHO}px;max-width:${ANCHO}px;background-color:${COLOR.papel};border-radius:10px;overflow:hidden;">
${bloqueLogo}
          <tr>
            <td class="lados" style="padding:0 32px 20px 32px;">
              <h1 class="titular" style="margin:0;font-family:${FUENTE};font-size:30px;line-height:1.25;font-weight:normal;color:${COLOR.texto};">
                ${esc(c.headline)}
              </h1>
            </td>
          </tr>

          <tr>
            <td class="lados" style="padding:0 32px 8px 32px;font-family:${FUENTE};">
${parrafos}
            </td>
          </tr>
${bloqueImagen}
          <tr>
            <td class="lados" style="padding:0 32px 24px 32px;font-family:${FUENTE};">
              <p style="margin:0;font-size:16px;line-height:1.65;color:${COLOR.texto};">${esc(c.despedida)}</p>
            </td>
          </tr>

          <tr>
            <td align="center" style="padding:0 32px 30px 32px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="${COLOR.boton}" style="border-radius:4px;">
                    <a href="${esc(c.urlDestino)}" target="_blank"
                       style="display:inline-block;padding:15px 38px;font-family:${FUENTE};font-size:16px;line-height:1;color:${COLOR.botonTexto};text-decoration:none;border-radius:4px;">
                      ${esc(c.ctaTexto)}
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td class="lados" align="center" style="padding:0 32px 36px 32px;">
              <p style="margin:0;font-family:${FUENTE};font-size:16px;font-style:italic;color:${COLOR.suave};">
                ${esc(MARCA.firma)}
              </p>
            </td>
          </tr>
      </table>

      <table role="presentation" class="contenedor" width="${ANCHO}" cellpadding="0" cellspacing="0" border="0" style="width:${ANCHO}px;max-width:${ANCHO}px;">
        <tr>
          <td class="lados" align="center" style="padding:22px 32px 8px 32px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:${COLOR.suave};">
            ${esc(MARCA.nombre)} · ${esc(MARCA.mercado)}<br />
            <a href="{% unsubscribe %}" style="color:${COLOR.suave};text-decoration:underline;">Darme de baja</a>
            &nbsp;·&nbsp;
            <a href="{% manage_preferences %}" style="color:${COLOR.suave};text-decoration:underline;">Preferencias</a>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:0 32px 18px 32px;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:${COLOR.borde};">
            {{ organization.full_address }}
          </td>
        </tr>
${bloqueLegal}
      </table>

    </td>
  </tr>
</table>
</body>
</html>`;
}

/** Versión de texto plano — Klaviyo la pide y mejora la entregabilidad. */
function texto(c) {
  return [
    c.headline,
    '',
    ...(c.cuerpo || []),
    '',
    c.despedida,
    '',
    `${c.ctaTexto}: ${c.urlDestino}`,
    '',
    MARCA.firma,
    '',
    '---',
    `${MARCA.nombre} · ${MARCA.mercado}`,
    'Para darte de baja: {% unsubscribe %}',
  ].join('\n');
}

module.exports = { html, texto, COLOR, ANCHO };
