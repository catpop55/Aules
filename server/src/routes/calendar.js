// Datos para las vistas semanal y mensual: tareas (de cualquier estado) y exámenes de un rango.
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';

export const router = Router();

const MAX_DIAS = 62; // límite razonable: un mes con sus semanas de relleno

router.get('/calendar', async (req, res) => {
  const from = new Date(String(req.query.from));
  const to = new Date(String(req.query.to));
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from) {
    return res.status(400).json({ error: 'Rango de fechas no válido' });
  }
  if ((to - from) / 86400000 > MAX_DIAS) return res.status(400).json({ error: 'Rango demasiado grande' });

  const curso = { select: { id: true, name: true, color: true } };
  const [tareas, examenes] = await Promise.all([
    prisma.task.findMany({
      where: { userId: req.userId, dueAt: { gte: from, lt: to } },
      include: { course: curso },
      orderBy: { dueAt: 'asc' },
    }),
    prisma.exam.findMany({
      where: { userId: req.userId, startsAt: { gte: from, lt: to } },
      include: { course: curso },
      orderBy: { startsAt: 'asc' },
    }),
  ]);
  res.json({ tareas, examenes });
});
