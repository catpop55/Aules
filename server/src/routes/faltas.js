// Contador de faltas: las faltas que apunta el alumno y sus ajustes (% permitido, si cuentan las justificadas).
// Las cuentas (horas del curso, faltas permitidas por asignatura) se hacen en la web con el horario del grupo.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { primerError } from '../auth.js';
import { syncWebFamilia, estadoWebFamilia, SyncWebFamiliaEnCursoError } from '../webfamilia/sync.js';
import { WebFamiliaError } from '../webfamilia/cliente.js';

export const router = Router();

const POR_DEFECTO = { porcentaje: 15, justificadasCuentan: true };

const esquemaFecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha con formato AAAA-MM-DD')
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), 'Esa fecha no existe');
const esquemaFalta = z.object({
  asignatura: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, 'Asignatura no válida'),
  fecha: esquemaFecha,
  franja: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).nullable().optional(),
  sesiones: z.number().int('Las sesiones son un número entero').min(1, 'Al menos 1 sesión').max(12, 'Como mucho 12 sesiones'),
  justificada: z.boolean().default(false),
  nota: z.string().trim().max(300).nullable().optional(),
});

const campos = {
  id: true, asignatura: true, fecha: true, franja: true, sesiones: true, justificada: true, nota: true, origen: true, modulo: true, hora: true,
};
// La fecha se guarda como DATE (sin hora) y se envía como "2026-11-30".
const aJson = (f) => ({ ...f, fecha: f.fecha.toISOString().slice(0, 10) });
const aFecha = (clave) => new Date(`${clave}T00:00:00Z`);

async function ajustes(userId) {
  const s = await prisma.settings.findUnique({ where: { userId }, select: { faltasPorcentaje: true, faltasJustificadas: true } });
  return s ? { porcentaje: s.faltasPorcentaje, justificadasCuentan: s.faltasJustificadas } : POR_DEFECTO;
}

router.get('/faltas', async (req, res) => {
  const [a, faltas, webFamilia] = await Promise.all([
    ajustes(req.userId),
    prisma.falta.findMany({ where: { userId: req.userId }, select: campos, orderBy: [{ fecha: 'desc' }, { hora: 'asc' }, { id: 'desc' }] }),
    estadoWebFamilia(req.userId),
  ]);
  res.json({ ajustes: a, faltas: faltas.map(aJson), webFamilia });
});

// Traer ahora las faltas oficiales de Web Família (botón "Sincronizar" de la pestaña Faltas).
router.post('/faltas/sincronizar', async (req, res) => {
  try {
    res.json(await syncWebFamilia(req.userId));
  } catch (e) {
    if (e instanceof SyncWebFamiliaEnCursoError) return res.status(409).json({ error: e.message });
    if (e instanceof WebFamiliaError) return res.status(e.tipo === 'credenciales' ? 400 : 502).json({ error: e.message });
    throw e;
  }
});

// Va antes de /faltas/:id para que "ajustes" no se lea como un id.
router.patch('/faltas/ajustes', async (req, res) => {
  const datos = z.object({
    porcentaje: z.number().min(0.5, 'El porcentaje mínimo es 0,5 %').max(100, 'El porcentaje máximo es 100 %').optional(),
    justificadasCuentan: z.boolean().optional(),
  }).safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: primerError(datos) });

  const { porcentaje, justificadasCuentan } = datos.data;
  const cambios = {
    ...(porcentaje !== undefined && { faltasPorcentaje: Math.round(porcentaje * 10) / 10 }),
    ...(justificadasCuentan !== undefined && { faltasJustificadas: justificadasCuentan }),
  };
  // Los usuarios creados con el script no tienen fila de ajustes: se crea aquí.
  await prisma.settings.upsert({ where: { userId: req.userId }, create: { userId: req.userId, ...cambios }, update: cambios });
  res.json(await ajustes(req.userId));
});

router.post('/faltas', async (req, res) => {
  const datos = esquemaFalta.safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: primerError(datos) });
  const { asignatura, fecha, franja, sesiones, justificada, nota } = datos.data;

  const u = await prisma.user.findUnique({ where: { id: req.userId }, select: { group: { select: { datos: true } } } });
  if (!u.group?.datos?.asignaturas?.[asignatura]) return res.status(400).json({ error: 'Esa asignatura no está en el horario de tu grupo' });

  // Desde "Clases de hoy" se apunta un bloque concreto: si ya estaba apuntado, no se duplica.
  if (franja) {
    const ya = await prisma.falta.findFirst({ where: { userId: req.userId, asignatura, fecha: aFecha(fecha), franja }, select: campos });
    if (ya) return res.json(aJson(ya));
  }
  const falta = await prisma.falta.create({
    data: { userId: req.userId, asignatura, fecha: aFecha(fecha), franja: franja ?? null, sesiones, justificada, nota: nota || null },
    select: campos,
  });
  res.status(201).json(aJson(falta));
});

router.patch('/faltas/:id', async (req, res) => {
  const datos = esquemaFalta.pick({ fecha: true, sesiones: true, justificada: true, nota: true }).partial().safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: primerError(datos) });
  const { fecha, ...resto } = datos.data;

  const id = Number(req.params.id) || 0;
  const r = await prisma.falta.updateMany({
    where: { id, userId: req.userId, origen: 'MANUAL' }, // las de Web Família las manda la web
    data: { ...resto, ...(fecha && { fecha: aFecha(fecha) }), ...('nota' in resto && { nota: resto.nota || null }) },
  });
  if (!r.count) return res.status(404).json({ error: 'No existe' });
  res.json(aJson(await prisma.falta.findUnique({ where: { id }, select: campos })));
});

router.delete('/faltas/:id', async (req, res) => {
  const r = await prisma.falta.deleteMany({ where: { id: Number(req.params.id) || 0, userId: req.userId, origen: 'MANUAL' } });
  if (!r.count) return res.status(404).json({ error: 'No existe o viene de Web Família (esas no se pueden borrar)' });
  res.json({ ok: true });
});
