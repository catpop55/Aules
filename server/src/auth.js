// Cuentas: registro, login, recuperar contraseña (con Aules) y sesión.
// La sesión es un JWT en una cookie httpOnly: JavaScript del navegador no puede leerla, lo que reduce el
// riesgo si hubiera un fallo XSS. El JWT lleva sessionVersion: al cambiar la contraseña se incrementa y
// todas las sesiones anteriores dejan de valer.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from './lib/prisma.js';
import { encrypt } from './lib/crypto.js';
import { config } from './config.js';
import { conectarAules, AulesError } from './moodle/cuenta.js';

const COOKIE = 'sesion';
const DURACION_MS = 30 * 24 * 3600 * 1000; // 30 días
const COSTE_BCRYPT = 12; // más alto = más lento de romper
// Hash falso para gastar el mismo tiempo cuando el email no existe (no revelar qué emails hay).
const HASH_FALSO = bcrypt.hashSync('no-existe', COSTE_BCRYPT);

export const router = Router();

// ---------- Esquemas comunes ----------
export const esquemaEmail = z.string().trim().toLowerCase().email('Email no válido').max(200);
export const esquemaClave = z.string().min(10, 'La contraseña debe tener al menos 10 caracteres').max(128, 'Contraseña demasiado larga');
// El usuario de Aules NO es el email: Aules no deja conectarse con el email desde fuera de su web.
// Se avisa sin llamar a Aules, para que ese intento no cuente para el bloqueo de la cuenta.
export const esquemaNia = z.string().trim().min(1, 'Falta el usuario de Aules').max(50)
  .refine((v) => !v.includes('@'), 'En «Usuario de Aules» va tu usuario (normalmente el NIA, solo números), no tu email.')
  .refine((v) => !/\s/.test(v), 'El usuario de Aules no lleva espacios.');
const esquemaClaveAules = z.string().min(1, 'Falta la contraseña de Aules').max(200);

// Primer mensaje de error de zod, para enseñarlo tal cual en el formulario.
export const primerError = (r) => r.error.issues[0]?.message ?? 'Datos no válidos';

// ---------- Límites de intentos ----------
// En el instituto muchos alumnos salen a Internet con la MISMA IP, así que los límites estrictos
// van por IP + cuenta (email o NIA), y el límite solo por IP es generoso.
const ip = (req) => ipKeyGenerator(req.ip);
const comun = { windowMs: 15 * 60 * 1000, standardHeaders: true, legacyHeaders: false };
const mensaje = (texto) => ({ message: { error: texto } });

const limitePorIp = rateLimit({ ...comun, limit: 300, ...mensaje('Demasiadas peticiones desde esta red. Espera unos minutos.') });
// Login: 10 fallos cada 15 min por email (frena la fuerza bruta). Los aciertos no cuentan.
const limiteLogin = rateLimit({
  ...comun, limit: 10, skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ip(req)}|${String(req.body?.email ?? '').toLowerCase()}`,
  ...mensaje('Demasiados intentos. Espera 15 minutos.'),
});
// Todo lo que prueba una contraseña de Aules: pocos intentos, para que Aules no bloquee la cuenta del alumno.
const limiteAules = rateLimit({
  ...comun, limit: 5,
  keyGenerator: (req) => `${ip(req)}|${String(req.body?.nia ?? '').toLowerCase()}`,
  ...mensaje('Demasiados intentos con Aules. Espera 15 minutos (Aules podría bloquear tu cuenta).'),
});
export { limiteAules };
// Igual para Web Família: pocos intentos por usuario, para que no bloqueen la cuenta del alumno.
export const limiteWebFamilia = rateLimit({
  ...comun, limit: 5,
  keyGenerator: (req) => `${ip(req)}|wf|${String(req.body?.usuario ?? '').toLowerCase()}`,
  ...mensaje('Demasiados intentos con Web Família. Espera 15 minutos.'),
});

// ---------- Sesión ----------
function iniciarSesion(res, user) {
  const token = jwt.sign({ uid: user.id, v: user.sessionVersion }, config.jwtSecret, { expiresIn: '30d' });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax', // el navegador no envía la cookie en peticiones POST desde otras webs (protege de CSRF)
    secure: config.isProd, // solo por HTTPS en producción
    maxAge: DURACION_MS,
  });
}

export const cerrarSesion = (res) => res.clearCookie(COOKIE);

// Lo que la app necesita saber del usuario conectado.
export async function perfil(userId) {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, nombre: true, role: true, convalidadas: true, group: { select: { id: true, nombre: true } }, credential: { select: { id: true } }, webFamilia: { select: { id: true } } },
  });
  if (!u) return null;
  return { email: u.email, nombre: u.nombre, role: u.role, convalidadas: u.convalidadas ?? [], group: u.group, hayAules: Boolean(u.credential), hayWebFamilia: Boolean(u.webFamilia) };
}

// Recuerdo corto (30 s) de la versión de sesión y el rol de cada usuario: así no hace falta consultar la
// BD en CADA petición solo para comprobar la sesión. Al cambiar contraseña, rol o borrar la cuenta desde la
// app se olvida al momento (olvidarSesion); un cambio hecho con un script tarda como mucho 30 s en notarse.
const recuerdo = new Map(); // userId -> { sessionVersion, role, hasta }
export const olvidarSesion = (userId) => recuerdo.delete(userId);
async function datosSesion(userId) {
  const r = recuerdo.get(userId);
  if (r && r.hasta > Date.now()) return r;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { sessionVersion: true, role: true } });
  if (!user) { recuerdo.delete(userId); return null; }
  const nuevo = { ...user, hasta: Date.now() + 30_000 };
  if (recuerdo.size > 5000) recuerdo.clear(); // por si acaso: que no crezca sin límite
  recuerdo.set(userId, nuevo);
  return nuevo;
}

// Middleware: exige sesión válida y deja el id y el rol del usuario en req.userId / req.role.
export async function requireAuth(req, res, next) {
  let payload;
  try {
    payload = jwt.verify(req.cookies[COOKIE] ?? '', config.jwtSecret);
  } catch {
    return res.status(401).json({ error: 'No has iniciado sesión' });
  }
  const user = await datosSesion(payload.uid);
  // Usuario borrado o contraseña cambiada desde otro dispositivo -> la sesión ya no vale.
  if (!user || user.sessionVersion !== (payload.v ?? 0)) {
    cerrarSesion(res);
    return res.status(401).json({ error: 'Tu sesión ha caducado. Vuelve a entrar.' });
  }
  req.userId = payload.uid;
  req.role = user.role;
  next();
}

export function requireAdmin(req, res, next) {
  if (req.role !== 'ADMIN') return res.status(403).json({ error: 'Solo para administradores' });
  next();
}

// Ejecuta fn y convierte los errores de Aules en respuestas HTTP con su mensaje.
async function conAules(res, fn) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AulesError) return res.status(e.status).json({ error: e.message });
    throw e;
  }
}

// ---------- Rutas ----------
router.post('/login', limitePorIp, limiteLogin, async (req, res) => {
  const datos = z.object({ email: esquemaEmail, password: z.string().min(1).max(128) }).safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: 'Escribe tu email y tu contraseña' });

  const user = await prisma.user.findUnique({ where: { email: datos.data.email } });
  const ok = await bcrypt.compare(datos.data.password, user?.passwordHash ?? HASH_FALSO);
  if (!user || !ok) return res.status(401).json({ error: 'Email o contraseña incorrectos' });

  iniciarSesion(res, user);
  res.json(await perfil(user.id));
});

// Registro: para crear una cuenta hay que demostrar que eres alumno con tu usuario de Aules.
// Así no se cuelan cuentas falsas y cada cuenta queda ya conectada a sus tareas.
router.post('/register', limitePorIp, limiteAules, async (req, res) => {
  const datos = z.object({
    email: esquemaEmail,
    password: esquemaClave,
    nia: esquemaNia,
    aulesPassword: esquemaClaveAules,
    groupId: z.number().int().positive().nullable().optional(),
  }).safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: primerError(datos) });
  const { email, password, nia, aulesPassword, groupId } = datos.data;

  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    return res.status(409).json({ error: 'Ya hay una cuenta con ese email. Entra con él o recupera la contraseña.' });
  }
  if (groupId && !(await prisma.group.findUnique({ where: { id: groupId }, select: { id: true } }))) {
    return res.status(400).json({ error: 'Ese grupo no existe' });
  }

  return conAules(res, async () => {
    const { token, moodleUid, nombre } = await conectarAules(nia, aulesPassword);
    if (await prisma.credential.findUnique({ where: { moodleUid }, select: { id: true } })) {
      return res.status(409).json({ error: 'Esa cuenta de Aules ya está registrada en la app. Si no recuerdas la contraseña, usa «¿Has olvidado la contraseña?».' });
    }
    try {
      const user = await prisma.user.create({
        data: {
          email,
          nombre,
          passwordHash: await bcrypt.hash(password, COSTE_BCRYPT),
          groupId: groupId ?? null,
          settings: { create: {} }, // ajustes con valores por defecto
          credential: { create: { tokenEnc: encrypt(token), moodleUid } },
        },
      });
      iniciarSesion(res, user);
      res.status(201).json(await perfil(user.id));
    } catch (e) {
      // Dos registros a la vez con el mismo email o la misma cuenta de Aules.
      if (e.code === 'P2002') return res.status(409).json({ error: 'Esa cuenta ya existe' });
      throw e;
    }
  });
});

// Recuperar la contraseña sin email: quien puede entrar en Aules con ese NIA es el dueño de la cuenta.
router.post('/recover', limitePorIp, limiteAules, async (req, res) => {
  const datos = z.object({ nia: esquemaNia, aulesPassword: esquemaClaveAules, password: esquemaClave }).safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: primerError(datos) });
  const { nia, aulesPassword, password } = datos.data;

  return conAules(res, async () => {
    const { token, moodleUid } = await conectarAules(nia, aulesPassword);
    const cred = await prisma.credential.findUnique({ where: { moodleUid }, select: { userId: true } });
    if (!cred) return res.status(404).json({ error: 'No hay ninguna cuenta de la app con ese usuario de Aules. Crea una nueva.' });

    const user = await prisma.user.update({
      where: { id: cred.userId },
      data: {
        passwordHash: await bcrypt.hash(password, COSTE_BCRYPT),
        sessionVersion: { increment: 1 }, // cierra las sesiones abiertas en otros dispositivos
        credential: { update: { tokenEnc: encrypt(token) } }, // de paso, token de Aules nuevo
      },
    });
    olvidarSesion(user.id);
    iniciarSesion(res, user);
    res.json(await perfil(user.id));
  });
});

router.post('/logout', (req, res) => {
  cerrarSesion(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req, res) => {
  const p = await perfil(req.userId);
  if (!p) return res.status(401).json({ error: 'Usuario no encontrado' });
  res.json(p);
});

export { iniciarSesion, conAules, COSTE_BCRYPT };
