require('./env');

/**
 * Google Drive vía OAuth con refresh token (NO service account).
 *
 * Por qué OAuth: las service accounts no tienen quota de almacenamiento en
 * cuentas Gmail personales, así que subir archivos falla con "Service Accounts
 * do not have storage quota". Con OAuth los archivos quedan en el Drive del
 * usuario, que sí tiene quota. Mismo razonamiento que cod-analysis.
 *
 * Scope drive.file: la app solo ve lo que ella misma crea, pero sí puede crear
 * dentro de una carpeta ajena si conoce su ID. Por eso la carpeta madre la crea
 * el usuario a mano y nos pasa el ID.
 */

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const CARPETA = 'application/vnd.google-apps.folder';

let cache = { token: null, expira: 0 };

async function accessToken() {
  if (cache.token && Date.now() < cache.expira) return cache.token;

  const { GOOGLE_DRIVE_OAUTH_KEY: id, GOOGLE_DRIVE_OAUTH_SECRET: secret,
          GOOGLE_DRIVE_REFRESH_TOKEN: refresh } = process.env;
  if (!id || !secret || !refresh) {
    throw new Error('Faltan GOOGLE_DRIVE_OAUTH_KEY / SECRET / REFRESH_TOKEN (salen de cod-analysis/.env).');
  }

  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: id, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token',
    }),
  });
  const j = await r.json();
  if (!j.access_token) {
    throw new Error(`Drive: no pude refrescar el token — ${j.error_description || j.error || 'error desconocido'}`);
  }
  cache = { token: j.access_token, expira: Date.now() + (j.expires_in - 60) * 1000 };
  return cache.token;
}

async function api(url, opciones = {}) {
  const token = await accessToken();
  const r = await fetch(url, {
    ...opciones,
    headers: { Authorization: `Bearer ${token}`, ...(opciones.headers || {}) },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Drive ${r.status}: ${j.error?.message || JSON.stringify(j).slice(0, 200)}`);
  return j;
}

const escapar = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

async function buscarCarpeta(nombre, parentId) {
  const q = [
    `name='${escapar(nombre)}'`,
    `mimeType='${CARPETA}'`,
    `'${escapar(parentId)}' in parents`,
    'trashed=false',
  ].join(' and ');
  const j = await api(`${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=10`);
  return j.files?.[0]?.id || null;
}

async function crearCarpeta(nombre, parentId) {
  const j = await api(`${DRIVE}?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: nombre, mimeType: CARPETA, parents: [parentId] }),
  });
  return j.id;
}

/** Devuelve el ID de la carpeta, creándola solo si no existe. */
async function asegurarCarpeta(nombre, parentId) {
  return (await buscarCarpeta(nombre, parentId)) || crearCarpeta(nombre, parentId);
}

/** Busca un archivo por nombre dentro de una carpeta. Devuelve {id, modificado} o null. */
async function buscarArchivo(nombre, parentId) {
  const q = [
    `name='${escapar(nombre)}'`,
    `'${escapar(parentId)}' in parents`,
    'trashed=false',
  ].join(' and ');
  const j = await api(`${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)&pageSize=10`);
  const f = j.files?.[0];
  return f ? { id: f.id, modificado: new Date(f.modifiedTime).getTime() } : null;
}

/** Descarga el contenido de un archivo como Buffer. */
async function descargarArchivo(fileId) {
  const token = await accessToken();
  const r = await fetch(`${DRIVE}/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!r.ok) throw new Error(`Drive ${r.status} al descargar ${fileId}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Reemplaza el contenido de un archivo existente. */
async function actualizarArchivo(fileId, buffer, mime) {
  const token = await accessToken();
  const r = await fetch(`${UPLOAD}/${fileId}?uploadType=media&fields=id`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': mime },
    body: Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.id) throw new Error(`Drive rechazó la actualización: ${j.error?.message || 'error'}`);
  return j.id;
}

/** asegurarRuta(['2026','11-Noviembre','2026-11-14_venta_x'], raiz) → id de la última */
async function asegurarRuta(tramos, raizId) {
  let actual = raizId;
  for (const t of tramos) actual = await asegurarCarpeta(t, actual);
  return actual;
}

/** Sube (o reemplaza) un archivo dentro de una carpeta. Devuelve {id, link}. */
async function subirArchivo(buffer, nombre, mime, parentId) {
  const token = await accessToken();
  const limite = '-isyra-email-boundary-';
  const metadata = { name: nombre, parents: [parentId] };

  const cuerpo = Buffer.concat([
    Buffer.from(
      `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n--${limite}\r\nContent-Type: ${mime}\r\n\r\n`,
      'utf8'
    ),
    Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer),
    Buffer.from(`\r\n--${limite}--\r\n`, 'utf8'),
  ]);

  const r = await fetch(`${UPLOAD}?uploadType=multipart&fields=id,webViewLink`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${limite}`,
    },
    body: cuerpo,
  });
  const j = await r.json().catch(() => ({}));
  if (!j.id) throw new Error(`Drive rechazó la subida: ${j.error?.message || JSON.stringify(j).slice(0, 200)}`);
  return { id: j.id, link: j.webViewLink || `https://drive.google.com/file/d/${j.id}/view` };
}

/**
 * Healthcheck: ¿podemos escribir dentro de la carpeta madre?
 *
 * No sirve consultar la carpeta con files.get: el scope drive.file solo deja
 * *ver* lo que la propia app creó, así que una carpeta creada a mano por el
 * usuario devuelve 404 aunque sí podamos escribir dentro. Lo que importa es
 * poder crear, así que eso es lo que se prueba — y se limpia enseguida.
 */
async function verificar(folderId) {
  const id = await crearCarpeta('.permisos', folderId);
  const token = await accessToken();
  await fetch(`${DRIVE}/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  return 'se puede escribir';
}

module.exports = {
  accessToken, buscarCarpeta, crearCarpeta, asegurarCarpeta,
  asegurarRuta, subirArchivo, verificar,
  buscarArchivo, descargarArchivo, actualizarArchivo,
};
