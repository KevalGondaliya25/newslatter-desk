// Builds the live demo: one self-contained HTML file with an in-browser mock backend.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: { outDir: 'demo-dist', rollupOptions: { input: 'demo.html' } },
});
