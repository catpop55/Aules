// Lee las variables de entorno de server/.env y comprueba que estén bien.
// En producción (Render) las variables vienen del panel, no de un archivo.
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(dir, '../.env'), quiet: true });

function requerida(nombre) {
  const v = process.env[nombre];
  if (!v) throw new Error(`Falta la variable ${nombre}. Rellénala en server/.env (mira .env.example).`);
  return v;
}

const encryptionKey = requerida('ENCRYPTION_KEY');
if (!/^[0-9a-fA-F]{64}$/.test(encryptionKey)) {
  throw new Error('ENCRYPTION_KEY debe tener exactamente 64 caracteres hexadecimales (32 bytes).');
}
requerida('DATABASE_URL'); // la lee Prisma directamente; aquí solo comprobamos que exista

export const config = {
  port: Number(process.env.PORT || 3000),
  isProd: process.env.NODE_ENV === 'production',
  jwtSecret: requerida('JWT_SECRET'),
  encryptionKey,
  aulesBase: (process.env.AULES_BASE_URL || 'https://aules.edu.gva.es/fp').replace(/\/$/, ''),
  timezone: 'Europe/Madrid',
  // Notificaciones push (opcionales: sin ellas la app funciona, pero no envía avisos).
  // Se generan con: npm run push:keys
  vapid: {
    publicKey: process.env.VAPID_PUBLIC_KEY || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || '',
    subject: process.env.VAPID_SUBJECT || 'mailto:agenda@example.com',
  },
  // Secreto que debe enviar el cron externo en la cabecera x-cron-secret.
  cronSecret: process.env.CRON_SECRET || '',
};
