// Cliente mínimo de la API (Web Services) de Moodle. SOLO LECTURA.
//
// Cómo funciona Moodle por dentro (lo que hemos comprobado con tu Aules real):
//  1. POST /login/token.php (usuario + contraseña + service=moodle_mobile_app) -> {token}
//     Si falla devuelve HTTP 200 con {error, errorcode} (p. ej. "invalidlogin").
//  2. POST /webservice/rest/server.php (wstoken + wsfunction + parámetros) -> JSON.
//     Los errores también llegan con HTTP 200 y la forma {exception, errorcode, message}.
//     Por eso NO basta con mirar res.ok: hay que mirar el cuerpo.
import { config } from '../config.js';

export class MoodleError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MoodleError';
    this.code = code;
  }
}

async function postForm(url, params) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(25_000), // no quedarse colgado si Aules va lento
  });
  const texto = await res.text();
  try {
    return JSON.parse(texto);
  } catch {
    throw new MoodleError('nojson', `Aules devolvió algo que no es JSON (HTTP ${res.status}).`);
  }
}

// Canjea usuario+contraseña por un token. Solo lo usa el script `npm run aules:login`.
export async function requestToken(username, password) {
  const json = await postForm(`${config.aulesBase}/login/token.php`, {
    username,
    password,
    service: 'moodle_mobile_app',
  });
  if (!json.token) throw new MoodleError(json.errorcode ?? 'notoken', json.error ?? 'No se obtuvo token');
  return json.token;
}

// Llama a una función del Web Service. Los parámetros tipo array se pasan ya aplanados
// (p. ej. { 'courseids[0]': 5 }) porque así los espera Moodle.
export async function callWs(token, wsfunction, params = {}) {
  const json = await postForm(`${config.aulesBase}/webservice/rest/server.php`, {
    wstoken: token,
    wsfunction,
    moodlewsrestformat: 'json',
    ...params,
  });
  if (json && !Array.isArray(json) && json.exception) {
    throw new MoodleError(json.errorcode ?? json.exception, json.message ?? 'Error de Moodle');
  }
  return json;
}
