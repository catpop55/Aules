// npm run push:keys  ->  genera las claves VAPID (notificaciones push) y el CRON_SECRET,
// y los añade a server/.env si todavía no están. No toca las variables que ya existan.
//
// OJO: si cambias las claves VAPID, todas las suscripciones existentes dejan de valer
// y hay que volver a pulsar "Activar avisos" en cada dispositivo.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as webpush from 'web-push';

const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env');
const actual = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
// Cuenta como "vacía" tanto NOMBRE= como NOMBRE="" (lo que trae .env.example).
const tiene = (nombre) => new RegExp(`^${nombre}=(?!""\\s*$|\\s*$).+`, 'm').test(actual);

const nuevas = [];
if (!tiene('VAPID_PUBLIC_KEY') || !tiene('VAPID_PRIVATE_KEY')) {
  const { publicKey, privateKey } = webpush.generateVAPIDKeys();
  nuevas.push(`VAPID_PUBLIC_KEY="${publicKey}"`, `VAPID_PRIVATE_KEY="${privateKey}"`);
}
if (!tiene('VAPID_SUBJECT')) nuevas.push('VAPID_SUBJECT="mailto:agenda@example.com"');
if (!tiene('CRON_SECRET')) nuevas.push(`CRON_SECRET="${crypto.randomBytes(32).toString('hex')}"`);

if (!nuevas.length) {
  console.log('✅ server/.env ya tiene VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT y CRON_SECRET. No cambio nada.');
} else {
  const sep = actual && !actual.endsWith('\n') ? '\n' : '';
  fs.writeFileSync(envPath, `${actual}${sep}\n# Notificaciones push y cron (generado por npm run push:keys)\n${nuevas.join('\n')}\n`);
  console.log(`✅ Añadidas a server/.env: ${nuevas.map((l) => l.split('=')[0]).join(', ')}`);
  console.log('   En producción (Render) copia estos mismos valores en el panel de variables de entorno.');
}
