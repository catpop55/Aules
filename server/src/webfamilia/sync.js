// Sincronización de faltas con Web Família.
//  - Las faltas de Web Família de un alumno se REEMPLAZAN enteras en cada sincronización (así, si le
//    justifican una falta o se la quitan, la app lo refleja).
//  - Cada sesión se empareja con una asignatura del horario del grupo por DÍA y HORA (los nombres de
//    Web Família vienen en valenciano y no coinciden con los del horario); si no cuadra, se prueba por nombre.
//  - Las faltas apuntadas a mano de esa asignatura ese día se borran: la oficial las sustituye.
import { prisma } from '../lib/prisma.js';
import { decrypt, encrypt } from '../lib/crypto.js';
import { leerWebFamilia, leerHorario, WebFamiliaError } from './cliente.js';
import { grupoDesdeWebFamilia } from './horario.js';
import { avisarFaltas } from '../notify/faltas.js';
import { avisarMensajes, agendaConocida } from '../notify/mensajes.js';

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
  const datos = u.group?.datos;
  const faltas = agrupar(datos, sesiones);
  const aFecha = (f) => new Date(`${f}T00:00:00Z`);
  const confirmadas = faltas.filter((f) => f.asignatura);

  const [, , manuales] = await prisma.$transaction([
    prisma.falta.deleteMany({ where: { userId, origen: 'WEB_FAMILIA' } }),
    prisma.falta.createMany({ data: faltas.map((f) => ({ ...f, userId, fecha: aFecha(f.fecha), origen: 'WEB_FAMILIA' })) }),
    prisma.falta.deleteMany({
      where: { userId, origen: 'MANUAL', OR: confirmadas.map((f) => ({ fecha: aFecha(f.fecha), asignatura: f.asignatura })) },
    }),
  ]);
  // Avisos push (faltas nuevas, justificadas, cerca del límite). Un fallo aquí no estropea la sincronización.
  const nombreDe = (ses) => datos?.asignaturas?.[emparejar(datos, ses).asignatura]?.corto ?? ses.modulo;
  await avisarFaltas(userId, sesiones, nombreDe).catch((e) => console.error('Avisos de faltas:', e?.message));

  return {
    sesiones: sesiones.length,
    dias: new Set(sesiones.map((s) => s.fecha)).size,
    sinAsignar: faltas.filter((f) => !f.asignatura).reduce((n, f) => n + f.sesiones, 0),
    manualesSustituidas: confirmadas.length ? manuales.count : 0,
  };
}

// Pone grupo a quien no lo tiene, con el horario de Web Família: si ya hay un grupo con el nombre de su
// matrícula ("2 GS DAW"), entra en ese; si no, se crea uno nuevo con su horario. Los grupos que ya
// existen nunca se modifican. Devuelve { nombre, creado } o null si no había nada que hacer.
async function ponerGrupo(userId, horario) {
  if (!horario) return null;
  const nombre = horario.grupo || 'Mi grupo';
  const buscar = () => prisma.group.findFirst({ where: { nombre: { equals: nombre, mode: 'insensitive' } }, select: { id: true, nombre: true } });
  let grupo = await buscar();
  let creado = false;
  if (!grupo) {
    const datos = grupoDesdeWebFamilia(horario);
    try {
      grupo = await prisma.group.create({ data: { nombre, datos }, select: { id: true, nombre: true } });
      creado = true;
    } catch (e) {
      if (e.code !== 'P2002') throw e;
      grupo = await buscar(); // otro alumno del mismo grupo lo creó justo a la vez
    }
  }
  // Solo si sigue sin grupo (no pisar uno elegido mientras tanto).
  const r = await prisma.user.updateMany({ where: { id: userId, groupId: null }, data: { groupId: grupo.id } });
  return r.count ? { nombre: grupo.nombre, creado } : null;
}

// Lee Web Família y lo aplica todo: grupo (si no tiene), faltas, memoria de días y avisos de mensajes.
// Solo se lee el texto de los avisos de la agenda nuevos y recientes (los viejos no se notifican).
async function leerYGuardar(userId, usuario, contrasenya, cache) {
  const [conocidas, u] = await Promise.all([agendaConocida(userId), prisma.user.findUnique({ where: { id: userId }, select: { groupId: true } })]);
  const hace14dias = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const r = await leerWebFamilia(usuario, contrasenya, {
    cache: cache ?? {},
    pedirTextoAgenda: (a) => !conocidas.has(a.id) && a.fecha >= hace14dias,
    conHorario: !u.groupId,
  });
  // El grupo va antes que las faltas: las faltas se emparejan con su horario.
  const grupo = await ponerGrupo(userId, r.horario).catch((e) => { console.error('Grupo desde Web Família:', e?.message); return null; });
  const resultado = { ...(await guardar(userId, r.sesiones)), grupo };
  await avisarMensajes(userId, r.comunicaciones, r.agenda).catch((e) => console.error('Avisos de mensajes:', e?.message));
  return { resultado, cache: r.cache };
}

async function exclusivo(userId, fn) {
  if (enCurso.has(userId)) throw new SyncWebFamiliaEnCursoError('Ya se están sincronizando tus faltas. Espera unos segundos.');
  enCurso.add(userId);
  try { return await fn(); } finally { enCurso.delete(userId); }
}

// Conectar: comprueba usuario y contraseña leyendo las faltas; si entra, guarda las credenciales cifradas.
export function conectarWebFamilia(userId, usuario, contrasenya) {
  return exclusivo(userId, async () => {
    // Primero se comprueba que entra (lanza WebFamiliaError si no); solo entonces se guardan las credenciales.
    const { resultado, cache } = await leerYGuardar(userId, usuario, contrasenya, null);
    const ahora = new Date();
    const datos = { usuarioEnc: encrypt(usuario), claveEnc: encrypt(contrasenya), ultimaSync: ahora, ultimoIntento: ahora, error: null, rechazada: false, cache };
    await prisma.credencialWebFamilia.upsert({ where: { userId }, create: { userId, ...datos }, update: datos });
    return resultado;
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
      const { resultado, cache } = await leerYGuardar(userId, decrypt(cred.usuarioEnc), decrypt(cred.claveEnc), cred.cache);
      await prisma.credencialWebFamilia.update({ where: { userId }, data: { ultimaSync: ahora, ultimoIntento: ahora, error: null, cache } });
      return resultado;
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

// Para el editor de grupos (administradores): el horario de Web Família de quien lo pide, ya convertido
// al formato de un grupo, para revisarlo y guardarlo. No guarda nada.
export function grupoDesdeMiWebFamilia(userId) {
  return exclusivo(userId, async () => {
    const cred = await prisma.credencialWebFamilia.findUnique({ where: { userId } });
    if (!cred) throw new WebFamiliaError('Conecta primero tu Web Família en Mi cuenta.', 'credenciales');
    if (cred.rechazada) throw new WebFamiliaError('Web Família no aceptó tu contraseña la última vez. Vuelve a conectarla en Mi cuenta.', 'credenciales');
    const horario = await leerHorario(decrypt(cred.usuarioEnc), decrypt(cred.claveEnc));
    return { nombre: horario.grupo ?? '', datos: grupoDesdeWebFamilia(horario) };
  });
}
