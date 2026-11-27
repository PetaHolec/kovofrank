import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://www.kovofrank.cz',
  // GitHub Pages (náhled): BASE_PATH=/kovofrank. Na kovofrank.cz zůstává „/“.
  base: process.env.BASE_PATH || '/',
  trailingSlash: 'never',
  build: { format: 'file', inlineStylesheets: 'always' },
  image: { responsiveStyles: false },
  devToolbar: { enabled: false },
  vite: {
    server: {
      // PHP endpoint poptávky běží zvlášť: npm run php (php -S na portu 8138)
      proxy: { '/api': 'http://localhost:8138' },
    },
  },
});
