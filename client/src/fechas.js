// Formato de fechas siempre en hora de Madrid, estés donde estés.
const TZ = 'Europe/Madrid';

export function formatoFecha(iso) {
  return new Date(iso).toLocaleString('es-ES', {
    timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

// Retraso de una entrega: null si fue a tiempo (o no hay fecha límite); si no, "3 h", "2 días"...
export function retraso(dueAt, submittedAt) {
  if (!dueAt || !submittedAt) return null;
  const min = Math.round((new Date(submittedAt) - new Date(dueAt)) / 60000);
  if (min <= 0) return null;
  if (min < 60) return `${min} min`;
  if (min < 24 * 60) return `${Math.round(min / 60)} h`;
  const d = Math.round(min / 1440);
  return `${d} ${d === 1 ? 'día' : 'días'}`;
}

// "vence en 3 h", "hace 2 días"...
export function relativo(iso, ahora = Date.now()) {
  const min = Math.round((new Date(iso).getTime() - ahora) / 60000);
  const abs = Math.abs(min);
  const texto = abs < 60 ? `${abs} min` : abs < 48 * 60 ? `${Math.round(abs / 60)} h` : `${Math.round(abs / 1440)} días`;
  return min >= 0 ? `en ${texto}` : `hace ${texto}`;
}

// ---------- Días como texto "YYYY-MM-DD" (calendario) ----------
// Trabajar con claves de día en vez de objetos Date evita errores de zona horaria y de cambio de hora.
const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }); // en-CA da el formato 2026-11-09

export const claveDia = (fecha) => fmtDia.format(new Date(fecha));

const aUTC = (clave) => { const [y, m, d] = clave.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); };
export const sumarDias = (clave, n) => { const t = aUTC(clave); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
// 0 = lunes ... 6 = domingo
export const indiceSemana = (clave) => (aUTC(clave).getUTCDay() + 6) % 7;
export const inicioSemana = (clave) => sumarDias(clave, -indiceSemana(clave));
export const primeroDeMes = (clave) => `${clave.slice(0, 8)}01`;
export const mismoMes = (a, b) => a.slice(0, 7) === b.slice(0, 7);
export const numeroDia = (clave) => Number(clave.slice(8));
// Solo la primera letra en mayúscula ("Martes, 10 de noviembre"), como se escribe en español.
const primeraMayus = (s) => s.charAt(0).toLocaleUpperCase('es-ES') + s.slice(1);
export const etiquetaDia = (clave) => primeraMayus(aUTC(clave).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }));
export const nombreMes = (clave) => primeraMayus(aUTC(clave).toLocaleDateString('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' }));
export const formatoHora = (iso) => new Date(iso).toLocaleTimeString('es-ES', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
export const formatoDiaCorto = (iso) => new Date(iso).toLocaleDateString('es-ES', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });

// Cuenta atrás de un examen: "3 d 4 h", "5 h 20 min", "¡ya!"
export function cuentaAtras(iso, ahora = Date.now()) {
  const min = Math.floor((new Date(iso).getTime() - ahora) / 60000);
  if (min <= 0) return 'ya';
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
  return d > 0 ? `${d} d ${h} h` : h > 0 ? `${h} h ${m} min` : `${m} min`;
}

// De un <input type="datetime-local"> ("2026-11-10T18:00") a ISO UTC. Interpreta la hora como la de tu dispositivo.
export const localAISO = (v) => (v ? new Date(v).toISOString() : null);

// De ISO a valor para <input type="datetime-local">.
export function isoALocal(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
