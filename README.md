# Sistema de Email Marketing — ISYRA México

Un correo al día: 4 de venta y 3 de contenido de valor por semana, intercalados.
Se planifican de a 14 (dos semanas), los validás vos en Notion, y el sistema
genera la imagen, el HTML y deja la campaña lista en borrador en Klaviyo.

**Vos solo cambiás el Status en Notion. El robot hace el resto.**

---

## Cómo se usa el día a día

Todo pasa en la base **📧 Calendario de Emails MX** de Notion.

| Status | Qué significa | Qué hacés vos |
|---|---|---|
| `1 · Contenido creado / Por validar` | El texto está escrito | Leelo. Si te gusta → pasalo a `2`. Si no → escribí en **Feedback texto** y poné `↩ Rehacer texto` |
| `2 · Validado / Crear imagen` | Esperando al robot | Nada, esperá 15 min |
| `3 · Imagen creada / Por validar` | Hay 3 variantes en la página | Elegí **A**, **B** o **C** en *Variante elegida* → pasalo a `4`. Si ninguna sirve → escribí en **Feedback imagen** y poné `↩ Rehacer imagen` |
| `4 · Imagen validada / Crear HTML` | Esperando al robot | Nada |
| `5 · Código creado / Por subir` | El HTML está listo | Revisalo si querés → pasalo a `5` tal cual para que suba a Klaviyo |
| `6 · Subido / Programado` | Campaña en **borrador** en Klaviyo | Entrá a Klaviyo, revisá y **apretá enviar** |
| `7 · Enviado` | Ya salió | Nada: las métricas se llenan solas |
| `↩ Ajustar correo` | Para lo que no es ni texto ni imagen | Escribí en **Feedback general** y movela acá. El robot decide sola si toca el texto, la foto o la plantilla |
| `⏸ Pausado` | Falló 3 veces seguidas | Mirá qué pasa y arreglalo a mano |

### A quién se le envía cada correo

Cada fila tiene **Enviar a** y **No enviar a**, con tus listas y segmentos de
Klaviyo como opciones. Si los dejás vacíos, va a la lista general.

Ejemplo: un correo de reactivación tiene sentido mandarlo solo a *Clientes ISYRA
(1 pedido)*; uno de primera compra, a los que todavía no compraron.

Cuando crees una lista o segmento nuevo en Klaviyo, corré `node sync-audiencias.js`
para que aparezca en Notion.

**Lo importante:** cada vez que escribís un feedback, no se usa solo para ese
correo. Se guarda en `learnings/` y entra en **todos** los correos siguientes.
Si decís "muy oscura, no se ve el producto", deja de pasar de ahí en adelante.

---

## Puesta en marcha (una sola vez)

### 1. Lo que tenés que conseguir vos

- **Clave privada de Klaviyo** (Settings → API keys → Create Private API Key)
  con estos permisos: `campaigns` (lectura y escritura), `templates` (escritura),
  `images` (escritura), `lists`, `segments`, `metrics` (lectura).
- **Página de Notion** donde vivan las bases. Creá una página en blanco,
  compartila con la integración, y copiá su ID de la URL.
- **Carpeta en Google Drive** para el archivo. Copiá su ID de la URL
  (`drive.google.com/drive/folders/ESTE_ES_EL_ID`).
- **Gmail dedicado** para suscribirte a los 5 competidores, con una
  [contraseña de aplicación](https://myaccount.google.com/apppasswords).
- **Logo de ISYRA** en PNG.

Todo eso va al archivo `.env` (mirá `.env.example`). Las demás credenciales
(Notion, Claude, OpenAI, Shopify, Drive) se toman solas de tus otros proyectos.

### 2. Los comandos, en orden

```bash
npm install

node doctor.js                              # ¿está todo conectado?
node klaviyo-setup.js                       # ver listas y elegir a quién enviar
node klaviyo-setup.js --lista <id>
node klaviyo-setup.js --logo C:/ruta/logo.png

node setup-notion.js --listar               # ver dónde crear las bases
node setup-notion.js                        # crea las 3 bases
node seed-fechas.js                         # carga el calendario mexicano

node destilar-tono.js                       # aprende tu tono de Klaviyo
```

Después de `destilar-tono.js`, **abrí `learnings/tono.md` y corregí lo que no
te represente**. Ese documento guía todo lo que se escriba de acá en adelante.

### 3. Primera quincena

```bash
node plan-quincena.js --dry-run   # prueba: no toca Notion, deja el JSON en salida/
node plan-quincena.js             # de verdad: crea 14 correos en Notion
```

---

## Comandos

| Comando | Para qué |
|---|---|
| `npm run doctor` | Revisa credenciales y conexiones |
| `npm run plan` | Planifica los próximos 14 correos |
| `npm run plan:prueba` | Igual pero sin escribir en Notion |
| `npm run worker` | Procesa lo que esté pendiente según el Status |
| `npm run metricas` | Baja las métricas de Klaviyo a Notion |
| `npm run tono` | Regenera `learnings/tono.md` y `metricas.md` |
| `npm run competencia` | Lee el buzón de competidores |
| `npm run fechas` | Recarga el calendario estacional |

Opciones útiles: `--dry-run` en casi todos, `--desde 2026-09-07` y `--dias 7`
en `plan-quincena`, `--uno` en `worker`.

---

## Automatización

El robot corre en **GitHub Actions**, no en tu computadora. Así funciona aunque
la tengas apagada.

| Tarea | Cuándo (hora de México) |
|---|---|
| **Robot** — revisa Notion y actúa según el Status | cada 15 minutos |
| Buzón de la competencia | todos los días, 07:00 |
| Métricas de Klaviyo → Notion | todos los días, 09:00 |
| Planificar la próxima quincena | domingos, 08:00 |
| Volver a destilar tono y métricas | día 1 de cada mes, 08:30 |

**Botón en Notion:** hay una guía paso a paso en [BOTON-NOTION.md](BOTON-NOTION.md) para
poner un botón que dispare el robot al instante (Notion → Make → GitHub).

**Para forzar algo sin esperar:** entrá al repositorio en GitHub → pestaña
**Actions** → elegí *Robot* o *Tareas programadas* → botón **Run workflow**.
Funciona igual desde el celular.

La planificación quincenal corre todos los domingos, pero solo crea correos si
el período que viene está vacío. Por eso en la práctica genera una tanda cada
dos semanas, sin duplicar nunca.

### Dónde viven las cosas

Las claves están en **Settings → Secrets and variables → Actions** del
repositorio. El código es público; las claves no.

Los archivos de `learnings/` **no están en el repositorio** — contienen datos de
tu negocio. Viven en tu Google Drive, en la carpeta `Aprendizajes`, y el robot
los baja al arrancar y los sube cuando cambian. Podés editarlos ahí a mano.

<!-- alternativa local -->
Si alguna vez querés correrlo en tu PC en vez de GitHub, `instalar-tareas.bat`
(clic derecho → *Ejecutar como administrador*) programa las mismas tareas en
Windows. No hace falta si ya usás GitHub.

---

## Cómo aprende

Cuatro archivos en `learnings/`, que se inyectan en cada prompt:

| Archivo | De dónde sale | Cuándo se actualiza |
|---|---|---|
| `tono.md` | Tus 20 mejores campañas de Klaviyo | mensual (`destilar-tono.js`) |
| `metricas.md` | Qué asunto, día y hora rinden mejor | mensual |
| `copy.md` | Cada texto que rechazaste | en cada rechazo |
| `imagen.md` | Cada imagen que rechazaste | en cada rechazo |

Podés editarlos a mano cuando quieras. Son texto plano.

---

## Anti-repetición

Las **ideas** se pueden repetir. La **forma de escribir**, no.

`estructuras.json` tiene 12 formas de escribir contenido de valor y 8 de venta.
El planificador rota obligatoriamente y mira los últimos 20 correos para no
repetir ni la estructura ni la manera de arrancar. Con 14 correos por quincena,
ninguna estructura se repite dentro de la misma tanda.

Si querés agregar o cambiar formas de escribir, editá `estructuras.json`.

---

## Detalles que conviene saber

- **La imagen se guarda en dos lados.** En Drive queda tu archivo maestro,
  organizado por año/mes/correo. En Klaviyo queda la copia que realmente carga
  el correo: los enlaces de Google Drive **no funcionan** dentro de un email,
  Gmail y Outlook los bloquean.
- **Las imágenes son 9:16 exacto (1152×2048)** — te sirven también para
  historias y reels. En el correo se muestran a 440px de ancho para que no
  ocupen tres pantallas.
- **El HTML no cabe en una columna de Notion** (tope 2.000 caracteres), así que
  va en el cuerpo de la página partido en bloques, más el archivo en Drive.
- **La campaña queda en BORRADOR.** El sistema nunca envía. El botón de enviar
  lo apretás vos en Klaviyo.
- **Un correo diario es agresivo.** `metricas.js` avisa si las bajas pasan de
  0,5% por envío. Si eso se repite, conviene bajar a 5 por semana.

## Costo

Alrededor de **US$10 al mes**: Claude ~US$1 por quincena (la generación de los
14 correos cuesta unos US$0.32) y las imágenes ~US$0.05 cada una, 3 variantes
por correo. Notion, Drive, Gmail y la API de Klaviyo no cobran extra.
