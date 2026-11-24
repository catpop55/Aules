// Sincronización Aules -> base de datos (SOLO LECTURA: nunca se escribe nada en Aules).
//
// Idea clave anti-duplicados: cada tarea importada lleva una "moodleKey" estable
// ("assign:123") y hay un índice único (userId, moodleKey). Así, sincronizar 100 veces
// actualiza las mismas filas en vez de crear copias.
import { prisma } from '../lib/prisma.js';
import { decrypt } from '../lib/crypto.js';
import { callWs, MoodleError } from './client.js';
import { nombreBonito } from './cuenta.js';

// Los nombres de curso de Aules traen un sufijo feo: "Disseny d'interfícies WEB'-'2CFSW".
const limpiarNombreCurso = (n) => n.replace(/\s*'-'.*$/, '').trim();

// Moodle da las fechas en segundos Unix; 0 significa "sin fecha".
const aFecha = (segundos) => (segundos ? new Date(segundos * 1000) : null);

// Ejecuta tareas asíncronas con un máximo de N a la vez (para no saturar a Aules con 40 peticiones juntas).
async function conLimite(items, limite, fn) {
  const cola = [...items];
  await Promise.all(
    Array.from({ length: limite }, async () => {
      while (cola.length) await fn(cola.shift());
    }),
  );
}

// Evita dos sincronizaciones a la vez del mismo usuario (botón + cron, doble clic...).
const enCurso = new Set();
export class SyncEnCursoError extends Error {
  constructor() { super('Ya hay una sincronización en curso'); }
}

export async function syncAules(userId) {
  if (enCurso.has(userId)) throw new SyncEnCursoError();
  enCurso.add(userId);
  try {
    return await sincronizar(userId);
  } finally {
    enCurso.delete(userId);
  }
}

async function sincronizar(userId) {
  const cred = await prisma.credential.findUnique({ where: { userId } });
  if (!cred) throw new Error('Aún no has conectado Aules. Hazlo en 👤 Mi cuenta.');
  const token = decrypt(cred.tokenEnc);

  const resumen = { created: 0, updated: 0, submitted: 0, avisos: [] };
  try {
    await rellenarNombre(userId, token);
    const cursos = await sincronizarCursos(userId, token, cred.moodleUid);
    await sincronizarTareas(userId, token, cursos, resumen);
    await sincronizarEventos(userId, token, cursos, resumen);

    await prisma.settings.updateMany({ where: { userId }, data: { lastSyncAt: new Date() } });
    await prisma.syncLog.create({ data: { userId, method: 'API', created: resumen.created, updated: resumen.updated } });
    return resumen;
  } catch (e) {
    // Si el token caducó o fue revocado, Moodle responde invalidtoken.
    const msg = e instanceof MoodleError && e.code === 'invalidtoken'
      ? 'La conexión con Aules ha caducado. Vuelve a conectarla en 👤 Mi cuenta.'
      : e.message;
    await prisma.syncLog.create({ data: { userId, method: 'API', error: msg, created: resumen.created, updated: resumen.updated } });
    throw new Error(msg);
  }
}

// --- Nombre para el saludo (cuentas antiguas que aún no lo tienen) ---------------------------
async function rellenarNombre(userId, token) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { nombre: true } });
  if (u?.nombre) return;
  const info = await callWs(token, 'core_webservice_get_site_info');
  const nombre = nombreBonito(info.firstname);
  if (nombre) await prisma.user.update({ where: { id: userId }, data: { nombre } });
}

// --- Asignaturas -----------------------------------------------------------------------------
// Devuelve un Map moodleCourseId -> id local, para enlazar tareas con su asignatura.
async function sincronizarCursos(userId, token, moodleUid) {
  const lista = await callWs(token, 'core_enrol_get_users_courses', { userid: moodleUid });
  const mapa = new Map();
  for (const c of lista) {
    const curso = await prisma.course.upsert({
      where: { userId_moodleId: { userId, moodleId: c.id } },
      create: { userId, moodleId: c.id, name: limpiarNombreCurso(c.fullname) },
      update: { name: limpiarNombreCurso(c.fullname) },
    });
    mapa.set(c.id, curso.id);
  }
  return mapa;
}

// --- Tareas (mod_assign) ----------------------------------------------------------------------
async function sincronizarTareas(userId, token, cursos, resumen) {
  if (!cursos.size) return;
  const params = {};
  [...cursos.keys()].forEach((id, i) => { params[`courseids[${i}]`] = id; });
  const { courses } = await callWs(token, 'mod_assign_get_assignments', params);

  const pendientesDeEstado = []; // tareas cuyo estado de entrega hay que consultar
  for (const curso of courses) {
    for (const a of curso.assignments) {
      const moodleKey = `assign:${a.id}`; // a.id = id de la tarea (no confundir con a.cmid)
      const datos = { title: a.name, dueAt: aFecha(a.duedate), courseId: cursos.get(curso.id) ?? null };
      const tarea = await guardarTarea(userId, moodleKey, datos, resumen);
      // Si ya la tenemos como entregada no volvemos a preguntar. Si la tarea no admite entrega online
      // (nosubmissions) tampoco hay estado que consultar.
      if (tarea.status !== 'SUBMITTED' && !a.nosubmissions) pendientesDeEstado.push({ tarea, assignId: a.id });
    }
  }

  // Estado de entrega: una llamada por tarea, de 5 en 5.
  await conLimite(pendientesDeEstado, 5, async ({ tarea, assignId }) => {
    try {
      const st = await callWs(token, 'mod_assign_get_submission_status', { assignid: assignId });
      const envio = st.lastattempt?.submission;
      // "submitted" = entregada. Otros valores: "new" (sin empezar), "draft" (borrador sin enviar).
      if (envio?.status === 'submitted' || st.lastattempt?.submitted === true) {
        await prisma.task.update({
          where: { id: tarea.id },
          data: { status: 'SUBMITTED', submittedAt: aFecha(envio?.timemodified) ?? new Date() },
        });
        resumen.submitted++;
      }
    } catch (e) {
      // Un fallo en una tarea no debe tumbar toda la sincronización.
      resumen.avisos.push(`Estado de "${tarea.title}": ${e.message}`);
    }
  });
}

// --- Otros eventos del calendario (cuestionarios, etc.) ------------------------------------------
// mod_assign solo cubre "tareas". Los cuestionarios, lecciones... aparecen como eventos de calendario.
async function sincronizarEventos(userId, token, cursos, resumen) {
  const desde = Math.floor(Date.now() / 1000) - 7 * 86400;
  const { events } = await callWs(token, 'core_calendar_get_action_events_by_timesort', { timesortfrom: desde, limitnum: 50 });
  for (const e of events) {
    if (e.modulename === 'assign') continue; // ya importadas arriba con más detalle
    const datos = { title: e.name, dueAt: aFecha(e.timesort), courseId: cursos.get(e.course?.id) ?? null };
    await guardarTarea(userId, `event:${e.id}`, datos, resumen);
  }
}

// Crea o actualiza una tarea por su moodleKey. Solo toca los campos que vienen de Moodle
// (título, fecha, asignatura): NO pisa tu prioridad, notas ni el estado que hayas puesto tú.
async function guardarTarea(userId, moodleKey, datos, resumen) {
  const existente = await prisma.task.findUnique({ where: { userId_moodleKey: { userId, moodleKey } } });
  if (!existente) {
    resumen.created++;
    return prisma.task.create({ data: { userId, moodleKey, source: 'MOODLE_API', ...datos } });
  }
  const cambio =
    existente.title !== datos.title ||
    existente.courseId !== datos.courseId ||
    (existente.dueAt?.getTime() ?? null) !== (datos.dueAt?.getTime() ?? null);
  if (!cambio) return existente;
  resumen.updated++;
  return prisma.task.update({ where: { id: existente.id }, data: datos });
}
