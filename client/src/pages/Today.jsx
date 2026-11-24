import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import TaskItem from '../components/TaskItem.jsx';
import ExamItem from '../components/ExamItem.jsx';
import ClasesHoy from '../components/ClasesHoy.jsx';
import AvisosPush from '../components/AvisosPush.jsx';
import Semana3D from '../components/Semana3D.jsx';
import { claveDia, cuentaAtras, etiquetaDia, formatoFecha, relativo } from '../fechas.js';
import { RefreshCw, Bell, UserRound, GraduationCap, TriangleAlert, Flame, CalendarRange, Sparkles } from 'lucide-react';

// Saludo según la hora de Madrid.
function saludo() {
  const h = Number(new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', hour12: false }));
  return h < 6 ? 'Buenas noches' : h < 14 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
}

export default function Today({ user }) {
  const primerNombre = user?.nombre?.split(' ')[0];
  const [datos, setDatos] = useState(null);
  const [cursos, setCursos] = useState([]);
  const [estado, setEstado] = useState(null);
  const [sync, setSync] = useState({ cargando: false, msg: '' });
  const [error, setError] = useState('');
  const [verAvisos, setVerAvisos] = useState(false);
  const [elegido, setElegido] = useState(null); // bloque tocado en la escultura 3D

  const cargar = useCallback(async () => {
    try {
      const [hoy, c, st] = await Promise.all([api.hoy(), api.cursos(), api.estadoSync()]);
      setDatos(hoy); setCursos(c); setEstado(st);
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  // Recién registrado (Aules conectado pero nunca sincronizado): traer las tareas sin esperar al botón.
  const primeraSync = useRef(false);
  useEffect(() => {
    if (estado?.hayToken && !estado.lastSyncAt && !primeraSync.current) {
      primeraSync.current = true;
      sincronizar();
    }
  });

  async function sincronizar() {
    setSync({ cargando: true, msg: '' });
    try {
      const r = await api.sincronizar();
      setSync({ cargando: false, msg: `✓ ${r.created} nuevas, ${r.updated} actualizadas, ${r.submitted} entregadas` });
      await cargar();
    } catch (e) {
      setSync({ cargando: false, msg: `✕ ${e.message}` });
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
            <h1>¡{saludo()}{primerNombre && `, ${primerNombre}`}!</h1>
            <p className="fecha-hoy">{etiquetaDia(claveDia(new Date()))}</p>
          </div>
          <span className="acciones">
            <button className="vidrio" onClick={sincronizar} disabled={sync.cargando} aria-label="Sincronizar con Aules"><RefreshCw size={18} className={sync.cargando ? "girando" : ""} aria-hidden="true" /></button>
            <button className="vidrio" onClick={() => setVerAvisos((v) => !v)} aria-label="Avisos" aria-expanded={verAvisos}><Bell size={18} aria-hidden="true" /></button>
            <Link className="vidrio boton-vidrio" to="/cuenta" aria-label="Mi cuenta"><UserRound size={18} aria-hidden="true" /></Link>
          </span>
        </div>

        {datos && (
          <>
            <Semana3D datos={datos} onElegir={setElegido} />
            <p className="semana-info" aria-live="polite">
              {elegido ? (
                <>
                  <i style={{ background: elegido.color }} aria-hidden="true" />
                  <span><strong>{elegido.titulo}</strong>{elegido.curso} · {formatoFecha(elegido.fecha)} · {relativo(elegido.fecha)}</span>
                </>
              ) : <span className="pista">Arrastra para girar · toca un bloque para ver la tarea</span>}
            </p>
          </>
        )}
        {datos && (
          <div className="resumen">
            <Link to="/tareas?ver=vencidas" className={`tile ${datos.vencidasTotal ? 'alerta' : ''}`}><b>{datos.vencidasTotal ?? datos.vencidas.length}</b><span>Vencidas</span></Link>
            <div className="tile"><b>{datos.hoy.length}</b><span>Para hoy</span></div>
            <div className="tile"><b>{datos.proximas.length}</b><span>Esta semana</span></div>
          </div>
        )}
        {proximoExamen && (
          <p className="banner-examen"><GraduationCap size={16} className="ico" aria-hidden="true" /> <strong>{proximoExamen.course?.name ?? 'Examen'}</strong> · faltan {cuentaAtras(proximoExamen.startsAt)}</p>
        )}
        <p className="hero-sub">
          {estado?.lastSyncAt ? `Sincronizado: ${formatoFecha(estado.lastSyncAt)}`
            : estado && !estado.hayToken ? <>Aún no has conectado Aules. <Link to="/cuenta" className="enlace-claro">Conectar</Link></>
              : sync.cargando ? 'Trayendo tus tareas de Aules por primera vez…' : 'Sin sincronizar todavía'}
        </p>
      </section>

      <AvisosPush abierto={verAvisos} onCerrar={() => setVerAvisos(false)} />
      {sync.msg && <p className="aviso">{sync.msg}</p>}
      {error && <p className="error">{error}</p>}
      {!datos && !error && <p className="centro">Cargando…</p>}
      {vacio && <p className="centro vacio"><Sparkles size={28} className="ico" aria-hidden="true" /><br />Nada pendiente en los próximos 7 días.<br />¡Disfruta!</p>}

      {datos?.vencidas.length > 0 && (
        <section className="seccion rojo">
          <h2><TriangleAlert size={18} className="ico" aria-hidden="true" /> Vencidas <span className="num">{datos.vencidas.length}</span> <Link to="/tareas?ver=vencidas" className="ver-mas">Ver todas</Link></h2>
          <ul>{datos.vencidas.map((t) => <TaskItem key={t.id} task={t} {...props} />)}</ul>
        </section>
      )}
      <ClasesHoy />
      {datos?.examenes.length > 0 && (
        <section className="seccion">
          <h2><GraduationCap size={18} className="ico" aria-hidden="true" /> Exámenes <span className="num">{datos.examenes.length}</span></h2>
          <ul>{datos.examenes.map((x) => <ExamItem key={x.id} exam={x} courses={cursos} onChange={cargar} onDelete={cargar} />)}</ul>
        </section>
      )}
      {datos?.hoy.length > 0 && (
        <section className="seccion">
          <h2><Flame size={18} className="ico" aria-hidden="true" /> Para hoy <span className="num">{datos.hoy.length}</span></h2>
          <ul>{datos.hoy.map((t) => <TaskItem key={t.id} task={t} {...props} />)}</ul>
        </section>
      )}
      {datos?.proximas.length > 0 && (
        <section className="seccion">
          <h2><CalendarRange size={18} className="ico" aria-hidden="true" /> Próximos 7 días <span className="num">{datos.proximas.length}</span></h2>
          <ul>{datos.proximas.map((t) => <TaskItem key={t.id} task={t} {...props} />)}</ul>
        </section>
      )}
    </>
  );
}
