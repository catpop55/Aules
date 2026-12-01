// Cuentas del contador de faltas. Todo sale del horario del grupo (h = construirHorario) y de las faltas apuntadas.
//  - Horas del curso de una asignatura: horasCurso del horario (oficiales) o, si no hay, horas por semana × semanas del curso.
//  - Faltas permitidas: horas del curso × porcentaje, redondeado hacia abajo (pasarse de una sesión ya es pasarse).
//  - Cada falta vale tantas sesiones como horas de clase se pierden ese día.

// Nivel de la barra: cuánto del margen se ha gastado.
export function nivel(llevadas, permitidas) {
  if (llevadas > permitidas) return 'superado';
  const r = permitidas ? llevadas / permitidas : 1;
  return r >= 0.85 ? 'rojo' : r >= 0.6 ? 'ambar' : 'verde';
}

export function resumenFaltas(h, faltas, ajustes) {
  const { porcentaje, justificadasCuentan } = ajustes;
  const asignaturas = Object.entries(h.asignaturas)
    .filter(([id, a]) => !a.convalidada && (a.horasCurso || h.horasPorAsignatura[id]))
    .map(([id, a]) => {
      const horasSemana = h.horasPorAsignatura[id] ?? 0;
      const estimada = !a.horasCurso;
      const horasCurso = a.horasCurso ?? horasSemana * h.semanasCurso;
      const permitidas = Math.floor((horasCurso * porcentaje) / 100 + 1e-9);
      const suyas = faltas.filter((f) => f.asignatura === id);
      const total = suyas.reduce((s, f) => s + f.sesiones, 0);
      const justificadas = suyas.filter((f) => f.justificada).reduce((s, f) => s + f.sesiones, 0);
      const llevadas = justificadasCuentan ? total : total - justificadas;
      return {
        id, ...a, horasSemana, horasCurso, estimada, permitidas, total, justificadas, llevadas,
        restantes: permitidas - llevadas, nivel: nivel(llevadas, permitidas),
      };
    });
  // Primero las que están más cerca del límite.
  asignaturas.sort((x, y) => (y.llevadas / (y.permitidas || 1)) - (x.llevadas / (x.permitidas || 1)) || x.corto.localeCompare(y.corto));
  return {
    asignaturas,
    total: asignaturas.reduce((s, a) => s + a.total, 0),
    enRiesgo: asignaturas.filter((a) => a.nivel === 'rojo' || a.nivel === 'superado').length,
  };
}

// Horas de clase que tiene una asignatura un día de la semana (0 = lunes): sugerencia de sesiones al apuntar una falta.
export const horasDelDia = (h, asignatura, dia) =>
  h.bloques.filter((b) => b.idAsignatura === asignatura && b.dia === dia).reduce((s, b) => s + b.horas, 0);
