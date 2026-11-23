// Suscripciones a notificaciones push desde la app (botón "Activar avisos").
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { config } from '../config.js';
import { enviarAUsuario, pushActivo } from '../lib/push.js';

export const router = Router();

// El navegador necesita la clave pública VAPID para crear la suscripción.
router.get('/push/public-key', (req, res) => {
  if (!pushActivo) return res.status(503).json({ error: 'El servidor no tiene configuradas las notificaciones' });
  res.json({ publicKey: config.vapid.publicKey });
});

const esquemaSub = z.object({
  endpoint: z.string().url().startsWith('https://').max(1000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

router.post('/push/subscribe', async (req, res) => {
  const datos = esquemaSub.safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: 'Suscripción no válida' });
  const { endpoint, keys } = datos.data;
  const fila = { userId: req.userId, p256dh: keys.p256dh, auth: keys.auth, userAgent: req.get('user-agent')?.slice(0, 300) ?? null };
  // upsert por endpoint: si el mismo navegador se vuelve a suscribir, se actualiza en vez de duplicarse.
  await prisma.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...fila }, update: fila });
  res.json({ ok: true });
});

router.post('/push/unsubscribe', async (req, res) => {
  const datos = z.object({ endpoint: z.string().max(1000) }).safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: 'Datos no válidos' });
  // Filtramos también por userId: nadie puede borrar la suscripción de otro.
  await prisma.pushSubscription.deleteMany({ where: { endpoint: datos.data.endpoint, userId: req.userId } });
  res.json({ ok: true });
});

// Notificación de prueba a todos tus dispositivos.
router.post('/push/test', async (req, res) => {
  const enviados = await enviarAUsuario(req.userId, {
    title: '🔔 ¡Funciona!',
    body: 'Así te llegarán los avisos de entregas y exámenes.',
    url: '/',
    tag: 'prueba',
  });
  if (!enviados) return res.status(404).json({ error: 'No hay ningún dispositivo suscrito' });
  res.json({ enviados });
});
