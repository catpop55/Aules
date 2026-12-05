// Administración: lista de grupos y editor de horarios (JSON con vista previa en directo).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { construirHorario } from '../horario.js';
import { recargarHorario } from '../useHorario.js';
import { VistaHorario } from './Schedule.jsx';
import { Wrench, Plus, Eye, Download } from 'lucide-react';

// Punto de partida para un grupo nuevo: un ejemplo de cada cosa, para copiar y adaptar.
const PLANTILLA = {
  franjas: [
    { id: 'P1', inicio: '08:00', fin: '08:55' },
    { id: 'P2', inicio: '08:55', fin: '09:50' },
    { id: 'P3', inicio: '09:50', fin: '10:45' },
    { id: 'PATIO', inicio: '10:45', fin: '11:15', descanso: true, texto: 'Esplai' },
    { id: 'P4', inicio: '11:15', fin: '12:10' },
    { id: 'P5', inicio: '12:10', fin: '13:05' },
    { id: 'P6', inicio: '13:05', fin: '14:00' },
  ],
  profesorado: {
    ABC: { nombre: 'Nombre Apellido Apellido', correo: 'a.apellido@edu.gva.es' },
  },
  asignaturas: {
    programacion: { corto: 'Programación', completo: 'Programación', codigo: '', profesor: 'ABC', grupo: '1 GS DAW', color: '#5B9BD5', horasCurso: 256 },
  },
  horario: [
    { dia: 0, asignatura: 'programacion', desde: 'P1', hasta: 'P3' },
  ],
  semanasCurso: 32,
};

const aTexto = (datos) => JSON.stringify(datos, null, 2);

export default function AdminGroups() {
  const [grupos, setGrupos] = useState(null);
  const [error, setError] = useState('');
  const [editando, setEditando] = useState(null); // { id|null, nombre, texto }

  const cargar = useCallback(() => api.adminGrupos().then(setGrupos).catch((e) => setError(e.message)), []);
  useEffect(() => { cargar(); }, [cargar]);

  async function abrir(id, copia = false) {
    setError('');
    try {
      const g = await api.adminGrupo(id);
      setEditando({ id: copia ? null : g.id, nombre: copia ? `${g.nombre} (copia)` : g.nombre, texto: aTexto(g.datos) });
    } catch (e) { setError(e.message); }
  }

  if (editando) {
    return <Editor inicial={editando} onCerrar={() => { setEditando(null); cargar(); }} />;
  }

  return (
    <>
      <header>
        <h1 className="con-ico"><Wrench size={24} className="ico" aria-hidden="true" /> Grupos</h1>
        <Link to="/cuenta" className="ver-mas">← Mi cuenta</Link>
      </header>
      <p className="sub">Cada alumno elige su grupo en «Mi cuenta» y ve el horario de ese grupo. Las convalidaciones las marca cada alumno.</p>
      <button className="primario ancho" onClick={() => setEditando({ id: null, nombre: '', texto: aTexto(PLANTILLA) })}><Plus size={16} className="ico" aria-hidden="true" /> Nuevo grupo</button>
      {error && <p className="error" role="alert">{error}</p>}
      {!grupos && !error && <p className="centro">Cargando…</p>}
      {grupos?.length === 0 && <p className="centro">Todavía no hay grupos.</p>}
      <ul className="lista-grupos">
        {grupos?.map((g) => (
          <li key={g.id} className="tarjeta grupo-fila">
            <div>
              <strong>{g.nombre}</strong>
              <span className="sub">{g.alumnos} {g.alumnos === 1 ? 'alumno' : 'alumnos'} · editado {new Date(g.updatedAt).toLocaleDateString('es-ES')}</span>
            </div>
            <span className="botones">
              <button onClick={() => abrir(g.id)}>Editar</button>
              <button onClick={() => abrir(g.id, true)} aria-label={`Duplicar ${g.nombre}`}>Duplicar</button>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Editor({ inicial, onCerrar }) {
  const [nombre, setNombre] = useState(inicial.nombre);
  const [texto, setTexto] = useState(inicial.texto);
  const [estado, setEstado] = useState({ guardando: false, error: '', errores: [] });

  // Vista previa en directo mientras se escribe (si el JSON se puede leer).
  const previa = useMemo(() => {
    try {
      return { h: construirHorario(JSON.parse(texto)) };
    } catch (e) {
      return { error: e.message };
    }
  }, [texto]);

  async function guardar() {
    if (previa.error) return setEstado({ guardando: false, error: `El JSON no es válido: ${previa.error}`, errores: [] });
    setEstado({ guardando: true, error: '', errores: [] });
    try {
      const g = { nombre, datos: JSON.parse(texto) };
      if (inicial.id) await api.adminGuardarGrupo(inicial.id, g);
      else await api.adminCrearGrupo(g);
      recargarHorario(); // por si es mi propio grupo
      onCerrar();
    } catch (e) {
      setEstado({ guardando: false, error: e.message, errores: e.detalles ?? [] });
    }
  }

  // Rellena el editor con el horario de MI Web Família (ya convertido). No guarda: hay que revisar y pulsar Guardar.
  const [importando, setImportando] = useState(false);
  async function importar() {
    if (texto.trim() && !window.confirm('Se sustituirá el JSON del editor por tu horario de Web Família (no se guarda hasta que pulses Guardar). ¿Seguir?')) return;
    setImportando(true);
    setEstado({ guardando: false, error: '', errores: [] });
    try {
      const g = await api.adminGrupoDesdeWebFamilia();
      setTexto(aTexto(g.datos));
      if (!nombre.trim() && g.nombre) setNombre(g.nombre);
    } catch (e) {
      setEstado({ guardando: false, error: e.message, errores: [] });
    } finally {
      setImportando(false);
    }
  }

  async function borrar() {
    if (!window.confirm(`¿Borrar el grupo «${inicial.nombre}»? Sus alumnos se quedarán sin grupo y tendrán que elegir otro.`)) return;
    try {
      await api.adminBorrarGrupo(inicial.id);
      recargarHorario();
      onCerrar();
    } catch (e) { setEstado({ guardando: false, error: e.message, errores: [] }); }
  }

  return (
    <>
      <header>
        <h1>{inicial.id ? 'Editar grupo' : 'Nuevo grupo'}</h1>
        <button onClick={onCerrar}>Cancelar</button>
      </header>

      <section className="tarjeta formulario">
        <label>
          Nombre del grupo (como lo verán los alumnos)
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="p. ej. 1 GS DAW" maxLength={60} required />
        </label>
        <button type="button" onClick={importar} disabled={importando}>
          <Download size={16} className="ico" aria-hidden="true" /> {importando ? 'Leyendo Web Família…' : 'Rellenar desde mi Web Família'}
        </button>
        <label>
          Horario (JSON)
          <textarea className="editor-json" value={texto} onChange={(e) => setTexto(e.target.value)} spellCheck={false} rows={18} />
        </label>
        <Ayuda />
        {estado.error && (
          <div className="error" role="alert">
            <p>{estado.error}</p>
            {estado.errores.length > 0 && <ul className="lista-errores">{estado.errores.map((x) => <li key={x}>{x}</li>)}</ul>}
          </div>
        )}
        <div className="botones">
          <button className="primario" onClick={guardar} disabled={estado.guardando || !nombre.trim()}>{estado.guardando ? 'Guardando…' : 'Guardar'}</button>
          {inicial.id && <button className="peligro" onClick={borrar}>Borrar grupo</button>}
        </div>
      </section>

      <h2><Eye size={18} className="ico" aria-hidden="true" /> Vista previa</h2>
      {previa.error
        ? <p className="error">JSON no válido: {previa.error}</p>
        : <VistaHorario h={previa.h} titulo={nombre || 'Sin nombre'} />}
    </>
  );
}

function Ayuda() {
  return (
    <details className="ayuda-json">
      <summary>¿Cómo se rellena?</summary>
      <ul>
        <li><b>franjas</b>: las horas del día en orden. <code>id</code> es un nombre corto (P1, P2…). El recreo lleva <code>"descanso": true</code>.</li>
        <li><b>profesorado</b>: cada profesor con un código (sus iniciales), su nombre y su correo (puede ir vacío: <code>""</code>).</li>
        <li><b>asignaturas</b>: cada una con un id corto sin espacios ni tildes (<code>programacion</code>), nombre corto y completo, código del profesor y un color <code>#RRGGBB</code>.</li>
        <li><b>horasCurso</b> (opcional, en cada asignatura): horas oficiales del módulo en el curso. Con ellas se calculan las faltas permitidas; si no se ponen, se estiman con las horas por semana × <code>semanasCurso</code>.</li>
        <li><b>semanasCurso</b> (opcional): semanas de clase del curso; por defecto 32. En 2.º, si los módulos acaban antes por las prácticas, pon menos.</li>
        <li><b>horario</b>: cada bloque de clase: <code>dia</code> (0 = lunes … 4 = viernes), la asignatura y la primera y última franja que ocupa (<code>desde</code>/<code>hasta</code>, ambas incluidas).</li>
        <li>Al guardar se comprueba todo (solapes, franjas que no existen, clases que cruzan el recreo…) y se te dice qué falla.</li>
      </ul>
    </details>
  );
}
