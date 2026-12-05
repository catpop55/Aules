// Avisos push de faltas, tras cada sincronización con Web Família:
//   falta-nueva        -> una sesión de falta que antes no estaba          (clave: "AAAA-MM-DD HH:MM")
//   falta-justificada  -> una sesión que ha pasado a justificada            (misma clave)
//   falta-80 / falta-100 -> una asignatura llega al 80 % del límite / lo supera (clave: "asignatura:porcentaje")
// Cada aviso se reserva en la tabla Notification (clave única), así que nunca se repite.
// La primera vez (o al estrenar esta función) solo se memorizan las faltas que ya había, sin avisar:
// si no, al conectar Web Família llegaría un aviso por cada falta del curso.
import { prisma } from '../lib/prisma.js';
import { enviarAUsuario } from '../lib/push.js';
import { reservar } from './avisos.js';

const SEMANAS_POR_DEFECTO = 32; // igual que en la web (client/src/horario.js)
const UMBRAL_AVISO = 0.8;

const fmtDia = (fecha) => new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'numeric' });
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Mismo cálculo que la pestaña Faltas (client/src/faltas.js): faltas permitidas por asignatura.
export function limitesPorAsignatura(datos, convalidadas, porcentaje) {
  const franjas = datos?.franjas ?? [];
  const pos = (id) => franjas.findIndex((f) => f.id === id);
  const horasSemana = {};
  for (const b of datos?.horario ?? []) {
    const horas = franjas.slice(pos(b.desde), pos(b.hasta) + 1).filter((f) => !f.descanso).length;
    horasSemana[b.asignatura] = (horasSemana[b.asignatura] ?? 0) + horas;
  }
  const semanas = datos?.semanasCurso ?? SEMANAS_POR_DEFECTO;
  const limites = {};
  for (const [id, a] of Object.entries(datos?.asignaturas ?? {})) {
    if (convalidadas.includes(id)) continue;
    const horasCurso = a.horasCurso ?? (horasSemana[id] ?? 0) * semanas;
    if (horasCurso) limites[id] = { nombre: a.corto, permitidas: Math.floor((horasCurso * porcentaje) / 100 + 1e-9) };
  }
  return limites;
}

async function reservarVarias(userId, kind, claves) {
  const nuevas = [];
  for (const c of claves) if (await reservar(userId, kind, c)) nuevas.push(c);
  return nuevas;
}

// sesiones: las de Web Família ([{ fecha, inicio, modulo, justificada }]); nombreDe(sesion) -> nombre corto de su asignatura.
export async function avisarFaltas(userId, sesiones, nombreDe) {
  // ¿Primera vez? Se marca y solo se memorizan las faltas actuales.
  const primeraVez = await reservar(userId, 'faltas-iniciado', 'v1');
  const clave = (s) => `${s.fecha} ${s.inicio}`;
  const nuevas = new Set(await reservarVarias(userId, 'falta-nueva', sesiones.map(clave)));
  const justificadas = new Set(await reservarVarias(userId, 'falta-justificada', sesiones.filter((s) => s.justificada).map(clave)));

  const avisos = [];
  if (!primeraVez) {
    // Faltas nuevas, agrupadas por día y asignatura: "Interfaces · martes 10/11 · 2 sesiones".
    const resumir = (lista) => {
      const grupos = new Map();
      for (const s of lista) {
        const k = `${s.fecha}|${nombreDe(s)}|${s.justificada}`;
        const g = grupos.get(k) ?? { fecha: s.fecha, nombre: nombreDe(s), justificada: s.justificada, n: 0 };
        g.n += 1;
        grupos.set(k, g);
      }
      return [...grupos.values()];
    };
    const gruposNuevas = resumir(sesiones.filter((s) => nuevas.has(clave(s))));
    if (gruposNuevas.length) {
      const detalle = (g) => `${fmtDia(g.fecha)} · ${plural(g.n, 'sesión', 'sesiones')} · ${g.justificada ? 'justificada' : 'sin justificar'}`;
      avisos.push(gruposNuevas.length === 1
        ? { title: `🚫 Nueva falta: ${gruposNuevas[0].nombre}`, body: detalle(gruposNuevas[0]) }
        : { title: `🚫 ${gruposNuevas.reduce((n, g) => n + g.n, 0)} faltas nuevas`, body: gruposNuevas.map((g) => `• ${g.nombre} · ${detalle(g)}`).join('\n') });
    }
    // Recién justificadas (las que ya llegaron justificadas como nuevas no se repiten).
    const gruposJust = resumir(sesiones.filter((s) => justificadas.has(clave(s)) && !nuevas.has(clave(s))));
    if (gruposJust.length) {
      avisos.push({
        title: gruposJust.length === 1 ? `✅ Te han justificado una falta de ${gruposJust[0].nombre}` : '✅ Te han justificado faltas',
        body: gruposJust.map((g) => `${gruposJust.length > 1 ? '• ' : ''}${g.nombre} · ${fmtDia(g.fecha)} · ${plural(g.n, 'sesión', 'sesiones')}`).join('\n'),
      });
    }
  }

  // Límite por asignatura (cuenta también las faltas apuntadas a mano, como la pestaña Faltas).
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { convalidadas: true, group: { select: { datos: true } }, settings: { select: { faltasPorcentaje: true, faltasJustificadas: true } } },
  });
  const porcentaje = u.settings?.faltasPorcentaje ?? 15;
  const cuentanJustificadas = u.settings?.faltasJustificadas ?? true;
  const limites = limitesPorAsignatura(u.group?.datos, u.convalidadas ?? [], porcentaje);
  const llevadas = await prisma.falta.groupBy({
    by: ['asignatura'],
    where: { userId, asignatura: { in: Object.keys(limites) }, ...(!cuentanJustificadas && { justificada: false }) },
    _sum: { sesiones: true },
  });
  for (const { asignatura, _sum } of llevadas) {
    const { nombre, permitidas } = limites[asignatura];
    const n = _sum.sesiones ?? 0;
    if (n > permitidas && await reservar(userId, 'falta-100', `${asignatura}:${porcentaje}`)) {
      avisos.push({ title: `⛔ Has superado el límite de faltas en ${nombre}`, body: `Llevas ${n} de ${permitidas} permitidas (${porcentaje} %).` });
    } else if (n <= permitidas && n >= permitidas * UMBRAL_AVISO && await reservar(userId, 'falta-80', `${asignatura}:${porcentaje}`)) {
      const quedan = permitidas - n;
      avisos.push({ title: `⚠️ ${nombre}: cerca del límite de faltas`, body: `Llevas ${n} de ${permitidas}. ${quedan ? `Te ${quedan === 1 ? 'queda' : 'quedan'} ${plural(quedan, 'falta', 'faltas')}.` : 'Una falta más y lo superas.'}` });
    }
  }

  // Si no hay dispositivos suscritos no se reintenta: las faltas ya se ven en la app.
  let enviados = 0;
  for (const [i, a] of avisos.entries()) {
    enviados += (await enviarAUsuario(userId, { ...a, url: '/faltas', tag: `faltas-${Date.now()}-${i}` })) ? 1 : 0;
  }
  return { avisos: avisos.map((a) => a.title), enviados, primeraVez };
}
