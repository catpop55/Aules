// Hook con el horario del grupo del alumno. Se pide al servidor una sola vez y se comparte entre
// pantallas (Hoy y Horario); recargarHorario() lo vuelve a pedir (al cambiar de grupo, de usuario...).
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { construirHorario } from './horario.js';

let peticion = null; // promesa compartida
const oyentes = new Set();

export function recargarHorario() {
  peticion = null;
  oyentes.forEach((f) => f());
}

// Devuelve { cargando } | { error } | { grupo: null } | { grupo, h } (h = resultado de construirHorario).
export function useHorario() {
  const [estado, setEstado] = useState({ cargando: true });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const f = () => setVersion((v) => v + 1);
    oyentes.add(f);
    return () => oyentes.delete(f);
  }, []);

  useEffect(() => {
    let vivo = true;
    peticion ??= api.horario();
    peticion
      .then((r) => vivo && setEstado({ grupo: r.group, h: r.group ? construirHorario(r.group.datos, r.convalidadas) : null }))
      .catch((e) => { peticion = null; if (vivo) setEstado({ error: e.message }); });
    return () => { vivo = false; };
  }, [version]);

  return estado;
}
