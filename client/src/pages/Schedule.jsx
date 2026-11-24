import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DIAS, FILA_PRIMERA_FRANJA, ahoraMadrid, colorTexto, diaPorDefecto, estaEnCurso } from '../horario.js';
import { useHorario } from '../useHorario.js';
import { School, Clock, UserRound, Mail, Users } from 'lucide-react';

// La hora actual se refresca cada 30 s para mover la marca "Ahora".
function useAhora() {
  const [ahora, setAhora] = useState(() => ahoraMadrid());
  useEffect(() => {
    const t = setInterval(() => setAhora(ahoraMadrid()), 30_000);
    return () => clearInterval(t);
  }, []);
  return ahora;
}

const mayus = (s) => (s ?? '').toLocaleUpperCase('es-ES');

// Enlace mailto que, si no cabe, se parte justo antes de la @ (y no por cualquier letra).
function Correo({ correo, prefijo = '' }) {
  const [usuario, dominio] = correo.split('@');
  return <a href={`mailto:${correo}`}>{prefijo}{usuario}<wbr />@{dominio}</a>;
}

export default function Schedule() {
  const horario = useHorario();
  return (
    <>
      <header><h1>Horario</h1></header>
      {horario.cargando && <p className="centro">Cargando…</p>}
      {horario.error && <p className="error">{horario.error}</p>}
      {horario.grupo === null && (
        <p className="centro vacio">
          <School size={30} className="ico" aria-hidden="true" /><br />Aún no has elegido tu grupo.<br />
          <Link to="/cuenta" className="boton">Elegir grupo</Link>
        </p>
      )}
      {horario.h && <VistaHorario h={horario.h} titulo={horario.grupo.nombre} />}
    </>
  );
}

// El horario completo de un grupo (cuadrícula + profesorado). También lo usa la vista previa del editor.
export function VistaHorario({ h, titulo }) {
  const ahora = useAhora();
  const [abierto, setAbierto] = useState(null); // key del bloque con el detalle abierto
  const [dia, setDia] = useState(() => diaPorDefecto());
  const alternar = (key) => setAbierto((k) => (k === key ? null : key));

  // Filas de la rejilla generadas desde los datos: el descanso es más bajo.
  const FRANJAS = h.franjas;
  const filas = `auto ${FRANJAS.map((f) => (f.descanso ? '34px' : 'minmax(76px, auto)')).join(' ')}`;

  if (!h.bloques.length) return <p className="centro">Este horario todavía no tiene clases.</p>;

  return (
    <>
      <section className="horario-card">
        <h2 className="horario-titulo">{titulo}</h2>

        {/* ---------- Escritorio / tablet: cuadrícula completa ---------- */}
        <div className="rejilla" style={{ gridTemplateRows: filas }}>
          <div className="esquina" />
          {DIAS.map((d) => (
            <div key={d.id} className={`cab-dia ${d.id === ahora.dia ? 'hoy' : ''}`} style={{ gridColumn: d.id + 2 }}>{d.nombre}</div>
          ))}

          {FRANJAS.map((f, i) => (f.descanso ? (
            <div key={f.id} className="esplai" style={{ gridRow: FILA_PRIMERA_FRANJA + i }}>
              <span className="esplai-hora">{f.inicio} – {f.fin}</span>
              <span>{f.texto}</span>
            </div>
          ) : (
            <div key={f.id} className="hora" style={{ gridRow: FILA_PRIMERA_FRANJA + i }}>
              <span>{f.inicio}</span><span>{f.fin}</span>
            </div>
          )))}

          {h.bloques.map((b) => (
            <Bloque
              key={b.key}
              b={b}
              enCurso={estaEnCurso(b, ahora)}
              abierto={abierto === b.key}
              onToggle={() => alternar(b.key)}
              style={{ gridColumn: b.dia + 2, gridRow: `${b.filaInicio} / ${b.filaFin}` }}
              clasePop={`${b.dia >= 3 ? 'derecha' : ''} ${b.filaFin >= FILA_PRIMERA_FRANJA + FRANJAS.length ? 'arriba' : ''}`}
            />
          ))}
        </div>

        {/* ---------- Móvil: un día cada vez ---------- */}
        <div className="dia-movil">
          <div className="pestanas-dia" role="tablist" aria-label="Día de la semana">
            {DIAS.map((d) => (
              <button
                key={d.id}
                role="tab"
                aria-selected={d.id === dia}
                aria-label={d.nombre}
                className={`${d.id === dia ? 'activo' : ''} ${d.id === ahora.dia ? 'hoy' : ''}`}
                onClick={() => { setDia(d.id); setAbierto(null); }}
              >
                {d.inicial}
              </button>
            ))}
          </div>
          <h3 className="nombre-dia">{DIAS[dia].nombre}</h3>
          <ListaDia h={h} dia={dia} ahora={ahora} abierto={abierto} alternar={alternar} />
        </div>

        <p className="lectivas">
          Lectives: <strong>{h.totalLectivas}</strong>
          {h.horasConvalidadas > 0 && <span> · {h.horasConvalidadas} convalidadas</span>}
        </p>
      </section>

      {h.profesoradoTabla.length > 0 && <TablaProfesorado h={h} />}
    </>
  );
}

// Un bloque de clase. En escritorio el detalle sale flotando (al pasar el ratón o al tocar);
// en la lista del móvil se despliega debajo.
function Bloque({ b, enCurso, abierto, onToggle, style, clasePop = '', conHora = false }) {
  const { asignatura: a, profesor: p } = b;
  const conv = a.convalidada;
  const estilo = conv ? style : { ...style, '--fondo': a.color, '--tinta': colorTexto(a.color) };

  return (
    <div
      className={`bloque ${conv ? 'convalidada' : ''} ${enCurso ? 'en-curso' : ''} ${abierto ? 'abierto' : ''}`}
      style={estilo}
      role="button"
      tabIndex={0}
      aria-expanded={abierto}
      aria-label={`${a.completo}, ${b.inicio} a ${b.fin}${enCurso ? ', en curso ahora' : ''}${conv ? ', convalidada' : ''}`}
      onClick={onToggle}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(); } }}
    >
      {enCurso && <span className="chip-ahora">AHORA</span>}
      {conv && <span className="chip-conv">Convalidada</span>}
      {conHora && <span className="bloque-hora">{b.inicio} – {b.fin} · {b.horas} h</span>}
      <strong className="bloque-nombre">{a.corto}</strong>
      <span className="bloque-profe">{mayus(p.nombre)}</span>
      <em className="bloque-grupo">{a.grupo}</em>

      <div className={`pop ${clasePop}`} onClick={(e) => e.stopPropagation()}>
        <strong>{a.completo}</strong>
        <span className="con-ico"><Clock size={14} className="ico" aria-hidden="true" /> {b.inicio} – {b.fin} ({b.horas} {b.horas === 1 ? 'hora' : 'horas'})</span>
        <span className="con-ico"><UserRound size={14} className="ico" aria-hidden="true" /> {p.nombre}</span>
        {p.correo && <Correo correo={p.correo} prefijo={<><Mail size={14} className="ico" aria-hidden="true" /> </>} />}
        {conv && <span className="pop-conv">Asignatura convalidada: no tienes que asistir.</span>}
      </div>
    </div>
  );
}

// Lista de un día para el móvil: recorre las franjas en orden y pinta cada bloque una vez.
function ListaDia({ h, dia, ahora, abierto, alternar }) {
  const bloques = h.bloquesDelDia(dia);
  const filas = [];
  h.franjas.forEach((f, i) => {
    if (f.descanso) {
      filas.push(<div key={f.id} className="esplai esplai-movil"><span className="esplai-hora">{f.inicio} – {f.fin}</span><span>{f.texto}</span></div>);
      return;
    }
    const empieza = bloques.find((b) => b._ini === i);
    const ocupada = bloques.some((b) => i > b._ini && i <= b._fin);
    if (empieza) {
      filas.push(<Bloque key={empieza.key} b={empieza} conHora enCurso={estaEnCurso(empieza, ahora)} abierto={abierto === empieza.key} onToggle={() => alternar(empieza.key)} />);
    } else if (!ocupada) {
      filas.push(<div key={f.id} className="libre">{f.inicio} – {f.fin} · Libre</div>);
    }
  });
  return <div className="lista-dia">{filas}</div>;
}

// Tabla de profesorado: en escritorio, tabla con celdas combinadas; en móvil, tarjetas.
function TablaProfesorado({ h }) {
  return (
    <section className="profes-seccion">
      <h2><Users size={18} className="ico" aria-hidden="true" /> Profesorado</h2>

      <table className="profes">
        <thead>
          <tr><th>Total períodos</th><th>Profesorado</th><th>Correo electrónico</th><th>Asignatura</th></tr>
        </thead>
        <tbody>
          <tr className="fila-total"><td colSpan={4}>Total períodos: <strong>{h.totalLectivas}</strong></td></tr>
          {h.profesoradoTabla.map((p) => p.asignaturas.map((a, i) => (
            <tr key={`${p.codigo}-${a.id}`} className={i === 0 ? 'primera' : ''}>
              <td className="num">{a.horas}</td>
              {i === 0 && <td rowSpan={p.asignaturas.length} className="profe">{p.codigo} ({mayus(p.nombre)})</td>}
              {i === 0 && <td rowSpan={p.asignaturas.length} className="correo">{p.correo && <Correo correo={p.correo} />}</td>}
              <td className={`asig ${a.convalidada ? 'convalidada' : ''}`} style={a.convalidada ? undefined : { '--fondo': a.color, '--tinta': colorTexto(a.color) }}>
                {a.completo}
                <small>{a.codigo}</small>
                {a.convalidada && <span className="chip-conv">Convalidada</span>}
              </td>
            </tr>
          )))}
        </tbody>
      </table>

      <div className="profes-tarjetas">
        <p className="sub">Total períodos: <strong>{h.totalLectivas}</strong></p>
        {h.profesoradoTabla.map((p) => (
          <article key={p.codigo} className="tarjeta-profe">
            <header>
              <span className="codigo">{p.codigo}</span>
              <strong>{p.nombre}</strong>
            </header>
            {p.correo && <span className="correo"><Correo correo={p.correo} prefijo={<><Mail size={14} className="ico" aria-hidden="true" /> </>} /></span>}
            <ul>
              {p.asignaturas.map((a) => (
                <li key={a.id} className={`asig ${a.convalidada ? 'convalidada' : ''}`} style={a.convalidada ? undefined : { '--fondo': a.color, '--tinta': colorTexto(a.color) }}>
                  <span>{a.completo}{a.convalidada && ' · Convalidada'}</span>
                  <b>{a.horas} h</b>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
