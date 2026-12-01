// Contador de faltas: cuántas llevas en cada asignatura y cuántas te quedan antes de pasar el límite.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useHorario } from '../useHorario.js';
import { horasDelDia, resumenFaltas } from '../faltas.js';
import { claveDia, etiquetaDia, formatoFecha, indiceSemana } from '../fechas.js';
import { UserX, Plus, SlidersHorizontal, History, Trash2, RefreshCw } from 'lucide-react';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export default function Faltas() {
  const horario = useHorario();
  const [datos, setDatos] = useState(null); // { ajustes, faltas }
  const [error, setError] = useState('');
  const [nueva, setNueva] = useState(null); // null = formulario cerrado; si no, asignatura elegida ('' = ninguna)

  const cargar = useCallback(() => api.faltas().then(setDatos).catch((e) => setError(e.message)), []);
  useEffect(() => { cargar(); }, [cargar]);

  const cabecera = <header><h1 className="con-ico"><UserX size={24} className="ico" aria-hidden="true" /> Faltas</h1></header>;
  if (horario.error || error) return <>{cabecera}<p className="error">{horario.error || error}</p></>;
  if (horario.cargando || !datos) return <>{cabecera}<p className="centro">Cargando…</p></>;
  if (!horario.h) {
    return <>{cabecera}<p className="sub">Elige tu grupo en <Link to="/cuenta">Mi cuenta</Link>: las faltas permitidas se calculan con su horario.</p></>;
  }

  const { h } = horario;
  const r = resumenFaltas(h, datos.faltas, datos.ajustes);
  const hayEstimadas = r.asignaturas.some((a) => a.estimada);
  const sinAsignar = datos.faltas.filter((f) => !f.asignatura).reduce((n, f) => n + f.sesiones, 0);

  return (
    <>
      {cabecera}
      <EstadoWebFamilia estado={datos.webFamilia} onSincronizado={cargar} />
      <Ajustes ajustes={datos.ajustes} onGuardado={(ajustes) => setDatos((d) => ({ ...d, ajustes }))} />

      <div className="resumen faltas-resumen">
        <div className="tile"><b>{r.total}</b><span>Faltas</span></div>
        <div className="tile"><b>{datos.ajustes.porcentaje.toLocaleString('es-ES')} %</b><span>Límite</span></div>
        <div className={`tile ${r.enRiesgo ? 'alerta' : ''}`}><b>{r.enRiesgo}</b><span>En riesgo</span></div>
      </div>

      {nueva === null
        ? <button className="primario ancho" onClick={() => setNueva('')}><Plus size={16} className="ico" aria-hidden="true" /> Apuntar falta</button>
        : <NuevaFalta h={h} asignaturas={r.asignaturas} inicial={nueva} onCerrar={() => setNueva(null)} onCreada={() => { setNueva(null); cargar(); }} />}

      <h2>Por asignatura</h2>
      {!r.asignaturas.length && <p className="sub">Tu horario no tiene asignaturas con horas de clase.</p>}
      <ul className="faltas-asig">
        {r.asignaturas.map((a) => (
          <li key={a.id} className={`tarjeta nivel-${a.nivel}`} style={{ '--c': a.color }}>
            <div className="fa-cab">
              <span className="punto" aria-hidden="true" />
              <strong>{a.corto}</strong>
              <span className="fa-cuenta"><b>{a.llevadas}</b> / {a.permitidas}</span>
            </div>
            <div className="barra" role="progressbar" aria-label={`Faltas de ${a.corto}`} aria-valuemin={0} aria-valuemax={a.permitidas} aria-valuenow={Math.min(a.llevadas, a.permitidas)}>
              <i style={{ width: `${a.permitidas ? Math.min(100, (a.llevadas / a.permitidas) * 100) : 100}%` }} />
            </div>
            <p className="fa-estado">
              {a.nivel === 'superado' ? `Te has pasado ${plural(-a.restantes, 'sesión', 'sesiones')} del límite`
                : a.restantes === 0 ? 'Estás justo en el límite: una falta más y lo superas'
                  : `Te ${a.restantes === 1 ? 'queda' : 'quedan'} ${plural(a.restantes, 'falta', 'faltas')}`}
            </p>
            <p className="sub">
              {a.horasCurso} h en el curso{a.estimada && ` (estimadas: ${a.horasSemana} h/sem × ${h.semanasCurso} sem)`}
              {a.justificadas > 0 && ` · ${a.justificadas} justificada${a.justificadas === 1 ? '' : 's'}${datos.ajustes.justificadasCuentan ? '' : ' (no cuentan)'}`}
            </p>
            <button className="fa-mas" onClick={() => setNueva(a.id)} aria-label={`Apuntar falta en ${a.corto}`}><Plus size={16} aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
      {hayEstimadas && (
        <p className="sub">Las horas «estimadas» salen del horario. Si sabes las horas oficiales de un módulo, pídele a un administrador que las ponga en el horario del grupo (<code>horasCurso</code>) para que el cálculo sea exacto.</p>
      )}

      {sinAsignar > 0 && (
        <p className="aviso">{sinAsignar} {sinAsignar === 1 ? 'sesión' : 'sesiones'} de Web Família no se {sinAsignar === 1 ? 'ha' : 'han'} podido emparejar con tu horario (salen en el historial como «sin asignar») y no cuentan en ninguna asignatura. Suele pasar si el horario del grupo no coincide con el real.</p>
      )}

      <Historial h={h} faltas={datos.faltas} onCambio={cargar} />
    </>
  );
}

// Estado de la conexión con Web Família y botón para sincronizar ahora.
function EstadoWebFamilia({ estado, onSincronizado }) {
  const [sync, setSync] = useState({ cargando: false, msg: '', error: false });
  if (!estado?.conectada) {
    return <p className="sub">¿Quieres tus faltas oficiales? Conecta Web Família en <Link to="/cuenta">Mi cuenta</Link> y se traerán solas.</p>;
  }

  async function sincronizar() {
    setSync({ cargando: true, msg: '', error: false });
    try {
      const r = await api.sincronizarFaltas();
      setSync({ cargando: false, msg: `✓ ${plural(r.sesiones, 'sesión', 'sesiones')} de falta en ${plural(r.dias, 'día', 'días')}`, error: false });
      onSincronizado();
    } catch (e) {
      setSync({ cargando: false, msg: e.message, error: true });
      onSincronizado(); // para ver el error guardado
    }
  }

  return (
    <div className="aviso wf-estado">
      <span>
        <strong>Web Família</strong>
        <small>{estado.rechazada ? 'La contraseña ya no funciona: vuelve a conectarla en Mi cuenta.'
          : estado.ultimaSync ? `Sincronizado: ${formatoFecha(estado.ultimaSync)}` : 'Sin sincronizar todavía'}</small>
        {estado.error && !estado.rechazada && <small className="error">Último intento: {estado.error}</small>}
        {sync.msg && <small className={sync.error ? 'error' : 'estado-ok'} role="status">{sync.msg}</small>}
      </span>
      {estado.rechazada
        ? <Link className="boton" to="/cuenta">Reconectar</Link>
        : <button className="vidrio" onClick={sincronizar} disabled={sync.cargando} aria-label="Sincronizar faltas con Web Família"><RefreshCw size={18} className={sync.cargando ? 'girando' : ''} aria-hidden="true" /></button>}
    </div>
  );
}

function Ajustes({ ajustes, onGuardado }) {
  const [pct, setPct] = useState(String(ajustes.porcentaje));
  const [estado, setEstado] = useState({ guardando: false, error: '' });
  const numero = Number(pct.replace(',', '.'));
  const cambiado = numero !== ajustes.porcentaje;

  async function guardar(cambios) {
    setEstado({ guardando: true, error: '' });
    try {
      onGuardado(await api.ajustesFaltas(cambios));
      setEstado({ guardando: false, error: '' });
    } catch (e) {
      setEstado({ guardando: false, error: e.message });
    }
  }

  return (
    <details className="tarjeta ajustes-faltas">
      <summary><SlidersHorizontal size={16} className="ico" aria-hidden="true" /> Ajustes del límite</summary>
      <form className="formulario" onSubmit={(e) => { e.preventDefault(); guardar({ porcentaje: numero }); }}>
        <label>
          Porcentaje de horas que puedes faltar en cada asignatura
          <span className="campo-pct">
            <input inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} aria-describedby="ayuda-pct" />
            <span aria-hidden="true">%</span>
          </span>
          <small id="ayuda-pct" className="ayuda">Mira el reglamento de tu centro (en FP suele ser en torno al 15 %).</small>
        </label>
        {cambiado && <button className="primario" disabled={estado.guardando || !(numero > 0)}>{estado.guardando ? 'Guardando…' : 'Guardar'}</button>}
        <label className="check-fila">
          <input type="checkbox" checked={ajustes.justificadasCuentan} onChange={(e) => guardar({ justificadasCuentan: e.target.checked })} disabled={estado.guardando} />
          Las faltas justificadas también cuentan para el límite
        </label>
        {estado.error && <p className="error" role="alert">{estado.error}</p>}
      </form>
    </details>
  );
}

function NuevaFalta({ h, asignaturas, inicial, onCerrar, onCreada }) {
  const hoy = claveDia(new Date());
  const [asignatura, setAsignatura] = useState(inicial || asignaturas[0]?.id || '');
  const [fecha, setFecha] = useState(hoy);
  // Sugerencia: las horas que tiene esa asignatura ese día de la semana (si no tiene clase, 1).
  const sugeridas = (a, f) => (f ? horasDelDia(h, a, indiceSemana(f)) : 0) || 1;
  const [sesiones, setSesiones] = useState(() => sugeridas(asignatura, hoy));
  const [estado, setEstado] = useState({ enviando: false, error: '' });

  const cambiar = (a, f) => { setAsignatura(a); setFecha(f); setSesiones(sugeridas(a, f)); };

  async function enviar(e) {
    e.preventDefault();
    const form = new FormData(e.target);
    setEstado({ enviando: true, error: '' });
    try {
      await api.crearFalta({ asignatura, fecha, sesiones: Number(sesiones), justificada: form.get('justificada') === 'on', nota: form.get('nota') });
      onCreada();
    } catch (err) {
      setEstado({ enviando: false, error: err.message });
    }
  }

  return (
    <form className="nueva formulario" onSubmit={enviar}>
      <label>
        Asignatura
        <select value={asignatura} onChange={(e) => cambiar(e.target.value, fecha)} required>
          {asignaturas.map((a) => <option key={a.id} value={a.id}>{a.completo}</option>)}
        </select>
      </label>
      <div className="filtros dos">
        <label>
          Día
          <input type="date" value={fecha} max={hoy} onChange={(e) => cambiar(asignatura, e.target.value)} required />
        </label>
        <label>
          Sesiones (horas)
          <input type="number" min={1} max={12} value={sesiones} onChange={(e) => setSesiones(e.target.value)} required />
        </label>
      </div>
      <label className="check-fila"><input type="checkbox" name="justificada" /> Justificada</label>
      <label>
        Nota (opcional)
        <input name="nota" maxLength={300} placeholder="p. ej. médico" />
      </label>
      {estado.error && <p className="error" role="alert">{estado.error}</p>}
      <div className="botones">
        <button className="primario" disabled={estado.enviando || !asignatura}>{estado.enviando ? 'Guardando…' : 'Guardar falta'}</button>
        <button type="button" onClick={onCerrar}>Cancelar</button>
      </div>
    </form>
  );
}

function Historial({ h, faltas, onCambio }) {
  const [error, setError] = useState('');
  if (!faltas.length) return <p className="centro vacio">Aún no has apuntado ninguna falta.</p>;

  const accion = (fn) => async () => {
    setError('');
    try { await fn(); onCambio(); } catch (e) { setError(e.message); }
  };

  return (
    <section className="seccion">
      <h2><History size={18} className="ico" aria-hidden="true" /> Historial <span className="num">{faltas.length}</span></h2>
      {error && <p className="error" role="alert">{error}</p>}
      <ul className="faltas-historial">
        {faltas.map((f) => {
          const a = f.asignatura ? h.asignaturas[f.asignatura] : null;
          const oficial = f.origen === 'WEB_FAMILIA';
          return (
            <li key={f.id} style={{ '--c': a?.color ?? '#9ca3af' }}>
              <div className="fh-texto">
                <strong>{a?.corto ?? (f.asignatura || `Sin asignar: ${f.modulo}`)}</strong>
                <small>
                  {etiquetaDia(f.fecha)}{f.hora && ` · ${f.hora}`} · {plural(f.sesiones, 'sesión', 'sesiones')}{f.nota && ` · ${f.nota}`}
                  {' · '}<span className={oficial ? 'origen-oficial' : ''}>{oficial ? 'Web Família' : 'A mano'}</span>
                </small>
              </div>
              {oficial ? (
                <span className={`chip-just ${f.justificada ? 'si' : ''}`}>{f.justificada ? 'Justificada' : 'Sin justificar'}</span>
              ) : (
                <>
                  <button className={`chip-just ${f.justificada ? 'si' : ''}`} onClick={accion(() => api.editarFalta(f.id, { justificada: !f.justificada }))} aria-pressed={f.justificada}>
                    {f.justificada ? 'Justificada' : 'Sin justificar'}
                  </button>
                  <button className="vidrio" onClick={accion(() => window.confirm('¿Borrar esta falta?') && api.borrarFalta(f.id))} aria-label="Borrar falta"><Trash2 size={16} aria-hidden="true" /></button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
