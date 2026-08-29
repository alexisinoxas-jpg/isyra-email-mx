require('./env');

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Reintenta ante cortes de red y rate limits. Copiado del patrón ya probado
// en isyra-decision-loop/lib/notion.js.
async function notion(url, method = 'GET', body, intento = 0) {
  let res;
  try {
    res = await fetch(`https://api.notion.com/v1${url}`, {
      method,
      headers: {
        Authorization: `Bearer ${process.env.NOTION_TOKEN}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if (intento < 4) { await sleep(1000 * 2 ** intento); return notion(url, method, body, intento + 1); }
    throw new Error(`Notion sin conexión tras ${intento + 1} intentos: ${e.message}`);
  }
  if ((res.status === 429 || res.status >= 500) && intento < 4) {
    const espera = Number(res.headers.get('retry-after') || 0) * 1000 || 1000 * 2 ** intento;
    await sleep(espera);
    return notion(url, method, body, intento + 1);
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Notion ${res.status}: ${j.message || JSON.stringify(j)}`);
  return j;
}

async function queryAll(dbId, filter, sorts) {
  let cursor, out = [];
  do {
    const r = await notion(`/databases/${dbId}/query`, 'POST', {
      page_size: 100, start_cursor: cursor, filter, sorts,
    });
    out.push(...r.results);
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor);
  return out;
}

// --- lectores de properties -------------------------------------------------
const rich = p => (p?.rich_text || []).map(t => t.plain_text).join('');
const title = p => (p?.title || []).map(t => t.plain_text).join('');
const select = p => p?.select?.name || '';
const status = p => p?.status?.name || '';
const num = p => (typeof p?.number === 'number' ? p.number : null);
const url = p => p?.url || '';
const date = p => p?.date?.start || '';
const checkbox = p => !!p?.checkbox;
const files = p => (p?.files || []).map(f => f.external?.url || f.file?.url).filter(Boolean);

// --- escritores de properties -----------------------------------------------
// Notion rechaza rich_text de más de 2000 caracteres por elemento, así que
// partimos en trozos. La property acepta varios elementos y se concatenan.
const LIMITE_RICH = 2000;
function txt(s) {
  const v = String(s ?? '');
  if (!v) return { rich_text: [] };
  const trozos = [];
  for (let i = 0; i < v.length; i += LIMITE_RICH) trozos.push(v.slice(i, i + LIMITE_RICH));
  return { rich_text: trozos.map(t => ({ text: { content: t } })) };
}
const tit = s => ({ title: [{ text: { content: String(s ?? '').slice(0, 2000) } }] });
const sel = s => (s ? { select: { name: String(s) } } : { select: null });
const st = s => ({ status: { name: String(s) } });
const nmb = n => ({ number: typeof n === 'number' && isFinite(n) ? n : null });
const lnk = u => ({ url: u || null });
const fch = (iso, tz) => (iso ? { date: { start: iso, time_zone: tz } } : { date: null });
const chk = b => ({ checkbox: !!b });
const rel = ids => ({ relation: (Array.isArray(ids) ? ids : [ids]).filter(Boolean).map(id => ({ id })) });

async function updatePage(pageId, properties) {
  return notion(`/pages/${pageId}`, 'PATCH', { properties });
}

async function createPage(dbId, properties, children) {
  return notion('/pages', 'POST', {
    parent: { database_id: dbId },
    properties,
    ...(children ? { children } : {}),
  });
}

const log = (...a) => console.log(...a);

module.exports = {
  notion, queryAll, updatePage, createPage, log,
  rich, title, select, status, num, url, date, checkbox, files,
  txt, tit, sel, st, nmb, lnk, fch, chk, rel,
};
