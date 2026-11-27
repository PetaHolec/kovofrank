import type { APIRoute } from 'astro';

// Jen indexovatelné stránky. Pořadí podle důležitosti.
const pages = [
  '/', '/sluzby', '/sluzby/soustruzeni', '/sluzby/frezovani', '/sluzby/kusova-a-maloseriova-vyroba', '/sluzby/prototypy',
  '/produkty', '/vybaveni', '/fotogalerie', '/o-firme', '/kontakt', '/poptavka', '/ochrana-osobnich-udaju',
];

export const GET: APIRoute = ({ site }) => {
  const base = (site?.href ?? 'https://www.kovofrank.cz/').replace(/\/$/, '');
  const urls = pages.map((p) => `  <url><loc>${base}${p === '/' ? '/' : p}</loc></url>`).join('\n');
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
