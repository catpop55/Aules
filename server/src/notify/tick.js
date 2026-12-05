// Un "tick" del cron: 1) sincroniza con Aules a quien le toque, 2) envía los avisos pendientes,
// 3) lanza en segundo plano la sincronización de faltas con Web Família.
// Lo usan POST /api/cron/tick (cron externo) y "npm run tick" (para probar a mano).
import { prisma } from '../lib/prisma.js';
import { syncAules } from '../moodle/sync.js';
import { enviarAvisos } from './avisos.js';
import { syncWebFamilia } from '../webfamilia/sync.js';
import { horaMadrid } from '../lib/dates.js';

// Con muchos alumnos, sincronizarlos a todos en un solo tick tardaría demasiado (el cron externo corta a
// los 30 s). Por eso en cada tick (cada 15 min) solo se sincroniza a los que más tiempo llevan esperando,
// unos pocos a la vez. 15 por tick = 180 alumnos cada 3 horas.
const MAX_POR_TICK = 15;
const A_LA_VEZ = 3;

let enCurso = false;

// Web Família: cada 2 horas, solo de 7:00 a 22:00 (así un "hoy no hay clase" llega a tiempo y no hay
// avisos de madrugada). Va en segundo plano y de uno en uno (es una web lenta y no queremos cargarla);
// no retrasa los avisos ni la respuesta al cron. Los días de faltas sin cambios no se vuelven a pedir.
const WF_CADA_MS = 2 * 3600 * 1000;
const WF_MAX_POR_TICK = 5;
const WF_DESDE = '07:00';
const WF_HASTA = '22:00';
let wfEnCurso = false;

async function sincronizarWebFamilia(ahora) {
  const hora = horaMadrid(ahora);
  if (wfEnCurso || hora < WF_DESDE || hora >= WF_HASTA) return;
  wfEnCurso = true;
  try {
    const pendientes = await prisma.credencialWebFamilia.findMany({
      where: { rechazada: false, OR: [{ ultimoIntento: null }, { ultimoIntento: { lt: new Date(ahora.getTime() - WF_CADA_MS) } }] },
      select: { userId: true },
      orderBy: { ultimoIntento: { sort: 'asc', nulls: 'first' } },
      take: WF_MAX_POR_TICK,
    });
    for (const { userId } of pendientes) {
      await syncWebFamilia(userId).catch(() => {}); // el error ya queda guardado en su credencial
    }
  } finally {
    wfEnCurso = false;
  }
}

export async function tick(ahora = new Date()) {
  if (enCurso) return { omitido: 'Ya hay un tick en curso' };
  enCurso = true;
  try {
    // Sincronizar antes de avisar: así los avisos usan las fechas más recientes de Aules.
    const usuarios = await prisma.user.findMany({
      where: { credential: { isNot: null } },
      select: {
        id: true,
        settings: { select: { lastSyncAt: true, syncEveryHours: true } },
        syncLogs: { select: { at: true }, orderBy: { at: 'desc' }, take: 1 },
      },
    });
    // Último INTENTO (bien o mal): si a alguien le falla (token caducado), no se reintenta en cada tick.
    const ultimoIntento = (u) => Math.max(u.settings?.lastSyncAt?.getTime() ?? 0, u.syncLogs[0]?.at.getTime() ?? 0);
    const pendientes = usuarios
      .filter((u) => ahora.getTime() - ultimoIntento(u) >= (u.settings?.syncEveryHours ?? 3) * 3600 * 1000)
      .sort((a, b) => ultimoIntento(a) - ultimoIntento(b))
      .slice(0, MAX_POR_TICK);

    const sincronizados = [];
    const cola = [...pendientes];
    await Promise.all(Array.from({ length: A_LA_VEZ }, async () => {
      while (cola.length) {
        const u = cola.shift();
        try {
          const r = await syncAules(u.id);
          sincronizados.push({ userId: u.id, created: r.created, updated: r.updated, submitted: r.submitted });
        } catch (e) {
          // Un fallo de Aules (token caducado, Aules caído...) no debe impedir los avisos.
          sincronizados.push({ userId: u.id, error: e.message });
        }
      }
    }));

    const avisos = await enviarAvisos(ahora);
    sincronizarWebFamilia(ahora).catch((e) => console.error('Web Família (tick):', e?.message));
    return { sincronizados, avisos };
  } finally {
    enCurso = false;
  }
}
