// Calcula qué avisos tocan ahora y los envía por push.
//
// Se llama desde POST /api/cron/tick (cada ~15 min). Cada aviso se "reserva" antes de enviarlo
// insertando una fila en Notification, que tiene clave única (userId, kind, targetKey):
// si dos ticks se solapan o el cron se repite, el segundo choca con la clave y no reenvía nada.
//
// Tipos de aviso:
//   task-7d, task-3d, task-1d, task-0d  -> entregas (según Settings.reminderDays)
//   exam-7d, ...                         -> exámenes
//   daily                                -> resumen del día (Settings.dailyDigestAt)
//   falta-nueva, falta-justificada, falta-80, falta-100 -> faltas de Web Família (ver notify/faltas.js)
import { prisma } from '../lib/prisma.js';
import { enviarAUsuario, pushActivo } from '../lib/push.js';
import { claveDiaMadrid, diasEntre, horaMadrid, inicioDiaMadrid, inicioDiaSiguienteMadrid } from '../lib/dates.js';
import { config } from '../config.js';

const AJUSTES_POR_DEFECTO = { reminderDays: [7, 3, 1, 0], dailyDigestAt: '07:30', sameDayAt: '08:00' };
const HORA = 3600 * 1000;

const fmtHora = new Intl.DateTimeFormat('es-ES', { timeZone: config.timezone, hour: '2-digit', minute: '2-digit' });
const fmtDia = new Intl.DateTimeFormat('es-ES', { timeZone: config.timezone, weekday: 'short', day: 'numeric', month: 'short' });

// "hoy a las 23:59", "mañana a las 10:00", "en 3 días (vie, 28 nov) a las 23:59"
function cuando(fecha, dias) {
  const hora = `a las ${fmtHora.format(fecha)}`;
  if (dias === 0) return `hoy ${hora}`;
  if (dias === 1) return `mañana ${hora}`;
  return `en ${dias} días (${fmtDia.format(fecha)}) ${hora}`;
}

// Intenta reservar un aviso. Devuelve false si ya se había enviado antes.
export async function reservar(userId, kind, targetKey) {
  try {
    await prisma.notification.create({ data: { userId, kind, targetKey } });
    return true;
  } catch (e) {
    if (e.code === 'P2002') return false; // clave única repetida = ya enviado
    throw e;
  }
}

// Si el envío no llegó a ningún dispositivo, liberamos la reserva para reintentarlo en el próximo tick.
export async function liberar(userId, reservas) {
  await prisma.notification.deleteMany({
    where: { userId, OR: reservas.map(({ kind, targetKey }) => ({ kind, targetKey })) },
  });
}

export async function enviarAvisos(ahora = new Date()) {
  const resumen = { usuarios: 0, enviados: 0, errores: [] };
  if (!pushActivo) return { ...resumen, desactivado: true };

  // Solo usuarios con al menos un dispositivo suscrito.
  const usuarios = await prisma.user.findMany({ where: { pushSubs: { some: {} } }, select: { id: true, settings: true } });
  for (const u of usuarios) {
    resumen.usuarios++;
    try {
      resumen.enviados += await avisosDeUsuario(u.id, { ...AJUSTES_POR_DEFECTO, ...u.settings }, ahora);
    } catch (e) {
      console.error(`Avisos del usuario ${u.id}:`, e);
      resumen.errores.push(`usuario ${u.id}: ${e.message}`);
    }
  }
  return resumen;
}

async function avisosDeUsuario(userId, ajustes, ahora) {
  const hora = horaMadrid(ahora);
  const dias = ajustes.reminderDays;
  let notificaciones = 0;

  // ---------- Recordatorios de entregas y exámenes ----------
  // Ventana: desde ahora hasta el final del día más lejano de reminderDays (p. ej. 7 días).
  let fin = inicioDiaSiguienteMadrid(ahora);
  for (let i = 0; i < Math.max(0, ...dias); i++) fin = inicioDiaSiguienteMadrid(fin);

  const [tareas, examenes] = await Promise.all([
    prisma.task.findMany({
      where: { userId, status: { not: 'SUBMITTED' }, dueAt: { gt: ahora, lt: fin } },
      include: { course: { select: { name: true } } },
      orderBy: { dueAt: 'asc' },
    }),
    prisma.exam.findMany({
      where: { userId, startsAt: { gt: ahora, lt: fin } },
      include: { course: { select: { name: true } } },
      orderBy: { startsAt: 'asc' },
    }),
  ]);

  // ¿Toca avisar ya de algo que es dentro de "d" días?
  // Por defecto a partir de sameDayAt (08:00) para no despertarte de madrugada. Excepción: si vence
  // hoy antes de esa hora, se avisa en cuanto se pueda (si queda menos de 3 h).
  const tocaAhora = (fecha, d) => hora >= ajustes.sameDayAt || (d === 0 && fecha - ahora <= 3 * HORA);

  const candidatos = [];
  for (const t of tareas) {
    const d = diasEntre(ahora, t.dueAt);
    if (!dias.includes(d) || !tocaAhora(t.dueAt, d)) continue;
    // La fecha va en la clave: si el profesor cambia la fecha de entrega, los avisos vuelven a saltar.
    candidatos.push({
      kind: `task-${d}d`, targetKey: `task:${t.id}:${claveDiaMadrid(t.dueAt)}`, url: '/tareas',
      titulo: t.title, linea: `${t.course?.name ? `${t.course.name} · ` : ''}vence ${cuando(t.dueAt, d)}`,
    });
  }
  for (const x of examenes) {
    const d = diasEntre(ahora, x.startsAt);
    if (!dias.includes(d) || !tocaAhora(x.startsAt, d)) continue;
    candidatos.push({
      kind: `exam-${d}d`, targetKey: `exam:${x.id}:${claveDiaMadrid(x.startsAt)}`, url: '/examenes',
      titulo: `Examen de ${x.course?.name ?? 'una asignatura'}`, linea: `${cuando(x.startsAt, d)}${x.room ? ` · aula ${x.room}` : ''}`,
    });
  }

  const reservados = [];
  for (const c of candidatos) if (await reservar(userId, c.kind, c.targetKey)) reservados.push(c);

  if (reservados.length) {
    // Varios avisos a la vez se agrupan en una sola notificación para no llenarte el móvil.
    const payload = reservados.length === 1
      ? { title: `🔔 ${reservados[0].titulo}`, body: reservados[0].linea, url: reservados[0].url, tag: reservados[0].targetKey }
      : {
        title: `🔔 Tienes ${reservados.length} cosas próximas`,
        body: reservados.map((c) => `• ${c.titulo} — ${c.linea}`).join('\n'),
        url: '/',
        tag: `recordatorios-${claveDiaMadrid(ahora)}`,
      };
    const n = await enviarAUsuario(userId, payload);
    if (n) notificaciones++;
    else await liberar(userId, reservados);
  }

  // ---------- Resumen diario ----------
  const hoy = claveDiaMadrid(ahora);
  if (hora >= ajustes.dailyDigestAt && await reservar(userId, 'daily', hoy)) {
    const inicioHoy = inicioDiaMadrid(ahora);
    const finHoy = inicioDiaSiguienteMadrid(ahora);
    const [deHoy, vencidas, examenesHoy] = await Promise.all([
      prisma.task.findMany({
        where: { userId, status: { not: 'SUBMITTED' }, dueAt: { gte: ahora, lt: finHoy } },
        orderBy: { dueAt: 'asc' }, select: { title: true, dueAt: true },
      }),
      // Igual que la pantalla "Hoy": solo vencidas de los últimos 30 días.
      prisma.task.count({ where: { userId, status: { not: 'SUBMITTED' }, dueAt: { lt: ahora, gte: new Date(ahora - 30 * 24 * HORA) } } }),
      prisma.exam.findMany({
        where: { userId, startsAt: { gte: inicioHoy, lt: finHoy } },
        include: { course: { select: { name: true } } }, orderBy: { startsAt: 'asc' },
      }),
    ]);

    // Si no hay nada que contar, no molestamos (la reserva queda hecha: no se vuelve a mirar hoy).
    if (deHoy.length || vencidas || examenesHoy.length) {
      const partes = [];
      if (examenesHoy.length) partes.push(`📝 ${examenesHoy.length} examen${examenesHoy.length > 1 ? 'es' : ''}`);
      if (deHoy.length) partes.push(`📦 ${deHoy.length} entrega${deHoy.length > 1 ? 's' : ''}`);
      if (vencidas) partes.push(`⚠️ ${vencidas} vencida${vencidas > 1 ? 's' : ''}`);
      const lineas = [
        ...examenesHoy.map((x) => `• Examen de ${x.course?.name ?? '?'} a las ${fmtHora.format(x.startsAt)}`),
        ...deHoy.slice(0, 4).map((t) => `• ${t.title} (${fmtHora.format(t.dueAt)})`),
      ];
      const n = await enviarAUsuario(userId, {
        title: `☀️ Tu día: ${partes.join(' · ')}`,
        body: lineas.join('\n') || 'Revisa las tareas vencidas en la app.',
        url: '/',
        tag: `daily-${hoy}`,
      });
      if (n) notificaciones++;
      else await liberar(userId, [{ kind: 'daily', targetKey: hoy }]);
    }
  }

  return notificaciones;
}
