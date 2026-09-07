require('./env');
const { KLAVIYO } = require('../config');

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Cliente de la API de Klaviyo (JSON:API).
 * Reintenta 429 y 5xx respetando el header RateLimit-Reset.
 */
async function kv(ruta, method = 'GET', body, intento = 0) {
  if (!process.env.KLAVIYO_API_KEY) {
    throw new Error('Falta KLAVIYO_API_KEY en el .env — creala en Klaviyo > Settings > API keys.');
  }
  let res;
  try {
    res = await fetch(`${KLAVIYO.base}${ruta}`, {
      method,
      headers: {
        Authorization: `Klaviyo-API-Key ${process.env.KLAVIYO_API_KEY}`,
        revision: KLAVIYO.revision,
        accept: 'application/vnd.api+json',
        ...(body ? { 'content-type': 'application/vnd.api+json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if (intento < 4) { await sleep(1000 * 2 ** intento); return kv(ruta, method, body, intento + 1); }
    throw new Error(`Klaviyo sin conexión tras ${intento + 1} intentos: ${e.message}`);
  }

  if ((res.status === 429 || res.status >= 500) && intento < 4) {
    const reset = Number(res.headers.get('ratelimit-reset') || 0);
    await sleep(reset ? reset * 1000 : 1000 * 2 ** intento);
    return kv(ruta, method, body, intento + 1);
  }

  if (res.status === 204) return null;
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = j.errors?.[0];
    throw new Error(`Klaviyo ${res.status}: ${err?.detail || err?.title || JSON.stringify(j).slice(0, 200)}`);
  }
  return j;
}

// Sigue los links de paginación cursor-based de JSON:API
async function kvTodo(ruta) {
  let out = [], incluidos = [], siguiente = ruta;
  while (siguiente) {
    const j = await kv(siguiente);
    out.push(...(j.data || []));
    incluidos.push(...(j.included || []));
    const next = j.links?.next;
    siguiente = next ? next.replace(KLAVIYO.base, '') : null;
  }
  return { data: out, included: incluidos };
}

// --- lectura ---------------------------------------------------------------

async function cuenta() {
  const j = await kv('/accounts');
  return j.data?.[0]?.attributes || {};
}

async function listas() {
  const j = await kvTodo('/lists');
  return j.data.map(l => ({ id: l.id, nombre: l.attributes?.name }));
}

async function segmentos() {
  const j = await kvTodo('/segments');
  return j.data.map(s => ({ id: s.id, nombre: s.attributes?.name }));
}

async function metricas() {
  const j = await kvTodo('/metrics');
  return j.data.map(m => ({
    id: m.id,
    nombre: m.attributes?.name,
    integracion: m.attributes?.integration?.name,
  }));
}

/** Busca la métrica de conversión (Placed Order de Shopify) para los reportes. */
async function metricaConversion() {
  if (KLAVIYO.metricaConversion) return KLAVIYO.metricaConversion;
  const todas = await metricas();
  const m = todas.find(x => /placed order/i.test(x.nombre || ''))
         || todas.find(x => /ordered product|checkout/i.test(x.nombre || ''));
  if (!m) {
    throw new Error('No encontré la métrica "Placed Order" en Klaviyo. Poné KLAVIYO_CONVERSION_METRIC_ID en el .env.');
  }
  return m.id;
}

/** Campañas de email. estado: 'Sent' | 'Draft' | undefined (todas). */
async function campanas(estado) {
  const partes = ["equals(messages.channel,'email')"];
  if (estado) partes.push(`equals(status,'${estado}')`);
  const filtro = partes.length > 1 ? `and(${partes.join(',')})` : partes[0];
  const j = await kvTodo(`/campaigns?filter=${encodeURIComponent(filtro)}&sort=-created_at`);
  return j.data.map(c => ({
    id: c.id,
    nombre: c.attributes?.name,
    estado: c.attributes?.status,
    // Una campaña en borrador todavía no tiene send_time ni scheduled_at: su
    // fecha vive en send_strategy. Sin esto, los borradores programados no
    // cuentan como días ocupados.
    enviada: c.attributes?.send_time
          || c.attributes?.scheduled_at
          || c.attributes?.send_strategy?.datetime,
    creada: c.attributes?.created_at,
  }));
}

/** Mensajes de una campaña, con su template incluido. */
async function mensajesDeCampana(campaignId) {
  const j = await kv(`/campaigns/${campaignId}/campaign-messages?include=template`);
  const templates = Object.fromEntries((j.included || []).map(t => [t.id, t.attributes]));
  return (j.data || []).map(m => {
    const tid = m.relationships?.template?.data?.id;
    const cont = m.attributes?.definition?.content || m.attributes?.content || {};
    return {
      id: m.id,
      asunto: cont.subject || '',
      preview: cont.preview_text || '',
      remitente: cont.from_label || '',
      templateId: tid,
      html: tid ? (templates[tid]?.html || '') : '',
      texto: tid ? (templates[tid]?.text || '') : '',
    };
  });
}

/** Reporte de valores por campaña. Devuelve un mapa campaignId → estadísticas. */
async function reporteCampanas(estadisticas, timeframe = { key: 'last_12_months' }, conversionMetricId) {
  const metricId = conversionMetricId || await metricaConversion();
  const j = await kv('/campaign-values-reports', 'POST', {
    data: {
      type: 'campaign-values-report',
      attributes: {
        statistics: estadisticas,
        timeframe,
        conversion_metric_id: metricId,
      },
    },
  });
  const out = {};
  for (const fila of j.data?.attributes?.results || []) {
    const id = fila.groupings?.campaign_id;
    if (id) out[id] = fila.statistics || {};
  }
  return out;
}

// --- escritura -------------------------------------------------------------

/**
 * Sube una imagen a la biblioteca de Klaviyo y devuelve su URL de CDN.
 * Acepta un Buffer: se manda como data-uri, así no hace falta que la imagen
 * esté publicada en ninguna URL pública intermedia.
 * Límite de la API: 100 subidas por día.
 */
async function subirImagen(buffer, nombre, mime = 'image/png') {
  const dataUri = `data:${mime};base64,${buffer.toString('base64')}`;
  const j = await kv('/images', 'POST', {
    data: {
      type: 'image',
      attributes: { import_from_url: dataUri, name: nombre, hidden: false },
    },
  });
  const url = j.data?.attributes?.image_url;
  if (!url) throw new Error('Klaviyo aceptó la imagen pero no devolvió image_url');
  return { id: j.data.id, url };
}

async function crearTemplate(nombre, html, texto) {
  const j = await kv('/templates', 'POST', {
    data: {
      type: 'template',
      attributes: { name: nombre, editor_type: 'CODE', html, text: texto || '' },
    },
  });
  return j.data.id;
}

/**
 * Crea la campaña en estado BORRADOR con su fecha de envío ya puesta.
 * Deliberadamente NO se llama a /campaign-send-jobs: esa es la que dispara el
 * envío. La campaña queda lista y el envío lo confirma una persona en Klaviyo.
 */
async function crearCampana({
  nombre, listaId, asunto, preview, remitenteNombre, remitenteEmail, datetimeLocal,
  incluidos, excluidos,
}) {
  const included = (incluidos && incluidos.length) ? incluidos : [listaId];
  const j = await kv('/campaigns', 'POST', {
    data: {
      type: 'campaign',
      attributes: {
        name: nombre,
        audiences: { included, excluded: excluidos || [] },
        // Añade los parámetros UTM a los enlaces, para poder ver en Shopify y
        // en Google Analytics qué ventas vinieron de cada correo.
        tracking_options: {
          add_tracking_params: true,
          is_tracking_clicks: true,
          is_tracking_opens: true,
        },
        // 'datetime' va directamente bajo send_strategy, no dentro de un
        // sub-objeto; y las opciones van en 'options'. Klaviyo espera el
        // formato ISO con offset y sin milisegundos: 2026-09-13T10:00:00-06:00
        send_strategy: {
          method: 'static',
          datetime: String(datetimeLocal).replace(/\.\d{3}(?=[+-Z])/, ''),
          options: { is_local: false },
        },
        // Smart sending saltea a quien ya recibió un correo hace poco (16 h por
        // defecto). Con un envío diario eso dejaría fuera a media lista, así
        // que se desactiva a propósito: la frecuencia es una decisión tomada.
        send_options: { use_smart_sending: false },
        'campaign-messages': {
          data: [{
            type: 'campaign-message',
            attributes: {
              definition: {
                channel: 'email',
                label: nombre,
                content: {
                  subject: asunto,
                  preview_text: preview || '',
                  from_email: remitenteEmail,
                  from_label: remitenteNombre,
                },
              },
            },
          }],
        },
      },
    },
  });
  const campaignId = j.data.id;
  const messageId = j.data.relationships?.['campaign-messages']?.data?.[0]?.id
    || (await kv(`/campaigns/${campaignId}/campaign-messages`)).data?.[0]?.id;
  return { campaignId, messageId };
}

async function asignarTemplate(messageId, templateId) {
  await kv('/campaign-message-assign-template', 'POST', {
    data: {
      type: 'campaign-message',
      id: messageId,
      relationships: { template: { data: { type: 'template', id: templateId } } },
    },
  });
}

module.exports = {
  kv, kvTodo, cuenta, listas, segmentos, metricas, metricaConversion,
  campanas, mensajesDeCampana, reporteCampanas,
  subirImagen, crearTemplate, crearCampana, asignarTemplate,
};

// --- audiencias -------------------------------------------------------------

let cacheAudiencias;
/** Listas y segmentos juntos, para poder elegir a quién enviar por nombre. */
async function audiencias() {
  if (cacheAudiencias) return cacheAudiencias;
  const [ls, ss] = await Promise.all([listas(), segmentos()]);
  cacheAudiencias = [
    ...ls.map(x => ({ ...x, clase: 'lista' })),
    ...ss.map(x => ({ ...x, clase: 'segmento' })),
  ];
  return cacheAudiencias;
}

/** Convierte nombres (los que se ven en Notion) en IDs de Klaviyo. */
async function idsDeAudiencias(nombres) {
  if (!nombres || !nombres.length) return [];
  const todas = await audiencias();
  const norm = s => String(s || '').toLowerCase().trim();
  return nombres
    .map(n => todas.find(a => norm(a.nombre) === norm(n))?.id)
    .filter(Boolean);
}

module.exports.audiencias = audiencias;
module.exports.idsDeAudiencias = idsDeAudiencias;

/** Fecha de envío que tiene hoy una campaña (para detectar si cambiaste el día). */
async function fechaDeCampana(campaignId) {
  const j = await kv(`/campaigns/${campaignId}`);
  return j.data?.attributes?.send_strategy?.datetime || null;
}

/** Cambia la fecha de envío de una campaña que ya está en borrador. */
async function reprogramar(campaignId, datetimeLocal) {
  await kv(`/campaigns/${campaignId}`, 'PATCH', {
    data: {
      type: 'campaign',
      id: campaignId,
      attributes: {
        send_strategy: {
          method: 'static',
          datetime: String(datetimeLocal).replace(/\.\d{3}(?=[+-Z])/, ''),
          options: { is_local: false },
        },
      },
    },
  });
  return true;
}

module.exports.fechaDeCampana = fechaDeCampana;
module.exports.reprogramar = reprogramar;

/** Borra una campaña en borrador (al rehacer un correo que ya se había subido). */
async function borrarCampana(campaignId) {
  await kv(`/campaigns/${campaignId}`, 'DELETE');
  return true;
}
module.exports.borrarCampana = borrarCampana;
