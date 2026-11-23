// Utilidades de fechas en zona Europe/Madrid.
// En la BD todo se guarda en UTC; solo al decidir "qué es hoy" hay que mirar el reloj de Madrid.
import { config } from '../config.js';

const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: config.timezone,
  hourCycle: 'h23', // evita que medianoche salga como "24"
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function partes(date) {
  const o = {};
  for (const p of fmt.formatToParts(date)) o[p.type] = Number(p.value);
  return o;
}

// Diferencia (ms) entre la hora de Madrid y UTC en ese instante (3600000 en invierno, 7200000 en verano).
function offsetMadrid(date) {
  const p = partes(date);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}

// Instante UTC en el que empieza el día (00:00 en Madrid) que contiene a "date".
export function inicioDiaMadrid(date = new Date()) {
  const p = partes(date);
  const medianocheNaive = Date.UTC(p.year, p.month - 1, p.day);
  let t = medianocheNaive - offsetMadrid(new Date(medianocheNaive));
  t = medianocheNaive - offsetMadrid(new Date(t)); // segunda pasada por si el offset cambia
  return new Date(t);
}

const dos = (n) => String(n).padStart(2, '0');

// "2026-11-23": el día (en Madrid) que contiene a "date".
export function claveDiaMadrid(date = new Date()) {
  const p = partes(date);
  return `${p.year}-${dos(p.month)}-${dos(p.day)}`;
}

// "08:05": la hora (en Madrid) de "date". Se puede comparar como texto con "07:30".
export function horaMadrid(date = new Date()) {
  const p = partes(date);
  return `${dos(p.hour)}:${dos(p.minute)}`;
}

// Días de calendario (en Madrid) entre dos instantes: hoy 23:00 -> mañana 00:30 cuenta como 1.
export function diasEntre(desde, hasta) {
  const utc = (clave) => { const [y, m, d] = clave.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((utc(claveDiaMadrid(hasta)) - utc(claveDiaMadrid(desde))) / (24 * 3600 * 1000));
}

// Inicio del día siguiente. Sumamos 36 h y recortamos: así funciona también en los días de 23 o 25 h (cambio de hora).
export function inicioDiaSiguienteMadrid(date = new Date()) {
  return inicioDiaMadrid(new Date(inicioDiaMadrid(date).getTime() + 36 * 3600 * 1000));
}
