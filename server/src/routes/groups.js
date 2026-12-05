// Grupos y horarios.
//  - Público: la lista de grupos (la necesita el formulario de registro).
//  - Con sesión: el horario de MI grupo.
//  - Administradores: crear, editar y borrar grupos.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { validarHorario } from '../lib/horario.js';
import { requireAdmin } from '../auth.js';
import { grupoDesdeMiWebFamilia, SyncWebFamiliaEnCursoError } from '../webfamilia/sync.js';
import { WebFamiliaError } from '../webfamilia/cliente.js';

export const publico = Router();
export const router = Router();

publico.get('/groups', async (req, res) => {
  res.json(await prisma.group.findMany({ select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } }));
});

router.get('/horario', async (req, res) => {
  const u = await prisma.user.findUnique({
    where: { id: req.userId },
    select: { convalidadas: true, group: { select: { id: true, nombre: true, datos: true } } },
  });
  res.json({ group: u.group, convalidadas: u.convalidadas ?? [] });
});

// ---------- Administración ----------
router.use('/admin', requireAdmin);

router.get('/admin/groups', async (req, res) => {
  const grupos = await prisma.group.findMany({
    orderBy: { nombre: 'asc' },
    select: { id: true, nombre: true, updatedAt: true, _count: { select: { users: true } } },
  });
  res.json(grupos.map(({ _count, ...g }) => ({ ...g, alumnos: _count.users })));
});

router.get('/admin/groups/:id', async (req, res) => {
  const g = await prisma.group.findUnique({ where: { id: Number(req.params.id) || 0 } });
  if (!g) return res.status(404).json({ error: 'No existe' });
  res.json(g);
});

// Horario de MI Web Família convertido a grupo, para rellenar el editor (no guarda nada).
router.post('/admin/groups/desde-webfamilia', async (req, res) => {
  try {
    res.json(await grupoDesdeMiWebFamilia(req.userId));
  } catch (e) {
    if (e instanceof SyncWebFamiliaEnCursoError) return res.status(409).json({ error: e.message });
    if (e instanceof WebFamiliaError) return res.status(e.tipo === 'credenciales' ? 400 : 502).json({ error: e.message });
    throw e;
  }
});

const esquemaGrupo = z.object({ nombre: z.string().trim().min(1, 'Falta el nombre del grupo').max(60), datos: z.unknown() });

// Valida nombre + horario. Devuelve los datos limpios o responde 400 con la lista de errores.
function leerGrupo(req, res) {
  const r = esquemaGrupo.safeParse(req.body);
  if (!r.success) { res.status(400).json({ error: r.error.issues[0].message }); return null; }
  const v = validarHorario(r.data.datos);
  if (!v.ok) { res.status(400).json({ error: 'El horario tiene errores', errores: v.errores }); return null; }
  return { nombre: r.data.nombre, datos: v.datos };
}

const nombreRepetido = (e, res) => {
  if (e.code === 'P2002') { res.status(409).json({ error: 'Ya hay un grupo con ese nombre' }); return true; }
  return false;
};

router.post('/admin/groups', async (req, res) => {
  const g = leerGrupo(req, res);
  if (!g) return;
  try {
    res.status(201).json(await prisma.group.create({ data: g }));
  } catch (e) {
    if (!nombreRepetido(e, res)) throw e;
  }
});

router.put('/admin/groups/:id', async (req, res) => {
  const g = leerGrupo(req, res);
  if (!g) return;
  try {
    res.json(await prisma.group.update({ where: { id: Number(req.params.id) || 0 }, data: g }));
  } catch (e) {
    if (e.code === 'P2025') return res.status(404).json({ error: 'No existe' });
    if (!nombreRepetido(e, res)) throw e;
  }
});

// Los alumnos de un grupo borrado se quedan sin grupo (onDelete: SetNull) y se les pedirá elegir otro.
router.delete('/admin/groups/:id', async (req, res) => {
  try {
    await prisma.group.delete({ where: { id: Number(req.params.id) || 0 } });
    res.json({ ok: true });
  } catch (e) {
    if (e.code === 'P2025') return res.status(404).json({ error: 'No existe' });
    throw e;
  }
});
