// Un "tick" del cron: 1) sincroniza con Aules a quien le toque, 2) envía los avisos pendientes.
// Lo usan POST /api/cron/tick (cron externo) y "npm run tick" (para probar a mano).
import { prisma } from '../lib/prisma.js';
import { syncAules } from '../moodle/sync.js';
import { enviarAvisos } from './avisos.js';

// Con muchos alumnos, sincronizarlos a todos en un solo tick tardaría demasiado (el cron externo corta a
// los 30 s). Por eso en cada tick (cada 15 min) solo se sincroniza a los que más tiempo llevan esperando,
// unos pocos a la vez. 15 por tick = 180 alumnos cada 3 horas.
const MAX_POR_TICK = 15;
const A_LA_VEZ = 3;

let enCurso = false;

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
    return { sincronizados, avisos };
  } finally {
    enCurso = false;
  }
}
