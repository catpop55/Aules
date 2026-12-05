// Convierte el horario de Web Família ({ sesiones: [{ dia, inicio, fin, modulo }], modulos: [{ modulo, profesor }] })
// en los datos de un grupo de la app ({ franjas, profesorado, asignaturas, horario }), y lo valida igual
// que el editor de grupos. Los nombres quedan como en Web Família (normalmente en valenciano) y los colores
// se reparten solos: un administrador puede retocarlos después en "Gestionar grupos".
import { validarHorario } from '../lib/horario.js';
import { WebFamiliaError } from './cliente.js';

// Colores de las asignaturas: distintos entre sí y con buen contraste con texto negro o blanco.
const PALETA = ['#5B9BD5', '#E07A5F', '#81B29A', '#F2CC8F', '#9B5DE5', '#45B5B8', '#F15BB5', '#B5615B', '#00BBF9', '#C9A227', '#7A9E7E', '#E76F51'];

// "Desenvolupament WEB en entorn client (2CFS)" -> "Desenvolupament WEB en entorn client"
const limpiar = (m) => m.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' ').trim();
// "INTRODUCCIÓ AL NÚVOL PÚBLIC" -> "Introducció al núvol públic" (si viene todo en mayúsculas)
const frase = (t) => (t === t.toLocaleUpperCase('es-ES') ? t.charAt(0) + t.slice(1).toLocaleLowerCase('es-ES') : t);
const nombrePropio = (t) => t.toLocaleLowerCase('es-ES').replace(/(^|[\s-])(\p{L})/gu, (m, sep, l) => sep + l.toLocaleUpperCase('es-ES'));
const slug = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function idUnico(base, usados, max = 40) {
  let id = (base || 'x').slice(0, max).replace(/-$/, '');
  for (let n = 2; usados.has(id); n++) id = `${base.slice(0, max - String(n).length - 1)}-${n}`;
  usados.add(id);
  return id;
}

export function grupoDesdeWebFamilia({ sesiones, modulos = [] }) {
  if (!sesiones?.length) throw new WebFamiliaError('Tu horario de Web Família está vacío.');

  // ---------- Franjas: todas las horas distintas, en orden; los huecos entre ellas son descansos ----------
  const tramos = [...new Map(sesiones.map((s) => [`${s.inicio}-${s.fin}`, { inicio: s.inicio, fin: s.fin }])).values()]
    .sort((a, b) => a.inicio.localeCompare(b.inicio) || a.fin.localeCompare(b.fin));
  const franjas = [];
  let p = 0;
  let d = 0;
  for (const t of tramos) {
    const anterior = franjas.at(-1);
    if (anterior && t.inicio < anterior.fin) {
      throw new WebFamiliaError('Tu horario de Web Família tiene horas que se solapan y no se puede convertir solo. Créalo a mano en «Gestionar grupos».');
    }
    if (anterior && t.inicio > anterior.fin) franjas.push({ id: `D${++d}`, inicio: anterior.fin, fin: t.inicio, descanso: true, texto: 'Esplai' });
    franjas.push({ id: `P${++p}`, inicio: t.inicio, fin: t.fin });
  }
  const indice = new Map(franjas.map((f, i) => [`${f.inicio}-${f.fin}`, i]));

  // ---------- Profesorado: un código por profesor (sus iniciales) ----------
  const profesorado = {};
  const codigoDe = new Map(); // nombre -> código
  const usadosProf = new Set();
  for (const { profesor } of modulos) {
    if (!profesor || codigoDe.has(profesor)) continue;
    const iniciales = profesor.split(/\s+/).map((w) => w.normalize('NFD').replace(/[^A-Za-z]/g, '').charAt(0)).join('').toUpperCase().slice(0, 4);
    const codigo = idUnico(iniciales || 'PROF', usadosProf, 10);
    codigoDe.set(profesor, codigo);
    profesorado[codigo] = { nombre: nombrePropio(profesor).slice(0, 120), correo: '' };
  }
  const profesorDe = new Map(modulos.map((m) => [limpiar(m.modulo), codigoDe.get(m.profesor)]));

  // ---------- Asignaturas: una por módulo, en el orden en que aparecen en la semana ----------
  const asignaturas = {};
  const idDe = new Map(); // nombre limpio -> id
  const usadosAsig = new Set();
  for (const s of [...sesiones].sort((a, b) => a.dia - b.dia || a.inicio.localeCompare(b.inicio))) {
    const nombre = limpiar(s.modulo);
    if (idDe.has(nombre)) continue;
    const id = idUnico(slug(nombre), usadosAsig);
    idDe.set(nombre, id);
    const texto = frase(nombre).slice(0, 80);
    asignaturas[id] = {
      corto: texto, completo: frase(nombre).slice(0, 160),
      ...(profesorDe.get(nombre) && { profesor: profesorDe.get(nombre) }),
      color: PALETA[(idDe.size - 1) % PALETA.length],
    };
  }

  // ---------- Bloques: sesiones seguidas del mismo módulo el mismo día, sin cruzar un descanso ----------
  const horario = [];
  for (let dia = 0; dia <= 4; dia++) {
    const delDia = sesiones.filter((s) => s.dia === dia).map((s) => ({ ...s, i: indice.get(`${s.inicio}-${s.fin}`), id: idDe.get(limpiar(s.modulo)) }))
      .sort((a, b) => a.i - b.i);
    for (const s of delDia) {
      const ultimo = horario.at(-1);
      if (ultimo && ultimo.dia === dia && ultimo.asignatura === s.id && ultimo._fin + 1 === s.i) {
        ultimo.hasta = franjas[s.i].id;
        ultimo._fin = s.i;
      } else {
        horario.push({ dia, asignatura: s.id, desde: franjas[s.i].id, hasta: franjas[s.i].id, _fin: s.i });
      }
    }
  }

  const datos = { franjas, profesorado, asignaturas, horario: horario.map(({ _fin, ...b }) => b) };
  const v = validarHorario(datos);
  if (!v.ok) throw new WebFamiliaError(`No se ha podido convertir tu horario de Web Família: ${v.errores[0]}`);
  return v.datos;
}
