// Arranque del servidor Express.
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { config } from './config.js';
import { router as authRouter, requireAuth } from './auth.js';
import { router as tasksRouter } from './routes/tasks.js';
import { router as todayRouter } from './routes/today.js';
import { router as syncRouter } from './routes/sync.js';
import { router as examsRouter } from './routes/exams.js';
import { router as calendarRouter } from './routes/calendar.js';
import { router as pushRouter } from './routes/push.js';
import { router as cronRouter } from './routes/cron.js';
import { router as accountRouter } from './routes/account.js';
import { router as faltasRouter } from './routes/faltas.js';
import { router as groupsRouter, publico as gruposPublicos } from './routes/groups.js';

const app = express();
app.set('trust proxy', 1); // detrás del proxy de Render: así req.ip y las cookies "secure" funcionan bien
app.use(helmet()); // cabeceras de seguridad por defecto
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

// Tiempo que tarda el servidor en cada petición: va en la cabecera Server-Timing (se ve en el navegador,
// DevTools > Red > Tiempos) y las lentas se apuntan en los logs de Render para poder investigarlas.
app.use('/api', (req, res, next) => {
  const inicio = process.hrtime.bigint();
  const ms = () => Number(process.hrtime.bigint() - inicio) / 1e6;
  const writeHead = res.writeHead;
  res.writeHead = function (...args) {
    res.setHeader('Server-Timing', `app;dur=${ms().toFixed(1)}`);
    return writeHead.apply(this, args);
  };
  res.on('finish', () => { if (ms() > 800) console.log(`Lenta: ${req.method} ${req.path} ${Math.round(ms())} ms`); });
  next();
});

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRouter);
app.use('/api/cron', cronRouter); // protegido con x-cron-secret, no con sesión
app.use('/api', gruposPublicos); // lista de grupos para el formulario de registro
// Todo lo que cuelgue de /api y no sea login/registro/health/cron/grupos exige sesión.
app.use('/api', requireAuth, tasksRouter, todayRouter, syncRouter, examsRouter, calendarRouter, pushRouter, accountRouter, groupsRouter, faltasRouter);

// En producción el mismo servidor sirve la web (client/dist): un solo servicio, sin CORS.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (fs.existsSync(dist)) {
  // Los archivos de /assets llevan una huella en el nombre (index-Dx4k.js): si cambian, cambia el nombre.
  // Así el navegador puede guardarlos un año sin volver a preguntar. index.html y sw.js, en cambio,
  // siempre se comprueban (no-cache), para que una versión nueva llegue en cuanto se despliega.
  app.use(express.static(dist, {
    index: false,
    setHeaders(res, archivo) {
      const esAsset = archivo.includes(`${path.sep}assets${path.sep}`);
      res.setHeader('Cache-Control', esAsset ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }));
  app.use((req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) || req.path.startsWith('/api')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(dist, 'index.html'));
  });
}

app.use('/api', (req, res) => res.status(404).json({ error: 'No existe' }));
// Manejador final: no filtramos detalles internos al cliente.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno' });
});

app.listen(config.port, () => console.log(`Servidor en http://localhost:${config.port}`));
