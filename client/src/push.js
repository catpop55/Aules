// Notificaciones push del navegador: comprobar soporte, suscribirse y darse de baja.
import { api } from './api.js';

const esIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPad moderno se hace pasar por Mac
const instalada = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// 'ok' | 'ios-instalar' (iPhone: solo funciona con la app añadida a la pantalla de inicio) | 'no'
export function soportePush() {
  const tieneApi = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (esIOS() && !instalada()) return 'ios-instalar';
  return tieneApi ? 'ok' : 'no';
}

// La clave VAPID llega en base64 "url-safe"; el navegador la quiere en bytes.
function claveABytes(base64) {
  const relleno = '='.repeat((4 - (base64.length % 4)) % 4);
  const bin = atob((base64 + relleno).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const mismosBytes = (a, b) => a && b && a.byteLength === b.byteLength && new Uint8Array(a).every((v, i) => v === b[i]);

async function suscripcionActual() {
  const reg = await navigator.serviceWorker.ready;
  return { reg, sub: await reg.pushManager.getSubscription() };
}

// { permiso: 'default'|'granted'|'denied', suscrito: boolean }
export async function estadoPush() {
  if (soportePush() !== 'ok') return { permiso: 'default', suscrito: false };
  const { sub } = await suscripcionActual();
  return { permiso: Notification.permission, suscrito: Boolean(sub) && Notification.permission === 'granted' };
}

export async function activarPush() {
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') throw new Error(permiso === 'denied' ? 'Has bloqueado las notificaciones para esta web.' : 'No has dado permiso.');
  const { publicKey } = await api.pushClave();
  const clave = claveABytes(publicKey);
  let { reg, sub } = await suscripcionActual();
  // Si la suscripción se creó con otra clave (se regeneraron las claves del servidor), hay que rehacerla.
  if (sub && !mismosBytes(sub.options?.applicationServerKey, clave)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
  await api.pushSuscribir(sub.toJSON());
}

export async function desactivarPush() {
  const { sub } = await suscripcionActual();
  if (!sub) return;
  await api.pushBaja(sub.endpoint).catch(() => {}); // aunque falle el servidor, la baja local se hace
  await sub.unsubscribe();
}

// Reenvía la suscripción al servidor (por si se borró allí). Se llama al abrir la app; no molesta si falla.
export async function refrescarSuscripcion() {
  if (soportePush() !== 'ok' || Notification.permission !== 'granted') return;
  const { sub } = await suscripcionActual();
  if (sub) await api.pushSuscribir(sub.toJSON()).catch(() => {});
}
