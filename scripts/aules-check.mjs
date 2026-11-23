// scripts/aules-check.mjs
// FASE 0: comprueba qué método de sincronización (A, B o C) funciona con tu Aules.
//
// Uso:
//   node scripts/aules-check.mjs              -> comprobación completa (te pide usuario y contraseña)
//   node scripts/aules-check.mjs --solo-publico -> solo comprobaciones sin credenciales
//
// Seguridad:
//   - La contraseña se escribe aquí, en tu terminal (no se muestra al teclear).
//   - NO se guarda en ningún archivo ni se imprime. El token tampoco se imprime ni se guarda
//     (en esta fase solo vive en memoria mientras corre el script).
//   - Todo es de SOLO LECTURA: solo se llaman funciones get_*.
//
// Sin dependencias: usa fetch (Node 18+) y readline.

import readline from 'node:readline';

const BASE = 'https://aules.edu.gva.es/fp'; // raíz de Moodle (sin /my/index.php)
const soloPublico = process.argv.includes('--solo-publico');

// ---------- utilidades de salida ----------
const ok = (m) => console.log(`  ✅ ${m}`);
const ko = (m) => console.log(`  ❌ ${m}`);
const info = (m) => console.log(`  ℹ️  ${m}`);
const titulo = (m) => console.log(`\n=== ${m} ===`);

// ---------- entrada por terminal ----------
function preguntar(texto, { oculto = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) {
      // Truco para no mostrar lo que se teclea: sobreescribimos la escritura de readline.
      rl._writeToOutput = (s) => {
        if (s.includes(texto)) process.stdout.write(s); // el propio texto de la pregunta sí
      };
    }
    rl.question(texto, (resp) => {
      rl.close();
      if (oculto) process.stdout.write('\n');
      resolve(resp.trim());
    });
  });
}

// ---------- llamadas HTTP ----------
// Pide JSON; si Aules devuelve HTML (p. ej. una página de login o de error) lo detectamos.
async function postJSON(url, params) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    redirect: 'manual', // si redirige (SSO, por ejemplo) queremos verlo, no seguirlo a ciegas
  });
  const texto = await res.text();
  let json = null;
  try { json = JSON.parse(texto); } catch { /* no era JSON */ }
  return { status: res.status, location: res.headers.get('location'), texto, json };
}

// Llama a una función del Web Service de Moodle (REST).
async function ws(token, wsfunction, params = {}) {
  const r = await postJSON(`${BASE}/webservice/rest/server.php`, {
    wstoken: token,
    wsfunction,
    moodlewsrestformat: 'json',
    ...params,
  });
  return r;
}

// Moodle devuelve los errores del WS como {exception, errorcode, message} con HTTP 200.
const esErrorWS = (r) => !r.json || (r.json && !Array.isArray(r.json) && r.json.exception);
function describirError(r) {
  if (!r.json) return `Respuesta no-JSON (HTTP ${r.status}). Inicio: ${r.texto.slice(0, 120).replace(/\s+/g, ' ')}`;
  return `${r.json.errorcode ?? r.json.exception}: ${r.json.message ?? ''}`;
}

// ---------- PASO 1: comprobaciones públicas (sin credenciales) ----------
async function pasoPublico() {
  titulo('1) Comprobaciones públicas (sin contraseña)');

  // 1a. ¿Responde el sitio?
  try {
    const r = await fetch(`${BASE}/login/index.php`, { redirect: 'manual' });
    ok(`El sitio responde (HTTP ${r.status}) en ${BASE}`);
  } catch (e) {
    ko(`No se puede conectar con ${BASE}: ${e.message}`);
    return false;
  }

  // 1b. ¿Están activados los Web Services? Pedimos un token con credenciales vacías:
  //     el tipo de error nos dice si el servicio móvil existe/está habilitado.
  const r = await postJSON(`${BASE}/login/token.php`, { username: '', password: '', service: 'moodle_mobile_app' });
  if (r.json?.errorcode) {
    info(`token.php responde con errorcode="${r.json.errorcode}" -> ${r.json.error ?? ''}`);
    explicarErrorToken(r.json.errorcode);
  } else {
    info(`token.php respondió algo inesperado (HTTP ${r.status}): ${r.texto.slice(0, 150)}`);
    if (r.location) info(`Redirige a: ${r.location}`);
  }

  // 1c. Datos del sitio móvil (versión de Moodle, tipo de login) si está disponible.
  const w = await ws('', 'tool_mobile_get_public_config');
  if (!esErrorWS(w)) {
    ok(`Config pública móvil: Moodle "${w.json.release ?? '?'}", typeoflogin=${w.json.typeoflogin} (1=app, 2=navegador, 3=SSO embebido)`);
    if (w.json.typeoflogin && w.json.typeoflogin !== 1)
      info('El login NO es el clásico usuario/contraseña de la app: token.php podría rechazarte. Lo veremos en el paso 2.');
  } else {
    info(`tool_mobile_get_public_config no disponible: ${describirError(w)}`);
  }
  return true;
}

// Traducción de los códigos de error típicos de token.php.
function explicarErrorToken(code) {
  const mapa = {
    invalidlogin: 'Usuario o contraseña incorrectos (o el login por token no está permitido para tu cuenta). Esto es lo NORMAL con credenciales vacías: significa que los Web Services SÍ están activos.',
    enablewsdescription: 'Los Web Services están DESACTIVADOS en el sitio. El método A no es posible.',
    servicenotavailable: 'El servicio "moodle_mobile_app" no está disponible/habilitado. El método A no es posible.',
    usernamenotfound: 'Ese usuario no existe.',
    invalidtoken: 'Token inválido.',
    sitemaintenance: 'El sitio está en mantenimiento.',
    forcepasswordchangenotice: 'Aules te obliga a cambiar la contraseña desde la web antes de poder usar la API.',
    usernotallowed: 'Tu usuario no tiene permiso para generar token móvil.',
  };
  info(mapa[code] ?? 'Código no reconocido: pégame el mensaje y lo analizamos.');
}

// ---------- PASO 2: método A (API de Moodle) ----------
async function pasoMetodoA() {
  titulo('2) Método A: API de Moodle (Web Services)');
  const usuario = await preguntar('  Usuario de Aules: ');
  const clave = await preguntar('  Contraseña (no se ve al escribir): ', { oculto: true });
  if (!usuario || !clave) { ko('Faltan datos; se omite el método A.'); return { A: false }; }

  const r = await postJSON(`${BASE}/login/token.php`, { username: usuario, password: clave, service: 'moodle_mobile_app' });
  if (!r.json?.token) {
    ko('No se obtuvo token.');
    if (r.json?.errorcode) { info(`errorcode="${r.json.errorcode}" -> ${r.json.error ?? ''}`); explicarErrorToken(r.json.errorcode); }
    else info(`Respuesta inesperada (HTTP ${r.status}): ${r.texto.slice(0, 200).replace(/\s+/g, ' ')}${r.location ? ' | redirige a ' + r.location : ''}`);
    return { A: false };
  }
  ok('Token obtenido (no se muestra ni se guarda).');
  const token = r.json.token;
  const resultado = { A: true, funciones: {} };

  // 2a. site info -> userid
  const si = await ws(token, 'core_webservice_get_site_info');
  if (esErrorWS(si)) { ko(`core_webservice_get_site_info: ${describirError(si)}`); return { A: false }; }
  ok(`core_webservice_get_site_info -> Moodle ${si.json.release}, usuario id ${si.json.userid}`);
  const permitidas = new Set((si.json.functions ?? []).map((f) => f.name));
  const necesarias = [
    'core_enrol_get_users_courses', 'mod_assign_get_assignments', 'mod_assign_get_submission_status',
    'core_calendar_get_action_events_by_timesort', 'core_calendar_get_calendar_export_token',
  ];
  for (const f of necesarias) info(`${permitidas.has(f) ? 'permitida ' : 'NO permitida'}: ${f}`);

  // 2b. cursos
  const cursos = await ws(token, 'core_enrol_get_users_courses', { userid: si.json.userid });
  if (esErrorWS(cursos)) ko(`core_enrol_get_users_courses: ${describirError(cursos)}`);
  else {
    ok(`core_enrol_get_users_courses -> ${cursos.json.length} asignaturas`);
    cursos.json.slice(0, 10).forEach((c) => info(`   • [${c.id}] ${c.fullname}`));
  }

  // 2c. tareas (assign)
  let primerAssign = null;
  if (!esErrorWS(cursos) && cursos.json.length) {
    const params = {};
    cursos.json.forEach((c, i) => { params[`courseids[${i}]`] = c.id; });
    const as = await ws(token, 'mod_assign_get_assignments', params);
    if (esErrorWS(as)) ko(`mod_assign_get_assignments: ${describirError(as)}`);
    else {
      const todas = as.json.courses.flatMap((c) => c.assignments.map((a) => ({ ...a, curso: c.shortname })));
      ok(`mod_assign_get_assignments -> ${todas.length} tareas en ${as.json.courses.length} cursos`);
      todas.slice(0, 5).forEach((a) => info(`   • [${a.id}] ${a.curso}: ${a.name} (límite: ${a.duedate ? new Date(a.duedate * 1000).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' }) : 'sin fecha'})`));
      primerAssign = todas[0] ?? null;
    }
  }

  // 2d. estado de entrega de la primera tarea
  if (primerAssign) {
    const st = await ws(token, 'mod_assign_get_submission_status', { assignid: primerAssign.id });
    if (esErrorWS(st)) ko(`mod_assign_get_submission_status: ${describirError(st)}`);
    else ok(`mod_assign_get_submission_status -> estado de "${primerAssign.name}": ${st.json.lastattempt?.submission?.status ?? 'sin envío'}`);
  }

  // 2e. eventos del calendario (fechas límite, incluye cuestionarios, etc.)
  const ev = await ws(token, 'core_calendar_get_action_events_by_timesort', { timesortfrom: Math.floor(Date.now() / 1000) - 7 * 86400, limitnum: 50 });
  if (esErrorWS(ev)) ko(`core_calendar_get_action_events_by_timesort: ${describirError(ev)}`);
  else {
    ok(`core_calendar_get_action_events_by_timesort -> ${ev.json.events.length} eventos`);
    ev.json.events.slice(0, 5).forEach((e) => info(`   • ${e.modulename ?? e.eventtype}: ${e.name} (${new Date(e.timesort * 1000).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })})`));
  }

  // 2f. Método B "gratis" con el token: pedir el authtoken del calendario para construir la URL .ics
  const ex = await ws(token, 'core_calendar_get_calendar_export_token');
  if (esErrorWS(ex)) { ko(`core_calendar_get_calendar_export_token: ${describirError(ex)}`); resultado.B = false; }
  else {
    // Probamos la URL .ics real, pero NO la imprimimos (lleva un token dentro).
    const url = `${BASE}/calendar/export_execute.php?userid=${si.json.userid}&authtoken=${ex.json.token}&preset_what=all&preset_time=recentupcoming`;
    const ics = await fetch(url).then((x) => x.text()).catch(() => '');
    const n = (ics.match(/BEGIN:VEVENT/g) ?? []).length;
    if (ics.startsWith('BEGIN:VCALENDAR')) { ok(`Método B funciona: la URL .ics devuelve ${n} eventos (URL no mostrada por llevar token).`); resultado.B = true; }
    else { ko('La URL .ics no devolvió un calendario válido.'); resultado.B = false; }
  }
  return resultado;
}

// ---------- main ----------
async function main() {
  console.log('Verificación de Aules (solo lectura) ->', BASE);
  const alcanzable = await pasoPublico();
  if (!alcanzable || soloPublico) return;

  const res = await pasoMetodoA();

  titulo('RESUMEN');
  console.log(`  Método A (API Moodle): ${res.A ? 'FUNCIONA ✅' : 'NO disponible ❌'}`);
  console.log(`  Método B (.ics):       ${res.B ? 'FUNCIONA ✅' : res.A ? 'NO disponible ❌' : 'no comprobado (requiere token o URL manual)'}`);
  console.log('  Método C (manual):     siempre disponible ✅');
  console.log('\nCopia aquí esta salida (no contiene contraseña ni token) para decidir el método de la Fase 1.');
}

main().catch((e) => { console.error('Error inesperado:', e); process.exit(1); });
