import { defineConfig } from 'vite';

export default defineConfig({
  base: '/planner/',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
