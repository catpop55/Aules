import { useState } from 'react';
import { api } from '../api.js';
import { cuentaAtras, formatoFecha, isoALocal, localAISO } from '../fechas.js';
import { colorCurso } from '../colores.js';
import { GraduationCap } from 'lucide-react';

// Un examen con cuenta atrás. Toca para editarlo o borrarlo.
export default function ExamItem({ exam, courses, onChange, onDelete, pasado = false }) {
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState('');

  async function guardar(cambios) {
    setError('');
    try { onChange(await api.editarExamen(exam.id, cambios)); } catch (e) { setError(e.message); }
  }
  async function borrar() {
    if (!confirm('¿Borrar este examen?')) return;
    try { await api.borrarExamen(exam.id); onDelete(exam.id); } catch (e) { setError(e.message); }
  }

  return (
    <li className={`tarea examen ${pasado ? 'hecha' : ''}`} style={{ '--c': colorCurso(exam.course) }}>
      <div className="fila">
        <button className="texto" onClick={() => setAbierto(!abierto)}>
          <strong className="con-ico"><GraduationCap size={16} className="ico" aria-hidden="true" /> Examen</strong>
          <span className="curso">{exam.course?.name ?? 'Sin asignatura'}</span>
          <small>
            {formatoFecha(exam.startsAt)}
            {exam.room && ` · Aula ${exam.room}`}
          </small>
          {exam.topics && <small>Temas: {exam.topics}</small>}
        </button>
        {!pasado && <span className="chip cuenta">{cuentaAtras(exam.startsAt)}</span>}
      </div>

      {abierto && (
        <div className="detalle">
          <label>Asignatura
            <select defaultValue={exam.courseId ?? ''} onChange={(e) => guardar({ courseId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Sin asignatura</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label>Fecha y hora<input type="datetime-local" defaultValue={isoALocal(exam.startsAt)} onBlur={(e) => e.target.value && guardar({ startsAt: localAISO(e.target.value) })} /></label>
          <label>Aula<input defaultValue={exam.room ?? ''} maxLength={100} onBlur={(e) => e.target.value !== (exam.room ?? '') && guardar({ room: e.target.value || null })} /></label>
          <label>Temas<textarea rows={3} defaultValue={exam.topics ?? ''} onBlur={(e) => e.target.value !== (exam.topics ?? '') && guardar({ topics: e.target.value || null })} /></label>
          <button className="peligro" onClick={borrar}>Borrar examen</button>
          {error && <p className="error">{error}</p>}
        </div>
      )}
    </li>
  );
}
