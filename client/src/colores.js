// Cada asignatura tiene su color. Si en la BD no hay uno guardado, se reparte de una paleta
// según el id (así siempre es el mismo color para la misma asignatura y no hay que configurar nada).
const PALETA = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#8b5cf6', '#ef4444', '#84cc16', '#f97316', '#14b8a6'];

export function colorCurso(curso) {
  if (!curso) return '#9ca3af'; // gris para "sin asignatura"
  return curso.color || PALETA[curso.id % PALETA.length];
}
