import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import TaskItem from '../components/TaskItem.jsx';
import { localAISO, retraso } from '../fechas.js';
import { colorCurso } from '../colores.js';
import { Plus, Search, X } from 'lucide-react';

// Pestañas: cada una es un filtro de estado de la API. La elegida va en la URL (?ver=vencidas)
// para poder enlazarla desde "Hoy".
const PESTANAS = [
  { id: 'pendientes', status: 'UPCOMING', texto: 'Pendientes', contador: 'pendientes', vacio: 'No tienes tareas pendientes a tiempo.' },
  { id: 'vencidas', status: 'OVERDUE', texto: 'Vencidas', contador: 'vencidas', vacio: 'No tienes tareas vencidas sin entregar.' },
  { id: 'entregadas', status: 'SUBMITTED', texto: 'Entregadas', contador: 'entregadas', vacio: 'Aún no hay tareas entregadas.' },
  { id: 'todas', status: '', texto: 'Todas', vacio: 'No hay tareas.' },
];

// Formas de ordenar. `solo` = pestañas donde tiene sentido; el primero de cada pestaña es el de por defecto.
const tiempo = (iso) => (iso ? new Date(iso).getTime() : null);
// Las tareas sin fecha van siempre al final, se ordene como se ordene.
const porFecha = (campo, sentido) => (a, b) => {
  const x = tiempo(a[campo]), y = tiempo(b[campo]);
  if (x === null || y === null) return (x === null) - (y === null);
  return sentido * (x - y);
};
const minutosTarde = (t) => {
  const r = t.dueAt && t.submittedAt ? new Date(t.submittedAt) - new Date(t.dueAt) : 0;
  return r > 0 ? r : 0;
};
const ORDENES = [
  { id: 'reciente', texto: 'Entrega más reciente', solo: ['entregadas'], fn: porFecha('submittedAt', -1) },
  { id: 'limite', texto: 'Fecha límite (próxima primero)', solo: ['pendientes', 'todas'], fn: porFecha('dueAt', 1) },
  { id: 'limite-reciente', texto: 'Fecha límite (más reciente primero)', solo: ['vencidas', 'entregadas', 'todas'], fn: porFecha('dueAt', -1) },
  { id: 'antigua', texto: 'Entrega más antigua', solo: ['entregadas'], fn: porFecha('submittedAt', 1) },
  { id: 'retraso', texto: 'Con retraso primero', solo: ['entregadas'], fn: (a, b) => minutosTarde(b) - minutosTarde(a) },
  { id: 'asignatura', texto: 'Por asignatura', fn: porFecha('dueAt', 1) }, // dentro de cada asignatura, por fecha
  { id: 'titulo', texto: 'Título (A-Z)', fn: (a, b) => a.title.localeCompare(b.title, 'es', { numeric: true }) },
];
const ordenesDe = (pestana) => ORDENES.filter((o) => !o.solo || o.solo.includes(pestana));

// Quita tildes y mayúsculas para buscar ("practica" encuentra "Pràctica").
const normalizar = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export default function Tasks() {
  const [params, setParams] = useSearchParams();
  const pestana = PESTANAS.find((p) => p.id === params.get('ver')) ?? PESTANAS[0];
  const estado = pestana.status;
  const [tareas, setTareas] = useState([]);
  const [cuentas, setCuentas] = useState(null);
  const [cursos, setCursos] = useState([]);
  const [curso, setCurso] = useState('');
  const [orden, setOrden] = useState(ordenesDe(pestana.id)[0].id);
  const [busqueda, setBusqueda] = useState('');
  const [nueva, setNueva] = useState(false);
  const [error, setError] = useState('');

  // Al cambiar de pestaña, el orden vuelve al de por defecto de esa pestaña.
  useEffect(() => { setOrden(ordenesDe(pestana.id)[0].id); }, [pestana.id]);

  const cargar = useCallback(async () => {
    const q = new URLSearchParams();
    if (estado) q.set('status', estado);
    if (curso) q.set('courseId', curso);
    try {
      const [t, c, n] = await Promise.all([api.tareas(`?${q}`), api.cursos(), api.contarTareas()]);
      setTareas(t); setCursos(c); setCuentas(n);
    } catch (e) { setError(e.message); }
  }, [estado, curso]);
  useEffect(() => { cargar(); }, [cargar]);

  // Búsqueda + orden (en el navegador: como mucho son unos cientos de tareas).
  const visibles = useMemo(() => {
    const q = normalizar(busqueda.trim());
    const filtradas = q ? tareas.filter((t) => normalizar(`${t.title} ${t.course?.name ?? ''}`).includes(q)) : tareas;
    const o = ORDENES.find((x) => x.id === orden) ?? ORDENES[0];
    return [...filtradas].sort(o.fn);
  }, [tareas, busqueda, orden]);

  // "Por asignatura": grupos con cabecera, en orden alfabético.
  const grupos = useMemo(() => {
    if (orden !== 'asignatura') return null;
    const mapa = new Map();
    for (const t of visibles) {
      const clave = t.course?.name ?? 'Sin asignatura';
      if (!mapa.has(clave)) mapa.set(clave, { nombre: clave, color: colorCurso(t.course), tareas: [] });
      mapa.get(clave).tareas.push(t);
    }
    return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [visibles, orden]);

  // Puntualidad de las entregadas: cuántas a tiempo y cuántas con retraso.
  const puntualidad = useMemo(() => {
    if (pestana.id !== 'entregadas') return null;
    const conFecha = visibles.filter((t) => t.dueAt && t.submittedAt);
    const tarde = conFecha.filter((t) => retraso(t.dueAt, t.submittedAt)).length;
    return { total: visibles.length, aTiempo: conFecha.length - tarde, tarde };
  }, [visibles, pestana.id]);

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

  const item = (t) => <TaskItem key={t.id} task={t} courses={cursos} onChange={cargar} onDelete={cargar} />;

  return (
    <>
      <header>
        <h1>Tareas</h1>
        <button onClick={() => setNueva(!nueva)}>{nueva ? 'Cancelar' : <><Plus size={16} aria-hidden="true" /> Nueva</>}</button>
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

      <div className="pestanas" role="tablist" aria-label="Estado de las tareas">
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={p.id === pestana.id}
            className={`${p.id === pestana.id ? 'activo' : ''} ${p.id === 'vencidas' && cuentas?.vencidas ? 'alerta' : ''}`}
            onClick={() => setParams(p.id === 'pendientes' ? {} : { ver: p.id }, { replace: true })}
          >
            {p.texto}
            {p.contador && cuentas && <span className="cuenta">{cuentas[p.contador]}</span>}
          </button>
        ))}
      </div>
      {pestana.id === 'vencidas' && tareas.length > 0 && (
        <p className="sub">Ya pasó su fecha límite y no constan como entregadas. Si alguna la entregaste por otro lado, márcala con el círculo.</p>
      )}

      <div className="buscador">
        <Search size={16} className="ico" aria-hidden="true" />
        <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por título o asignatura" aria-label="Buscar tareas" />
        {busqueda && <button className="limpiar" onClick={() => setBusqueda('')} aria-label="Borrar búsqueda"><X size={16} /></button>}
      </div>
      <div className="filtros dos">
        <label>
          Asignatura
          <select value={curso} onChange={(e) => setCurso(e.target.value)}>
            <option value="">Todas</option>
            {cursos.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>
          Ordenar
          <select value={orden} onChange={(e) => setOrden(e.target.value)}>
            {ordenesDe(pestana.id).map((o) => <option key={o.id} value={o.id}>{o.texto}</option>)}
          </select>
        </label>
      </div>

      {puntualidad && puntualidad.total > 0 && (
        <p className="puntualidad">
          <b>{puntualidad.total}</b> entregadas · <span className="puntual">{puntualidad.aTiempo} a tiempo</span>
          {puntualidad.tarde > 0 && <> · <button className="enlace-tarde" onClick={() => setOrden('retraso')}>{puntualidad.tarde} con retraso</button></>}
        </p>
      )}

      {error && <p className="error">{error}</p>}
      {!visibles.length && (
        <p className="centro">{busqueda ? `Nada coincide con «${busqueda}».` : curso ? 'No hay tareas de esta asignatura aquí.' : pestana.vacio}</p>
      )}
      <div className={pestana.id === 'entregadas' ? 'historial' : ''}>
      {grupos ? grupos.map((g) => (
        <section key={g.nombre} className="grupo-tareas">
          <h3 style={{ '--c': g.color }}><i aria-hidden="true" />{g.nombre}<span className="num">{g.tareas.length}</span></h3>
          <ul>{g.tareas.map(item)}</ul>
        </section>
      )) : <ul>{visibles.map(item)}</ul>}
      </div>
    </>
  );
}
