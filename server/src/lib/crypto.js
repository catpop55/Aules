// Cifrado del token de Aules con AES-256-GCM.
// GCM cifra Y firma: si alguien toca el dato guardado, descifrar falla (no devuelve basura).
// Formato guardado: base64(iv) : base64(tag) : base64(cifrado)
import crypto from 'node:crypto';
import { config } from '../config.js';

const clave = Buffer.from(config.encryptionKey, 'hex'); // 32 bytes

export function encrypt(texto) {
  const iv = crypto.randomBytes(12); // un IV nuevo por cada cifrado (nunca reutilizar)
  const cipher = crypto.createCipheriv('aes-256-gcm', clave, iv);
  const cifrado = Buffer.concat([cipher.update(texto, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, cifrado].map((b) => b.toString('base64')).join(':');
}

export function decrypt(guardado) {
  const [iv, tag, cifrado] = guardado.split(':').map((p) => Buffer.from(p, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', clave, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(cifrado), decipher.final()]).toString('utf8');
}
