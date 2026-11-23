import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatoFecha, localAISO } from '../fechas.js';
import { colorCurso } from '../colores.js';

// Registro de entregas: progreso por asignatura + historial filtrable.
export default function Deliveries() {
  const [stats, setStats] = useState([]);
  const [historial, setHistorial] = useState([]);
  const [curso, setCurso] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { api.statsCursos().then(setStats).catch((e) => setError(e.message)); }, []);

  const cargar = useCallback(async () => {
    const q = new URLSearchParams({ status: 'SUBMITTED' });
    if (curso) q.set('courseId', curso);
    if (desde) q.set('from', localAISO(`${desde}T00:00`));
    if (hasta) q.set('to', localAISO(`${hasta}T23:59:59`));
    try { setHistorial(await api.tareas(`?${q}`)); } catch (e) { setError(e.message); }
  }, [curso, desde, hasta]);
  useEffect(() => { cargar(); }, [cargar]);

  return (
    <>
      <header><h1>Entregas</h1></header>
      <p className="sub">Progreso = tareas entregadas / tareas totales de cada asignatura.</p>
      {error && <p className="error">{error}</p>}

      <ul>
        {stats.map((c) => (
          <li key={c.id} className="tarea" style={{ '--c': colorCurso(c) }}>
            <button className="texto" onClick={() => setCurso(String(curso) === String(c.id) ? '' : String(c.id))}>
              <strong>{c.name}</strong>
              <div className="barra" role="progressbar" aria-valuenow={c.porcentaje} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${c.porcentaje}%` }} />
              </div>
              <small>{c.entregadas} de {c.total} entregadas · {c.porcentaje}%{String(curso) === String(c.id) ? ' · filtrando' : ''}</small>
            </button>
          </li>
        ))}
      </ul>

      <h2>Historial</h2>
      <div className="filtros">
        <select value={curso} onChange={(e) => setCurso(e.target.value)}>
          <option value="">Todas las asignaturas</option>
          {stats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label>Desde<input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
        <label>Hasta<input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
      </div>

      {!historial.length && <p className="centro">No hay entregas con este filtro.</p>}
      <ul>
        {historial.map((t) => (
          <li key={t.id} className="tarea hecha" style={{ '--c': colorCurso(t.course) }}>
            <div className="texto">
              <strong>✔ {t.title}</strong>
              <span className="curso">{t.course?.name ?? 'Sin asignatura'}</span>
              {t.submittedAt && <small>Entregada {formatoFecha(t.submittedAt)}</small>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
