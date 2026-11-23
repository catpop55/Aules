# Pendientes (notificaciones push y despliegue)

Lo que falta por hacer a mano. Marca cada paso con una `x` cuando lo termines.

- [ ] **Poner tu email en `VAPID_SUBJECT`** (en `server/.env`). Ahora pone `mailto:agenda@example.com`; cámbialo por `mailto:tu-email`. Los servicios de push (Google, Apple, Mozilla) lo usan para contactarte si hay algún problema con tus envíos.

- [ ] **Copiar las variables a Render** al desplegar (panel del servicio → *Environment*):
  - `VAPID_PUBLIC_KEY`
  - `VAPID_PRIVATE_KEY`
  - `VAPID_SUBJECT`
  - `CRON_SECRET`

  Usa **los mismos valores** que hay en `server/.env`. No generes claves VAPID nuevas: si cambian, todas las suscripciones dejan de funcionar y hay que volver a activar los avisos en cada dispositivo.

- [ ] **Crear la tarea en [cron-job.org](https://cron-job.org)**:
  - URL: `https://tu-app.onrender.com/api/cron/tick`
  - Método: `POST`
  - Cada: 15 minutos
  - Cabecera: `x-cron-secret: <el valor de CRON_SECRET>`

- [ ] **Activar los avisos en la app publicada**, en cada dispositivo: 🔔 → **Activar avisos** → **Enviar prueba**.
  Las suscripciones de `localhost` no pasan a la versión publicada.
  En iPhone, antes: Compartir ⬆️ → **«Añadir a pantalla de inicio»** y abrir la app desde ese icono (iOS 16.4 o posterior).

- [ ] **Comprobar que llega el primer recordatorio de verdad** cuando haya alguna entrega próxima (avisos 7, 3 y 1 días antes, el mismo día a las 8:00 y resumen a las 7:30).

- [x] **Antes de subir el proyecto a GitHub**, comprobar que `server/.env` no se sube (`git status` no debe mostrarlo; `.gitignore` ya lo excluye). *Comprobado en el primer commit (2026-11-23).*
- [x] **El repositorio de GitHub debe ser PRIVADO**: `client/src/data/horario.js` contiene los correos de los profesores. *Hecho: https://github.com/catpop55/Aules (privado), código subido el 2026-11-23.*
