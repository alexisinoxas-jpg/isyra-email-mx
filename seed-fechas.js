/**
 * Carga el calendario estacional mexicano en la DB de Fechas.
 *
 * Calcula las fechas móviles (Semana Santa, Buen Fin, Black Friday, Hot Sale,
 * Día del Padre) para el año en curso y el siguiente, así el planificador
 * nunca se queda ciego al cruzar diciembre.
 *
 * Es idempotente: no duplica filas que ya existan con el mismo nombre y año.
 *
 *   node seed-fechas.js            → carga año actual + siguiente
 *   node seed-fechas.js 2027       → carga solo ese año
 */
require('./lib/env');
const { queryAll, createPage, title, date, log, tit, fch, sel, txt, nmb, chk } = require('./lib/notion');
const { DB } = require('./config');

const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

// --- fechas móviles ---------------------------------------------------------

// Domingo de Pascua (algoritmo de Meeus/Jones/Butcher, calendario gregoriano)
function pascua(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, mes - 1, dia));
}

const menosDias = (fecha, n) => new Date(fecha.getTime() - n * 86400000);
const aIso = f => f.toISOString().slice(0, 10);

// n-ésimo día de la semana de un mes. diaSemana: 0=domingo … 6=sábado
function nEsimoDiaSemana(y, mes, diaSemana, n) {
  const primero = new Date(Date.UTC(y, mes - 1, 1));
  const desplazamiento = (diaSemana - primero.getUTCDay() + 7) % 7;
  return new Date(Date.UTC(y, mes - 1, 1 + desplazamiento + (n - 1) * 7));
}

function fechasMoviles(y) {
  const dom = pascua(y);
  const juevesSanto = menosDias(dom, 3);

  // Día de la Revolución se conmemora el 3er lunes de noviembre. El Buen Fin
  // arranca el jueves previo a ese puente y termina el lunes.
  const revolucion = nEsimoDiaSemana(y, 11, 1, 3);
  const buenFinInicio = menosDias(revolucion, 4);

  // Black Friday: viernes siguiente al 4º jueves de noviembre.
  const thanksgiving = nEsimoDiaSemana(y, 11, 4, 4);
  const blackFriday = new Date(thanksgiving.getTime() + 86400000);
  const cyberMonday = new Date(thanksgiving.getTime() + 4 * 86400000);

  // Hot Sale (AMVO): arranca el último lunes de mayo. La fecha oficial se
  // anuncia cada año, hay que confirmarla.
  let ultimoLunesMayo = nEsimoDiaSemana(y, 5, 1, 5);
  if (ultimoLunesMayo.getUTCMonth() !== 4) ultimoLunesMayo = nEsimoDiaSemana(y, 5, 1, 4);

  return {
    juevesSanto: aIso(juevesSanto),
    semanaSanta: aIso(menosDias(dom, 7)),   // Domingo de Ramos
    diaDelPadre: aIso(nEsimoDiaSemana(y, 6, 0, 3)),
    hotSale: aIso(ultimoLunesMayo),
    buenFin: aIso(buenFinInicio),
    revolucion: aIso(revolucion),
    blackFriday: aIso(blackFriday),
    cyberMonday: aIso(cyberMonday),
  };
}

// --- calendario -------------------------------------------------------------
function calendario(y) {
  const m = fechasMoviles(y);
  //  [nombre, fecha, tipo, díasCalentamiento, tono, admiteDescuento, notas]
  return [
    ['Año Nuevo', iso(y, 1, 1), 'Fecha fija', 5,
      'Propósitos, empezar de cero, la versión de ti que quieres este año.', false,
      'Buen momento para contenido de valor sobre hábitos y rutina capilar.'],
    ['Día de Reyes', iso(y, 1, 6), 'Fecha fija', 7,
      'Cierre de la temporada navideña, regalo para una misma.', true,
      'Última oportunidad de la campaña de fin de año. Rosca, familia.'],
    ['San Valentín · Amor y Amistad', iso(y, 2, 14), 'Fecha fija', 10,
      'Cariño, regalar y regalarse, quererse primero una misma.', true,
      'En México se celebra fuerte también la amistad, no solo la pareja.'],
    ['Día Internacional de la Mujer', iso(y, 3, 8), 'Fecha fija', 5,
      'Respeto y sororidad. Cero tono comercial agresivo.', false,
      'Cuidado: vender descuentos este día se lee mal. Solo contenido de valor.'],
    ['Semana Santa', m.semanaSanta, 'Fecha móvil', 7,
      'Descanso, vacaciones, sol y playa.', true,
      'Ángulo fuerte: proteger el cabello del sol, cloro y sal.'],
    ['Día del Niño', iso(y, 4, 30), 'Fecha fija', 5,
      'Ternura, mamás con hijos, el cuidado que se hereda.', false, ''],
    ['Día de las Madres', iso(y, 5, 10), 'Fecha fija', 14,
      'Emocional y de regalo. El pico comercial más grande de México.', true,
      'PRIORIDAD MÁXIMA. Fecha fija en México (no el domingo). Arrancar 2 semanas antes.'],
    ['Hot Sale', m.hotSale, 'Evento comercial', 10,
      'Oferta directa, urgencia real, el mejor precio del año.', true,
      'Confirmar fecha oficial con AMVO cada año — suele durar 9 días.'],
    ['Día del Padre', m.diaDelPadre, 'Fecha móvil', 7,
      'Regalo, cuidado masculino.', true,
      'Relevante solo si hay producto para hombre.'],
    ['Regreso a clases', iso(y, 8, 19), 'Fecha fija', 10,
      'Volver a la rutina, orden, retomar el cuidado personal.', true,
      'Ángulo: “vuelve la rutina, vuelve tu rutina de cuidado”.'],
    ['Fiestas Patrias', iso(y, 9, 15), 'Fecha fija', 7,
      'Orgullo mexicano, fiesta, verse bien para la noche.', true,
      'Ojo con el exceso de clichés. Tono alegre, no caricaturesco.'],
    ['Día de Muertos', iso(y, 11, 1), 'Fecha fija', 12,
      'Memoria, raíces, belleza con identidad. Estético y respetuoso.', false,
      'Oro visual: cempasúchil, papel picado, catrinas. NO tratarlo como Halloween.'],
    ['El Buen Fin', m.buenFin, 'Evento comercial', 14,
      'La oferta más agresiva del año. Urgencia y stock real.', true,
      'PRIORIDAD MÁXIMA junto con 10 de mayo. Calentar 2 semanas antes.'],
    ['Black Friday', m.blackFriday, 'Evento comercial', 7,
      'Oferta directa, sin adornos.', true,
      'Cae justo después del Buen Fin: cuidado con quemar a la lista dos veces.'],
    ['Cyber Monday', m.cyberMonday, 'Evento comercial', 3,
      'Última llamada, cierre de la temporada de ofertas.', true, ''],
    ['Día de la Virgen de Guadalupe', iso(y, 12, 12), 'Fecha fija', 3,
      'Fe y tradición. Tono suave, nada comercial.', false,
      'Fecha muy sentida en México. Solo contenido de valor o silencio.'],
    ['Posadas', iso(y, 12, 16), 'Fecha fija', 7,
      'Reuniones, fiestas, verse bien todas las noches de diciembre.', true, ''],
    ['Navidad', iso(y, 12, 25), 'Fecha fija', 21,
      'Regalo, familia, cierre emocional del año.', true,
      'Cerrar ventas antes del 20 por tiempos de envío.'],
    ['Fin de año', iso(y, 12, 31), 'Fecha fija', 7,
      'Balance, cierre, lo que viene.', true, ''],
  ];
}

async function main() {
  if (!DB.fechas) {
    console.error('Falta NOTION_DB_FECHAS en el .env. Corré primero: node setup-notion.js');
    process.exit(1);
  }

  const arg = process.argv[2];
  const hoy = new Date();
  const anios = arg ? [Number(arg)] : [hoy.getFullYear(), hoy.getFullYear() + 1];

  const existentes = await queryAll(DB.fechas);
  const yaEstan = new Set(existentes.map(p =>
    `${title(p.properties['Nombre'])}|${(date(p.properties['Fecha']) || '').slice(0, 4)}`
  ));

  let creadas = 0, saltadas = 0;
  for (const anio of anios) {
    for (const [nombre, fecha, tipo, dias, tono, descuento, notas] of calendario(anio)) {
      if (yaEstan.has(`${nombre}|${anio}`)) { saltadas++; continue; }
      await createPage(DB.fechas, {
        'Nombre': tit(nombre),
        'Fecha': fch(fecha),
        'Tipo': sel(tipo),
        'Días de calentamiento': nmb(dias),
        'Tono sugerido': txt(tono),
        'Admite descuento': chk(descuento),
        'Notas': txt(notas),
        'Activa': chk(true),
      });
      creadas++;
      log(`  + ${anio}  ${fecha}  ${nombre}`);
    }
  }

  log(`\n✓ ${creadas} fechas creadas, ${saltadas} ya existían.`);
  log('Revisá el calendario en Notion y desmarcá "Activa" en las que no apliquen a ISYRA.\n');
}

main().catch(e => { console.error('\n✗', e.message, '\n'); process.exit(1); });
