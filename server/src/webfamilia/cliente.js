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
//   GET  logout_wf?tipo=out                       -> cierra la sesión
//
// Si la Conselleria cambia el diseño de la web, leerFaltas() lanza WebFamiliaError con un mensaje claro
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

// Días con faltas: ["11/11/2026", ...] (formato de la web).
export function diasConFaltas(html) {
  if (!/imc-listado-faltas/.test(html)) {
    // Sin faltas puede que no haya lista; si tampoco está la estructura de la página, la web ha cambiado.
    if (/alumno_av_faltas_wf/.test(html) || /imc-contenido/.test(html)) return [];
    throw new WebFamiliaError('No se ha encontrado la lista de faltas en Web Família: puede que la web haya cambiado.');
  }
  return [...new Set([...html.matchAll(/tipo=fa&(?:amp;)?fecha_id=(\d{2}\/\d{2}\/\d{4})/g)].map((m) => m[1]))];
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

// ---------- Uso ----------

// Entra, lee todas las faltas del curso y cierra la sesión.
// Devuelve [{ fecha: '2026-11-10', modulo, inicio: '19:10', fin: '20:05', justificada }].
export async function leerFaltas(usuario, contrasenya) {
  const s = new Sesion();
  await s.pedir('login_wf');
  await s.pedir('main_wf', { form: { documento: usuario, contrasenya, idioma: 'C', loginParam: '' } });
  const inicio = await s.pedir('listar_alumnos_wf');
  const matricula = enlaceMatricula(inicio);
  if (!matricula) {
    throw new WebFamiliaError('Web Família no acepta ese usuario o contraseña. Comprueba que entras con ellos en familia.edu.gva.es.', 'credenciales');
  }
  try {
    await s.pedir(matricula);
    const dias = diasConFaltas(await s.pedir('alumno_avisos_wf?tipo=fa'));
    const sesiones = [];
    for (const dia of dias) sesiones.push(...sesionesDelDia(await s.pedir(`alumno_avisos_wf?tipo=fa&fecha_id=${dia}`), dia));
    return sesiones;
  } finally {
    await s.pedir('logout_wf?tipo=out').catch(() => {});
  }
}
