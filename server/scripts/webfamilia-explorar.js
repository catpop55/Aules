// Exploración de Web Família (solo lectura): entra con tu usuario y guarda en local las páginas de tu
// matrícula y de asistencias, para ver cómo están escritas y preparar la sincronización de faltas.
// Uso: npm run webfamilia:explorar  (te pide el usuario y la contraseña; la contraseña no se guarda).
// Las páginas se guardan en server/webfamilia-captura/ (está en .gitignore: contienen datos personales).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preguntar } from './prompt.js';

const BASE = 'https://familia.edu.gva.es/wf-front/myitaca/';
const SALIDA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../webfamilia-captura');
const MAX_PAGINAS = 40;
const cookies = new Map();
let guardadas = 0;

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function guardarCookies(res) {
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [par] = c.split(';');
    const i = par.indexOf('=');
    cookies.set(par.slice(0, i).trim(), par.slice(i + 1).trim());
  }
}

function decodificar(res, buf) {
  const charset = /charset=([^;]+)/i.exec(res.headers.get('content-type') ?? '')?.[1]?.trim() || 'windows-1252';
  try { return new TextDecoder(charset).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}

// Petición con las cookies de la sesión, siguiendo las redirecciones a mano (para no perder ninguna cookie).
async function pedir(url, { method = 'GET', form } = {}) {
  let actual = new URL(url, BASE).href;
  let opciones = { method, body: form ? new URLSearchParams(form).toString() : undefined };
  for (let saltos = 0; saltos < 8; saltos++) {
    await espera(300); // sin prisas: no queremos cargar el servidor
    const res = await fetch(actual, {
      method: opciones.method,
      body: opciones.body,
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (agenda personal)',
        Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        ...(opciones.body && { 'Content-Type': 'application/x-www-form-urlencoded' }),
      },
    });
    guardarCookies(res);
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      actual = new URL(res.headers.get('location'), actual).href;
      opciones = { method: 'GET' };
      continue;
    }
    return { url: actual, status: res.status, html: decodificar(res, await res.arrayBuffer()) };
  }
  throw new Error(`Demasiadas redirecciones en ${url}`);
}

function guardar(nombre, r) {
  guardadas++;
  const archivo = `${String(guardadas).padStart(2, '0')}-${nombre.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 60)}.html`;
  fs.writeFileSync(path.join(SALIDA, archivo), `<!-- ${r.status} ${r.url} -->\n${r.html}`, 'utf8');
  console.log(`  ${r.status}  ${archivo}  (${r.html.length} caracteres)`);
}

// Enlaces internos de una página (alumno_*_wf?...), sin repetir y sin el de cerrar sesión.
const enlaces = (html) => [...new Set([...html.matchAll(/(?:href|data-href)=["']([^"']+)["']/g)]
  .map((m) => m[1].replace(/&amp;/g, '&'))
  .filter((h) => /^alumno_[a-z_]+_wf(\?|$)/.test(h)) // también las del menú sin "?" (horarios, módulos, notas...)
  .filter((h) => !/comunicaciones_id=/.test(h)) // ¡nunca! es la petición que marca los mensajes como leídos
  .filter((h) => !/agenda_id=/.test(h)))]; // los avisos sueltos de la agenda ya se conocen

const usuario = await preguntar('Usuario de Web Família (tu DNI): ');
const contrasenya = await preguntar('Contraseña de Web Família (no se ve al escribir): ', { oculto: true });
fs.mkdirSync(SALIDA, { recursive: true });

console.log('\nEntrando…');
await pedir('login_wf');
const entrada = await pedir('main_wf', { method: 'POST', form: { documento: usuario, contrasenya, idioma: 'C', loginParam: '' } });
guardar('login-respuesta', entrada);

const lista = await pedir('listar_alumnos_wf');
const matriculas = enlaces(lista.html).filter((h) => h.startsWith('alumno_matricula_wf'));
if (!matriculas.length) {
  console.log('\nNo he encontrado tu matrícula: seguramente el usuario o la contraseña no son correctos.');
  console.log(`Revisa ${path.join(SALIDA, '01-login-respuesta.html')} o vuelve a intentarlo.`);
  process.exit(1);
}
console.log('Dentro. Guardando páginas:');

// Recorremos la matrícula y lo que enlaza (dos niveles): asistencias, "ver todo", detalle de cada día...
const vistas = new Set();
let cola = matriculas.map((h) => ({ url: h, nivel: 0 }));
while (cola.length && vistas.size < MAX_PAGINAS) {
  const { url, nivel } = cola.shift();
  if (vistas.has(url)) continue;
  vistas.add(url);
  const r = await pedir(url);
  guardar(url.split('?')[0] + (nivel ? `-n${nivel}` : ''), r);
  if (nivel < 2) cola.push(...enlaces(r.html).filter((h) => !vistas.has(h)).map((h) => ({ url: h, nivel: nivel + 1 })));
}

await pedir('logout_wf?tipo=out'); // cerramos la sesión al acabar
console.log(`\nListo: ${guardadas} páginas en ${SALIDA}`);
console.log('Sesión cerrada. Avisa a Claude para que las revise.');
