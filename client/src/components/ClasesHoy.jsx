import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ahoraMadrid, bloquesDelDia, estaEnCurso } from '../horario.js';

// Bloque pequeño para "Hoy": las clases del día y cuál está en curso.
export default function ClasesHoy() {
  const [ahora, setAhora] = useState(() => ahoraMadrid());
  useEffect(() => {
    const t = setInterval(() => setAhora(ahoraMadrid()), 60_000);
    return () => clearInterval(t);
  }, []);

  const clases = ahora.dia <= 4 ? bloquesDelDia(ahora.dia) : [];

  return (
    <section className="seccion">
      <h2>🕐 Clases de hoy <Link to="/horario" className="ver-mas">Ver horario</Link></h2>
      {!clases.length && <p className="sub">Hoy no hay clase. 🎉</p>}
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
