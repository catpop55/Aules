// CRUD de tareas y asignaturas. Todas las consultas filtran por req.userId:
// aunque algún día haya varios usuarios, nadie ve datos de otro.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';

export const router = Router();

const idParam = (req) => Number.parseInt(req.params.id, 10);
const incluirCurso = { course: { select: { id: true, name: true, color: true } } };

// ---------- Asignaturas ----------
router.get('/courses', async (req, res) => {
  const cursos = await prisma.course.findMany({
    where: { userId: req.userId },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, color: true, moodleId: true },
  });
  res.json(cursos);
});

// Progreso por asignatura: cuántas tareas hay y cuántas están entregadas.
// (El % se calcula sobre TODAS las tareas de la asignatura, incluidas las que no admiten entrega.)
router.get('/courses/stats', async (req, res) => {
  const [cursos, grupos] = await Promise.all([
    prisma.course.findMany({ where: { userId: req.userId }, orderBy: { name: 'asc' }, select: { id: true, name: true, color: true } }),
    prisma.task.groupBy({ by: ['courseId', 'status'], where: { userId: req.userId, courseId: { not: null } }, _count: { _all: true } }),
  ]);
  res.json(cursos.map((c) => {
    const mias = grupos.filter((g) => g.courseId === c.id);
    const total = mias.reduce((s, g) => s + g._count._all, 0);
    const entregadas = mias.filter((g) => g.status === 'SUBMITTED').reduce((s, g) => s + g._count._all, 0);
    return { ...c, total, entregadas, porcentaje: total ? Math.round((entregadas / total) * 100) : 0 };
  }));
});

router.post('/courses', async (req, res) => {
  const d = z.object({ name: z.string().trim().min(1).max(120), color: z.string().max(20).optional() }).safeParse(req.body);
  if (!d.success) return res.status(400).json({ error: 'Datos no válidos' });
  res.status(201).json(await prisma.course.create({ data: { userId: req.userId, ...d.data } }));
});

// ---------- Tareas ----------
// Filtros de estado "de vista" (además de los del enum):
//  OPEN     -> todo lo no entregado
//  UPCOMING -> no entregadas que aún están a tiempo (o sin fecha)
//  OVERDUE  -> no entregadas cuya fecha límite ya pasó
function filtroEstado(status, ahora = new Date()) {
  if (['PENDING', 'IN_PROGRESS', 'SUBMITTED'].includes(status)) return { status };
  if (status === 'OPEN') return { status: { not: 'SUBMITTED' } };
  if (status === 'UPCOMING') return { status: { not: 'SUBMITTED' }, OR: [{ dueAt: null }, { dueAt: { gte: ahora } }] };
  if (status === 'OVERDUE') return { status: { not: 'SUBMITTED' }, dueAt: { lt: ahora } };
  return {};
}

// Cuántas hay en cada pestaña de la pantalla Tareas.
router.get('/tasks/counts', async (req, res) => {
  const ahora = new Date();
  const contar = (status) => prisma.task.count({ where: { userId: req.userId, ...filtroEstado(status, ahora) } });
  const [pendientes, vencidas, entregadas] = await Promise.all([contar('UPCOMING'), contar('OVERDUE'), contar('SUBMITTED')]);
  res.json({ pendientes, vencidas, entregadas });
});

router.get('/tasks', async (req, res) => {
  const { status, courseId } = req.query;
  const where = { userId: req.userId, ...filtroEstado(status) };
  if (courseId) where.courseId = Number.parseInt(courseId, 10);
  // Filtro por fecha de entrega (para el historial): ?from=ISO&to=ISO
  if (req.query.from || req.query.to) {
    const rango = {};
    if (req.query.from) rango.gte = new Date(String(req.query.from));
    if (req.query.to) rango.lte = new Date(String(req.query.to));
    if (Object.values(rango).some((d) => Number.isNaN(d.getTime()))) return res.status(400).json({ error: 'Fecha no válida' });
    where.submittedAt = rango;
  }
  const tareas = await prisma.task.findMany({
    where,
    include: incluirCurso,
    // dueAt nulo al final: primero lo que tiene fecha y vence antes
    // Historial de entregadas: la última entrega primero. Resto: por fecha límite (las sin fecha al final).
    // Vencidas: la que venció más recientemente primero (las muy antiguas quedan al final).
    orderBy: where.status === 'SUBMITTED'
      ? [{ submittedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }]
      : status === 'OVERDUE'
        ? [{ dueAt: 'desc' }, { id: 'desc' }]
        : [{ dueAt: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
    take: 500,
  });
  res.json(tareas);
});

const fechaOpcional = z.string().datetime({ offset: true }).nullable().optional();

router.post('/tasks', async (req, res) => {
  const d = z.object({
    title: z.string().trim().min(1).max(200),
    courseId: z.number().int().nullable().optional(),
    dueAt: fechaOpcional,
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
    notes: z.string().max(2000).nullable().optional(),
  }).safeParse(req.body);
  if (!d.success) return res.status(400).json({ error: 'Datos no válidos' });

  // Si indican asignatura, tiene que ser suya.
  if (d.data.courseId && !(await prisma.course.findFirst({ where: { id: d.data.courseId, userId: req.userId } }))) {
    return res.status(400).json({ error: 'Asignatura no válida' });
  }
  const tarea = await prisma.task.create({
    data: { userId: req.userId, source: 'MANUAL', ...d.data, dueAt: d.data.dueAt ? new Date(d.data.dueAt) : null },
    include: incluirCurso,
  });
  res.status(201).json(tarea);
});

router.patch('/tasks/:id', async (req, res) => {
  const tarea = await prisma.task.findFirst({ where: { id: idParam(req), userId: req.userId } });
  if (!tarea) return res.status(404).json({ error: 'Tarea no encontrada' });

  const d = z.object({
    title: z.string().trim().min(1).max(200),
    courseId: z.number().int().nullable(),
    dueAt: z.string().datetime({ offset: true }).nullable(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    status: z.enum(['PENDING', 'IN_PROGRESS', 'SUBMITTED']),
    notes: z.string().max(2000).nullable(),
  }).partial().safeParse(req.body);
  if (!d.success) return res.status(400).json({ error: 'Datos no válidos' });

  const cambios = { ...d.data };
  // En tareas importadas de Aules, título/fecha/asignatura mandan ellos (se pisarían en la próxima sync).
  if (tarea.source !== 'MANUAL') { delete cambios.title; delete cambios.dueAt; delete cambios.courseId; }
  if (cambios.dueAt !== undefined) cambios.dueAt = cambios.dueAt ? new Date(cambios.dueAt) : null;
  if (cambios.status) cambios.submittedAt = cambios.status === 'SUBMITTED' ? (tarea.submittedAt ?? new Date()) : null;

  res.json(await prisma.task.update({ where: { id: tarea.id }, data: cambios, include: incluirCurso }));
});

router.delete('/tasks/:id', async (req, res) => {
  const tarea = await prisma.task.findFirst({ where: { id: idParam(req), userId: req.userId } });
  if (!tarea) return res.status(404).json({ error: 'Tarea no encontrada' });
  // Las importadas reaparecerían en la siguiente sincronización: mejor marcarlas como entregadas.
  if (tarea.source !== 'MANUAL') return res.status(400).json({ error: 'Las tareas de Aules no se borran; márcalas como entregadas.' });
  await prisma.task.delete({ where: { id: tarea.id } });
  res.json({ ok: true });
});
