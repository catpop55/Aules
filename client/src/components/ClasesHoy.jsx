import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ahoraMadrid, estaEnCurso } from '../horario.js';
import { useHorario } from '../useHorario.js';
import { Clock } from 'lucide-react';

// Bloque pequeño para "Hoy": las clases del día y cuál está en curso.
export default function ClasesHoy() {
  const horario = useHorario();
  const [ahora, setAhora] = useState(() => ahoraMadrid());
  useEffect(() => {
    const t = setInterval(() => setAhora(ahoraMadrid()), 60_000);
    return () => clearInterval(t);
  }, []);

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
            return (
              <li key={b.key} className={`${enCurso ? 'en-curso' : ''} ${pasada ? 'pasada' : ''} ${conv ? 'convalidada' : ''}`} style={{ '--c': conv ? '#9ca3af' : b.asignatura.color }}>
                <span className="ch-hora">{b.inicio}<br />{b.fin}</span>
                <span className="ch-nombre">
                  {b.asignatura.corto}
                  {conv && <small> · convalidada</small>}
                </span>
                {enCurso && <span className="chip-ahora">AHORA</span>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
