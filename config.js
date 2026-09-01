require('./lib/env');

// ---------------------------------------------------------------------------
// Marca
// ---------------------------------------------------------------------------
const MARCA = {
  nombre: 'ISYRA',
  mercado: 'México',
  pais: 'MX',
  moneda: 'MXN',
  tz: 'America/Mexico_City',
  firma: 'un abrazo, Sofía',
  remitente: 'Sofía de ISYRA',
  sitio: process.env.SHOPIFY_MX_DOMAIN || 'isyra.mx',
  logoUrl: process.env.ISYRA_LOGO_URL || '',   // se llena al subir el logo a Klaviyo
};

// ---------------------------------------------------------------------------
// Estados del flujo. Se implementan como Select (no Status) porque la API de
// Notion no permite crear ni editar propiedades de tipo Status — solo se
// pueden hacer a mano desde la interfaz. El prefijo numérico los mantiene
// ordenados en el tablero.
// ---------------------------------------------------------------------------
const S = {
  BORRADOR:       '1 · Contenido creado / Por validar',
  CREAR_IMAGEN:   '2 · Validado / Crear imagen',
  VALIDAR_IMAGEN: '3 · Imagen creada / Por validar',
  CREAR_HTML:     '4 · Imagen validada / Crear HTML',
  POR_SUBIR:      '5 · Código creado / Por subir',
  PROGRAMADO:     '6 · Subido / Programado',
  ENVIADO:        '7 · Enviado',
  REHACER_TEXTO:  '↩ Rehacer texto',
  REHACER_IMAGEN: '↩ Rehacer imagen',
  AJUSTAR:        '↩ Ajustar correo',
  PAUSADO:        '⏸ Pausado / Revisar a mano',
};

const COLOR_STATUS = {
  [S.BORRADOR]: 'yellow',
  [S.CREAR_IMAGEN]: 'blue',
  [S.VALIDAR_IMAGEN]: 'purple',
  [S.CREAR_HTML]: 'pink',
  [S.POR_SUBIR]: 'orange',
  [S.PROGRAMADO]: 'green',
  [S.ENVIADO]: 'gray',
  [S.REHACER_TEXTO]: 'red',
  [S.REHACER_IMAGEN]: 'red',
  [S.AJUSTAR]: 'orange',
  [S.PAUSADO]: 'brown',
};

// ---------------------------------------------------------------------------
// Calendario semanal: 4 de venta + 3 de valor, intercalados.
// getDay(): 0=domingo … 6=sábado
// ---------------------------------------------------------------------------
const VENTA = 'Venta directa';
const VALOR = 'Contenido de valor';

const PLAN_SEMANAL = {
  1: { tipo: VENTA, hora: '10:00' },  // lunes
  2: { tipo: VALOR, hora: '19:00' },  // martes
  3: { tipo: VENTA, hora: '10:00' },  // miércoles
  4: { tipo: VALOR, hora: '19:00' },  // jueves
  5: { tipo: VENTA, hora: '10:00' },  // viernes
  6: { tipo: VALOR, hora: '19:00' },  // sábado
  0: { tipo: VENTA, hora: '10:00' },  // domingo
};

// ---------------------------------------------------------------------------
// Límites operativos
// ---------------------------------------------------------------------------
const LIMITES = {
  maxIntentosImagen: 3,      // tras esto el correo pasa a PAUSADO
  maxIntentosTexto: 3,
  variantesPorIntento: 3,    // cuántas imágenes se generan cada vez
  correosPorTanda: 3,        // en fase de prueba: pocos, con feedback entre medio
  historialAntiRepeticion: 20, // cuántos correos previos mira para no repetirse
};

// ---------------------------------------------------------------------------
// Imagen
// ---------------------------------------------------------------------------
const IMAGEN = {
  modelo: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2',
  size: '1152x2048',         // 9:16 exacto (lados múltiplos de 16)
  calidad: process.env.IMAGE_QUALITY || 'medium',
  anchoEnEmail: 600,         // px: de borde a borde del correo
};

// ---------------------------------------------------------------------------
// IDs de bases de Notion (los llena setup-notion.js escribiéndolos al .env)
// ---------------------------------------------------------------------------
const DB = {
  emails: process.env.NOTION_DB_EMAILS || '',
  competencia: process.env.NOTION_DB_COMPETENCIA || '',
  fechas: process.env.NOTION_DB_FECHAS || '',
};

const KLAVIYO = {
  base: 'https://a.klaviyo.com/api',
  revision: '2026-07-15',
  listId: process.env.KLAVIYO_LIST_ID || '',
  metricaConversion: process.env.KLAVIYO_CONVERSION_METRIC_ID || '',
};

module.exports = {
  MARCA, S, COLOR_STATUS, PLAN_SEMANAL, VENTA, VALOR,
  LIMITES, IMAGEN, DB, KLAVIYO,
};
