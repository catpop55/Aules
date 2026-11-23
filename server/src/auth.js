// Login con email + contraseña (bcrypt). La sesión es un JWT en una cookie httpOnly:
// JavaScript del navegador no puede leerla, lo que reduce el riesgo si hubiera un fallo XSS.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from './lib/prisma.js';
import { config } from './config.js';

const COOKIE = 'sesion';
const DURACION_MS = 30 * 24 * 3600 * 1000; // 30 días
// Hash falso para gastar el mismo tiempo cuando el email no existe (no revelar qué emails hay).
const HASH_FALSO = bcrypt.hashSync('no-existe', 12);

export const router = Router();

// Máximo 10 intentos de login cada 15 min por IP: frena la fuerza bruta.
const limitador = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

router.post('/login', limitador, async (req, res) => {
  const datos = z.object({ email: z.string().email(), password: z.string().min(1) }).safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: 'Datos no válidos' });

  const user = await prisma.user.findUnique({ where: { email: datos.data.email.toLowerCase() } });
  const ok = await bcrypt.compare(datos.data.password, user?.passwordHash ?? HASH_FALSO);
  if (!user || !ok) return res.status(401).json({ error: 'Email o contraseña incorrectos' });

  const token = jwt.sign({ uid: user.id }, config.jwtSecret, { expiresIn: '30d' });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax', // el navegador no envía la cookie en peticiones POST desde otras webs (protege de CSRF)
    secure: config.isProd, // solo por HTTPS en producción
    maxAge: DURACION_MS,
  });
  res.json({ email: user.email });
});

router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE);
  res.json({ ok: true });
});

// Middleware: exige sesión válida y deja el id del usuario en req.userId.
export function requireAuth(req, res, next) {
  try {
    const payload = jwt.verify(req.cookies[COOKIE] ?? '', config.jwtSecret);
    req.userId = payload.uid;
    next();
  } catch {
    res.status(401).json({ error: 'No has iniciado sesión' });
  }
}

router.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId }, select: { email: true } });
  if (!user) return res.status(401).json({ error: 'Usuario no encontrado' });
  res.json(user);
});
