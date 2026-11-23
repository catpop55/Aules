// Sincronización manual desde la app (botón "Sincronizar") y estado de la última.
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { syncAules, SyncEnCursoError } from '../moodle/sync.js';

export const router = Router();

router.post('/sync', async (req, res) => {
  try {
    res.json(await syncAules(req.userId));
  } catch (e) {
    res.status(e instanceof SyncEnCursoError ? 409 : 502).json({ error: e.message });
  }
});

router.get('/sync/status', async (req, res) => {
  const [settings, ultimo, cred] = await Promise.all([
    prisma.settings.findUnique({ where: { userId: req.userId } }),
    prisma.syncLog.findFirst({ where: { userId: req.userId }, orderBy: { at: 'desc' } }),
    prisma.credential.findUnique({ where: { userId: req.userId }, select: { updatedAt: true } }),
  ]);
  res.json({ lastSyncAt: settings?.lastSyncAt ?? null, lastError: ultimo?.error ?? null, hayToken: Boolean(cred) });
});
