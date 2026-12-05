// Avisos push de los mensajes de Web Família, tras cada sincronización:
//   wf-com    -> comunicación nueva de un profesor (clave: id de la comunicación)
//   wf-agenda -> aviso nuevo en la agenda del centro (clave: id del aviso)
// Igual que con las faltas: la primera vez solo se memorizan los que ya había, sin avisar de cada uno.
import { prisma } from '../lib/prisma.js';
import { enviarAUsuario } from '../lib/push.js';
import { reservar } from './avisos.js';

const MAX_TEXTO = 180; // lo que cabe bien en una notificación del móvil
const recortar = (t) => (t.length > MAX_TEXTO ? `${t.slice(0, MAX_TEXTO - 1).trimEnd()}…` : t);
// "INTRODUCCIÓN A LA NUBE PÚBLICA" -> "Introducción a la nube pública"
const frase = (t) => { const l = t.toLocaleLowerCase('es-ES'); return l.charAt(0).toLocaleUpperCase('es-ES') + l.slice(1); };

// Ids de la agenda de los que ya se avisó (o se memorizaron): para no volver a leer su texto.
export async function agendaConocida(userId) {
  const filas = await prisma.notification.findMany({ where: { userId, kind: 'wf-agenda' }, select: { targetKey: true } });
  return new Set(filas.map((f) => f.targetKey));
}

// comunicaciones / agenda: lo leído en Web Família, o null si esa parte falló (entonces no se toca).
export async function avisarMensajes(userId, comunicaciones, agenda) {
  // Cada tipo tiene su "primera vez", y solo cuenta si esa parte se pudo leer: si no, la siguiente
  // sincronización avisaría de todos los mensajes antiguos.
  const primeraCom = comunicaciones ? await reservar(userId, 'wf-com-iniciado', 'v1') : false;
  const primeraAgenda = agenda ? await reservar(userId, 'wf-agenda-iniciado', 'v1') : false;
  const avisos = [];

  for (const c of comunicaciones ?? []) {
    if (!(await reservar(userId, 'wf-com', c.id)) || primeraCom) continue;
    const quien = c.modulo ? frase(c.modulo) : frase(c.de || 'Comunicación');
    avisos.push({ title: `✉️ ${quien}: ${c.asunto || 'nuevo mensaje'}`, body: recortar(c.mensaje.replace(/\n+/g, ' ')) || 'Mira el mensaje en Web Família.', tag: `wf-com-${c.id}` });
  }
  for (const a of agenda ?? []) {
    if (!(await reservar(userId, 'wf-agenda', a.id)) || primeraAgenda) continue;
    avisos.push({ title: `📢 ${a.titulo}`, body: recortar((a.texto ?? '').replace(/\n+/g, ' ')) || 'Nuevo aviso del centro en Web Família.', tag: `wf-agenda-${a.id}` });
  }

  // Muchos a la vez (p. ej. tras varios días sin sincronizar) se juntan en una sola notificación.
  const lote = avisos.length > 3
    ? [{ title: `✉️ ${avisos.length} mensajes nuevos en Web Família`, body: avisos.map((a) => `• ${a.title.replace(/^\S+\s/, '')}`).join('\n'), tag: `wf-mensajes-${Date.now()}` }]
    : avisos;
  let enviados = 0;
  for (const a of lote) enviados += (await enviarAUsuario(userId, { ...a, url: '/' })) ? 1 : 0;
  return { avisos: lote.map((a) => a.title), enviados, primeraVez: primeraCom || primeraAgenda };
}
