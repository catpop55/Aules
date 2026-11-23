import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import TaskItem from '../components/TaskItem.jsx';
import { localAISO } from '../fechas.js';

export default function Tasks() {
  const [tareas, setTareas] = useState([]);
  const [cursos, setCursos] = useState([]);
  const [estado, setEstado] = useState('OPEN'); // OPEN = no entregadas
  const [curso, setCurso] = useState('');
  const [nueva, setNueva] = useState(false);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    const q = new URLSearchParams();
    if (estado) q.set('status', estado);
    if (curso) q.set('courseId', curso);
    try {
      const [t, c] = await Promise.all([api.tareas(`?${q}`), api.cursos()]);
      setTareas(t); setCursos(c);
    } catch (e) { setError(e.message); }
  }, [estado, curso]);
  useEffect(() => { cargar(); }, [cargar]);

  async function crear(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api.crearTarea({
        title: f.get('title'),
        courseId: f.get('courseId') ? Number(f.get('courseId')) : null,
        dueAt: localAISO(f.get('dueAt')),
        priority: f.get('priority'),
      });
      e.target.reset();
      setNueva(false);
      cargar();
    } catch (err) { setError(err.message); }
  }

  return (
    <>
      <header>
        <h1>Tareas</h1>
        <button onClick={() => setNueva(!nueva)}>{nueva ? 'Cancelar' : '➕ Nueva'}</button>
      </header>

      {nueva && (
        <form className="nueva" onSubmit={crear}>
          <input name="title" placeholder="Título" required maxLength={200} />
          <select name="courseId" defaultValue="">
            <option value="">Sin asignatura</option>
            {cursos.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input name="dueAt" type="datetime-local" />
          <select name="priority" defaultValue="MEDIUM">
            <option value="LOW">Prioridad baja</option>
            <option value="MEDIUM">Prioridad media</option>
            <option value="HIGH">Prioridad alta</option>
          </select>
          <button className="primario">Guardar</button>
        </form>
      )}

      <div className="filtros">
        <select value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="OPEN">Sin entregar</option>
          <option value="SUBMITTED">Entregadas</option>
          <option value="">Todas</option>
        </select>
        <select value={curso} onChange={(e) => setCurso(e.target.value)}>
          <option value="">Todas las asignaturas</option>
          {cursos.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      {error && <p className="error">{error}</p>}
      {!tareas.length && <p className="centro">No hay tareas con este filtro.</p>}
      <ul>
        {tareas.map((t) => (
          <TaskItem
            key={t.id}
            task={t}
            courses={cursos}
            onChange={cargar}
            onDelete={cargar}
          />
        ))}
      </ul>
    </>
  );
}
