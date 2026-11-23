// CRUD de exámenes. Siempre filtrado por req.userId.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';

export const router = Router();

const incluirCurso = { course: { select: { id: true, name: true, color: true } } };
const idParam = (req) => Number.parseInt(req.params.id, 10);

const esquema = z.object({
  courseId: z.number().int().nullable(),
  startsAt: z.string().datetime({ offset: true }),
  topics: z.string().max(2000).nullable(),
  room: z.string().max(100).nullable(),
});

// ?cuando=pasados -> los que ya han pasado (el más reciente primero). Por defecto, los próximos.
router.get('/exams', async (req, res) => {
  const pasados = req.query.cuando === 'pasados';
  const ahora = new Date();
  res.json(await prisma.exam.findMany({
    where: { userId: req.userId, startsAt: pasados ? { lt: ahora } : { gte: ahora } },
    include: incluirCurso,
    orderBy: { startsAt: pasados ? 'desc' : 'asc' },
    take: 200,
  }));
});

// Comprueba que la asignatura indicada pertenece al usuario.
async function cursoValido(userId, courseId) {
  return !courseId || Boolean(await prisma.course.findFirst({ where: { id: courseId, userId } }));
}

router.post('/exams', async (req, res) => {
  const d = esquema.partial({ courseId: true, topics: true, room: true }).safeParse(req.body);
  if (!d.success) return res.status(400).json({ error: 'Datos no válidos' });
  if (!(await cursoValido(req.userId, d.data.courseId))) return res.status(400).json({ error: 'Asignatura no válida' });
  const examen = await prisma.exam.create({
    data: { userId: req.userId, ...d.data, startsAt: new Date(d.data.startsAt) },
    include: incluirCurso,
  });
  res.status(201).json(examen);
});

router.patch('/exams/:id', async (req, res) => {
  const existente = await prisma.exam.findFirst({ where: { id: idParam(req), userId: req.userId } });
  if (!existente) return res.status(404).json({ error: 'Examen no encontrado' });
  const d = esquema.partial().safeParse(req.body);
  if (!d.success) return res.status(400).json({ error: 'Datos no válidos' });
  if (!(await cursoValido(req.userId, d.data.courseId))) return res.status(400).json({ error: 'Asignatura no válida' });
  const cambios = { ...d.data };
  if (cambios.startsAt) cambios.startsAt = new Date(cambios.startsAt);
  res.json(await prisma.exam.update({ where: { id: existente.id }, data: cambios, include: incluirCurso }));
});

router.delete('/exams/:id', async (req, res) => {
  const existente = await prisma.exam.findFirst({ where: { id: idParam(req), userId: req.userId } });
  if (!existente) return res.status(404).json({ error: 'Examen no encontrado' });
  await prisma.exam.delete({ where: { id: existente.id } });
  res.json({ ok: true });
});
