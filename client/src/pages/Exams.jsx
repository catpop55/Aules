import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import ExamItem from '../components/ExamItem.jsx';
import { localAISO } from '../fechas.js';
import { Plus } from 'lucide-react';

export default function Exams() {
  const [examenes, setExamenes] = useState([]);
  const [cursos, setCursos] = useState([]);
  const [pasados, setPasados] = useState(false);
  const [nuevo, setNuevo] = useState(false);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try {
      const [e, c] = await Promise.all([api.examenes(pasados ? 'pasados' : ''), api.cursos()]);
      setExamenes(e); setCursos(c);
    } catch (err) { setError(err.message); }
  }, [pasados]);
  useEffect(() => { cargar(); }, [cargar]);

  async function crear(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api.crearExamen({
        courseId: f.get('courseId') ? Number(f.get('courseId')) : null,
        startsAt: localAISO(f.get('startsAt')),
        room: f.get('room') || null,
        topics: f.get('topics') || null,
      });
      e.target.reset();
      setNuevo(false);
      cargar();
    } catch (err) { setError(err.message); }
  }

  return (
    <>
      <header>
        <h1>Exámenes</h1>
        <button onClick={() => setNuevo(!nuevo)}>{nuevo ? 'Cancelar' : <><Plus size={16} aria-hidden="true" /> Nuevo</>}</button>
      </header>

      {nuevo && (
        <form className="nueva" onSubmit={crear}>
          <select name="courseId" defaultValue="" required>
            <option value="" disabled>Elige asignatura…</option>
            {cursos.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input name="startsAt" type="datetime-local" required />
          <input name="room" placeholder="Aula (opcional)" maxLength={100} />
          <textarea name="topics" rows={3} placeholder="Temas (opcional)" maxLength={2000} />
          <button className="primario">Guardar examen</button>
        </form>
      )}

      <div className="filtros">
        <select value={pasados ? 'pasados' : 'proximos'} onChange={(e) => setPasados(e.target.value === 'pasados')}>
          <option value="proximos">Próximos</option>
          <option value="pasados">Pasados</option>
        </select>
      </div>

      {error && <p className="error">{error}</p>}
      {!examenes.length && <p className="centro">{pasados ? 'No hay exámenes pasados.' : 'No tienes exámenes próximos. ¡Añade uno!'}</p>}
      <ul>
        {examenes.map((x) => <ExamItem key={x.id} exam={x} courses={cursos} pasado={pasados} onChange={cargar} onDelete={cargar} />)}
      </ul>
    </>
  );
}
