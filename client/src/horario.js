// Cálculos del horario de un grupo. Los datos vienen del servidor (GET /api/horario):
// { franjas, profesorado, asignaturas, horario }. Aquí no hay datos escritos a mano.
import { claveDia, formatoHora, indiceSemana } from './fechas.js';

// Lunes = 0 ... Viernes = 4 (mismo criterio que el resto de la app)
export const DIAS = [
  { id: 0, inicial: 'L', nombre: 'Dilluns' },
  { id: 1, inicial: 'M', nombre: 'Dimarts' },
  { id: 2, inicial: 'X', nombre: 'Dimecres' },
  { id: 3, inicial: 'J', nombre: 'Dijous' },
  { id: 4, inicial: 'V', nombre: 'Divendres' },
];

// En la FP valenciana las horas anuales de un módulo son sus horas semanales × 32.
export const SEMANAS_POR_DEFECTO = 32;

// Filas de la rejilla CSS: 1 = días, 2.. = franjas (en el mismo orden que las franjas).
export const FILA_PRIMERA_FRANJA = 2;

// Convierte los datos del grupo en todo lo que pintan las pantallas. `convalidadas` son las
// asignaturas que ESTE alumno tiene convalidadas (se ven en gris y nunca se marcan como "Ahora").
export function construirHorario(datos, convalidadas = []) {
  const { franjas = [], profesorado = {}, horario = [] } = datos ?? {};
  const asignaturas = Object.fromEntries(Object.entries(datos?.asignaturas ?? {})
    .map(([id, a]) => [id, { ...a, convalidada: convalidadas.includes(id) }]));
  const indiceFranja = (id) => franjas.findIndex((f) => f.id === id);

  // ---------- Bloques (lo que se pinta en la cuadrícula) ----------
  const bloques = horario.map((b, i) => {
    const ini = indiceFranja(b.desde);
    const fin = indiceFranja(b.hasta);
    const lista = franjas.slice(ini, fin + 1);
    const asignatura = asignaturas[b.asignatura];
    return {
      key: `${b.dia}-${b.asignatura}-${i}`,
      ...b,
      asignatura,
      idAsignatura: b.asignatura,
      profesor: { codigo: asignatura?.profesor, ...profesorado[asignatura?.profesor] },
      inicio: franjas[ini]?.inicio,
      fin: franjas[fin]?.fin,
      horas: lista.filter((f) => !f.descanso).length, // horas lectivas = franjas no-descanso
      filaInicio: FILA_PRIMERA_FRANJA + ini,
      filaFin: FILA_PRIMERA_FRANJA + fin + 1, // grid-row-end es exclusivo
      _ini: ini,
      _fin: fin,
    };
  }).filter((b) => b.asignatura && b._ini >= 0 && b._fin >= 0); // el servidor ya valida; por si acaso

  // ---------- Totales (calculados, nunca escritos a mano) ----------
  const horasPorAsignatura = bloques.reduce((acc, b) => {
    acc[b.idAsignatura] = (acc[b.idAsignatura] ?? 0) + b.horas;
    return acc;
  }, {});
  const totalLectivas = Object.values(horasPorAsignatura).reduce((s, n) => s + n, 0);
  const horasConvalidadas = Object.entries(horasPorAsignatura)
    .filter(([id]) => asignaturas[id]?.convalidada)
    .reduce((s, [, n]) => s + n, 0);

  // ---------- Tabla de profesorado ----------
  // Un grupo por profesor (orden alfabético de código); dentro, una fila por asignatura con sus horas.
  const profesoradoTabla = Object.keys(profesorado).sort().map((codigo) => ({
    codigo,
    ...profesorado[codigo],
    asignaturas: Object.keys(asignaturas)
      .filter((id) => asignaturas[id].profesor === codigo)
      .map((id) => ({ id, ...asignaturas[id], horas: horasPorAsignatura[id] ?? 0 })),
  })).filter((p) => p.asignaturas.length);

  const bloquesDelDia = (dia) => bloques.filter((b) => b.dia === dia).sort((a, b) => a._ini - b._ini);

  // Semanas de clase del curso: para estimar las horas totales de las asignaturas sin horasCurso.
  const semanasCurso = datos?.semanasCurso ?? SEMANAS_POR_DEFECTO;

  return { franjas, asignaturas, bloques, totalLectivas, horasConvalidadas, horasPorAsignatura, semanasCurso, profesoradoTabla, bloquesDelDia };
}

// ---------- Tiempo real (Europe/Madrid) ----------
export function ahoraMadrid(fecha = new Date()) {
  return { dia: indiceSemana(claveDia(fecha)), hora: formatoHora(fecha.toISOString()) };
}

// Comparar "HH:MM" como texto funciona porque siempre tienen 5 caracteres.
export const estaEnCurso = (b, ahora) =>
  !b.asignatura?.convalidada && b.dia === ahora.dia && ahora.hora >= b.inicio && ahora.hora < b.fin;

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
