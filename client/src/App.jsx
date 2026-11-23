import { useEffect, useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { api } from './api.js';
import Login from './pages/Login.jsx';
import Today from './pages/Today.jsx';
import Tasks from './pages/Tasks.jsx';
import Calendar from './pages/Calendar.jsx';
import Exams from './pages/Exams.jsx';
import Deliveries from './pages/Deliveries.jsx';
import Schedule from './pages/Schedule.jsx';

export default function App() {
  // undefined = comprobando sesión · null = sin sesión · objeto = con sesión
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    api.me().then(setUser).catch(() => setUser(null));
    const alCaducar = () => setUser(null);
    window.addEventListener('sesion-caducada', alCaducar);
    return () => window.removeEventListener('sesion-caducada', alCaducar);
  }, []);

  if (user === undefined) return <p className="centro">Cargando…</p>;
  if (user === null) return <Login onLogin={setUser} />;

  return (
    <div className="app">
      <main>
        <Routes>
          <Route path="/" element={<Today onLogout={() => api.logout().then(() => setUser(null))} />} />
          <Route path="/calendario" element={<Calendar />} />
          <Route path="/tareas" element={<Tasks />} />
          <Route path="/examenes" element={<Exams />} />
          <Route path="/entregas" element={<Deliveries />} />
          <Route path="/horario" element={<Schedule />} />
        </Routes>
      </main>
      <nav className="tabs">
        <NavLink to="/" end>📅<small>Hoy</small></NavLink>
        <NavLink to="/calendario">🗓️<small>Calendario</small></NavLink>
        <NavLink to="/tareas">✅<small>Tareas</small></NavLink>
        <NavLink to="/examenes">📝<small>Exámenes</small></NavLink>
        <NavLink to="/entregas">📦<small>Entregas</small></NavLink>
        <NavLink to="/horario">🕐<small>Horario</small></NavLink>
      </nav>
    </div>
  );
}
