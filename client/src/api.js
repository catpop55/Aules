// Pequeño envoltorio de fetch para hablar con el servidor (/api).
// La sesión viaja en una cookie httpOnly: el navegador la envía solo, aquí no hay tokens.
async function pedir(metodo, url, cuerpo) {
  const res = await fetch(url, {
    method: metodo,
    headers: cuerpo ? { 'Content-Type': 'application/json' } : {},
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const datos = await res.json().catch(() => ({}));
  // Sesión caducada: avisamos a la app para que muestre el login (excepto en las propias rutas de auth).
  if (res.status === 401 && !url.startsWith('/api/auth/')) window.dispatchEvent(new Event('sesion-caducada'));
  if (!res.ok) {
    const error = new Error(datos.error || `Error ${res.status}`);
    error.detalles = datos.errores; // lista de errores de validación (p. ej. al guardar un horario)
    throw error;
  }
  return datos;
}

export const api = {
  // Cuenta
  login: (email, password) => pedir('POST', '/api/auth/login', { email, password }),
  registro: (datos) => pedir('POST', '/api/auth/register', datos),
  recuperar: (datos) => pedir('POST', '/api/auth/recover', datos),
  grupos: () => pedir('GET', '/api/groups'),
  horario: () => pedir('GET', '/api/horario'),
  editarCuenta: (cambios) => pedir('PATCH', '/api/account', cambios),
  cambiarClave: (actual, nueva) => pedir('POST', '/api/account/password', { actual, nueva }),
  conectarAules: (nia, aulesPassword) => pedir('POST', '/api/account/aules', { nia, aulesPassword }),
  borrarCuenta: (password) => pedir('DELETE', '/api/account', { password }),
  // Administración de grupos
  adminGrupos: () => pedir('GET', '/api/admin/groups'),
  adminGrupo: (id) => pedir('GET', `/api/admin/groups/${id}`),
  adminCrearGrupo: (g) => pedir('POST', '/api/admin/groups', g),
  adminGuardarGrupo: (id, g) => pedir('PUT', `/api/admin/groups/${id}`, g),
  adminBorrarGrupo: (id) => pedir('DELETE', `/api/admin/groups/${id}`),
  // Agenda
  logout: () => pedir('POST', '/api/auth/logout'),
  me: () => pedir('GET', '/api/auth/me'),
  hoy: () => pedir('GET', '/api/today'),
  tareas: (query = '') => pedir('GET', `/api/tasks${query}`),
  contarTareas: () => pedir('GET', '/api/tasks/counts'),
  crearTarea: (t) => pedir('POST', '/api/tasks', t),
  editarTarea: (id, cambios) => pedir('PATCH', `/api/tasks/${id}`, cambios),
  borrarTarea: (id) => pedir('DELETE', `/api/tasks/${id}`),
  cursos: () => pedir('GET', '/api/courses'),
  statsCursos: () => pedir('GET', '/api/courses/stats'),
  examenes: (cuando = '') => pedir('GET', `/api/exams${cuando ? `?cuando=${cuando}` : ''}`),
  crearExamen: (e) => pedir('POST', '/api/exams', e),
  editarExamen: (id, cambios) => pedir('PATCH', `/api/exams/${id}`, cambios),
  borrarExamen: (id) => pedir('DELETE', `/api/exams/${id}`),
  calendario: (from, to) => pedir('GET', `/api/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  crearCurso: (c) => pedir('POST', '/api/courses', c),
  sincronizar: () => pedir('POST', '/api/sync'),
  estadoSync: () => pedir('GET', '/api/sync/status'),
  pushClave: () => pedir('GET', '/api/push/public-key'),
  pushSuscribir: (sub) => pedir('POST', '/api/push/subscribe', sub),
  pushBaja: (endpoint) => pedir('POST', '/api/push/unsubscribe', { endpoint }),
  pushPrueba: () => pedir('POST', '/api/push/test'),
};
