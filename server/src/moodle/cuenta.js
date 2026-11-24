// Conectar una cuenta de Aules: NIA + contraseña -> token + id de usuario en Moodle.
// La contraseña de Aules solo vive en memoria durante esta petición: no se guarda ni se registra en logs.
import { requestToken, callWs, MoodleError } from './client.js';

export class AulesError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// Aules a veces guarda los nombres todo en MAYÚSCULAS (o todo en minúsculas): "CATALIN MIHAI" -> "Catalin Mihai".
export function nombreBonito(texto) {
  const limpio = String(texto ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const mezclado = limpio !== limpio.toLocaleUpperCase('es-ES') && limpio !== limpio.toLocaleLowerCase('es-ES');
  if (mezclado) return limpio; // ya viene bien escrito ("McDonald", "de la Fuente"...)
  return limpio.toLocaleLowerCase('es-ES').replace(/(^|[\s-])(\p{L})/gu, (m, sep, l) => sep + l.toLocaleUpperCase('es-ES'));
}

export async function conectarAules(nia, password) {
  try {
    const token = await requestToken(nia, password);
    const info = await callWs(token, 'core_webservice_get_site_info'); // para saber su id de usuario en Moodle
    return { token, moodleUid: info.userid, nombre: nombreBonito(info.firstname) || null };
  } catch (e) {
    if (e instanceof MoodleError && e.code === 'invalidlogin') {
      throw new AulesError('Aules FP no acepta ese usuario o contraseña. Comprueba que entras con ellos en aules.edu.gva.es/fp (el usuario suele ser el NIA, no el email). No lo intentes muchas veces seguidas: Aules puede bloquear la cuenta.', 400);
    }
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new AulesError('Aules no responde. Prueba otra vez dentro de un rato.', 502);
    throw new AulesError(`No se pudo conectar con Aules: ${e.message}`, 502);
  }
}
