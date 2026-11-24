import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { activarPush, desactivarPush, estadoPush, refrescarSuscripcion, soportePush } from '../push.js';
import { Bell } from 'lucide-react';

const CLAVE_DESCARTE = 'avisos-descartado';
const leerDescarte = () => { try { return localStorage.getItem(CLAVE_DESCARTE) === '1'; } catch { return false; } };
const guardarDescarte = () => { try { localStorage.setItem(CLAVE_DESCARTE, '1'); } catch { /* modo privado: da igual */ } };

// Panel de notificaciones push.
// - abierto=true  -> panel completo (se abre con el botón 🔔 de la cabecera).
// - abierto=false -> solo una invitación a activarlos, si aún no lo has hecho ni la has descartado.
export default function AvisosPush({ abierto, onCerrar }) {
  const soporte = soportePush();
  const [estado, setEstado] = useState(null); // { permiso, suscrito }
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState('');
  const [descartado, setDescartado] = useState(leerDescarte);

  useEffect(() => {
    estadoPush().then(setEstado).catch(() => setEstado({ permiso: 'default', suscrito: false }));
    refrescarSuscripcion();
  }, []);

  async function ejecutar(accion, ok) {
    setOcupado(true); setMsg('');
    try {
      await accion();
      setMsg(ok);
    } catch (e) {
      setMsg(`✕ ${e.message}`);
    } finally {
      setEstado(await estadoPush().catch(() => estado));
      setOcupado(false);
    }
  }
  const activar = () => ejecutar(activarPush, '✓ Avisos activados en este dispositivo.');
  const desactivar = () => ejecutar(desactivarPush, 'Avisos desactivados en este dispositivo.');
  const probar = () => ejecutar(api.pushPrueba, '✓ Enviada. Debería llegarte en unos segundos.');

  if (!estado) return null;

  // Invitación (panel cerrado)
  if (!abierto) {
    if (estado.suscrito || descartado || soporte === 'no' || estado.permiso === 'denied') return null;
    return (
      <section className="aviso avisos">
        <p><strong className="con-ico"><Bell size={16} className="ico" aria-hidden="true" /> ¿Te avisamos de las entregas?</strong><br />
          Recibe un aviso antes de cada entrega y examen, aunque no abras la app.</p>
        {soporte === 'ios-instalar' && <InstruccionesIOS />}
        <div className="botones">
          {soporte === 'ok' && <button className="primario" onClick={activar} disabled={ocupado}>{ocupado ? 'Activando…' : 'Activar avisos'}</button>}
          <button onClick={() => { guardarDescarte(); setDescartado(true); }}>Ahora no</button>
        </div>
        {msg && <p className="sub">{msg}</p>}
      </section>
    );
  }

  // Panel completo
  return (
    <section className="aviso avisos">
      <div className="avisos-cab">
        <strong className="con-ico"><Bell size={16} className="ico" aria-hidden="true" /> Avisos</strong>
        <button className="cerrar" onClick={onCerrar} aria-label="Cerrar">✕</button>
      </div>
      {soporte === 'no' && <p>Este navegador no admite notificaciones push. Prueba con Chrome, Edge, Firefox o Safari.</p>}
      {soporte === 'ios-instalar' && <InstruccionesIOS />}
      {soporte === 'ok' && estado.permiso === 'denied' && (
        <p>Has bloqueado las notificaciones para esta web. Para activarlas, ve a los ajustes del navegador
          (el candado 🔒 junto a la dirección), permite las notificaciones y vuelve aquí.</p>
      )}
      {soporte === 'ok' && estado.permiso !== 'denied' && !estado.suscrito && (
        <>
          <p>Te avisaremos <b>7, 3 y 1 días antes</b> de cada entrega y examen, <b>el mismo día a las 8:00</b>,
            y con un <b>resumen del día a las 7:30</b>.</p>
          <div className="botones">
            <button className="primario" onClick={activar} disabled={ocupado}>{ocupado ? 'Activando…' : 'Activar avisos'}</button>
          </div>
        </>
      )}
      {soporte === 'ok' && estado.suscrito && (
        <>
          <p>✓ Activados en este dispositivo. Avisos 7, 3 y 1 días antes, el mismo día a las 8:00 y resumen a las 7:30.</p>
          <div className="botones">
            <button onClick={probar} disabled={ocupado}>Enviar prueba</button>
            <button className="peligro" onClick={desactivar} disabled={ocupado}>Desactivar</button>
          </div>
        </>
      )}
      {msg && <p className="sub">{msg}</p>}
    </section>
  );
}

function InstruccionesIOS() {
  return (
    <p className="sub">En iPhone los avisos solo funcionan con la app instalada: pulsa <b>Compartir</b> (el cuadrado con la
      flecha ⬆️) → <b>«Añadir a pantalla de inicio»</b>, abre la app desde ese icono y actívalos aquí.
      Necesitas iOS 16.4 o posterior.</p>
  );
}
