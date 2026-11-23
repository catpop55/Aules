// Cálculos del horario a partir de src/data/horario.js. Aquí no hay datos escritos a mano.
import { ASIGNATURAS, DIAS, FRANJAS, HORARIO, LECTIVAS_OFICIALES, PROFESORADO } from './data/horario.js';
import { claveDia, formatoHora, indiceSemana } from './fechas.js';

const indiceFranja = (id) => FRANJAS.findIndex((f) => f.id === id);
// Filas de la rejilla CSS: 1 = días, 2.. = franjas (en el mismo orden que FRANJAS).
export const FILA_PRIMERA_FRANJA = 2;

// ---------- Bloques (lo que se pinta en la cuadrícula) ----------
export const BLOQUES = HORARIO.map((b, i) => {
  const ini = indiceFranja(b.desde);
  const fin = indiceFranja(b.hasta);
  const franjas = FRANJAS.slice(ini, fin + 1);
  const asignatura = ASIGNATURAS[b.asignatura];
  return {
    key: `${b.dia}-${b.asignatura}-${i}`,
    ...b,
    asignatura,
    idAsignatura: b.asignatura,
    profesor: { codigo: asignatura?.profesor, ...PROFESORADO[asignatura?.profesor] },
    inicio: FRANJAS[ini]?.inicio,
    fin: FRANJAS[fin]?.fin,
    horas: franjas.filter((f) => !f.descanso).length, // horas lectivas = franjas no-descanso
    filaInicio: FILA_PRIMERA_FRANJA + ini,
    filaFin: FILA_PRIMERA_FRANJA + fin + 1, // grid-row-end es exclusivo
    _franjas: franjas,
    _ini: ini,
    _fin: fin,
  };
});

// ---------- Totales (calculados, nunca escritos a mano) ----------
export const HORAS_POR_ASIGNATURA = BLOQUES.reduce((acc, b) => {
  acc[b.idAsignatura] = (acc[b.idAsignatura] ?? 0) + b.horas;
  return acc;
}, {});
export const TOTAL_LECTIVAS = Object.values(HORAS_POR_ASIGNATURA).reduce((s, n) => s + n, 0);
export const HORAS_CONVALIDADAS = Object.entries(HORAS_POR_ASIGNATURA)
  .filter(([id]) => ASIGNATURAS[id]?.convalidada)
  .reduce((s, [, n]) => s + n, 0);

// ---------- Tabla de profesorado ----------
// Un grupo por profesor (orden alfabético de código); dentro, una fila por asignatura con sus horas.
export const PROFESORADO_TABLA = Object.keys(PROFESORADO).sort().map((codigo) => ({
  codigo,
  ...PROFESORADO[codigo],
  asignaturas: Object.keys(ASIGNATURAS)
    .filter((id) => ASIGNATURAS[id].profesor === codigo)
    .map((id) => ({ id, ...ASIGNATURAS[id], horas: HORAS_POR_ASIGNATURA[id] ?? 0 })),
}));

// ---------- Comprobaciones de coherencia (avisan en consola, no corrigen nada) ----------
export function comprobarHorario() {
  const problemas = [];
  for (const b of BLOQUES) {
    if (!b.asignatura) problemas.push(`Bloque ${b.key}: asignatura "${b.idAsignatura}" no existe`);
    if (b._ini < 0 || b._fin < 0 || b._fin < b._ini) problemas.push(`Bloque ${b.key}: franjas ${b.desde}–${b.hasta} no válidas`);
    if (b._franjas.some((f) => f.descanso)) problemas.push(`Bloque ${b.key}: cruza el descanso`);
    if (b.asignatura && !PROFESORADO[b.asignatura.profesor]) problemas.push(`Bloque ${b.key}: profesor "${b.asignatura.profesor}" no existe`);
  }
  // Dos bloques no pueden ocupar la misma franja el mismo día.
  for (const d of DIAS) {
    const ocupadas = {};
    for (const b of BLOQUES.filter((x) => x.dia === d.id)) {
      for (const f of b._franjas) {
        if (ocupadas[f.id]) problemas.push(`${d.nombre} ${f.id}: solapan ${ocupadas[f.id]} y ${b.idAsignatura}`);
        ocupadas[f.id] = b.idAsignatura;
      }
    }
  }
  if (TOTAL_LECTIVAS !== LECTIVAS_OFICIALES) problemas.push(`Total calculado ${TOTAL_LECTIVAS} ≠ oficial ${LECTIVAS_OFICIALES}`);
  return problemas;
}
const problemas = comprobarHorario();
if (problemas.length) console.warn('⚠️ Incoherencias en el horario:\n' + problemas.join('\n'));

// ---------- Tiempo real (Europe/Madrid) ----------
export function ahoraMadrid(fecha = new Date()) {
  return { dia: indiceSemana(claveDia(fecha)), hora: formatoHora(fecha.toISOString()) };
}

// Comparar "HH:MM" como texto funciona porque siempre tienen 5 caracteres.
export const estaEnCurso = (b, ahora) =>
  !b.asignatura?.convalidada && b.dia === ahora.dia && ahora.hora >= b.inicio && ahora.hora < b.fin;

export const bloquesDelDia = (dia) => BLOQUES.filter((b) => b.dia === dia).sort((a, b) => a._ini - b._ini);

// Día que se abre por defecto en el móvil: hoy, o el lunes si es fin de semana.
export const diaPorDefecto = (ahora = ahoraMadrid()) => (ahora.dia <= 4 ? ahora.dia : 0);

// ---------- Contraste de texto (WCAG) ----------
// Elige texto oscuro o blanco según cuál contraste más con el fondo.
function luminancia(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contraste = (a, b) => {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};
// Negro puro: con #1a1a1a el bloque de Proyecto (#B5615B) no llegaba a AA con ningún color de texto.
export const TEXTO_OSCURO = '#000000';
export const colorTexto = (fondo) => (contraste(fondo, TEXTO_OSCURO) >= contraste(fondo, '#ffffff') ? TEXTO_OSCURO : '#ffffff');
