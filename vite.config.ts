import express from 'express';
import { payments } from './payments.mjs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 3000,
        host: '127.0.0.1',
        fs: { deny: ['.env', '.env.*', '*.sqlite*', '*.{crt,pem}', '**/.git/**'] },
      },
      build: {
        rollupOptions: { output: { manualChunks: { supabase: ['@supabase/supabase-js'] } } }
      },
      plugins: [react(), {
        name: 'payments',
        configureServer(server) {
          const service = express();
          service.use(payments({...env, BOOKINGS_DB: '.env.dev.sqlite'}));
          server.middlewares.use('/api/infinitepay', service);
        }
      }],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
