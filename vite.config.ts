import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  publicDir: false,
  build: {
    outDir: resolve(__dirname, 'public/assets'),
    emptyOutDir: true,
    cssCodeSplit: false,
    rollupOptions: {
      input: {
        lobby: resolve(__dirname, 'src/client/lobby.tsx'),
        room: resolve(__dirname, 'src/client/room.tsx'),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.names?.some((n) => n.endsWith('.css'))) {
            return 'styles.css';
          }
          return 'media/[name]-[hash][extname]';
        },
      },
    },
  },
});
