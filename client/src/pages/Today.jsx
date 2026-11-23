import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import TaskItem from '../components/TaskItem.jsx';
import ExamItem from '../components/ExamItem.jsx';
import ClasesHoy from '../components/ClasesHoy.jsx';
import AvisosPush from '../components/AvisosPush.jsx';
import { claveDia, cuentaAtras, etiquetaDia, formatoFecha } from '../fechas.js';

// Saludo según la hora de Madrid.
function saludo() {
  const h = Number(new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', hour12: false }));
  return h < 6 ? '¡Buenas noches!' : h < 14 ? '¡Buenos días!' : h < 21 ? '¡Buenas tardes!' : '¡Buenas noches!';
}

export default function Today({ onLogout }) {
  const [datos, setDatos] = useState(null);
  const [cursos, setCursos] = useState([]);
  const [estado, setEstado] = useState(null);
  const [sync, setSync] = useState({ cargando: false, msg: '' });
  const [error, setError] = useState('');
  const [verAvisos, setVerAvisos] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [hoy, c, st] = await Promise.all([api.hoy(), api.cursos(), api.estadoSync()]);
      setDatos(hoy); setCursos(c); setEstado(st);
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  async function sincronizar() {
    setSync({ cargando: true, msg: '' });
    try {
      const r = await api.sincronizar();
      setSync({ cargando: false, msg: `✅ ${r.created} nuevas, ${r.updated} actualizadas, ${r.submitted} entregadas` });
      await cargar();
    } catch (e) {
      setSync({ cargando: false, msg: `❌ ${e.message}` });
    }
  }

  // Tras editar una tarea recargamos: puede cambiar de sección (p. ej. al marcarla entregada desaparece).
  const props = { courses: cursos, onChange: cargar, onDelete: cargar };
  const vacio = datos && !datos.vencidas.length && !datos.hoy.length && !datos.proximas.length && !datos.examenes.length;
  const proximoExamen = datos?.examenes[0];

  return (
    <>
      <section className="hero">
        <div className="hero-fila">
          <div>
            <h1>{saludo()}</h1>
            <p className="fecha-hoy">{etiquetaDia(claveDia(new Date()))}</p>
          </div>
          <span className="acciones">
            <button className="vidrio" onClick={sincronizar} disabled={sync.cargando} aria-label="Sincronizar con Aules">{sync.cargando ? '⏳' : '🔄'}</button>
            <button className="vidrio" onClick={() => setVerAvisos((v) => !v)} aria-label="Avisos" aria-expanded={verAvisos}>🔔</button>
            <button className="vidrio" onClick={onLogout} aria-label="Cerrar sesión">🚪</button>
          </span>
        </div>

        {datos && (
          <div className="resumen">
            <div className={`tile ${datos.vencidas.length ? 'alerta' : ''}`}><b>{datos.vencidas.length}</b><span>Vencidas</span></div>
            <div className="tile"><b>{datos.hoy.length}</b><span>Para hoy</span></div>
            <div className="tile"><b>{datos.proximas.length}</b><span>Esta semana</span></div>
          </div>
        )}
        {proximoExamen && (
          <p className="banner-examen">📝 <strong>{proximoExamen.course?.name ?? 'Examen'}</strong> · faltan {cuentaAtras(proximoExamen.startsAt)}</p>
        )}
        <p className="hero-sub">
          {estado?.lastSyncAt ? `Sincronizado: ${formatoFecha(estado.lastSyncAt)}` : estado && !estado.hayToken ? 'Aún no has conectado Aules (npm run aules:login)' : 'Sin sincronizar todavía'}
        </p>
      </section>

      <AvisosPush abierto={verAvisos} onCerrar={() => setVerAvisos(false)} />
      {sync.msg && <p className="aviso">{sync.msg}</p>}
      {error && <p className="error">{error}</p>}
      {!datos && !error && <p className="centro">Cargando…</p>}
      {vacio && <p className="centro vacio">🎉<br />Nada pendiente en los próximos 7 días.<br />¡Disfruta!</p>}

      {datos?.vencidas.length > 0 && (
        <section className="seccion rojo">
          <h2>⚠️ Vencidas <span className="num">{datos.vencidas.length}</span></h2>
          <ul>{datos.vencidas.map((t) => <TaskItem key={t.id} task={t} {...props} />)}</ul>
        </section>
      )}
      <ClasesHoy />
      {datos?.examenes.length > 0 && (
        <section className="seccion">
          <h2>📝 Exámenes <span className="num">{datos.examenes.length}</span></h2>
          <ul>{datos.examenes.map((x) => <ExamItem key={x.id} exam={x} courses={cursos} onChange={cargar} onDelete={cargar} />)}</ul>
        </section>
      )}
      {datos?.hoy.length > 0 && (
        <section className="seccion">
          <h2>🔥 Para hoy <span className="num">{datos.hoy.length}</span></h2>
          <ul>{datos.hoy.map((t) => <TaskItem key={t.id} task={t} {...props} />)}</ul>
        </section>
      )}
      {datos?.proximas.length > 0 && (
        <section className="seccion">
          <h2>📆 Próximos 7 días <span className="num">{datos.proximas.length}</span></h2>
          <ul>{datos.proximas.map((t) => <TaskItem key={t.id} task={t} {...props} />)}</ul>
        </section>
      )}
    </>
  );
}
