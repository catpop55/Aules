import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatoFecha, isoALocal, localAISO, relativo, retraso } from '../fechas.js';
import { colorCurso } from '../colores.js';
import { CloudDownload } from 'lucide-react';

const PRIORIDAD = { LOW: 'Baja', MEDIUM: 'Media', HIGH: 'Alta' };
const ESTADO = { PENDING: 'Pendiente', IN_PROGRESS: 'En progreso', SUBMITTED: 'Entregada' };

// Una tarea: toca el círculo para marcarla como entregada/pendiente; toca el texto para editarla.
export default function TaskItem({ task, courses, onChange, onDelete }) {
  const [abierta, setAbierta] = useState(false);
  const [error, setError] = useState('');
  // Estado "optimista": al tocar el círculo se ve el cambio al instante, sin esperar al servidor.
  const [estadoLocal, setEstadoLocal] = useState(null);
  useEffect(() => setEstadoLocal(null), [task.status]); // llegó el dato real: fuera el provisional
  const hecha = (estadoLocal ?? task.status) === 'SUBMITTED';
  const vencida = !hecha && task.dueAt && new Date(task.dueAt) < new Date();
  const manual = task.source === 'MANUAL'; // las de Aules no permiten cambiar título/fecha/asignatura

  async function guardar(cambios) {
    setError('');
    if (cambios.status) setEstadoLocal(cambios.status);
    try {
      onChange(await api.editarTarea(task.id, cambios));
    } catch (e) {
      setEstadoLocal(null); // no se pudo guardar: vuelve a como estaba
      setError(e.message);
    }
  }

  async function borrar() {
    if (!confirm('¿Borrar esta tarea?')) return;
    try {
      await api.borrarTarea(task.id);
      onDelete(task.id);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <li className={`tarea ${hecha ? 'hecha' : ''} ${vencida ? 'vencida' : ''}`} style={{ '--c': colorCurso(task.course) }}>
      <div className="fila">
        <button
          className="check"
          aria-label={hecha ? 'Marcar como pendiente' : 'Marcar como entregada'}
          onClick={() => guardar({ status: hecha ? 'PENDING' : 'SUBMITTED' })}
        >
          {hecha ? '✔' : ''}
        </button>
        <button className="texto" onClick={() => setAbierta(!abierta)}>
          <strong>{task.title}</strong>
          <span className="curso">{task.course?.name ?? 'Sin asignatura'}</span>
          {hecha && task.submittedAt ? (
            <small>
              Entregada {formatoFecha(task.submittedAt)}
              {task.dueAt && (retraso(task.dueAt, task.submittedAt)
                ? <span className="puntual tarde"> · {retraso(task.dueAt, task.submittedAt)} tarde</span>
                : <span className="puntual"> · a tiempo</span>)}
            </small>
          ) : task.dueAt && <small>{formatoFecha(task.dueAt)} · {relativo(task.dueAt)}</small>}
        </button>
        {task.priority === 'HIGH' && <span className="chip alta">Alta</span>}
      </div>

      {abierta && (
        <div className="detalle">
          {manual && (
            <>
              <label>Título<input defaultValue={task.title} onBlur={(e) => e.target.value.trim() && e.target.value !== task.title && guardar({ title: e.target.value })} /></label>
              <label>Asignatura
                <select defaultValue={task.courseId ?? ''} onChange={(e) => guardar({ courseId: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">Sin asignatura</option>
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label>Fecha límite<input type="datetime-local" defaultValue={isoALocal(task.dueAt)} onBlur={(e) => guardar({ dueAt: localAISO(e.target.value) })} /></label>
            </>
          )}
          <label>Prioridad
            <select value={task.priority} onChange={(e) => guardar({ priority: e.target.value })}>
              {Object.entries(PRIORIDAD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>Estado
            <select value={task.status} onChange={(e) => guardar({ status: e.target.value })}>
              {Object.entries(ESTADO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>Notas<textarea defaultValue={task.notes ?? ''} rows={3} onBlur={(e) => e.target.value !== (task.notes ?? '') && guardar({ notes: e.target.value || null })} /></label>
          {!manual && <small className="con-ico"><CloudDownload size={14} className="ico" aria-hidden="true" /> Importada de Aules: título, fecha y asignatura se actualizan solos.</small>}
          {manual && <button className="peligro" onClick={borrar}>Borrar tarea</button>}
          {error && <p className="error">{error}</p>}
        </div>
      )}
    </li>
  );
}
