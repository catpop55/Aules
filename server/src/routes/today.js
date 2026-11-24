// Datos de la vista "Hoy": vencidas, de hoy, próximos 7 días y exámenes de los próximos 14 días.
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { inicioDiaSiguienteMadrid } from '../lib/dates.js';

export const router = Router();

const DIA = 24 * 3600 * 1000;

router.get('/today', async (req, res) => {
  const ahora = new Date();
  const finHoy = inicioDiaSiguienteMadrid(ahora); // medianoche de Madrid
  const finSemana = new Date(finHoy.getTime() + 7 * DIA);
  // Vencidas: solo las de los últimos 30 días, para que tareas muy antiguas no ensucien la pantalla.
  const desde = new Date(ahora.getTime() - 30 * DIA);
  const curso = { select: { id: true, name: true, color: true } };

  const [tareas, examenes, vencidasTotal] = await Promise.all([
    prisma.task.findMany({
      where: { userId: req.userId, status: { not: 'SUBMITTED' }, dueAt: { gte: desde, lt: finSemana } },
      include: { course: curso },
      orderBy: { dueAt: 'asc' },
    }),
    prisma.exam.findMany({
      where: { userId: req.userId, startsAt: { gte: ahora, lt: new Date(ahora.getTime() + 14 * DIA) } },
      include: { course: curso },
      orderBy: { startsAt: 'asc' },
    }),
    // Todas las vencidas (sin el límite de 30 días), para el contador que lleva a Tareas > Vencidas.
    prisma.task.count({ where: { userId: req.userId, status: { not: 'SUBMITTED' }, dueAt: { lt: ahora } } }),
  ]);

  res.json({
    ahora,
    vencidas: tareas.filter((t) => t.dueAt < ahora),
    vencidasTotal,
    hoy: tareas.filter((t) => t.dueAt >= ahora && t.dueAt < finHoy),
    proximas: tareas.filter((t) => t.dueAt >= finHoy),
    examenes,
  });
});
