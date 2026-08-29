/**
 * Diagnóstico: qué credenciales encontró el sistema y qué conexiones funcionan.
 * Nunca imprime el valor de un token, solo si está y de qué archivo salió.
 *
 *   node doctor.js
 */
require('./lib/env');
const { origen } = require('./lib/env');
const { DB, KLAVIYO, MARCA } = require('./config');

const OK = '  ✓', NO = '  ✗', AV = '  !';
const linea = t => console.log(`\n${t}\n${'─'.repeat(t.length)}`);

function credencial(nombre, obligatoria = true) {
  const v = process.env[nombre];
  if (!v) {
    console.log(`${obligatoria ? NO : AV} ${nombre} — no encontrada`);
    return false;
  }
  const src = origen(nombre) || '';
  const corto = src.replace('C:/Users/alexi/', '').replace(/\\/g, '/');
  console.log(`${OK} ${nombre} — ${v.length} caracteres · ${corto || 'entorno'}`);
  return true;
}

async function probar(nombre, fn) {
  try {
    const detalle = await fn();
    console.log(`${OK} ${nombre}${detalle ? ' — ' + detalle : ''}`);
    return true;
  } catch (e) {
    console.log(`${NO} ${nombre} — ${e.message.slice(0, 160)}`);
    return false;
  }
}

async function main() {
  console.log(`\nISYRA Email ${MARCA.mercado} · diagnóstico`);

  linea('Credenciales reutilizadas');
  credencial('NOTION_TOKEN');
  credencial('ANTHROPIC_API_KEY');
  credencial('OPENAI_API_KEY');
  credencial('SHOPIFY_MX_TOKEN', false);
  credencial('SHOPIFY_MX_DOMAIN', false);
  credencial('GOOGLE_DRIVE_OAUTH_KEY', false);
  credencial('GOOGLE_DRIVE_OAUTH_SECRET', false);
  credencial('GOOGLE_DRIVE_REFRESH_TOKEN', false);

  linea('Credenciales nuevas');
  const hayKlaviyo = credencial('KLAVIYO_API_KEY');
  credencial('GMAIL_COMPETENCIA_ADDRESS', false);
  credencial('GMAIL_COMPETENCIA_APP_PASSWORD', false);
  credencial('DRIVE_FOLDER_EMAIL_MX', false);

  linea('Bases de Notion');
  for (const [k, v] of Object.entries(DB)) {
    console.log(v ? `${OK} ${k} — ${v}` : `${NO} ${k} — sin configurar (corré: node setup-notion.js)`);
  }

  linea('Conexiones');

  if (process.env.NOTION_TOKEN) {
    await probar('Notion', async () => {
      const { notion } = require('./lib/notion');
      const r = await notion('/users/me');
      return r.name || r.bot?.owner?.type || 'conectado';
    });
    if (DB.emails) {
      await probar('Notion · DB Emails', async () => {
        const { notion } = require('./lib/notion');
        const r = await notion(`/databases/${DB.emails}`);
        return `${Object.keys(r.properties).length} columnas`;
      });
    }
  }

  if (hayKlaviyo) {
    await probar('Klaviyo', async () => {
      const r = await fetch(`${KLAVIYO.base}/accounts`, {
        headers: {
          Authorization: `Klaviyo-API-Key ${process.env.KLAVIYO_API_KEY}`,
          revision: KLAVIYO.revision,
          accept: 'application/vnd.api+json',
        },
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.errors?.[0]?.detail || `HTTP ${r.status}`);
      const a = j.data?.[0]?.attributes || {};
      return `${a.contact_information?.organization_name || 'cuenta'} · ${a.locale || ''}`;
    });

    await probar('Klaviyo · campañas de email enviadas', async () => {
      const filtro = encodeURIComponent("equals(messages.channel,'email')");
      const r = await fetch(`${KLAVIYO.base}/campaigns?filter=${filtro}&page[size]=50`, {
        headers: {
          Authorization: `Klaviyo-API-Key ${process.env.KLAVIYO_API_KEY}`,
          revision: KLAVIYO.revision,
          accept: 'application/vnd.api+json',
        },
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.errors?.[0]?.detail || `HTTP ${r.status}`);
      const enviadas = (j.data || []).filter(c => c.attributes?.status === 'Sent');
      return `${j.data?.length || 0} campañas (${enviadas.length} enviadas)`;
    });
  }

  if (process.env.SHOPIFY_MX_TOKEN && process.env.SHOPIFY_MX_DOMAIN) {
    await probar('Shopify MX', async () => {
      const dom = process.env.SHOPIFY_MX_DOMAIN.replace(/^https?:\/\//, '').replace(/\/$/, '');
      const v = process.env.SHOPIFY_API_VERSION || '2024-10';
      const r = await fetch(`https://${dom}/admin/api/${v}/shop.json`, {
        headers: { 'X-Shopify-Access-Token': process.env.SHOPIFY_MX_TOKEN },
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      return `${j.shop?.name} · ${j.shop?.currency}`;
    });
  }

  if (process.env.GOOGLE_DRIVE_REFRESH_TOKEN) {
    await probar('Google Drive', async () => {
      const r = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: process.env.GOOGLE_DRIVE_OAUTH_KEY,
          client_secret: process.env.GOOGLE_DRIVE_OAUTH_SECRET,
          refresh_token: process.env.GOOGLE_DRIVE_REFRESH_TOKEN,
          grant_type: 'refresh_token',
        }),
      });
      const j = await r.json();
      if (!j.access_token) throw new Error(j.error_description || j.error || 'sin access_token');
      const u = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
        headers: { Authorization: `Bearer ${j.access_token}` },
      }).then(x => x.json());
      return u.user?.emailAddress || 'token válido';
    });
  }

  if (process.env.ANTHROPIC_API_KEY) {
    await probar('Claude', async () => {
      const r = await fetch('https://api.anthropic.com/v1/models?limit=1', {
        headers: {
          'x-api-key': process.env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
        },
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error?.message || `HTTP ${r.status}`);
      return 'clave válida';
    });
  }

  if (process.env.OPENAI_API_KEY) {
    await probar('OpenAI (imágenes)', async () => {
      const r = await fetch('https://api.openai.com/v1/models/gpt-image-2', {
        headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        throw new Error(j.error?.message || `HTTP ${r.status}`);
      }
      return 'gpt-image-2 disponible';
    });
  }

  console.log('');
}

main().catch(e => { console.error('\n✗', e.message, '\n'); process.exit(1); });
