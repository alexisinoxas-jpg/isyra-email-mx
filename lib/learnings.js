require('./env');

const fs = require('fs');
const path = require('path');

/**
 * Los cuatro archivos de aprendizaje que se inyectan en cada prompt.
 *
 * La idea central del sistema: un rechazo no sirve solo para rehacer ese
 * correo. Se acumula acá y entra en TODOS los prompts siguientes, así el
 * mismo error deja de aparecer.
 */

const DIR = path.join(__dirname, '..', 'learnings');

const ARCHIVOS = {
  tono: 'tono.md',            // destilado de las mejores campañas de Klaviyo
  metricas: 'metricas.md',    // qué asuntos/días/horas rinden mejor
  copy: 'copy.md',            // feedback acumulado de textos rechazados
  imagen: 'imagen.md',        // feedback acumulado de imágenes rechazadas
  rendimiento: 'rendimiento.md', // qué estructuras, ángulos e imágenes rinden mejor
  formato: 'formato.md',      // correcciones de maquetación y diseño de la plantilla
};

const CABECERAS = {
  tono: '# Tono de voz de ISYRA México\n\n_Se regenera solo con `node destilar-tono.js`. Podés corregirlo a mano._\n',
  metricas: '# Qué funciona, según las métricas de Klaviyo\n\n_Se regenera solo con `node destilar-tono.js`._\n',
  copy: '# Correcciones de texto\n\n_Cada línea salió de un correo que rechazaste. Se inyecta en todos los prompts de redacción._\n',
  imagen: '# Correcciones de imagen\n\n_Cada línea salió de una imagen que rechazaste. Se inyecta en todos los prompts de imagen._\n',
  rendimiento: '# Qué está funcionando de lo nuestro\n\n_Cruce de las métricas de Klaviyo con la estructura, el ángulo y la imagen de cada correo. Se regenera con `node rendimiento.js`._\n',
  formato: '# Correcciones de maquetación\n\n_Cosas del diseño del correo (tipografía, colores, espaciados, orden de los bloques). El robot NO las aplica solo: hay que tocar `templates/email.js`._\n',
};

function ruta(clave) {
  if (!ARCHIVOS[clave]) throw new Error(`Aprendizaje desconocido: ${clave}`);
  return path.join(DIR, ARCHIVOS[clave]);
}

function asegurarDir() {
  if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
}

function leer(clave) {
  const p = ruta(clave);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
}

/** Reemplaza el archivo entero (para los destilados automáticos). */
function escribir(clave, contenido) {
  asegurarDir();
  fs.writeFileSync(ruta(clave), `${CABECERAS[clave]}\n${contenido.trim()}\n`, 'utf8');
}

/**
 * Agrega una corrección al final, sin duplicar.
 * @param {string} clave 'copy' | 'imagen'
 * @param {string} feedback lo que escribió el usuario en Notion
 * @param {string} contexto de qué correo salió
 */
function agregar(clave, feedback, contexto) {
  const limpio = String(feedback || '').trim();
  if (!limpio) return false;

  asegurarDir();
  const p = ruta(clave);
  const actual = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : CABECERAS[clave] + '\n';

  // No repetir la misma corrección aunque venga de otro correo
  const yaEsta = actual.toLowerCase().includes(limpio.toLowerCase());
  if (yaEsta) return false;

  const linea = contexto ? `- ${limpio}  _(de: ${contexto})_` : `- ${limpio}`;
  fs.writeFileSync(p, `${actual.replace(/\s*$/, '')}\n${linea}\n`, 'utf8');
  return true;
}

// ---------------------------------------------------------------------------
// Sincronización con Google Drive
//
// Estos archivos son la memoria del sistema y contienen datos del negocio
// (ingresos, fragmentos de tus correos), así que NO viven en el repositorio.
// Viven en tu Drive, y el robot los baja al arrancar y los sube al cambiarlos.
// Sin esto, cada ejecución en GitHub empezaría sin memoria.
// ---------------------------------------------------------------------------

let carpetaCache;
async function carpetaDrive() {
  const raiz = process.env.DRIVE_FOLDER_EMAIL_MX;
  if (!raiz) return null;
  if (!carpetaCache) {
    const drive = require('./drive');
    carpetaCache = await drive.asegurarCarpeta('Aprendizajes', raiz);
  }
  return carpetaCache;
}

/** Sube un archivo a Drive, reemplazándolo si ya estaba. */
async function respaldar(clave) {
  const carpeta = await carpetaDrive();
  if (!carpeta) return false;
  const drive = require('./drive');
  const p = ruta(clave);
  if (!fs.existsSync(p)) return false;

  const contenido = fs.readFileSync(p);
  const existente = await drive.buscarArchivo(ARCHIVOS[clave], carpeta);
  if (existente) await drive.actualizarArchivo(existente.id, contenido, 'text/markdown');
  else await drive.subirArchivo(contenido, ARCHIVOS[clave], 'text/markdown', carpeta);

  // Drive sella el archivo con la hora de la subida, que queda por delante de
  // la del archivo local. Sin igualar las dos fechas, la siguiente pasada
  // creería que Drive es más nuevo y lo volvería a bajar, en un ida y vuelta
  // infinito. Copiamos la fecha de Drive al archivo local para cortar eso.
  const subido = await drive.buscarArchivo(ARCHIVOS[clave], carpeta);
  if (subido) {
    const t = subido.modificado / 1000;
    fs.utimesSync(p, t, t);
  }
  return true;
}

/**
 * Pone en línea la copia local y la de Drive, en los dos sentidos: gana
 * siempre la más reciente. En GitHub el disco arranca vacío, así que baja
 * todo; en tu computadora respeta lo que hayas editado a mano y lo sube.
 */
async function sincronizar() {
  const carpeta = await carpetaDrive();
  if (!carpeta) return { bajados: 0, subidos: 0 };
  const drive = require('./drive');
  asegurarDir();

  let bajados = 0, subidos = 0;
  for (const clave of Object.keys(ARCHIVOS)) {
    const p = ruta(clave);
    const local = fs.existsSync(p) ? fs.statSync(p).mtimeMs : 0;
    let remoto;
    try { remoto = await drive.buscarArchivo(ARCHIVOS[clave], carpeta); } catch { continue; }

    if (remoto && remoto.modificado > local + 1000) {
      fs.writeFileSync(p, await drive.descargarArchivo(remoto.id));
      bajados++;
    } else if (local && (!remoto || local > remoto.modificado + 1000)) {
      await respaldar(clave);
      subidos++;
    }
  }
  return { bajados, subidos };
}

/** Bloque de texto listo para inyectar en un prompt. */
function bloque(...claves) {
  const partes = [];
  for (const c of claves) {
    const contenido = leer(c).trim();
    if (!contenido) continue;
    partes.push(contenido);
  }
  return partes.join('\n\n---\n\n');
}

module.exports = {
  leer, escribir, agregar, bloque, ruta, DIR, ARCHIVOS,
  sincronizar, respaldar,
};
