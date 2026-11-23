// POST /api/cron/tick  — lo llama un cron externo (cron-job.org) cada 15 min.
// No usa la sesión de usuario: se protege con la cabecera "x-cron-secret".
import { Router } from 'express';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { tick } from '../notify/tick.js';

export const router = Router();

// Comparación en tiempo constante: no deja adivinar el secreto letra a letra midiendo tiempos.
function secretoValido(recibido) {
  if (!config.cronSecret || typeof recibido !== 'string') return false;
  const a = crypto.createHash('sha256').update(recibido).digest();
  const b = crypto.createHash('sha256').update(config.cronSecret).digest();
  return crypto.timingSafeEqual(a, b);
}

router.post('/tick', async (req, res) => {
  if (!config.cronSecret) return res.status(503).json({ error: 'CRON_SECRET no está configurado' });
  if (!secretoValido(req.get('x-cron-secret'))) return res.status(401).json({ error: 'No autorizado' });
  res.json(await tick());
});
