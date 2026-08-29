require('./env');
const { IMAGEN } = require('../config');

/**
 * Generación de imágenes con gpt-image-2.
 *
 * Se usa gpt-image-2 y no gpt-image-1 porque acepta resolución arbitraria
 * (lados múltiplos de 16), lo que permite 1152x2048 = 9:16 exacto. gpt-image-1
 * solo admite 1024x1024, 1024x1536 y 1536x1024.
 *
 * Cuando hay imágenes de referencia se usa el endpoint /images/edits, que
 * acepta hasta 16 referencias; si no, /images/generations.
 */

const API = 'https://api.openai.com/v1';

async function pedir(url, opciones) {
  const r = await fetch(url, {
    ...opciones,
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, ...(opciones.headers || {}) },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`OpenAI ${r.status}: ${j.error?.message || JSON.stringify(j).slice(0, 200)}`);
  return j;
}

/**
 * Genera una imagen. Devuelve un Buffer PNG.
 * @param {string} prompt
 * @param {Array<{buffer: Buffer, nombre: string, mime?: string}>} referencias
 */
async function generar(prompt, referencias = []) {
  if (!process.env.OPENAI_API_KEY) throw new Error('Falta OPENAI_API_KEY en el .env');

  // JPEG comprimido en vez de PNG: un PNG de 1152x2048 pesa ~2,4 MB y hace que
  // el correo tarde una eternidad en cargar en datos móviles. En JPEG al 85%
  // baja a unos cientos de KB sin diferencia visible en una foto.
  const formato = { output_format: 'jpeg', output_compression: 85 };

  let j;
  if (referencias.length) {
    const form = new FormData();
    form.append('model', IMAGEN.modelo);
    form.append('prompt', prompt);
    form.append('size', IMAGEN.size);
    form.append('quality', IMAGEN.calidad);
    form.append('n', '1');
    form.append('output_format', formato.output_format);
    form.append('output_compression', String(formato.output_compression));
    for (const ref of referencias) {
      const blob = new Blob([ref.buffer], { type: ref.mime || 'image/png' });
      form.append('image[]', blob, ref.nombre || 'ref.png');
    }
    j = await pedir(`${API}/images/edits`, { method: 'POST', body: form });
  } else {
    j = await pedir(`${API}/images/generations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: IMAGEN.modelo,
        prompt,
        size: IMAGEN.size,
        quality: IMAGEN.calidad,
        n: 1,
        ...formato,
      }),
    });
  }

  const b64 = j.data?.[0]?.b64_json;
  if (!b64) throw new Error('OpenAI no devolvió imagen (sin b64_json)');
  return Buffer.from(b64, 'base64');
}

/** Descarga una imagen de una URL (fotos de producto de Shopify). */
async function descargar(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`No pude descargar la imagen de referencia (HTTP ${r.status})`);
  return Buffer.from(await r.arrayBuffer());
}

module.exports = { generar, descargar };
