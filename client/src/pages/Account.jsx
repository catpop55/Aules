// Mi cuenta: grupo y convalidaciones, conexión con Aules, contraseña, cerrar sesión y borrar la cuenta.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { recargarHorario, useHorario } from '../useHorario.js';
import { CampoClave, NotaAules } from './Login.jsx';
import { UserRound, Wrench, LogOut, Hand, School, Link2, KeyRound, UserX } from 'lucide-react';

export default function Account({ user, setUser, onLogout }) {
  return (
    <>
      <header><h1 className="con-ico"><UserRound size={24} className="ico" aria-hidden="true" /> Mi cuenta</h1></header>
      <section className="tarjeta cuenta-cab">
        <span className="avatar" aria-hidden="true">{(user.nombre || user.email)[0].toUpperCase()}</span>
        <div>
          {user.nombre && <strong>{user.nombre}</strong>}
          <span className={user.nombre ? 'sub' : ''}>{user.email}</span>
          <span className="sub">{user.group ? user.group.nombre : 'Sin grupo'}{user.role === 'ADMIN' && ' · Administrador'}</span>
        </div>
      </section>

      <Nombre user={user} setUser={setUser} />
      <Grupo user={user} setUser={setUser} />
      <Aules user={user} setUser={setUser} />
      <WebFamilia user={user} setUser={setUser} />
      {user.role === 'ADMIN' && (
        <section className="tarjeta">
          <h2><Wrench size={18} className="ico" aria-hidden="true" /> Administración</h2>
          <p className="sub">Crea y edita los horarios de los grupos del instituto.</p>
          <Link className="boton" to="/admin/grupos">Gestionar grupos y horarios</Link>
        </section>
      )}
      <Clave />
      <section className="tarjeta">
        <button className="ancho" onClick={onLogout}><LogOut size={16} className="ico" aria-hidden="true" /> Cerrar sesión</button>
      </section>
      <Borrar onBorrada={() => setUser(null)} />
    </>
  );
}

// Nombre del saludo ("¡Buenas tardes, …!"). Viene de Aules, pero cada uno puede poner el que prefiera.
function Nombre({ user, setUser }) {
  const [valor, setValor] = useState(user.nombre ?? '');
  const [estado, setEstado] = useState({ guardando: false, error: '', ok: false });
  const cambiado = valor.trim() !== (user.nombre ?? '');

  async function guardar(e) {
    e.preventDefault();
    setEstado({ guardando: true, error: '', ok: false });
    try {
      setUser(await api.editarCuenta({ nombre: valor.trim() }));
      setEstado({ guardando: false, error: '', ok: true });
    } catch (err) {
      setEstado({ guardando: false, error: err.message, ok: false });
    }
  }

  return (
    <section className="tarjeta">
      <h2><Hand size={18} className="ico" aria-hidden="true" /> Tu nombre</h2>
      <form className="formulario" onSubmit={guardar}>
        <label>
          Cómo quieres que te salude la app
          <input value={valor} onChange={(e) => { setValor(e.target.value); setEstado((s) => ({ ...s, ok: false })); }} maxLength={60} placeholder="Tu nombre" autoComplete="given-name" />
        </label>
        {estado.error && <p className="error" role="alert">{estado.error}</p>}
        {estado.ok && !cambiado && <p className="estado-ok">✓ Guardado</p>}
        {cambiado && <button className="primario" disabled={estado.guardando}>{estado.guardando ? 'Guardando…' : 'Guardar'}</button>}
      </form>
    </section>
  );
}

function Grupo({ user, setUser }) {
  const [grupos, setGrupos] = useState(null);
  const [error, setError] = useState('');
  const horario = useHorario();
  useEffect(() => { api.grupos().then(setGrupos).catch((e) => setError(e.message)); }, []);

  async function guardar(cambios) {
    setError('');
    const antes = user;
    // Optimista: la casilla (o el grupo) cambia al instante; si el servidor falla, se deshace.
    setUser({ ...user, ...('convalidadas' in cambios && { convalidadas: cambios.convalidadas }) });
    try {
      setUser(await api.editarCuenta(cambios));
      recargarHorario();
    } catch (e) {
      setUser(antes);
      setError(e.message);
    }
  }

  const asignaturas = Object.entries(horario.h?.asignaturas ?? {});
  const alternar = (id) => guardar({
    convalidadas: user.convalidadas.includes(id) ? user.convalidadas.filter((x) => x !== id) : [...user.convalidadas, id],
  });

  return (
    <section className="tarjeta">
      <h2><School size={18} className="ico" aria-hidden="true" /> Mi grupo</h2>
      <label>
        Grupo de clase
        <select value={user.group?.id ?? ''} onChange={(e) => guardar({ groupId: Number(e.target.value) || null })} disabled={!grupos}>
          <option value="">— Sin grupo —</option>
          {grupos?.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
        </select>
      </label>
      {grupos && !user.group && (
        <p className="sub">¿No aparece tu grupo? {user.hayWebFamilia ? 'Se pondrá solo en la próxima sincronización con Web Família.' : 'Conecta Web Família (más abajo) y se pondrá solo, con tu horario.'}</p>
      )}

      {user.group && asignaturas.length > 0 && (
        <>
          <p className="sub etiqueta-lista">Asignaturas convalidadas (se verán en gris y no cuentan como clase):</p>
          <div className="checks">
            {asignaturas.map(([id, a]) => (
              <label key={id} className="check-fila">
                <input type="checkbox" checked={user.convalidadas.includes(id)} onChange={() => alternar(id)} />
                <span className="punto" style={{ background: a.color }} />
                {a.completo}
              </label>
            ))}
          </div>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

function Aules({ user, setUser }) {
  const [abierto, setAbierto] = useState(!user.hayAules);
  const [estado, setEstado] = useState({ enviando: false, error: '', ok: '' });

  async function enviar(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    setEstado({ enviando: true, error: '', ok: '' });
    try {
      setUser(await api.conectarAules(f.get('nia'), f.get('aulesPassword')));
      setEstado({ enviando: false, error: '', ok: '✓ Aules conectado. Ya puedes sincronizar desde Hoy.' });
      setAbierto(false);
    } catch (err) {
      setEstado({ enviando: false, error: err.message, ok: '' });
    }
  }

  return (
    <section className="tarjeta">
      <h2><Link2 size={18} className="ico" aria-hidden="true" /> Aules</h2>
      <p className={user.hayAules ? 'estado-ok' : 'estado-mal'}>
        {user.hayAules ? '● Conectado' : '● No conectado: no se pueden traer tus tareas'}
      </p>
      {estado.ok && <p className="aviso">{estado.ok}</p>}
      {!abierto && (
        <button onClick={() => setAbierto(true)}>{user.hayAules ? 'Volver a conectar' : 'Conectar Aules'}</button>
      )}
      {abierto && (
        <form className="formulario" onSubmit={enviar}>
          {user.hayAules && <p className="sub">Hazlo si la sincronización dice que la conexión ha caducado o si has cambiado la contraseña de Aules.</p>}
          <label>
            Usuario de Aules FP
            <input name="nia" autoComplete="off" autoCapitalize="none" spellCheck={false} required placeholder="Tu NIA (no el email)" />
            <small className="ayuda">El mismo con el que entras en aules.edu.gva.es/fp.</small>
          </label>
          <CampoClave etiqueta="Contraseña de Aules" name="aulesPassword" autoComplete="off" />
          <NotaAules />
          {estado.error && <p className="error" role="alert">{estado.error}</p>}
          <div className="botones">
            <button className="primario" disabled={estado.enviando}>{estado.enviando ? 'Conectando…' : 'Conectar'}</button>
            {user.hayAules && <button type="button" onClick={() => setAbierto(false)}>Cancelar</button>}
          </div>
        </form>
      )}
    </section>
  );
}

// Web Família: faltas oficiales. Usuario y contraseña se guardan cifrados en el servidor para sincronizar solo.
function WebFamilia({ user, setUser }) {
  const [abierto, setAbierto] = useState(false);
  const [estado, setEstado] = useState({ enviando: false, error: '', ok: '' });

  async function enviar(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    setEstado({ enviando: true, error: '', ok: '' });
    try {
      const { perfil, resultado: r } = await api.conectarWebFamilia(f.get('usuario'), f.get('contrasenya'));
      setUser(perfil);
      if (r.grupo) recargarHorario(); // se le ha puesto grupo: hay horario nuevo
      setAbierto(false);
      const grupo = r.grupo
        ? ` Te hemos puesto en el grupo «${r.grupo.nombre}»${r.grupo.creado ? ', creado con tu horario de Web Família' : ''}.`
        : '';
      setEstado({ enviando: false, error: '', ok: `✓ Conectado. Se han traído ${r.sesiones} ${r.sesiones === 1 ? 'sesión' : 'sesiones'} de falta (${r.dias} ${r.dias === 1 ? 'día' : 'días'}).${grupo}` });
    } catch (err) {
      setEstado({ enviando: false, error: err.message, ok: '' });
    }
  }

  async function desconectar() {
    if (!window.confirm('Se borrarán tu usuario y tu contraseña de Web Família de la app. Las faltas ya traídas se quedan. ¿Seguro?')) return;
    try {
      setUser(await api.desconectarWebFamilia());
      setEstado({ enviando: false, error: '', ok: 'Web Família desconectada: ya no se guarda tu contraseña.' });
    } catch (err) {
      setEstado({ enviando: false, error: err.message, ok: '' });
    }
  }

  return (
    <section className="tarjeta">
      <h2><UserX size={18} className="ico" aria-hidden="true" /> Web Família</h2>
      <p className={user.hayWebFamilia ? 'estado-ok' : 'estado-mal'}>
        {user.hayWebFamilia ? '● Conectada' : '● No conectada: las faltas se apuntan a mano'}
      </p>
      <p className="sub">
        {user.hayWebFamilia
          ? 'Cada 2 horas (de 7:00 a 22:00) se traen tus faltas oficiales y te avisa al móvil de faltas nuevas o justificadas, de si te acercas al límite y de los mensajes nuevos de tus profesores y del centro.'
          : 'Conéctala para tener tus faltas oficiales y recibir en el móvil los mensajes de tus profesores y del centro.'}
      </p>
      {estado.ok && <p className="aviso">{estado.ok}</p>}
      {estado.error && !abierto && <p className="error" role="alert">{estado.error}</p>}
      {!abierto && (
        <div className="botones">
          <button onClick={() => { setAbierto(true); setEstado({ enviando: false, error: '', ok: '' }); }}>{user.hayWebFamilia ? 'Cambiar contraseña' : 'Conectar Web Família'}</button>
          {user.hayWebFamilia && <button className="peligro" onClick={desconectar}>Desconectar</button>}
        </div>
      )}
      {abierto && (
        <form className="formulario" onSubmit={enviar}>
          <p className="sub">
            Para traer tus faltas y mensajes cada pocas horas, la app guarda tu usuario y tu contraseña de Web Família <strong>cifrados</strong> en el servidor
            (Web Família no ofrece otra forma). Nunca se muestran ni se envían a nadie más que a familia.edu.gva.es, y puedes borrarlos
            cuando quieras con «Desconectar». Usa una contraseña que no repitas en otros sitios.
          </p>
          <label>
            Usuario de Web Família
            <input name="usuario" autoComplete="off" autoCapitalize="characters" spellCheck={false} required placeholder="Tu DNI o NIE" />
          </label>
          <CampoClave etiqueta="Contraseña de Web Família" name="contrasenya" autoComplete="off" />
          {estado.error && <p className="error" role="alert">{estado.error}</p>}
          <div className="botones">
            <button className="primario" disabled={estado.enviando}>{estado.enviando ? 'Conectando… (puede tardar)' : 'Conectar'}</button>
            <button type="button" onClick={() => setAbierto(false)}>Cancelar</button>
          </div>
        </form>
      )}
    </section>
  );
}

function Clave() {
  const [abierto, setAbierto] = useState(false);
  const [estado, setEstado] = useState({ enviando: false, error: '', ok: '' });

  async function enviar(e) {
    e.preventDefault();
    const form = e.target;
    const f = new FormData(form);
    if (f.get('nueva') !== f.get('repite')) return setEstado({ enviando: false, error: 'Las contraseñas nuevas no coinciden', ok: '' });
    setEstado({ enviando: true, error: '', ok: '' });
    try {
      await api.cambiarClave(f.get('actual'), f.get('nueva'));
      form.reset();
      setAbierto(false);
      setEstado({ enviando: false, error: '', ok: '✓ Contraseña cambiada. Se ha cerrado la sesión en tus otros dispositivos.' });
    } catch (err) {
      setEstado({ enviando: false, error: err.message, ok: '' });
    }
  }

  return (
    <section className="tarjeta">
      <h2><KeyRound size={18} className="ico" aria-hidden="true" /> Contraseña</h2>
      {estado.ok && <p className="aviso">{estado.ok}</p>}
      {!abierto && <button onClick={() => setAbierto(true)}>Cambiar contraseña</button>}
      {abierto && (
        <form className="formulario" onSubmit={enviar}>
          <CampoClave etiqueta="Contraseña actual" name="actual" autoComplete="current-password" />
          <CampoClave etiqueta="Contraseña nueva" name="nueva" autoComplete="new-password" minLength={10} ayuda="Mínimo 10 caracteres." />
          <CampoClave etiqueta="Repite la nueva" name="repite" autoComplete="new-password" minLength={10} />
          {estado.error && <p className="error" role="alert">{estado.error}</p>}
          <div className="botones">
            <button className="primario" disabled={estado.enviando}>{estado.enviando ? 'Guardando…' : 'Guardar'}</button>
            <button type="button" onClick={() => setAbierto(false)}>Cancelar</button>
          </div>
        </form>
      )}
    </section>
  );
}

function Borrar({ onBorrada }) {
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    if (!window.confirm('Se borrarán tu cuenta y todos tus datos (tareas, exámenes, avisos). No se puede deshacer. ¿Seguro?')) return;
    setEnviando(true);
    setError('');
    try {
      await api.borrarCuenta(new FormData(e.target).get('password'));
      onBorrada();
    } catch (err) {
      setError(err.message);
      setEnviando(false);
    }
  }

  return (
    <details className="tarjeta peligro-zona">
      <summary>Borrar mi cuenta</summary>
      <form className="formulario" onSubmit={enviar}>
        <p className="sub">Se borran tu cuenta, tus tareas, exámenes, avisos y la conexión con Aules. En Aules no se toca nada.</p>
        <CampoClave etiqueta="Tu contraseña, para confirmar" name="password" autoComplete="current-password" />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="peligro" disabled={enviando}>{enviando ? 'Borrando…' : 'Borrar mi cuenta para siempre'}</button>
      </form>
    </details>
  );
}
