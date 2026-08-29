const fs = require('fs');
const path = require('path');

// Fuentes de credenciales, en orden de prioridad. El .env propio manda; el
// resto son los proyectos donde ya viven esos tokens (ver plan: reutilizar
// credenciales existentes en vez de crear apps nuevas).
const FUENTES = [
  path.join(__dirname, '..', '.env'),
  'C:/Users/alexi/isyra-creative-strategy/.env',   // ANTHROPIC_API_KEY (con saldo)
  'C:/Users/alexi/isyra-decision-loop/.env',       // NOTION_TOKEN
  'C:/Users/alexi/image-ads-creator/.env',         // OPENAI_API_KEY
  'C:/Users/alexi/soporte-clientes/.env',          // SHOPIFY_MX_*
  'C:/Users/alexi/cod-analysis/.env',              // GOOGLE_DRIVE_OAUTH_*
  'C:/Users/alexi/cod-analysis/.env.local',
];

function parseEnvFile(p) {
  const out = {};
  if (!fs.existsSync(p)) return out;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    // Corta comentarios al final de línea solo si el valor no venía citado
    if (!/^["']/.test(v)) v = v.replace(/\s+#.*$/, '').trim();
    out[m[1]] = v.replace(/^["']|["']$/g, '');
  }
  return out;
}

let cargado = false;
function loadEnv() {
  if (cargado) return;
  cargado = true;
  for (const p of FUENTES) {
    const vars = parseEnvFile(p);
    for (const [k, v] of Object.entries(vars)) {
      if (!process.env[k] && v) process.env[k] = v;
    }
  }
}
loadEnv();

// Falla temprano y en castellano: es más útil que un 401 críptico a mitad de corrida.
function requerir(...nombres) {
  const faltan = nombres.filter(n => !process.env[n]);
  if (faltan.length) {
    throw new Error(
      `Faltan credenciales en el .env: ${faltan.join(', ')}\n` +
      `Agregalas en C:/Users/alexi/isyra-email-mx/.env (ver .env.example).`
    );
  }
}

// De dónde salió cada variable — para el diagnóstico de `node doctor.js`.
function origen(nombre) {
  for (const p of FUENTES) {
    if (parseEnvFile(p)[nombre]) return p;
  }
  return process.env[nombre] ? '(variable de entorno del sistema)' : null;
}

module.exports = { loadEnv, requerir, origen, FUENTES };
