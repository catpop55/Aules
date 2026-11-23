# Plan – Agenda de estudiante (Aules)

## Decisiones que he tomado (los corchetes de tu prompt)
| Tema | Elección | Por qué |
|---|---|---|
| Lenguaje backend | **JavaScript (ESM)** | Menos fricción para empezar; Prisma y Express funcionan igual. Si prefieres TypeScript, dímelo ahora: después es caro cambiar. |
| BD producción | **Neon** (Postgres gratis) | No se borra a los 90 días (Render sí borra su Postgres gratuito) |
| Hosting | **Render** (web service gratis) | Despliegue desde GitHub; se "duerme", pero el cron externo lo despierta cada 15 min |
| Sincronización | cada **3 h** | Lo decide `tick`, no `node-cron` |
| Avisos | 7, 3, 1 días antes + mismo día 8:00; resumen 07:30 | Configurable en tabla `Settings` |
| Avisos (canal) | **Web Push de la PWA** (`web-push` + VAPID) | Sin depender de otra app. *(Antes era un bot de Telegram; se cambió el 2026-11-23.)* |

## Arquitectura

```
 Aules (Moodle) ──(solo lectura)──►  server (Express)  ◄──►  PostgreSQL (Prisma)
                                        ▲   │   ▲
   cron-job.org ── POST /api/cron/tick ─┘   │   └──► Web Push ──► móvil/PC (service worker)
                                            ▼
                                  client (React PWA)  ◄── tú (móvil/PC)
```

- **Notificaciones Web Push**: la app (PWA, `client/public/sw.js`) se suscribe con `POST /api/push/subscribe` y se guarda en la tabla `PushSubscription`. El tick calcula los avisos (`server/src/notify/avisos.js`) y los envía con `web-push`. Llegan aunque la app esté cerrada. Claves VAPID y `CRON_SECRET`: `npm run push:keys`. Prueba manual: `npm run tick`.
- **`POST /api/cron/tick`** (cabecera `x-cron-secret`): 1) sincroniza si pasaron ≥3 h, 2) calcula avisos pendientes y los envía. Idempotente por la tabla `Notification` con clave única.
- **Token de Aules**: se obtiene con `npm run aules:login` y se guarda cifrado (AES-256-GCM, clave en `.env`). La contraseña nunca se guarda.

## Esquema de base de datos (Prisma, borrador)

```prisma
model User {            // un solo usuario, pero con login
  id           Int    @id @default(autoincrement())
  email        String @unique
  passwordHash String           // bcrypt
}

model Course {          // asignatura
  id         Int      @id @default(autoincrement())
  moodleId   Int?     @unique   // null si es manual
  name       String
  shortName  String?
  color      String?
  tasks      Task[]
  exams      Exam[]
}

model Task {
  id          Int        @id @default(autoincrement())
  moodleKey   String?    @unique   // p.ej. "assign:123" o "event:456" -> evita duplicados
  courseId    Int?
  course      Course?    @relation(fields: [courseId], references: [id])
  title       String
  dueAt       DateTime?            // se guarda en UTC; se muestra en Europe/Madrid
  priority    Priority   @default(MEDIUM)
  status      TaskStatus @default(PENDING)   // PENDING | IN_PROGRESS | SUBMITTED
  submittedAt DateTime?
  notes       String?
  source      Source     @default(MANUAL)    // MOODLE_API | ICS | MANUAL
  createdAt   DateTime   @default(now())
  updatedAt   DateTime   @updatedAt
}

model Exam {
  id       Int      @id @default(autoincrement())
  courseId Int
  course   Course   @relation(fields: [courseId], references: [id])
  startsAt DateTime
  topics   String?
  room     String?
}

model Notification {    // garantiza "no mandar el mismo aviso dos veces"
  id        Int      @id @default(autoincrement())
  kind      String            // "task-7d", "task-3d", "task-1d", "task-0d", "exam-7d", "daily"
  targetKey String            // "task:12" / "exam:3" / "2026-11-06"
  sentAt    DateTime @default(now())
  @@unique([kind, targetKey])
}

model Credential {      // token de Aules cifrado
  id        Int      @id @default(1)
  tokenEnc  String           // iv:tag:cifrado (base64)
  moodleUid Int
  updatedAt DateTime @updatedAt
}

model Settings {        // avisos configurables, hora resumen, etc. (1 fila)
  id            Int    @id @default(1)
  reminderDays  Int[]  @default([7,3,1,0])
  dailyDigestAt String @default("07:30")
  sameDayAt     String @default("08:00")
  lastSyncAt    DateTime?
}

model SyncLog {         // para depurar qué hizo cada sincronización
  id        Int      @id @default(autoincrement())
  at        DateTime @default(now())
  method    String
  created   Int
  updated   Int
  error     String?
}
```
Extras (fase 5) añadirán: `TimetableSlot`, `Grade`, `StudySession`, `PomodoroLog`, `Habit`, `HabitLog`.

## Estructura de carpetas

```
App_PRUEBA/
├─ client/                  # React + Vite + vite-plugin-pwa
│  └─ src/{pages,components,api,hooks}
├─ server/
│  ├─ prisma/schema.prisma
│  └─ src/
│     ├─ index.js           # arranque Express
│     ├─ config.js          # lee .env, valida
│     ├─ auth/              # login, sesión (JWT en cookie httpOnly)
│     ├─ routes/            # tasks, courses, exams, cron, push
│     ├─ moodle/            # client.js (WS), ics.js, sync.js   ← comentado a fondo
│     ├─ notify/            # cálculo de avisos y tick del cron
│     ├─ reminders/         # lógica de avisos idempotentes
│     └─ lib/{crypto,dates}.js
├─ scripts/
│  └─ aules-check.mjs       # Fase 0 (ya hecho)
├─ docs/PLAN.md
├─ .env.example
└─ README.md
```

## Dependencias previstas (cada una justificada)
- server: `express` (HTTP), `prisma`/`@prisma/client` (ORM), `web-push` (notificaciones), `bcryptjs` (hash sin compilar nativo), `jsonwebtoken` + `cookie-parser` (sesión), `zod` (validar entrada), `node-ical` (parsear .ics, solo método B), `dotenv`, `helmet` + `express-rate-limit` (seguridad en internet).
- client: `react`, `react-router-dom`, `@tanstack/react-query` (caché → ayuda al modo offline), `vite-plugin-pwa`. Sin librería de UI: CSS propio.
- Fechas: `Intl` + `Temporal`-style manual con `Europe/Madrid`; si se complica, `date-fns-tz`.

## Cosas que te debo avisar
1. **Compartir con compañeros**: el esquema es mono-usuario. Para multiusuario habría que añadir `userId` a casi todo (y un token de Aules por persona). Es fácil si lo prevemos ya: **propongo poner `userId` en las tablas desde la Fase 1** aunque ahora solo haya uno. Cuesta poco hoy y mucho después. ¿De acuerdo?
2. **iPhone**: las notificaciones push de la PWA solo funcionan si la instalas en la pantalla de inicio (iOS 16.4+). Se aceptó esta limitación al elegir Web Push en lugar de Telegram (2026-11-23).
3. **Cron externo**: cron-job.org cada 15 min hace que el servicio gratis de Render no duerma del todo (consume horas gratis; 750 h/mes cubren un mes entero).
4. **`mod_assign_get_assignments`** solo cubre tareas "assign". Cuestionarios, foros, etc. aparecen vía `core_calendar_get_action_events_by_timesort`. Por eso uso ambos.
