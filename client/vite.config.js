import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En desarrollo, las peticiones a /api se reenvían al servidor Express (puerto 3000),
// así el navegador cree que todo es el mismo origen y las cookies funcionan sin CORS.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:3000' } },
});
