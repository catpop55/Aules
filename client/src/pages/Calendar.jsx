import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { colorCurso } from '../colores.js';
import { GraduationCap } from 'lucide-react';
import {
  claveDia, etiquetaDia, formatoHora, indiceSemana, inicioSemana, mismoMes,
  nombreMes, numeroDia, primeroDeMes, sumarDias,
} from '../fechas.js';

// Vista semanal y mensual. Todo se agrupa por "clave de día" (YYYY-MM-DD en hora de Madrid).
export default function Calendar() {
  const hoy = claveDia(new Date());
  const [modo, setModo] = useState('mes'); // 'mes' | 'semana'
  const [ancla, setAncla] = useState(hoy); // un día cualquiera del periodo que se está viendo
  const [elegido, setElegido] = useState(hoy);
  const [datos, setDatos] = useState({ tareas: [], examenes: [] });
  const [error, setError] = useState('');

  // Días que se pintan: 6 semanas completas (mes) o 7 días (semana).
  const dias = useMemo(() => {
    const inicio = inicioSemana(modo === 'mes' ? primeroDeMes(ancla) : ancla);
    return Array.from({ length: modo === 'mes' ? 42 : 7 }, (_, i) => sumarDias(inicio, i));
  }, [modo, ancla]);

  useEffect(() => {
    // Pedimos con un día de margen por cada lado; luego agrupamos por día de Madrid en el cliente.
    const from = new Date(`${sumarDias(dias[0], -1)}T00:00:00Z`).toISOString();
    const to = new Date(`${sumarDias(dias[dias.length - 1], 2)}T00:00:00Z`).toISOString();
    api.calendario(from, to).then(setDatos).catch((e) => setError(e.message));
  }, [dias]);

  // Mapa día -> elementos (tareas y exámenes mezclados, ordenados por hora).
  const porDia = useMemo(() => {
    const mapa = {};
    const meter = (clave, item) => { (mapa[clave] ??= []).push(item); };
    datos.tareas.forEach((t) => meter(claveDia(t.dueAt), { tipo: 'tarea', fecha: t.dueAt, t }));
    datos.examenes.forEach((x) => meter(claveDia(x.startsAt), { tipo: 'examen', fecha: x.startsAt, x }));
    Object.values(mapa).forEach((l) => l.sort((a, b) => a.fecha.localeCompare(b.fecha)));
    return mapa;
  }, [datos]);

  const mover = (n) => {
    const nueva = modo === 'mes'
      ? primeroDeMes(sumarDias(primeroDeMes(ancla), n > 0 ? 32 : -1))
      : sumarDias(ancla, 7 * n);
    setAncla(nueva);
    setElegido(nueva);
  };
  const irAHoy = () => { setAncla(hoy); setElegido(hoy); };

  const titulo = modo === 'mes' ? nombreMes(ancla) : `${etiquetaDia(dias[0])} – ${etiquetaDia(dias[6])}`;
  const ahora = new Date().toISOString();

  return (
    <>
      <header>
        <h1>Calendario</h1>
        <button onClick={() => setModo(modo === 'mes' ? 'semana' : 'mes')}>{modo === 'mes' ? 'Ver semana' : 'Ver mes'}</button>
      </header>
      <div className="navcal">
        <button onClick={() => mover(-1)} aria-label="Anterior">◀</button>
        <strong>{titulo}</strong>
        <button onClick={() => mover(1)} aria-label="Siguiente">▶</button>
      </div>
      <button className="irhoy" onClick={irAHoy}>Ir a hoy</button>
      {error && <p className="error">{error}</p>}

      {modo === 'mes' && (
        <>
          <div className="cuadricula cabecera">{['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => <span key={d}>{d}</span>)}</div>
          <div className="cuadricula">
            {dias.map((d) => {
              const items = porDia[d] ?? [];
              return (
                <button
                  key={d}
                  className={`dia ${d === hoy ? 'hoy' : ''} ${d === elegido ? 'elegido' : ''} ${mismoMes(d, ancla) ? '' : 'fuera'}`}
                  onClick={() => setElegido(d)}
                  aria-label={`${etiquetaDia(d)}: ${items.length} elementos`}
                >
                  <span>{numeroDia(d)}</span>
                  <span className="puntos">
                    {items.slice(0, 4).map((it, i) => (
                      <i key={i} className={it.tipo === 'examen' ? 'p-examen' : it.t.status === 'SUBMITTED' ? 'p-hecha' : it.fecha < ahora ? 'p-vencida' : 'p-tarea'} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
          <Lista clave={elegido} items={porDia[elegido] ?? []} ahora={ahora} />
        </>
      )}

      {modo === 'semana' && dias.map((d) => <Lista key={d} clave={d} items={porDia[d] ?? []} ahora={ahora} resaltar={d === hoy} />)}
      <p className="sub leyenda"><i className="p-examen" /> examen <i className="p-tarea" /> tarea <i className="p-vencida" /> vencida <i className="p-hecha" /> entregada</p>
    </>
  );
}

function Lista({ clave, items, ahora, resaltar }) {
  return (
    <section className={`seccion ${resaltar ? 'hoysec' : ''}`}>
      <h2>{etiquetaDia(clave)}</h2>
      {!items.length && <p className="sub">Nada este día.</p>}
      <ul>
        {items.map((it, i) => it.tipo === 'examen' ? (
          <li key={`x${i}`} className="tarea examen" style={{ '--c': colorCurso(it.x.course) }}><div className="texto"><strong className="con-ico"><GraduationCap size={16} className="ico" aria-hidden="true" /> Examen</strong><span className="curso">{it.x.course?.name ?? 'Sin asignatura'}</span><small>{formatoHora(it.fecha)}{it.x.room && ` · Aula ${it.x.room}`}</small></div></li>
        ) : (
          <li key={`t${i}`} className={`tarea ${it.t.status === 'SUBMITTED' ? 'hecha' : it.fecha < ahora ? 'vencida' : ''}`} style={{ '--c': colorCurso(it.t.course) }}>
            <div className="texto"><strong>{it.t.title}</strong><span className="curso">{it.t.course?.name ?? 'Sin asignatura'}</span><small>{formatoHora(it.fecha)}{it.t.status === 'SUBMITTED' && ' · entregada'}</small></div>
          </li>
        ))}
      </ul>
    </section>
  );
}
