import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { claveDia } from '../fechas.js';
import { ahoraMadrid, estaEnCurso } from '../horario.js';
import { useHorario } from '../useHorario.js';
import { Clock, UserX } from 'lucide-react';

// Bloque pequeño para "Hoy": las clases del día y cuál está en curso.
export default function ClasesHoy() {
  const horario = useHorario();
  const [ahora, setAhora] = useState(() => ahoraMadrid());
  useEffect(() => {
    const t = setInterval(() => setAhora(ahoraMadrid()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Faltas de hoy apuntadas desde aquí (una por bloque: asignatura + primera franja).
  const hoy = claveDia(new Date());
  const [faltas, setFaltas] = useState([]);
  const [error, setError] = useState('');
  const cargarFaltas = useCallback(() => api.faltas().then((r) => setFaltas(r.faltas.filter((f) => f.fecha === hoy))).catch(() => {}), [hoy]);
  useEffect(() => { cargarFaltas(); }, [cargarFaltas]);
  const faltaDe = (b) => faltas.find((f) => f.asignatura === b.idAsignatura && f.franja === b.desde);

  async function alternarFalta(b) {
    setError('');
    const ya = faltaDe(b);
    try {
      if (ya) await api.borrarFalta(ya.id);
      else await api.crearFalta({ asignatura: b.idAsignatura, fecha: hoy, franja: b.desde, sesiones: b.horas });
      await cargarFaltas();
    } catch (e) { setError(e.message); }
  }

  if (horario.cargando || horario.error) return null;
  if (!horario.h) {
    return (
      <section className="seccion">
        <h2><Clock size={18} className="ico" aria-hidden="true" /> Clases de hoy</h2>
        <p className="sub">Elige tu grupo en <Link to="/cuenta">Mi cuenta</Link> para ver aquí tus clases.</p>
      </section>
    );
  }

  const clases = ahora.dia <= 4 ? horario.h.bloquesDelDia(ahora.dia) : [];

  return (
    <section className="seccion">
      <h2><Clock size={18} className="ico" aria-hidden="true" /> Clases de hoy <Link to="/horario" className="ver-mas">Ver horario</Link></h2>
      {!clases.length && <p className="sub">Hoy no hay clase.</p>}
      {clases.length > 0 && (
        <ul className="clases-hoy">
          {clases.map((b) => {
            const enCurso = estaEnCurso(b, ahora);
            const pasada = ahora.hora >= b.fin;
            const conv = b.asignatura.convalidada;
            const falta = faltaDe(b);
            return (
              <li key={b.key} className={`${enCurso ? 'en-curso' : ''} ${pasada && !falta ? 'pasada' : ''} ${conv ? 'convalidada' : ''} ${falta ? 'con-falta' : ''}`} style={{ '--c': conv ? '#9ca3af' : b.asignatura.color }}>
                <span className="ch-hora">{b.inicio}<br />{b.fin}</span>
                <span className="ch-nombre">
                  {b.asignatura.corto}
                  {conv && <small> · convalidada</small>}
                </span>
                {enCurso && <span className="chip-ahora">AHORA</span>}
                {!conv && falta?.origen === 'WEB_FAMILIA' && <span className="boton-falta si" title="Falta registrada en Web Família">Falta oficial</span>}
                {!conv && falta?.origen !== 'WEB_FAMILIA' && (
                  <button className={`boton-falta ${falta ? 'si' : ''}`} onClick={() => alternarFalta(b)} aria-pressed={Boolean(falta)}
                    aria-label={falta ? `Quitar la falta de ${b.asignatura.corto}` : `Apuntar falta en ${b.asignatura.corto} (${b.horas} h)`}>
                    <UserX size={14} aria-hidden="true" /> {falta ? `Falta · ${b.horas} h` : 'Falté'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {clases.length > 0 && <p className="sub"><Link to="/faltas" className="ver-mas">Ver mis faltas</Link></p>}
    </section>
  );
}
