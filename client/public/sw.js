// Service worker: recibe las notificaciones push y las muestra, aunque la app esté cerrada.
// No guarda nada en caché: la app siempre carga la versión más reciente del servidor.

self.addEventListener('install', () => self.skipWaiting()); // la versión nueva entra sin esperar
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// El servidor envía JSON: { title, body, url, tag }
self.addEventListener('push', (event) => {
  let datos = {};
  try { datos = event.data ? event.data.json() : {}; } catch { datos = { body: event.data?.text() }; }
  const titulo = datos.title || 'Mi agenda';
  event.waitUntil(self.registration.showNotification(titulo, {
    body: datos.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png', // icono monocromo de la barra de estado (Android)
    tag: datos.tag, // mismo tag = sustituye a la notificación anterior en vez de apilarse
    renotify: Boolean(datos.tag),
    data: { url: datos.url || '/' },
  }));
});

// Al tocar la notificación: si la app ya está abierta, la enfocamos y navegamos; si no, la abrimos.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const destino = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const v of ventanas) {
      if (new URL(v.url).origin === self.location.origin) {
        await v.focus();
        if (v.url !== destino && 'navigate' in v) await v.navigate(destino).catch(() => {});
        return;
      }
    }
    await self.clients.openWindow(destino);
  })());
});
