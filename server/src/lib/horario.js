// Validación del horario de un grupo (lo que se guarda en Group.datos).
// Forma del JSON:
// {
//   franjas:     [{ id: 'P1', inicio: '15:10', fin: '16:05' }, { id: 'ESPLAI', ..., descanso: true, texto: 'Esplai' }],
//   profesorado: { ABC: { nombre: 'Nombre Apellido', correo: 'n.apellido@edu.gva.es' } },
//   asignaturas: { servidor: { corto, completo, codigo?, profesor?: 'ABC', grupo?, color: '#45B5B8' } },
//   horario:     [{ dia: 0, asignatura: 'servidor', desde: 'P1', hasta: 'P3' }],  // dia: 0 = lunes ... 4 = viernes
//   semanasCurso?: 32,   // semanas de clase del curso (para estimar las horas totales si no hay horasCurso)
// }
// Cada asignatura puede llevar horasCurso (horas oficiales del módulo en el curso): con ellas se
// calculan las faltas permitidas. Si no están, se estiman con horas por semana × semanasCurso.
import { z } from 'zod';

const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora con formato HH:MM');
const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, 'Solo letras sin tildes, números, _ y - (máx. 40)');

const esquema = z.object({
  franjas: z.array(z.object({
    id,
    inicio: hora,
    fin: hora,
    descanso: z.boolean().optional(),
    texto: z.string().max(40).optional(),
  }).strict()).min(1).max(20),
  profesorado: z.record(id, z.object({
    nombre: z.string().trim().min(1).max(120),
    correo: z.union([z.literal(''), z.string().email().max(120)]).default(''),
  }).strict()),
  asignaturas: z.record(id, z.object({
    corto: z.string().trim().min(1).max(80),
    completo: z.string().trim().min(1).max(160),
    codigo: z.string().max(60).optional(),
    profesor: z.string().max(40).optional(),
    grupo: z.string().max(60).optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color tipo #A1B2C3'),
    horasCurso: z.number().int('Horas enteras').min(1).max(2000).optional(),
  }).strict()),
  horario: z.array(z.object({
    dia: z.number().int().min(0).max(4),
    asignatura: id,
    desde: id,
    hasta: id,
  }).strict()).max(200),
  semanasCurso: z.number().int('Semanas enteras').min(1).max(52).optional(),
}).strict();

// Devuelve { ok: true, datos } o { ok: false, errores: ['...'] } con mensajes legibles.
export function validarHorario(entrada) {
  const r = esquema.safeParse(entrada);
  if (!r.success) {
    return { ok: false, errores: r.error.issues.map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`) };
  }
  const d = r.data;
  const errores = [];
  const indice = (fid) => d.franjas.findIndex((f) => f.id === fid);

  // Franjas: ids únicos, cada una empieza antes de acabar y van en orden.
  const vistos = new Set();
  d.franjas.forEach((f, i) => {
    if (vistos.has(f.id)) errores.push(`franjas: "${f.id}" está repetida`);
    vistos.add(f.id);
    if (f.inicio >= f.fin) errores.push(`franjas.${f.id}: empieza (${f.inicio}) después de acabar (${f.fin})`);
    if (i > 0 && f.inicio < d.franjas[i - 1].fin) errores.push(`franjas.${f.id}: se solapa con la anterior o no va en orden`);
  });

  for (const [aid, a] of Object.entries(d.asignaturas)) {
    if (a.profesor && !d.profesorado[a.profesor]) errores.push(`asignaturas.${aid}: el profesor "${a.profesor}" no está en profesorado`);
  }

  const ocupadas = {}; // "dia-franja" -> asignatura
  d.horario.forEach((b, n) => {
    const donde = `horario[${n}] (${b.asignatura})`;
    if (!d.asignaturas[b.asignatura]) errores.push(`${donde}: la asignatura no existe`);
    const ini = indice(b.desde);
    const fin = indice(b.hasta);
    if (ini < 0 || fin < 0) return errores.push(`${donde}: franja "${ini < 0 ? b.desde : b.hasta}" no existe`);
    if (fin < ini) return errores.push(`${donde}: "hasta" va antes que "desde"`);
    for (const f of d.franjas.slice(ini, fin + 1)) {
      if (f.descanso) errores.push(`${donde}: cruza el descanso ${f.id}`);
      const clave = `${b.dia}-${f.id}`;
      if (ocupadas[clave]) errores.push(`${donde}: el día ${b.dia} en ${f.id} ya está ocupado por ${ocupadas[clave]}`);
      ocupadas[clave] = b.asignatura;
    }
  });

  return errores.length ? { ok: false, errores } : { ok: true, datos: d };
}
