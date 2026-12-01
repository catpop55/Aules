// Sincronización de faltas con Web Família.
//  - Las faltas de Web Família de un alumno se REEMPLAZAN enteras en cada sincronización (así, si le
//    justifican una falta o se la quitan, la app lo refleja).
//  - Cada sesión se empareja con una asignatura del horario del grupo por DÍA y HORA (los nombres de
//    Web Família vienen en valenciano y no coinciden con los del horario); si no cuadra, se prueba por nombre.
//  - Las faltas apuntadas a mano de esa asignatura ese día se borran: la oficial las sustituye.
import { prisma } from '../lib/prisma.js';
import { decrypt, encrypt } from '../lib/crypto.js';
import { leerFaltas, WebFamiliaError } from './cliente.js';

export class SyncWebFamiliaEnCursoError extends Error {}
const enCurso = new Set(); // userId: evita dos sincronizaciones a la vez del mismo alumno

const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const diaSemana = (fecha) => (new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = lunes

// { asignatura, franja } de una sesión según el horario del grupo, o { asignatura: null } si no cuadra.
export function emparejar(datos, sesion) {
  const franjas = datos?.franjas ?? [];
  const i = franjas.findIndex((f) => f.inicio === sesion.inicio);
  const idx = i >= 0 ? i : franjas.findIndex((f) => !f.descanso && f.inicio <= sesion.inicio && sesion.inicio < f.fin);
  if (idx >= 0) {
    const dia = diaSemana(sesion.fecha);
    const pos = (id) => franjas.findIndex((f) => f.id === id);
    const bloque = (datos.horario ?? []).find((b) => b.dia === dia && pos(b.desde) <= idx && idx <= pos(b.hasta));
    if (bloque && datos.asignaturas?.[bloque.asignatura]) return { asignatura: bloque.asignatura, franja: franjas[idx].id };
  }
  // Plan B: por nombre (sirve si el horario cambió o la clase se movió de hora).
  const nombre = normalizar(sesion.modulo);
  const porNombre = Object.entries(datos?.asignaturas ?? {})
    .find(([, a]) => [a.completo, a.corto, a.codigo].some((n) => n && normalizar(n) === nombre));
  return { asignatura: porNombre?.[0] ?? null, franja: null };
}

// Sesiones seguidas de la misma asignatura, el mismo día y en el mismo estado se guardan como una sola falta.
function agrupar(datos, sesiones) {
  const grupos = new Map();
  for (const s of [...sesiones].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.inicio.localeCompare(b.inicio))) {
    const { asignatura, franja } = emparejar(datos, s);
    const clave = `${s.fecha}|${asignatura ?? `?${normalizar(s.modulo)}`}|${s.justificada}`;
    const g = grupos.get(clave);
    if (g) g.sesiones += 1;
    else grupos.set(clave, { fecha: s.fecha, asignatura, franja, hora: s.inicio, modulo: s.modulo.slice(0, 120), justificada: s.justificada, sesiones: 1 });
  }
  return [...grupos.values()];
}

async function guardar(userId, sesiones) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { group: { select: { datos: true } } } });
  const faltas = agrupar(u.group?.datos, sesiones);
  const aFecha = (f) => new Date(`${f}T00:00:00Z`);
  const confirmadas = faltas.filter((f) => f.asignatura);

  const [, , manuales] = await prisma.$transaction([
    prisma.falta.deleteMany({ where: { userId, origen: 'WEB_FAMILIA' } }),
    prisma.falta.createMany({ data: faltas.map((f) => ({ ...f, userId, fecha: aFecha(f.fecha), origen: 'WEB_FAMILIA' })) }),
    prisma.falta.deleteMany({
      where: { userId, origen: 'MANUAL', OR: confirmadas.map((f) => ({ fecha: aFecha(f.fecha), asignatura: f.asignatura })) },
    }),
  ]);
  return {
    sesiones: sesiones.length,
    dias: new Set(sesiones.map((s) => s.fecha)).size,
    sinAsignar: faltas.filter((f) => !f.asignatura).reduce((n, f) => n + f.sesiones, 0),
    manualesSustituidas: confirmadas.length ? manuales.count : 0,
  };
}

async function exclusivo(userId, fn) {
  if (enCurso.has(userId)) throw new SyncWebFamiliaEnCursoError('Ya se están sincronizando tus faltas. Espera unos segundos.');
  enCurso.add(userId);
  try { return await fn(); } finally { enCurso.delete(userId); }
}

// Conectar: comprueba usuario y contraseña leyendo las faltas; si entra, guarda las credenciales cifradas.
export function conectarWebFamilia(userId, usuario, contrasenya) {
  return exclusivo(userId, async () => {
    const sesiones = await leerFaltas(usuario, contrasenya); // lanza WebFamiliaError si no entra
    const ahora = new Date();
    const datos = { usuarioEnc: encrypt(usuario), claveEnc: encrypt(contrasenya), ultimaSync: ahora, ultimoIntento: ahora, error: null, rechazada: false };
    await prisma.credencialWebFamilia.upsert({ where: { userId }, create: { userId, ...datos }, update: datos });
    return guardar(userId, sesiones);
  });
}

// Sincronizar con las credenciales guardadas (botón o cron).
export function syncWebFamilia(userId) {
  return exclusivo(userId, async () => {
    const cred = await prisma.credencialWebFamilia.findUnique({ where: { userId } });
    if (!cred) throw new WebFamiliaError('No has conectado Web Família.', 'credenciales');
    if (cred.rechazada) throw new WebFamiliaError('Web Família no aceptó tu contraseña la última vez. Vuelve a conectarla en Mi cuenta.', 'credenciales');
    const ahora = new Date();
    try {
      const r = await guardar(userId, await leerFaltas(decrypt(cred.usuarioEnc), decrypt(cred.claveEnc)));
      await prisma.credencialWebFamilia.update({ where: { userId }, data: { ultimaSync: ahora, ultimoIntento: ahora, error: null } });
      return r;
    } catch (e) {
      const mensaje = e instanceof WebFamiliaError ? e.message : 'Error inesperado al sincronizar con Web Família.';
      if (!(e instanceof WebFamiliaError)) console.error('Sync Web Família:', e?.message); // nunca las credenciales
      await prisma.credencialWebFamilia.update({
        where: { userId },
        data: { ultimoIntento: ahora, error: mensaje, ...(e instanceof WebFamiliaError && e.tipo === 'credenciales' && { rechazada: true }) },
      });
      throw e instanceof WebFamiliaError ? e : new WebFamiliaError(mensaje);
    }
  });
}

// Estado para la app (sin credenciales, claro).
export async function estadoWebFamilia(userId) {
  const c = await prisma.credencialWebFamilia.findUnique({ where: { userId }, select: { ultimaSync: true, error: true, rechazada: true } });
  return c ? { conectada: true, ...c } : { conectada: false };
}
