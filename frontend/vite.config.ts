import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // Keep independently cacheable libraries separate from application routes.
        manualChunks(id) {
          if (!id.includes('/node_modules/')) return;
          if (/\/(react|react-dom|scheduler)\//.test(id)) return 'react-runtime';
          if (id.includes('/@supabase/')) return 'supabase';
          if (/\/(motion|motion-dom|motion-utils|framer-motion)\//.test(id)) return 'motion';
          if (id.includes('/recharts/')) return 'charts';
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
});
