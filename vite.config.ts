import { defineConfig } from 'vite'
// A relative base lets the built site work from any folder, such as a GitHub Pages project address.
export default defineConfig({
  base: './',
  server: { port: 4747, strictPort: true },
  worker: { format: 'es' },
  build: { rollupOptions: { input: { main: 'index.html', gallery: 'gallery.html' } } },
})
