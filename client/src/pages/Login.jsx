import { useState } from 'react';
import { api } from '../api.js';

export default function Login({ onLogin }) {
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    setEnviando(true);
    setError('');
    try {
      onLogin(await api.login(f.get('email'), f.get('password')));
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="login" onSubmit={enviar}>
      <h1>📚 Mi agenda</h1>
      <input name="email" type="email" placeholder="Email" autoComplete="username" required />
      <input name="password" type="password" placeholder="Contraseña" autoComplete="current-password" required />
      {error && <p className="error">{error}</p>}
      <button className="primario" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
    </form>
  );
}
