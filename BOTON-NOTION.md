# Botón en Notion para forzar al robot

El robot revisa Notion cada 15 minutos. Este botón sirve para no esperar: lo
aprietas y arranca en el momento.

## Por qué hace falta Make en el medio

El botón de Notion manda su propio paquete de datos (las propiedades de la
página) y no deja elegir el contenido. GitHub, en cambio, exige un campo
llamado `event_type` y rechaza cualquier otra cosa con un error 400.

Make hace de traductor: recibe el aviso de Notion (le da igual el formato) y
llama a GitHub con lo que GitHub espera.

De paso resuelve algo importante: **el token de GitHub queda guardado en Make,
no en Notion**. Si estuviera en el botón de Notion, cualquiera con permiso de
edición sobre esa página podría leerlo.

```
[Botón en Notion]  →  [Webhook de Make]  →  [GitHub /dispatches]  →  Robot
   sin token          traduce y añade         event_type: robot
                       el token
```

---

## Paso 1 · Crear el token de GitHub (2 minutos)

1. Entrá a **https://github.com/settings/personal-access-tokens/new**
2. Rellená así:
   - **Token name:** `Notion - boton robot`
   - **Expiration:** 1 año (anotá la fecha; habrá que renovarlo)
   - **Repository access:** *Only select repositories* → elegí **isyra-email-mx**
   - **Permissions** → *Repository permissions* → buscá **Contents** y ponelo
     en **Read and write**
3. **Generate token** y copiá el valor (empieza con `github_pat_`). Se muestra
   una sola vez.

> Ese token solo puede tocar este repositorio. Si algún día se filtra, lo
> borrás desde la misma página y no afecta a nada más.

---

## Paso 2 · Armar el escenario en Make (5 minutos)

1. En Make, **Create a new scenario**.
2. Primer módulo: buscá **Webhooks** → **Custom webhook** → **Add** → ponele
   `Notion - forzar robot` → **Save**.
   Make te muestra una URL tipo `https://hook.eu2.make.com/xxxxxxxx`.
   **Copiala**, la vas a usar en el paso 3.
3. Segundo módulo: **HTTP** → **Make a request**. Configuralo así:

   | Campo | Valor |
   |---|---|
   | URL | `https://api.github.com/repos/alexisinoxas-jpg/isyra-email-mx/dispatches` |
   | Method | `POST` |
   | Body type | `Raw` |
   | Content type | `JSON (application/json)` |
   | Request content | `{"event_type":"robot"}` |

   Y en **Headers**, agregá dos:

   | Key | Value |
   |---|---|
   | `Authorization` | `Bearer github_pat_...` ← el token del paso 1 |
   | `Accept` | `application/vnd.github+json` |

4. **Guardá** el escenario y activalo con el interruptor **ON** (abajo a la
   izquierda). Si queda apagado, el botón no hace nada.

---

## Paso 3 · Crear el botón en Notion (1 minuto)

1. Abrí la página **EMAIL MX** (o la base *Calendario de Emails MX*).
2. Escribí `/botón` y creá uno.
3. Ponele de nombre **⚡ Forzar robot**.
4. En acciones: **Enviar webhook** (*Send webhook*).
5. Pegá la **URL de Make** del paso 2.
6. No hace falta agregar ninguna cabecera: el token ya está en Make.
7. Guardá.

Listo. Al apretarlo, el robot arranca en unos segundos.

---

## Comprobar que funciona

Apretá el botón y entrá a
**https://github.com/alexisinoxas-jpg/isyra-email-mx/actions**.
Debería aparecer una ejecución nueva de *Robot* marcada como
`repository_dispatch`.

Si no pasa nada, revisá en este orden:

| Síntoma | Causa habitual |
|---|---|
| En Make no entra nada | El escenario está en OFF |
| Make marca error 401 | El token está mal copiado o le falta el `Bearer ` delante |
| Make marca error 403 | Al token le falta el permiso **Contents: Read and write** |
| Make marca error 400 | El *Request content* no es exactamente `{"event_type":"robot"}` |
| Todo OK pero no corre | El repositorio del token no es `isyra-email-mx` |

---

## Botones para las otras tareas

Mismo procedimiento, duplicando el escenario en Make y cambiando solo el
`event_type` del *Request content*:

| Botón | Request content | Qué hace |
|---|---|---|
| ⚡ Forzar robot | `{"event_type":"robot"}` | Procesa lo pendiente según el Status |
| 📊 Bajar métricas | `{"event_type":"metricas"}` | Trae los números de Klaviyo |
| 📚 Leer competencia | `{"event_type":"competencia"}` | Revisa el buzón de los competidores |
| 🗓️ Planificar quincena | `{"event_type":"quincena"}` | Genera los próximos 14 correos |
| 🧠 Repasar aprendizajes | `{"event_type":"aprendizaje"}` | Vuelve a destilar tono y métricas |

> El de **quincena** no duplica nada: si el período que viene ya tiene correos,
> no crea ninguno.
