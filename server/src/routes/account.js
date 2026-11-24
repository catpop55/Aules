// Mi cuenta: grupo y convalidaciones, cambiar contraseña, (re)conectar Aules y borrar la cuenta.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { encrypt } from '../lib/crypto.js';
import { conectarAules } from '../moodle/cuenta.js';
import {
  perfil, iniciarSesion, cerrarSesion, conAules, limiteAules, esquemaClave, esquemaNia, primerError, COSTE_BCRYPT, olvidarSesion,
} from '../auth.js';

export const router = Router();

// Cambiar de grupo y/o marcar asignaturas convalidadas.
router.patch('/account', async (req, res) => {
  const datos = z.object({
    groupId: z.number().int().positive().nullable().optional(),
    nombre: z.string().trim().max(60).optional(),
    convalidadas: z.array(z.string().max(40)).max(50).optional(),
  }).safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: primerError(datos) });

  const actual = await prisma.user.findUnique({ where: { id: req.userId }, select: { groupId: true } });
  const groupId = datos.data.groupId === undefined ? actual.groupId : datos.data.groupId;
  const grupo = groupId ? await prisma.group.findUnique({ where: { id: groupId } }) : null;
  if (groupId && !grupo) return res.status(400).json({ error: 'Ese grupo no existe' });

  // Al cambiar de grupo, las convalidaciones del grupo anterior ya no tienen sentido.
  let convalidadas = datos.data.convalidadas ?? (groupId === actual.groupId ? undefined : []);
  if (convalidadas && grupo) convalidadas = [...new Set(convalidadas)].filter((id) => grupo.datos.asignaturas?.[id]);

  const { nombre } = datos.data;
  await prisma.user.update({
    where: { id: req.userId },
    data: { groupId, ...(convalidadas && { convalidadas }), ...(nombre !== undefined && { nombre: nombre || null }) },
  });
  res.json(await perfil(req.userId));
});

router.post('/account/password', async (req, res) => {
  const datos = z.object({ actual: z.string().min(1).max(128), nueva: esquemaClave }).safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: primerError(datos) });

  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  if (!(await bcrypt.compare(datos.data.actual, user.passwordHash))) {
    return res.status(400).json({ error: 'La contraseña actual no es correcta' });
  }
  const nuevo = await prisma.user.update({
    where: { id: req.userId },
    data: { passwordHash: await bcrypt.hash(datos.data.nueva, COSTE_BCRYPT), sessionVersion: { increment: 1 } },
  });
  olvidarSesion(req.userId);
  iniciarSesion(res, nuevo); // este dispositivo sigue dentro; los demás tendrán que volver a entrar
  res.json({ ok: true });
});

// Conectar Aules (o reconectarlo si el token caducó o cambiaste la contraseña de Aules).
router.post('/account/aules', limiteAules, async (req, res) => {
  const datos = z.object({ nia: esquemaNia, aulesPassword: z.string().min(1, 'Falta la contraseña de Aules').max(200) }).safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: primerError(datos) });

  return conAules(res, async () => {
    const { token, moodleUid, nombre } = await conectarAules(datos.data.nia, datos.data.aulesPassword);
    const otra = await prisma.credential.findUnique({ where: { moodleUid }, select: { userId: true } });
    if (otra && otra.userId !== req.userId) {
      return res.status(409).json({ error: 'Esa cuenta de Aules ya está conectada a otro usuario de la app' });
    }
    await prisma.credential.upsert({
      where: { userId: req.userId },
      create: { userId: req.userId, tokenEnc: encrypt(token), moodleUid },
      update: { tokenEnc: encrypt(token), moodleUid },
    });
    // Si aún no tiene nombre para el saludo, se coge el de Aules.
    if (nombre) await prisma.user.updateMany({ where: { id: req.userId, nombre: null }, data: { nombre } });
    res.json(await perfil(req.userId));
  });
});

// Borra la cuenta y TODOS sus datos (tareas, exámenes, avisos, token de Aules...): onDelete Cascade.
router.delete('/account', async (req, res) => {
  const datos = z.object({ password: z.string().min(1).max(128) }).safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: 'Escribe tu contraseña para confirmar' });

  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  if (!(await bcrypt.compare(datos.data.password, user.passwordHash))) {
    return res.status(400).json({ error: 'La contraseña no es correcta' });
  }
  if (user.role === 'ADMIN' && (await prisma.user.count({ where: { role: 'ADMIN' } })) === 1) {
    return res.status(400).json({ error: 'Eres el único administrador: nombra a otro antes de borrar tu cuenta' });
  }
  await prisma.user.delete({ where: { id: req.userId } });
  olvidarSesion(req.userId);
  cerrarSesion(res);
  res.json({ ok: true });
});
