import { useEffect, useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { api, limpiarCache } from './api.js';
import Login from './pages/Login.jsx';
import Today from './pages/Today.jsx';
import Tasks from './pages/Tasks.jsx';
import Calendar from './pages/Calendar.jsx';
import Exams from './pages/Exams.jsx';
import Deliveries from './pages/Deliveries.jsx';
import Schedule from './pages/Schedule.jsx';
import Account from './pages/Account.jsx';
import AdminGroups from './pages/AdminGroups.jsx';
import Faltas from './pages/Faltas.jsx';
import { recargarHorario } from './useHorario.js';
import { Sun, CalendarDays, ListChecks, GraduationCap, Package, Clock, UserX } from 'lucide-react';

export default function App() {
  // undefined = comprobando sesión · null = sin sesión · objeto = con sesión
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    api.me().then(setUser).catch(() => setUser(null));
    const alCaducar = () => { limpiarCache(); setUser(null); };
    window.addEventListener('sesion-caducada', alCaducar);
    return () => window.removeEventListener('sesion-caducada', alCaducar);
  }, []);

  // Con sesión, se precargan en segundo plano los datos de las pestañas más usadas: al pulsarlas, ya están.
  const conSesion = Boolean(user);
  useEffect(() => {
    if (!conSesion) return undefined;
    const t = setTimeout(() => {
      const nada = () => {};
      api.cursos().catch(nada);
      api.contarTareas().catch(nada);
      api.tareas('?status=UPCOMING').catch(nada);
      api.examenes('').catch(nada);
    }, 1200);
    return () => clearTimeout(t);
  }, [conSesion]);

  // Al entrar o salir cambia el usuario: el horario y los datos en memoria eran del anterior.
  const entrar = (u) => { recargarHorario(); if (!u) limpiarCache(); setUser(u); };
  const salir = () => api.logout().finally(() => entrar(null));

  if (user === undefined) return <p className="centro">Cargando…</p>;
  if (user === null) return <Login onLogin={entrar} />;

  return (
    <div className="app">
      <main>
        <Routes>
          <Route path="/" element={<Today user={user} />} />
          <Route path="/calendario" element={<Calendar />} />
          <Route path="/tareas" element={<Tasks />} />
          <Route path="/examenes" element={<Exams />} />
          <Route path="/entregas" element={<Deliveries />} />
          <Route path="/horario" element={<Schedule />} />
          <Route path="/faltas" element={<Faltas />} />
          <Route path="/cuenta" element={<Account user={user} setUser={entrar} onLogout={salir} />} />
          {user.role === 'ADMIN' && <Route path="/admin/grupos" element={<AdminGroups />} />}
          <Route path="*" element={<Today user={user} />} />
        </Routes>
      </main>
      <nav className="tabs">
        <NavLink to="/" end><Sun size={22} className="ico" aria-hidden="true" /><small>Hoy</small></NavLink>
        <NavLink to="/calendario"><CalendarDays size={22} className="ico" aria-hidden="true" /><small>Calendario</small></NavLink>
        <NavLink to="/tareas"><ListChecks size={22} className="ico" aria-hidden="true" /><small>Tareas</small></NavLink>
        <NavLink to="/examenes"><GraduationCap size={22} className="ico" aria-hidden="true" /><small>Exámenes</small></NavLink>
        <NavLink to="/entregas"><Package size={22} className="ico" aria-hidden="true" /><small>Entregas</small></NavLink>
        <NavLink to="/horario"><Clock size={22} className="ico" aria-hidden="true" /><small>Horario</small></NavLink>
        <NavLink to="/faltas"><UserX size={22} className="ico" aria-hidden="true" /><small>Faltas</small></NavLink>
      </nav>
    </div>
  );
}
