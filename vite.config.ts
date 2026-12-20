import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Ve vývoji běží API zvlášť (npm run dev:server) a Vite na něj přeposílá požadavky.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/videos': 'http://localhost:3000',
    },
  },
});
