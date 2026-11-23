// Envío de notificaciones Web Push a todos los dispositivos de un usuario.
// El mensaje va cifrado de extremo a extremo: el servicio de push (Google, Apple, Mozilla)
// solo lo reenvía, no puede leerlo.
import * as webpush from 'web-push';
import { config } from '../config.js';
import { prisma } from './prisma.js';

export const pushActivo = Boolean(config.vapid.publicKey && config.vapid.privateKey);

if (pushActivo) {
  webpush.setVapidDetails(config.vapid.subject, config.vapid.publicKey, config.vapid.privateKey);
} else {
  console.warn('⚠️  Push desactivado: faltan VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY en server/.env (npm run push:keys).');
}

// payload: { title, body, url?, tag? }. Devuelve cuántos dispositivos lo recibieron.
export async function enviarAUsuario(userId, payload) {
  if (!pushActivo) return 0;
  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  const cuerpo = JSON.stringify(payload);
  let enviados = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        cuerpo,
        { TTL: 24 * 3600, urgency: 'normal' }, // si el móvil está apagado, el aviso espera hasta 24 h
      );
      enviados++;
    } catch (e) {
      // 404/410 = la suscripción ya no existe (desinstalaste la app, quitaste el permiso...): la borramos.
      if (e.statusCode === 404 || e.statusCode === 410) {
        await prisma.pushSubscription.deleteMany({ where: { id: s.id } });
      } else {
        console.error(`Push a la suscripción ${s.id} falló:`, e.statusCode ?? '', e.body ?? e.message);
      }
    }
  }));
  return enviados;
}
