# Pendientes (notificaciones push y despliegue)

Lo que falta por hacer a mano. Marca cada paso con una `x` cuando lo termines.

- [x] **Poner tu email en `VAPID_SUBJECT`** (en `server/.env`). Ahora pone `mailto:agenda@example.com`; cámbialo por `mailto:tu-email`. Los servicios de push (Google, Apple, Mozilla) lo usan para contactarte si hay algún problema con tus envíos.

- [x] **Copiar las variables a Render** al desplegar (panel del servicio → *Environment*):
  - `DATABASE_URL`
  - `JWT_SECRET`
  - `ENCRYPTION_KEY`
  - `VAPID_PUBLIC_KEY`
  - `VAPID_PRIVATE_KEY`
  - `VAPID_SUBJECT`
  - `CRON_SECRET`

  Usa **los mismos valores** que hay en `server/.env`. No generes claves VAPID nuevas: si cambian, todas las suscripciones dejan de funcionar y hay que volver a activar los avisos en cada dispositivo.
  *Hecho: Blueprint desplegado en Render (2026-11-24).*

- [x] **Separar bases de datos**: rama `dev` de Neon para el PC (`server/.env`) y `production` solo para Render. *Hecho 2026-11-24.*

- [x] **Desplegar cuentas y grupos** (registro, horario por grupo, nuevo diseño): subido a GitHub el 2026-11-24; Render aplica las migraciones en producción al desplegar.

- [x] **Comprobar el despliegue**: en Render el servicio vuelve a **Live**, y en la web publicada se puede entrar, ver la escultura de la semana y el horario. *Comprobado 2026-11-25.*

- [x] **Corregir el email de tu cuenta en producción** (tenía una errata), con un `UPDATE "User"` en Neon → rama *production* → SQL Editor. *Hecho 2026-11-30.*

- [ ] **Añadir los horarios de los demás grupos**: 👤 Mi cuenta → *Gestionar grupos y horarios* → *Nuevo grupo* (o *Duplicar* uno parecido). Para nombrar a otro administrador: `npm run user:admin`.

- [x] **Crear la tarea en [cron-job.org](https://cron-job.org)**:
  - URL: `https://agenda-aules.onrender.com/api/cron/tick` (con **https**: con `http://` falla por la redirección)
  - Método: `POST`
  - Cada: 15 minutos
  - Cabecera: `x-cron-secret: <el valor de CRON_SECRET>`

  *Hecho 2026-11-25: la ejecución de prueba envió el aviso de las 2 tareas pendientes.*

- [ ] **Activar los avisos en la app publicada**, en cada dispositivo: 🔔 → **Activar avisos** → **Enviar prueba**.
  Las suscripciones de `localhost` no pasan a la versión publicada.
  En iPhone, antes: Compartir ⬆️ → **«Añadir a pantalla de inicio»** y abrir la app desde ese icono (iOS 16.4 o posterior).
  *Al menos un dispositivo ya recibe avisos en producción (2026-11-25); falta activarlos en los demás que uses.*

- [x] **Comprobar que llega el primer recordatorio de verdad** cuando haya alguna entrega próxima (avisos 7, 3 y 1 días antes, el mismo día a las 8:00 y resumen a las 7:30). *Llegó el 2026-11-25 (2 tareas pendientes).*

- [x] **Antes de subir el proyecto a GitHub**, comprobar que `server/.env` no se sube (`git status` no debe mostrarlo; `.gitignore` ya lo excluye). *Comprobado en el primer commit (2026-11-23).*
- [x] **El repositorio de GitHub debe ser PRIVADO**: el historial de git contiene los correos de los profesores (antes estaban en `client/src/data/horario.js`; ahora el horario vive en la base de datos). *Hecho: https://github.com/catpop55/Aules (privado), código subido el 2026-11-23.*

## Faltas y Web Família (subido el 2026-12-01)

- [ ] **Comprobar el despliegue**: en Render el servicio vuelve a **Live** (aplica solas las migraciones `faltas` y `webfamilia`) y en la web publicada aparece la pestaña **Faltas**.
- [ ] **Conectar Web Família en la app publicada**: 👤 Mi cuenta → *Web Família* → *Conectar*. Lo conectado en local (`localhost`) no pasa a producción: son bases de datos distintas.
- [ ] **Poner las horas oficiales de cada módulo** (`horasCurso`) en el horario del grupo (Mi cuenta → *Gestionar grupos y horarios*), o bajar `semanasCurso` si en 2.º los módulos acaban antes. Sin eso, las faltas permitidas son una estimación (horas por semana × 32).
- [ ] **Si algún día deja de sincronizar** con el mensaje «puede que la web haya cambiado»: ejecutar `npm run webfamilia:explorar` (guarda las páginas en `server/webfamilia-captura/`, que no se sube) para ver qué ha cambiado, y borrar esa carpeta al terminar.
