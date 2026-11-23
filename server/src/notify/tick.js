// Un "tick" del cron: 1) sincroniza con Aules a quien le toque, 2) envía los avisos pendientes.
// Lo usan POST /api/cron/tick (cron externo) y "npm run tick" (para probar a mano).
import { prisma } from '../lib/prisma.js';
import { syncAules } from '../moodle/sync.js';
import { enviarAvisos } from './avisos.js';

let enCurso = false;

export async function tick(ahora = new Date()) {
  if (enCurso) return { omitido: 'Ya hay un tick en curso' };
  enCurso = true;
  try {
    const sincronizados = [];
    // Sincronizar antes de avisar: así los avisos usan las fechas más recientes de Aules.
    const usuarios = await prisma.user.findMany({
      where: { credential: { isNot: null } },
      select: { id: true, settings: { select: { lastSyncAt: true, syncEveryHours: true } } },
    });
    for (const u of usuarios) {
      const cadaMs = (u.settings?.syncEveryHours ?? 3) * 3600 * 1000;
      const ultima = u.settings?.lastSyncAt?.getTime() ?? 0;
      if (ahora.getTime() - ultima < cadaMs) continue;
      try {
        const r = await syncAules(u.id);
        sincronizados.push({ userId: u.id, created: r.created, updated: r.updated, submitted: r.submitted });
      } catch (e) {
        // Un fallo de Aules (token caducado, Aules caído...) no debe impedir los avisos.
        sincronizados.push({ userId: u.id, error: e.message });
      }
    }

    const avisos = await enviarAvisos(ahora);
    return { sincronizados, avisos };
  } finally {
    enCurso = false;
  }
}
