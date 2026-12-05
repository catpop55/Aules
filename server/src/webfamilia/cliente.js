// Cliente de Web Família 2.0 (familia.edu.gva.es), SOLO LECTURA.
// No tiene API: es una web clásica que devuelve páginas HTML con los datos dentro, así que aquí se
// navega como lo haría el navegador (cookies de sesión) y se leen las faltas del HTML.
//
// Recorrido (sacado de la propia web):
//   POST main_wf (documento + contrasenya)        -> inicia sesión
//   GET  listar_alumnos_wf                        -> enlace a la matrícula (alumno_matricula_wf?...)
//   GET  alumno_matricula_wf?alumno_id&matricula_id -> elige esa matrícula en la sesión
//   GET  alumno_avisos_wf?tipo=fa                 -> lista de días con faltas
//   GET  alumno_avisos_wf?tipo=fa&fecha_id=DD/MM/AAAA -> sesiones de ese día (módulo, hora, justificada)
//   GET  alumno_avisos_wf?tipo=cm&cargado=true    -> comunicaciones de los profesores (todo en la lista)
//   GET  alumno_avisos_wf?tipo=ag                 -> agenda del centro (títulos)
//   GET  alumno_avisos_wf?tipo=ag&agenda_id=N     -> texto de un aviso de la agenda
//   GET  alumno_horarios_wf                       -> horario semanal (una tabla por día)
//   GET  alumno_materias_wf                       -> módulos con su profesor
//   GET  logout_wf?tipo=out                       -> cierra la sesión
// Leer las comunicaciones NO las marca como leídas: eso lo hace la web con otra petición aparte
// (alumno_avisos_wf?comunicaciones_id=...), que aquí nunca se hace.
//
// Si la Conselleria cambia el diseño de la web, leerWebFamilia() lanza WebFamiliaError con un mensaje claro
// en vez de devolver datos incompletos.

const BASE = 'https://familia.edu.gva.es/wf-front/myitaca/';
const PAUSA_MS = 250; // entre peticiones: sin prisas, para no cargar su servidor
const TIEMPO_MAX_MS = 20_000;

export class WebFamiliaError extends Error {
  // tipo: 'credenciales' (usuario o contraseña no válidos) | 'web' (la web ha cambiado o falla) | 'red'
  constructor(message, tipo = 'web') {
    super(message);
    this.tipo = tipo;
  }
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// La web declara una codificación que no siempre cumple: se prueba UTF-8 y, si no cuadra, Windows-1252.
function decodificar(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}

const entidades = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const textoPlano = (html) => html
  .replace(/<[^>]*>/g, ' ')
  .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return entidades[e.toLowerCase()] ?? m;
  })
  .replace(/\s+/g, ' ')
  .trim();

class Sesion {
  cookies = new Map();

  async pedir(ruta, { form } = {}) {
    let url = new URL(ruta, BASE).href;
    let metodo = form ? 'POST' : 'GET';
    let cuerpo = form ? new URLSearchParams(form).toString() : undefined;
    for (let saltos = 0; saltos < 8; saltos++) {
      await espera(PAUSA_MS);
      let res;
      try {
        res = await fetch(url, {
          method: metodo,
          body: cuerpo,
          redirect: 'manual', // a mano, para no perder las cookies que llegan en las redirecciones
          signal: AbortSignal.timeout(TIEMPO_MAX_MS),
          headers: {
            'User-Agent': 'Mozilla/5.0 (Agenda Aules; lectura de faltas)',
            Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
            ...(cuerpo && { 'Content-Type': 'application/x-www-form-urlencoded' }),
          },
        });
      } catch (e) {
        throw new WebFamiliaError(e?.name === 'TimeoutError' ? 'Web Família no responde. Prueba otra vez dentro de un rato.' : 'No se pudo conectar con Web Família.', 'red');
      }
      for (const c of res.headers.getSetCookie?.() ?? []) {
        const [par] = c.split(';');
        const i = par.indexOf('=');
        if (i > 0) this.cookies.set(par.slice(0, i).trim(), par.slice(i + 1).trim());
      }
      const destino = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && destino) {
        url = new URL(destino, url).href;
        metodo = 'GET';
        cuerpo = undefined;
        continue;
      }
      if (res.status >= 500) throw new WebFamiliaError(`Web Família ha fallado (error ${res.status}). Prueba otra vez dentro de un rato.`, 'red');
      return decodificar(await res.arrayBuffer());
    }
    throw new WebFamiliaError('Web Família redirige sin parar: puede que haya cambiado.');
  }
}

// ---------- Lectura del HTML ----------

// Enlace a la matrícula del alumno en la página de inicio (si hay varias, la primera: la del curso actual).
export function enlaceMatricula(html) {
  const m = /href=["'](alumno_matricula_wf\?[^"']+)["']/.exec(html);
  return m ? m[1].replace(/&amp;/g, '&') : null;
}

// Días con faltas: [{ dia: "11/11/2026", firma }]. La firma (estado + nº de sesiones) cambia si el día
// cambia (nueva falta, justificación...): si no cambia, no hace falta volver a pedir su detalle.
export function diasConFaltas(html) {
  if (!/imc-listado-faltas/.test(html)) {
    // Sin faltas puede que no haya lista; si tampoco está la estructura de la página, la web ha cambiado.
    if (/alumno_av_faltas_wf/.test(html) || /imc-contenido/.test(html)) return [];
    throw new WebFamiliaError('No se ha encontrado la lista de faltas en Web Família: puede que la web haya cambiado.');
  }
  const dias = new Map();
  for (const li of html.split(/<li\b/).slice(1)) {
    const dia = /tipo=fa&(?:amp;)?fecha_id=(\d{2}\/\d{2}\/\d{4})/.exec(li)?.[1];
    if (!dia || dias.has(dia)) continue;
    const clase = /^[^>]*class=["']([^"']*)["']/.exec(li)?.[1] ?? '';
    const num = /bt-av-falta-num">\s*(\d+)/.exec(li)?.[1] ?? '?';
    dias.set(dia, { dia, firma: `${clase.trim()}|${num}` });
  }
  return [...dias.values()];
}

// Sesiones de un día. Cada bloque de la página va precedido de un comentario de la plantilla
// ("BLOQUE FALTAS SIN JUSTIFICAR", "BLOQUE FALTAS JUSTIFICADAS", "BLOQUE RETRASOS ...", "BLOQUE COMPORTAMIENTO").
// Solo cuentan los de FALTAS; los retrasos y el comportamiento se ignoran.
export function sesionesDelDia(html, fechaWeb) {
  const marcas = [...html.matchAll(/<!--\s*BLOQUE\s+([A-ZÁÉÍÓÚ ]+?)\s*-->/g)];
  if (!marcas.length) throw new WebFamiliaError('El detalle de las faltas de Web Família tiene un formato desconocido: puede que la web haya cambiado.');
  const [d, m, a] = fechaWeb.split('/');
  const fecha = `${a}-${m}-${d}`;
  const sesiones = [];
  marcas.forEach((marca, i) => {
    const nombre = marca[1].trim();
    if (!nombre.startsWith('FALTAS')) return;
    const justificada = nombre === 'FALTAS JUSTIFICADAS';
    if (!justificada && nombre !== 'FALTAS SIN JUSTIFICAR') return;
    const trozo = html.slice(marca.index + marca[0].length, marcas[i + 1]?.index ?? html.length);
    for (const li of trozo.split(/<li>\s*<ul>/).slice(1)) {
      const dato = (etiqueta) => {
        const r = new RegExp(`imc-etiqueta">\\s*${etiqueta}[^<]*</span>\\s*<span class="imc-dato">([\\s\\S]*?)</span>\\s*</li>`, 'i').exec(li);
        return r ? textoPlano(r[1]) : '';
      };
      const modulo = dato('M[^<]{2,6}');
      const horas = /(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/.exec(dato('Horario'));
      if (!modulo || !horas) throw new WebFamiliaError('No se han podido leer las sesiones de un día en Web Família: puede que la web haya cambiado.');
      sesiones.push({ fecha, modulo, inicio: horas[1].padStart(5, '0'), fin: horas[2].padStart(5, '0'), justificada });
    }
  });
  return sesiones;
}

const aFechaISO = (web) => { const [d, m, a] = web.split('/'); return `${a}-${m}-${d}`; };
// Texto con saltos de línea (los <br> de los mensajes).
const textoConSaltos = (html) => textoPlano(html.replace(/<br\s*\/?>/gi, '\u2028')).replace(/\s*\u2028\s*/g, '\n').trim();

// Comunicaciones de los profesores: [{ id, fecha: '2026-11-25', hora: '10:38', de, modulo, asunto, mensaje }].
export function comunicaciones(html) {
  if (!/imc-comunicaciones-lista|imc-contenido/.test(html)) throw new WebFamiliaError('No se han encontrado las comunicaciones en Web Família: puede que la web haya cambiado.');
  return html.split(/<li class="imc-co-entrada"/).slice(1).map((li) => {
    const id = /data-id="(\d+)"/.exec(li)?.[1];
    const fecha = /imc-co-fecha-span">\s*(\d{2}\/\d{2}\/\d{4})\s*<\/span>\s*(\d{1,2}:\d{2})?/.exec(li);
    const ems = [...(/imc-co-para-de">([\s\S]*?)<\/p>/.exec(li)?.[1] ?? '').matchAll(/<em>([\s\S]*?)<\/em>/g)].map((m) => textoPlano(m[1]));
    const asunto = /imc-co-asunto">[\s\S]*?<strong>([\s\S]*?)<\/strong>/.exec(li)?.[1];
    const mensaje = /imc-co-mensaje">([\s\S]*?)<\/p>/.exec(li)?.[1];
    if (!id || !fecha) return null;
    return {
      id, fecha: aFechaISO(fecha[1]), hora: fecha[2] ?? null, de: ems[0] ?? '', modulo: ems[1] ?? '',
      asunto: asunto ? textoPlano(asunto) : '', mensaje: mensaje ? textoConSaltos(mensaje) : '',
    };
  }).filter(Boolean);
}

// Agenda del centro (lista): [{ id, fecha: '2026-12-03', titulo }].
export function agenda(html) {
  if (!/imc-listado-agenda|imc-contenido/.test(html)) throw new WebFamiliaError('No se ha encontrado la agenda en Web Família: puede que la web haya cambiado.');
  return [...html.matchAll(/agenda_id=(\d+)["'][^>]*>\s*<span>\s*(\d{2}\/\d{2}\/\d{4})\s*<\/span>\s*<strong>([\s\S]*?)<\/strong>/g)]
    .map((m) => ({ id: m[1], fecha: aFechaISO(m[2]), titulo: textoPlano(m[3]) }));
}

// Texto de un aviso de la agenda.
export const textoAgenda = (html) => textoConSaltos(/class="imc-av-detalle">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? '');

// Nombre del grupo, del texto de la matrícula: "2CFS - Segon / ... / INFORMÀTICA I COMUNICACIONS (LFP) - 2 GS DAW" -> "2 GS DAW".
export function grupoDeMatricula(html) {
  const texto = /alumno_matricula_wf\?[^"']*["'][^>]*>([^<]+)</.exec(html)?.[1];
  if (!texto) return null;
  const partes = textoPlano(texto).split(' - ');
  return partes.length > 1 ? partes.at(-1).trim().slice(0, 60) || null : null;
}

const DIAS = { dilluns: 0, lunes: 0, dimarts: 1, martes: 1, dimecres: 2, miercoles: 2, dijous: 3, jueves: 3, divendres: 4, viernes: 4 };
const sinTildes = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Horario semanal: [{ dia: 0..4, inicio: '15:10', fin: '16:05', modulo }]. Una tabla por día (los días sin clase no salen).
export function horarioSemanal(html) {
  const tablas = html.split(/<table class="imc-horarios"/).slice(1);
  if (!tablas.length) throw new WebFamiliaError('No se ha encontrado el horario en Web Família: puede que la web haya cambiado.');
  const sesiones = [];
  for (const t of tablas) {
    const dia = DIAS[sinTildes(textoPlano(/class="imc-dia"[^>]*>([\s\S]*?)<\/th>/.exec(t)?.[1] ?? ''))];
    if (dia === undefined) continue; // sábado o un día con otro nombre
    for (const m of t.matchAll(/<strong>\s*(\d{1,2}:\d{2})\s*<\/strong>\s*<span>\s*-\s*(\d{1,2}:\d{2})\s*<\/span>\s*<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/g)) {
      const modulo = textoPlano(m[3]);
      if (modulo) sesiones.push({ dia, inicio: m[1].padStart(5, '0'), fin: m[2].padStart(5, '0'), modulo });
    }
  }
  return sesiones;
}

// Módulos con su profesor: [{ modulo, profesor }].
export function modulosYProfesores(html) {
  const cuerpo = /<table class="imc-materias-tabla"[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/.exec(html)?.[1];
  if (!cuerpo) throw new WebFamiliaError('No se ha encontrado la lista de módulos en Web Família: puede que la web haya cambiado.');
  return cuerpo.split(/<tr\b/).slice(1).map((fila) => ({
    modulo: textoPlano(/<td[^>]*>\s*<p>([\s\S]*?)<\/p>/.exec(fila)?.[1] ?? ''),
    profesor: textoPlano(/class="imc-profesor-nombre">([\s\S]*?)<\/p>/.exec(fila)?.[1] ?? ''),
  })).filter((m) => m.modulo);
}

// ---------- Uso ----------

async function entrar(usuario, contrasenya) {
  const s = new Sesion();
  await s.pedir('login_wf');
  await s.pedir('main_wf', { form: { documento: usuario, contrasenya, idioma: 'C', loginParam: '' } });
  const inicio = await s.pedir('listar_alumnos_wf');
  const matricula = enlaceMatricula(inicio);
  if (!matricula) {
    throw new WebFamiliaError('Web Família no acepta ese usuario o contraseña. Comprueba que entras con ellos en familia.edu.gva.es.', 'credenciales');
  }
  await s.pedir(matricula); // elige la matrícula en la sesión: lo que se pida después es de ella
  return { s, grupo: grupoDeMatricula(inicio) };
}

async function leerHorarioEnSesion(s, grupo) {
  return { grupo, sesiones: horarioSemanal(await s.pedir('alumno_horarios_wf')), modulos: modulosYProfesores(await s.pedir('alumno_materias_wf')) };
}

// Solo el horario: { grupo: '2 GS DAW', sesiones, modulos }. Para el botón del editor de grupos.
export async function leerHorario(usuario, contrasenya) {
  const { s, grupo } = await entrar(usuario, contrasenya);
  try {
    return await leerHorarioEnSesion(s, grupo);
  } finally {
    await s.pedir('logout_wf?tipo=out').catch(() => {});
  }
}

// Entra, lee las faltas del curso, las comunicaciones y la agenda, y cierra la sesión.
//  - cache: { 'DD/MM/AAAA': { firma, sesiones } } de la vez anterior: los días sin cambios no se vuelven a pedir.
//  - pedirTextoAgenda(item) -> true si hay que leer el texto de ese aviso de la agenda (solo los nuevos).
//  - conHorario: leer también el horario y los módulos (para poner grupo a quien no lo tiene).
// Devuelve { sesiones: [{ fecha, modulo, inicio, fin, justificada }], cache, comunicaciones, agenda, horario }.
// Si fallan las comunicaciones, la agenda o el horario, se devuelven en null y las faltas siguen valiendo.
export async function leerWebFamilia(usuario, contrasenya, { cache = {}, pedirTextoAgenda = () => false, conHorario = false } = {}) {
  const { s, grupo } = await entrar(usuario, contrasenya);
  try {
    const nuevaCache = {};
    for (const { dia, firma } of diasConFaltas(await s.pedir('alumno_avisos_wf?tipo=fa'))) {
      nuevaCache[dia] = cache[dia]?.firma === firma
        ? cache[dia]
        : { firma, sesiones: sesionesDelDia(await s.pedir(`alumno_avisos_wf?tipo=fa&fecha_id=${dia}`), dia) };
    }
    const sesiones = Object.values(nuevaCache).flatMap((d) => d.sesiones);

    let coms = null;
    let ags = null;
    try { coms = comunicaciones(await s.pedir('alumno_avisos_wf?tipo=cm&cargado=true')); } catch (e) { console.error('Web Família, comunicaciones:', e.message); }
    try {
      ags = agenda(await s.pedir('alumno_avisos_wf?tipo=ag'));
      for (const a of ags) if (pedirTextoAgenda(a)) a.texto = textoAgenda(await s.pedir(`alumno_avisos_wf?tipo=ag&agenda_id=${a.id}`));
    } catch (e) { console.error('Web Família, agenda:', e.message); }
    let horario = null;
    if (conHorario) {
      try { horario = await leerHorarioEnSesion(s, grupo); } catch (e) { console.error('Web Família, horario:', e.message); }
    }

    return { sesiones, cache: nuevaCache, comunicaciones: coms, agenda: ags, horario };
  } finally {
    await s.pedir('logout_wf?tipo=out').catch(() => {});
  }
}
