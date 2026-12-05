// Pantalla de acceso: Entrar · Crear cuenta · Recuperar contraseña (con Aules, sin email).
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Semana3D from '../components/Semana3D.jsx';
import { Eye, EyeOff, Lock, Blocks } from 'lucide-react';

// Campo de contraseña con botón para mostrarla (en el móvil es fácil equivocarse al escribir).
export function CampoClave({ etiqueta, ayuda, ...props }) {
  const [ver, setVer] = useState(false);
  return (
    <label>
      {etiqueta}
      <span className="campo-clave">
        <input type={ver ? 'text' : 'password'} required {...props} />
        <button type="button" className="ver-clave" onClick={() => setVer((v) => !v)} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={ver}>
          {ver ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </span>
      {ayuda && <small className="ayuda">{ayuda}</small>}
    </label>
  );
}

// Explicación que acompaña a cualquier formulario que pide la contraseña de Aules.
export function NotaAules() {
  return (
    <p className="nota">
      <Lock size={14} className="ico" aria-hidden="true" /> Tu contraseña de Aules solo se usa en este momento para conectar con Aules y <strong>no se guarda</strong>.
      La app guarda un permiso de solo lectura (cifrado) para ver tus tareas; nunca escribe nada en Aules.
    </p>
  );
}

// Envía un formulario: gestiona "enviando" y el mensaje de error.
function useEnvio() {
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  async function enviar(fn) {
    setEnviando(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  }
  return { error, enviando, enviar };
}

export default function Login({ onLogin }) {
  const [modo, setModo] = useState('entrar'); // entrar | registro | recuperar
  const [email, setEmail] = useState(''); // se conserva al cambiar de pestaña

  return (
    <div className="acceso">
      <div className="acceso-escena" aria-hidden="true">
        <Semana3D demo />
        <p className="acceso-lema">Tu semana, <em>en bloques.</em><br /><span>Cada tarea de Aules es una pieza. Cuanto más alta la torre, más trabajo ese día.</span></p>
      </div>
      <div className="acceso-panel">
      <div className="acceso-marca">
        <span className="acceso-logo" aria-hidden="true"><Blocks size={26} strokeWidth={1.8} /></span>
        <h1>Mi agenda</h1>
        <p>Tus tareas de Aules, exámenes y horario en un solo sitio.</p>
      </div>

      <div className="acceso-card">
        {modo !== 'recuperar' && (
          <div className="segmentos" role="tablist">
            <button role="tab" aria-selected={modo === 'entrar'} className={modo === 'entrar' ? 'activo' : ''} onClick={() => setModo('entrar')}>Entrar</button>
            <button role="tab" aria-selected={modo === 'registro'} className={modo === 'registro' ? 'activo' : ''} onClick={() => setModo('registro')}>Crear cuenta</button>
          </div>
        )}
        {modo === 'entrar' && <Entrar email={email} setEmail={setEmail} onLogin={onLogin} onOlvido={() => setModo('recuperar')} />}
        {modo === 'registro' && <Registro email={email} setEmail={setEmail} onLogin={onLogin} />}
        {modo === 'recuperar' && <Recuperar onLogin={onLogin} onVolver={() => setModo('entrar')} />}
      </div>
      </div>
    </div>
  );
}

function Entrar({ email, setEmail, onLogin, onOlvido }) {
  const { error, enviando, enviar } = useEnvio();
  return (
    <form className="formulario" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      enviar(async () => onLogin(await api.login(email, f.get('password'))));
    }}>
      <label>
        Email
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required autoFocus />
      </label>
      <CampoClave etiqueta="Contraseña" name="password" autoComplete="current-password" />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primario" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
      <button type="button" className="enlace" onClick={onOlvido}>¿Has olvidado la contraseña?</button>
    </form>
  );
}

function Registro({ email, setEmail, onLogin }) {
  const { error, enviando, enviar } = useEnvio();
  const [grupos, setGrupos] = useState(null);
  useEffect(() => { api.grupos().then(setGrupos).catch(() => setGrupos([])); }, []);

  return (
    <form className="formulario" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const groupId = Number(f.get('grupo')) || null;
      enviar(async () => onLogin(await api.registro({
        email, password: f.get('password'), groupId, nia: f.get('nia'), aulesPassword: f.get('aulesPassword'),
      })));
    }}>
      <fieldset>
        <legend><span className="paso">1</span> Tu cuenta en la app</legend>
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>
        <CampoClave etiqueta="Contraseña nueva" name="password" autoComplete="new-password" minLength={10} ayuda="Mínimo 10 caracteres. Mejor si no es la misma que la de Aules." />
      </fieldset>

      <fieldset>
        <legend><span className="paso">2</span> Tu grupo</legend>
        <label>
          Grupo de clase (para ver tu horario)
          <select name="grupo" defaultValue="">
            <option value="">{grupos === null ? 'Cargando…' : 'Mi grupo no aparece / lo elijo luego'}</option>
            {grupos?.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
          </select>
          <small className="ayuda">¿No aparece? Déjalo así: al conectar Web Família en «Mi cuenta», tu grupo y tu horario se ponen solos.</small>
        </label>
      </fieldset>

      <fieldset>
        <legend><span className="paso">3</span> Conecta Aules</legend>
        <label>
          Usuario de Aules FP
          <input name="nia" autoComplete="off" autoCapitalize="none" spellCheck={false} required placeholder="Tu NIA (no el email)" />
          <small className="ayuda">El mismo con el que entras en aules.edu.gva.es/fp.</small>
        </label>
        <CampoClave etiqueta="Contraseña de Aules" name="aulesPassword" autoComplete="off" />
        <NotaAules />
      </fieldset>

      {error && <p className="error" role="alert">{error}</p>}
      <button className="primario" disabled={enviando}>{enviando ? 'Conectando con Aules…' : 'Crear cuenta'}</button>
    </form>
  );
}

function Recuperar({ onLogin, onVolver }) {
  const { error, enviando, enviar } = useEnvio();
  return (
    <form className="formulario" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      enviar(async () => onLogin(await api.recuperar({ nia: f.get('nia'), aulesPassword: f.get('aulesPassword'), password: f.get('password') })));
    }}>
      <h2 className="form-titulo">Recuperar la contraseña</h2>
      <p className="sub">Demuestra que la cuenta es tuya entrando con tu usuario de Aules y elige una contraseña nueva para la app.</p>
      <label>
        Usuario de Aules FP
        <input name="nia" autoComplete="off" autoCapitalize="none" spellCheck={false} required autoFocus placeholder="Tu NIA (no el email)" />
        <small className="ayuda">El mismo con el que entras en aules.edu.gva.es/fp.</small>
      </label>
      <CampoClave etiqueta="Contraseña de Aules" name="aulesPassword" autoComplete="off" />
      <CampoClave etiqueta="Contraseña nueva para la app" name="password" autoComplete="new-password" minLength={10} ayuda="Mínimo 10 caracteres. Se cerrará la sesión en tus otros dispositivos." />
      <NotaAules />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primario" disabled={enviando}>{enviando ? 'Comprobando…' : 'Cambiar contraseña y entrar'}</button>
      <button type="button" className="enlace" onClick={onVolver}>← Volver a entrar</button>
    </form>
  );
}
