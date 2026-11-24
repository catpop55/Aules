// Tu semana en 3D: una escultura con tus tareas reales de los próximos 7 días.
// Si el dispositivo no puede con 3D (sin WebGL, muy poca memoria o CPU), se muestra la misma
// información como barras planas. Con "reducir movimiento" activado, la escultura sale ya montada y quieta.
import { useEffect, useMemo, useRef, useState } from 'react';
import { claveDia, indiceSemana, numeroDia, sumarDias } from '../fechas.js';
import { colorCurso } from '../colores.js';

const INICIALES = 'LMXJVSD';
const NOMBRES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

export function puede3D() {
  if ((navigator.hardwareConcurrency ?? 4) <= 2 || (navigator.deviceMemory ?? 4) <= 2) return false;
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

// De los datos de /api/today a la forma de la escultura: 7 días desde hoy + las vencidas aparte.
export function semanaDesdeDatos(datos) {
  const hoy = claveDia(new Date());
  const dias = Array.from({ length: 7 }, (_, i) => {
    const clave = sumarDias(hoy, i);
    const dia = indiceSemana(clave);
    return { clave, inicial: INICIALES[dia], nombre: NOMBRES[dia], numero: numeroDia(clave), esHoy: i === 0, items: [] };
  });
  const porClave = new Map(dias.map((d) => [d.clave, d]));
  const item = (tipo, id, titulo, curso, fecha) => ({ tipo, id: `${tipo}-${id}`, titulo, curso: curso?.name ?? 'Sin asignatura', color: colorCurso(curso), fecha });
  for (const t of [...datos.hoy, ...datos.proximas]) porClave.get(claveDia(t.dueAt))?.items.push(item('tarea', t.id, t.title, t.course, t.dueAt));
  for (const x of datos.examenes) porClave.get(claveDia(x.startsAt))?.items.push(item('examen', x.id, 'Examen', x.course, x.startsAt));
  const caidas = datos.vencidas.map((t) => item('tarea', t.id, t.title, t.course, t.dueAt));
  return { dias, caidas };
}

// Semana inventada para la pantalla de acceso (no hay datos sin sesión).
const PALETA_DEMO = ['#45B5B8', '#B8B35C', '#6DBE5E', '#5B9BD5', '#B5615B', '#C69BD0', '#A9D8E8'];
function semanaDemo() {
  const pilas = [2, 4, 1, 3, 5, 0, 2];
  const dias = pilas.map((n, i) => ({
    clave: `demo-${i}`, inicial: INICIALES[i], nombre: NOMBRES[i], numero: 10 + i, esHoy: i === 1,
    items: Array.from({ length: n }, (_, j) => ({ tipo: j === 3 ? 'examen' : 'tarea', id: `${i}-${j}`, color: PALETA_DEMO[(i * 3 + j) % PALETA_DEMO.length] })),
  }));
  return { dias, caidas: [] };
}

export default function Semana3D({ datos, demo = false, onElegir, className = '' }) {
  const ref = useRef(null);
  const [modo, setModo] = useState('cargando'); // cargando | listo3d | plano
  const semana = useMemo(() => (demo ? semanaDemo() : semanaDesdeDatos(datos)), [demo, datos]);
  // Firma de los datos: si no cambian las tareas, no se vuelve a montar la escultura.
  const firma = semana.dias.map((d) => d.items.map((i) => i.id).join(',')).join('|') + '#' + semana.caidas.map((i) => i.id).join(',');
  const elegirRef = useRef(onElegir);
  elegirRef.current = onElegir;

  useEffect(() => {
    if (!puede3D()) { setModo('plano'); return undefined; }
    const canvas = ref.current;
    const estatica = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let escena = null;
    let cancelado = false;
    let pagina = !document.hidden;
    let enPantalla = true;
    const actualizar = () => (pagina && enPantalla ? escena?.reanudar() : escena?.pausar());

    // Se espera a las fuentes para que las etiquetas de los días salgan con la tipografía buena.
    Promise.all([import('../3d/semana.js'), document.fonts?.ready]).then(([{ crearSemana }]) => {
      if (cancelado) return;
      try {
        escena = crearSemana(canvas, { ...semana, demo, estatica, onElegir: (it) => elegirRef.current?.(it) });
        actualizar();
        setModo('listo3d');
      } catch (e) {
        console.warn('Sin 3D:', e);
        setModo('plano');
      }
    }).catch(() => setModo('plano'));

    const alCambiarPestana = () => { pagina = !document.hidden; actualizar(); };
    document.addEventListener('visibilitychange', alCambiarPestana);
    const io = new IntersectionObserver(([e]) => { enPantalla = e.isIntersecting; actualizar(); });
    io.observe(canvas);
    return () => {
      cancelado = true;
      document.removeEventListener('visibilitychange', alCambiarPestana);
      io.disconnect();
      escena?.destruir();
      elegirRef.current?.(null);
    };
  }, [firma, demo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Resumen para lectores de pantalla (la escultura es solo visual).
  const resumen = demo ? undefined : `Tu semana: ${semana.dias.map((d) => `${d.esHoy ? 'hoy' : d.nombre} ${d.items.length}`).join(', ')}${semana.caidas.length ? `; ${semana.caidas.length} vencidas` : ''}`;
  const maximo = Math.max(1, ...semana.dias.map((d) => d.items.length));
  // Alto del lienzo según la torre más alta: una semana tranquila ocupa menos pantalla.
  const alto = demo ? undefined : { height: `${170 + Math.min(maximo, 8) * 14}px` };

  return (
    <div className={`semana ${modo} ${className}`} style={alto} role={demo ? 'presentation' : 'img'} aria-label={resumen}>
      {modo !== 'plano' && <canvas ref={ref} className="semana-lienzo" aria-hidden="true" />}
      {modo === 'plano' && (
        <div className="semana-plana" aria-hidden="true">
          {semana.dias.map((d) => (
            <div key={d.clave} className={`sp-dia ${d.esHoy ? 'hoy' : ''}`}>
              <div className="sp-pila" style={{ '--alto': `${(d.items.length / maximo) * 100}%` }}>
                {d.items.map((it) => <i key={it.id} style={{ background: it.color }} />)}
              </div>
              <b>{d.inicial}</b>
              <small>{d.numero}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
