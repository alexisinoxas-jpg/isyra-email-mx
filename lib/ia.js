require('./env');
const Anthropic = require('@anthropic-ai/sdk');

/**
 * Cliente de Claude para redacción y análisis.
 *
 * Se usa claude-opus-5 con pensamiento adaptativo. Para las salidas que el
 * sistema tiene que procesar (los 14 correos de la quincena, el análisis de un
 * email de la competencia) se usan structured outputs con JSON schema: la API
 * garantiza que la respuesta cumple el esquema, así que no hay que parsear
 * texto suelto ni rezar para que el JSON venga bien formado.
 *
 * Se transmite en streaming siempre: una quincena completa son ~25k tokens de
 * salida y una petición sin streaming se cortaría por timeout HTTP.
 */

const MODELO = process.env.CLAUDE_MODEL || 'claude-opus-5';

let cliente;
function claude() {
  if (!cliente) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error('Falta ANTHROPIC_API_KEY en el .env (sale de isyra-creative-strategy).');
    }
    cliente = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return cliente;
}

/**
 * Pide texto libre.
 * @param {{system?: string, prompt: string, maxTokens?: number, effort?: string}} opciones
 */
async function texto({ system, prompt, maxTokens = 16000, effort = 'high' }) {
  const stream = claude().messages.stream({
    model: MODELO,
    max_tokens: maxTokens,
    thinking: { type: 'adaptive' },
    output_config: { effort },
    ...(system ? { system } : {}),
    messages: [{ role: 'user', content: prompt }],
  });
  const mensaje = await stream.finalMessage();
  if (mensaje.stop_reason === 'refusal') {
    throw new Error(`Claude declinó la petición (${mensaje.stop_details?.category || 'sin categoría'})`);
  }
  // max_tokens cubre el pensamiento MÁS la respuesta, así que un presupuesto
  // corto puede devolver un texto cortado a media frase sin ningún error.
  if (mensaje.stop_reason === 'max_tokens') {
    throw new Error(
      `La respuesta se cortó por límite de tokens (maxTokens: ${maxTokens}). ` +
      `Subilo o bajá el effort.`
    );
  }
  return mensaje.content.filter(b => b.type === 'text').map(b => b.text).join('');
}

/**
 * Pide una respuesta que cumpla un JSON schema y la devuelve ya parseada.
 *
 * Ojo con el esquema: la API no admite minLength/maxLength/minimum/maximum ni
 * esquemas recursivos, y todo objeto necesita additionalProperties:false con
 * su lista de required completa.
 */
async function json({ system, prompt, schema, maxTokens = 32000, effort = 'high' }) {
  const stream = claude().messages.stream({
    model: MODELO,
    max_tokens: maxTokens,
    thinking: { type: 'adaptive' },
    output_config: { effort, format: { type: 'json_schema', schema } },
    ...(system ? { system } : {}),
    messages: [{ role: 'user', content: prompt }],
  });
  const mensaje = await stream.finalMessage();

  if (mensaje.stop_reason === 'refusal') {
    throw new Error(`Claude declinó la petición (${mensaje.stop_details?.category || 'sin categoría'})`);
  }
  if (mensaje.stop_reason === 'max_tokens') {
    throw new Error(`La respuesta se cortó por límite de tokens (subí maxTokens, ahora ${maxTokens}).`);
  }

  const crudo = mensaje.content.filter(b => b.type === 'text').map(b => b.text).join('');
  try {
    return { datos: JSON.parse(crudo), uso: mensaje.usage };
  } catch (e) {
    throw new Error(`La respuesta no era JSON válido: ${crudo.slice(0, 300)}`);
  }
}

/** Coste aproximado en USD de una llamada, para el log. */
function coste(uso) {
  if (!uso) return 0;
  const entrada = (uso.input_tokens || 0) + (uso.cache_creation_input_tokens || 0);
  const lectura = uso.cache_read_input_tokens || 0;
  const salida = uso.output_tokens || 0;
  return (entrada * 5 + lectura * 0.5 + salida * 25) / 1e6;
}

module.exports = { texto, json, coste, MODELO };
